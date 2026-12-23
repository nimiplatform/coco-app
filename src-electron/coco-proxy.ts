import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const COCO_PROXY_PREFIX = '/_coco_proxy';
export const DEFAULT_COCO_URL = 'http://127.0.0.1:9000';

const MAX_REDIRECT_HOPS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST']);

const METHOD_OVERRIDE_HEADERS = [
  'x-http-method-override',
  'x-http-method',
  'x-method-override',
] as const;
const METHOD_OVERRIDE_QUERY_KEYS = new Set(['_method', 'method']);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

const CREDENTIAL_QUERY_KEYS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'key',
  'password',
  'secret',
  'session',
  'token',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'metadata',
  'metadata.google.internal',
  'coco.invalid',
]);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_METADATA_HOSTS.has(normalized)) return true;
  if (normalized.endsWith('.invalid')) return true;
  if (normalized.startsWith('169.254.')) return true;
  if (
    normalized.startsWith('[fe80:') ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { mode: 0o700, recursive: true });
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const tempPath = `${filePath}.tmp-${suffix}`;
  try {
    await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class CocoProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CocoProxyValidationError';
    this.statusCode = statusCode;
  }
}

export interface CocoSecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export type CocoReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface CocoReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly reason: CocoReconnectReason;
}

export interface CocoConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly apiToken: string;
  readonly label: string;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface CocoPublicConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly label: string;
  readonly hasApiToken: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface CocoConnectionTestResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly serverUrl?: string;
  readonly serverOrigin?: string;
  readonly accountName?: string | null;
  readonly accountEmail?: string | null;
  readonly datasourceCount?: number;
  readonly error?: string;
}

export interface ParsedCocoProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
  readonly rawRestPathname: string;
}

export interface CocoProxyHandlerOptions {
  readonly allowlist: CocoOriginAllowlist;
  readonly activeServerUrl?: string | null;
  readonly getActiveAuthHeaders?: (origin: string) => Record<string, string> | null;
  readonly getActiveServerBasePath?: (origin: string) => string | null;
  readonly fetchImpl?: typeof fetch;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export function isCocoProxyPathname(pathname: string): boolean {
  return pathname === COCO_PROXY_PREFIX || pathname.startsWith(`${COCO_PROXY_PREFIX}/`);
}

export function validateExternalDocumentUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    throw new CocoProxyValidationError('Document URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096 || hasControlChars(trimmed)) {
    throw new CocoProxyValidationError('Document URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new CocoProxyValidationError('Document URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new CocoProxyValidationError('Only http:// and https:// document links can be opened.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new CocoProxyValidationError(`Host "${parsed.hostname}" is blocked.`, 403);
  }
  return parsed.toString();
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new CocoProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new CocoProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }
  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') return [];
  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) continue;
      throw new CocoProxyValidationError('Proxy target path contains empty segments.', 400);
    }
    if (/%2f|%5c|%00/iu.test(rawSegment)) {
      throw new CocoProxyValidationError(
        'Proxy target path contains encoded path separators or NUL bytes.',
        400,
      );
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new CocoProxyValidationError('Proxy target path has invalid percent-encoding.', 400);
    }
    if (
      decoded.includes('\0') ||
      hasControlChars(decoded) ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded === '.' ||
      decoded === '..' ||
      /%2f|%5c|%00|%2e/iu.test(decoded)
    ) {
      throw new CocoProxyValidationError('Proxy target path traversal or control sequence is forbidden.', 400);
    }
    canonical.push(decoded);
  }
  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) return '/';
  return `/${segments.map((s) => encodeURIComponent(s)).join('/')}`;
}

export function validateCocoServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new CocoProxyValidationError('Coco Server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new CocoProxyValidationError('Coco Server URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new CocoProxyValidationError('Coco Server URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new CocoProxyValidationError('Only http:// and https:// Coco Server URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new CocoProxyValidationError('Server URL must not embed credentials; enter X-API-TOKEN separately.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new CocoProxyValidationError(`Host "${parsed.hostname}" is blocked by security policy.`, 403);
  }
  if (isCocoProxyPathname(parsed.pathname)) {
    throw new CocoProxyValidationError('Server URL cannot target the local proxy path.');
  }
  return parsed.origin;
}

export function normalizeCocoServerUrl(rawUrl: string): string {
  const origin = validateCocoServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new CocoProxyValidationError('Server URL must not contain query parameters or hash fragments.');
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  const subpath = canonicalSegments.length > 0 ? buildCanonicalPathname(canonicalSegments) : '';
  return `${origin}${subpath}`;
}

export function validateCocoApiToken(rawToken: unknown): string {
  if (typeof rawToken !== 'string') {
    throw new CocoProxyValidationError('Coco Server X-API-TOKEN is required.');
  }
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new CocoProxyValidationError('X-API-TOKEN must be non-empty and free of control characters.');
  }
  return trimmed;
}

export function toPublicConnectionProfile(
  profile: CocoConnectionProfile,
): CocoPublicConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    label: profile.label,
    hasApiToken: true,
    updatedAt: profile.updatedAt,
    sessionOnly: profile.sessionOnly,
  };
}

export class CocoOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: string | null;

  constructor(storageFilePath: string | null = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateCocoServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  isAllowed(origin: string): boolean {
    try {
      return this.origins.has(validateCocoServerOrigin(origin));
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    if (!this.storageFilePath) return;
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { origins?: unknown };
      this.origins.clear();
      if (Array.isArray(parsed?.origins)) {
        for (const item of parsed.origins) {
          if (typeof item === 'string') {
            try {
              this.origins.add(validateCocoServerOrigin(item));
            } catch {
              // Skip invalid entries.
            }
          }
        }
      }
    } catch {
      this.origins.clear();
    }
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    const next = new Set<string>();
    for (const item of rawUrls) {
      if (typeof item === 'string' && item.trim()) {
        next.add(validateCocoServerOrigin(item));
      }
    }
    this.origins.clear();
    for (const origin of next) this.origins.add(origin);
    await this.persist();
    return this.list();
  }

  async clear(): Promise<void> {
    this.origins.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(
      this.storageFilePath,
      `${JSON.stringify({ origins: this.list() }, null, 2)}\n`,
    );
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverOrigin?: unknown;
  readonly label?: unknown;
  readonly apiToken?: unknown;
  readonly apiTokenEncrypted?: unknown;
  readonly updatedAt?: unknown;
}

export class CocoConnectionStore {
  private profile: CocoConnectionProfile | null = null;
  private reconnectHint: CocoReconnectHint | null = null;
  private readonly storageFilePath: string | null;
  private readonly allowlist: CocoOriginAllowlist;
  private readonly cipher?: CocoSecretCipher;

  constructor(
    storageFilePath: string | null,
    allowlist: CocoOriginAllowlist,
    cipher?: CocoSecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<CocoConnectionProfile | null> {
    if (!this.storageFilePath) {
      await this.allowlist.syncOrigins(this.profile ? [this.profile.serverOrigin] : []);
      return this.profile;
    }

    let raw: string;
    try {
      raw = await readFile(this.storageFilePath, 'utf8');
    } catch {
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as StoredConnectionFilePayload | null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid Coco connection payload.');
      }
      const serverUrl = normalizeCocoServerUrl(
        typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      );
      const serverOrigin = new URL(serverUrl).origin;
      const rawLabel = typeof parsed.label === 'string' ? parsed.label.trim() : '';
      const label =
        rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;
      const updatedAt =
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString();

      const hasLegacyPlaintext =
        typeof parsed.apiToken === 'string' && parsed.apiToken.trim().length > 0;
      const hasEncryptedField =
        typeof parsed.apiTokenEncrypted === 'string' && parsed.apiTokenEncrypted.trim().length > 0;

      let apiToken: string | null = null;
      if (hasEncryptedField && this.cipher?.isAvailable()) {
        try {
          apiToken = validateCocoApiToken(
            this.cipher.decrypt((parsed.apiTokenEncrypted as string).trim()),
          );
        } catch {
          apiToken = null;
        }
      }

      if (apiToken) {
        if (hasLegacyPlaintext || 'apiToken' in parsed) {
          await this.writeDiskPayload({
            serverUrl,
            serverOrigin,
            label,
            apiTokenEncrypted: (parsed.apiTokenEncrypted as string).trim(),
            updatedAt,
          });
        }
        this.profile = { serverUrl, serverOrigin, apiToken, label, updatedAt, sessionOnly: false };
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([serverOrigin]);
        return this.profile;
      }

      this.profile = null;
      if (hasLegacyPlaintext || 'apiToken' in parsed) {
        await this.writeDiskPayload({ serverUrl, serverOrigin, label, updatedAt });
        this.reconnectHint = { serverUrl, label, reason: 'legacy-plaintext-purged' };
      } else if (hasEncryptedField) {
        this.reconnectHint = { serverUrl, label, reason: 'encryption-unavailable' };
      } else {
        this.reconnectHint = { serverUrl, label, reason: 'session-only-reconnect' };
      }
      await this.allowlist.syncOrigins([]);
      return null;
    } catch {
      if (raw.includes('apiToken')) {
        await rm(this.storageFilePath, { force: true }).catch(() => undefined);
      }
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }
  }

  get(): CocoConnectionProfile | null {
    return this.profile;
  }

  getPublicProfile(): CocoPublicConnectionProfile | null {
    return this.profile ? toPublicConnectionProfile(this.profile) : null;
  }

  getReconnectHint(): CocoReconnectHint | null {
    return this.reconnectHint;
  }

  getBasePathnameForOrigin(origin: string): string | null {
    if (!this.profile) return null;
    try {
      if (validateCocoServerOrigin(origin) !== this.profile.serverOrigin) return null;
      return new URL(this.profile.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(origin: string): Record<string, string> | null {
    if (!this.profile) return null;
    try {
      if (validateCocoServerOrigin(origin) !== this.profile.serverOrigin) return null;
    } catch {
      return null;
    }
    return {
      'x-api-token': this.profile.apiToken,
    };
  }

  async save(input: {
    readonly serverUrl: string;
    readonly apiToken: string;
    readonly label?: string;
  }): Promise<CocoConnectionProfile> {
    const serverUrl = normalizeCocoServerUrl(input.serverUrl);
    const serverOrigin = new URL(serverUrl).origin;
    const apiToken = validateCocoApiToken(input.apiToken);
    const rawLabel = typeof input.label === 'string' ? input.label.trim() : '';
    const label =
      rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;

    let encryptedToken: string | null = null;
    if (this.cipher?.isAvailable()) {
      try {
        const candidate = this.cipher.encrypt(apiToken);
        if (typeof candidate === 'string' && candidate.trim()) {
          encryptedToken = candidate.trim();
        }
      } catch {
        encryptedToken = null;
      }
    }
    const sessionOnly = encryptedToken === null;

    const next: CocoConnectionProfile = {
      serverUrl,
      serverOrigin,
      apiToken,
      label,
      updatedAt: new Date().toISOString(),
      sessionOnly,
    };

    this.profile = next;
    this.reconnectHint = null;
    try {
      if (this.storageFilePath) {
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverOrigin: next.serverOrigin,
          label: next.label,
          ...(encryptedToken ? { apiTokenEncrypted: encryptedToken } : {}),
          updatedAt: next.updatedAt,
        });
      }
      await this.allowlist.syncOrigins([serverOrigin]);
    } catch (error) {
      this.profile = null;
      await this.allowlist.clear().catch(() => undefined);
      throw error;
    }
    return next;
  }

  async clear(): Promise<void> {
    this.profile = null;
    this.reconnectHint = null;
    await this.allowlist.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }
}

export function encodeCocoProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${COCO_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) return trimmed.replace(/\/+$/u, '');

  const normalizedServerUrl = normalizeCocoServerUrl(trimmed);
  const parsed = new URL(normalizedServerUrl);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':')
    ? encodeURIComponent(parsed.host)
    : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;
  return `${normalizedProxyOrigin}${COCO_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

export function parseCocoProxyRequestUrl(
  requestUrl: URL,
  activeServerUrl?: string | null,
): ParsedCocoProxyTarget {
  if (hasControlChars(requestUrl.href)) {
    throw new CocoProxyValidationError('Proxy request URL contains control characters.');
  }
  const prefixWithSlash = `${COCO_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new CocoProxyValidationError('Invalid Coco proxy path prefix.');
  }
  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);
  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';

  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    if (!activeServerUrl) {
      throw new CocoProxyValidationError('No Coco Server is currently configured.', 403);
    }
    const normalizedBase = normalizeCocoServerUrl(activeServerUrl);
    const baseParsed = new URL(normalizedBase);
    const baseSegments = parseCanonicalPathSegments(baseParsed.pathname);
    const rawRestPathname = `/${remainder}`;
    const restSegments = parseCanonicalPathSegments(rawRestPathname);
    const canonicalPathSegments = [...baseSegments, ...restSegments];
    const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
    const targetUrl = new URL(baseParsed.origin);
    targetUrl.pathname = canonicalPathname;
    targetUrl.search = requestUrl.search;
    return {
      targetOrigin: baseParsed.origin,
      targetUrl,
      canonicalPathSegments,
      canonicalPathname,
      rawRestPathname:
        baseSegments.length > 0
          ? `${buildCanonicalPathname(baseSegments)}${rawRestPathname}`
          : rawRestPathname,
    };
  }

  if (!rawHostSegment) {
    throw new CocoProxyValidationError('Proxy host segment is missing.');
  }
  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new CocoProxyValidationError('Proxy host segment has invalid percent-encoding.');
  }
  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new CocoProxyValidationError('Proxy host segment contains forbidden characters.');
  }
  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new CocoProxyValidationError('Proxy host is not a valid origin.');
  }
  if (candidateBase.host.toLowerCase() !== decodedHost.toLowerCase() || candidateBase.pathname !== '/') {
    throw new CocoProxyValidationError('Proxy host failed canonical verification.');
  }

  const targetOrigin = validateCocoServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPathname = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPathname);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;
  if (targetUrl.origin !== targetOrigin) {
    throw new CocoProxyValidationError('Resolved target URL escaped target origin.', 403);
  }
  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname, rawRestPathname };
}

function assertNoMethodOverrideSmuggling(headers: Headers, url: URL): void {
  for (const headerName of METHOD_OVERRIDE_HEADERS) {
    if (headers.has(headerName)) {
      throw new CocoProxyValidationError(
        `HTTP method override header "${headerName}" is forbidden by Coco safety policy.`,
        403,
      );
    }
  }
  for (const key of url.searchParams.keys()) {
    if (METHOD_OVERRIDE_QUERY_KEYS.has(key.trim().toLowerCase())) {
      throw new CocoProxyValidationError(
        `HTTP method override query parameter "${key}" is forbidden by Coco safety policy.`,
        403,
      );
    }
  }
}

/**
 * Fail-closed Read-Only Enterprise Search policy for `coco-server`:
 * - Allows ONLY `GET /account/profile`, `GET /query/_search`,
 *   `GET|POST /datasource/_search`, `GET|POST /assistant/_search`, `GET|POST /mcp_server/_search`.
 * - Blocks all write/delete/index/chat/admin routes with HTTP 403.
 */
export function enforceCocoReadOnlySearchPolicy(
  method: string,
  rawOrCanonicalPathname: string,
  configuredBasePathname = '/',
): void {
  const normalizedMethod = method.toUpperCase();
  const segments = parseCanonicalPathSegments(rawOrCanonicalPathname);
  const baseSegments = parseCanonicalPathSegments(configuredBasePathname);

  const matchesBase =
    segments.length >= baseSegments.length && baseSegments.every((seg, i) => segments[i] === seg);
  if (!matchesBase) {
    throw new CocoProxyValidationError('Request path is outside the configured Coco Server base path.', 403);
  }

  const rel = segments.slice(baseSegments.length);
  const [s0, s1] = rel;

  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    const isProfile = rel.length === 2 && s0 === 'account' && s1 === 'profile';
    const isQuerySearch = rel.length === 2 && s0 === 'query' && s1 === '_search';
    const isDatasourceSearch = rel.length === 2 && s0 === 'datasource' && s1 === '_search';
    const isAssistantSearch = rel.length === 2 && s0 === 'assistant' && s1 === '_search';
    const isMcpSearch = rel.length === 2 && s0 === 'mcp_server' && s1 === '_search';

    if (isProfile || isQuerySearch || isDatasourceSearch || isAssistantSearch || isMcpSearch) {
      return;
    }
  }

  if (normalizedMethod === 'POST') {
    const isReadSearch =
      rel.length === 2 &&
      s1 === '_search' &&
      (s0 === 'datasource' || s0 === 'assistant' || s0 === 'mcp_server');
    if (isReadSearch) {
      return;
    }
  }

  throw new CocoProxyValidationError(
    `Blocked by fail-closed Coco read-only search policy: ${normalizedMethod} "${buildCanonicalPathname(rel)}" is not permitted.`,
    403,
  );
}

function stripCrossOriginQueryCredentials(
  sourceUrl: URL,
  targetUrl: URL,
  activeSecrets: readonly string[],
): void {
  const keysToDelete = new Set<string>();
  for (const [key, value] of targetUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    const isKnown = CREDENTIAL_QUERY_KEYS.has(lower);
    const leaksSecret = activeSecrets.some((secret) => secret.length > 0 && value.includes(secret));
    const echoed =
      CREDENTIAL_QUERY_KEYS.has(lower) && sourceUrl.searchParams.getAll(key).includes(value);
    if (isKnown || leaksSecret || echoed) {
      keysToDelete.add(key);
    }
  }
  for (const key of keysToDelete) targetUrl.searchParams.delete(key);
}

export async function handleCocoProxyRequest(
  request: Request,
  options: CocoProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');
  if (
    secFetchSite === 'cross-site' ||
    (requestOrigin !== null && requestOrigin !== options.rendererOrigin)
  ) {
    return Response.json({ error: 'Cross-origin access to Coco proxy is forbidden.' }, { status: 403 });
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json(
      { error: `Method ${method} is blocked by fail-closed Coco read-only search policy.` },
      { status: 403 },
    );
  }

  const requestUrl = new URL(request.url);
  try {
    assertNoMethodOverrideSmuggling(request.headers, requestUrl);
  } catch (error) {
    const status = error instanceof CocoProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden.' }, { status });
  }

  let parsedTarget: ParsedCocoProxyTarget;
  try {
    parsedTarget = parseCocoProxyRequestUrl(requestUrl, options.activeServerUrl);
  } catch (error) {
    const status = error instanceof CocoProxyValidationError ? error.statusCode : 400;
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid URL.' }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json({ error: 'Target Coco Server origin is not authorized.' }, { status: 403 });
  }

  let configuredBasePathname = '/';
  if (options.activeServerUrl !== undefined) {
    if (!options.activeServerUrl) {
      return Response.json({ error: 'No Coco Server is currently connected.' }, { status: 403 });
    }
    const parsedActive = new URL(normalizeCocoServerUrl(options.activeServerUrl));
    if (parsedActive.origin !== parsedTarget.targetOrigin) {
      return Response.json({ error: 'Target origin does not match active Coco Server.' }, { status: 403 });
    }
    configuredBasePathname = parsedActive.pathname;
  } else if (options.getActiveServerBasePath) {
    const bp = options.getActiveServerBasePath(parsedTarget.targetOrigin);
    if (bp === null) {
      return Response.json({ error: 'Target origin does not match active Coco Server.' }, { status: 403 });
    }
    configuredBasePathname = bp;
  }

  const mainProcessAuthHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!mainProcessAuthHeaders) {
    return Response.json({ error: 'No active Coco X-API-TOKEN available. Connect first.' }, { status: 401 });
  }

  try {
    enforceCocoReadOnlySearchPolicy(method, parsedTarget.rawRestPathname, configuredBasePathname);
  } catch (error) {
    const status = error instanceof CocoProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden.' }, { status });
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) forwardedHeaders.set(headerName, value);
  }
  forwardedHeaders.set('accept-encoding', 'identity');

  const activeSecrets: string[] = [];
  for (const [key, value] of Object.entries(mainProcessAuthHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      activeSecrets.push(trimmed);
    }
  }

  const bodyBytes =
    method === 'GET' || method === 'HEAD' ? undefined : new Uint8Array(await request.arrayBuffer());

  let currentUrl = new URL(parsedTarget.targetUrl.toString());
  let currentMethod = method;
  const timeoutMs = options.timeoutMs ?? 20_000;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let upstreamRes: Response;
    try {
      upstreamRes = await fetchImpl(currentUrl.toString(), {
        method: currentMethod,
        headers: forwardedHeaders,
        body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : bodyBytes,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      return Response.json(
        {
          error:
            error instanceof Error
              ? `Failed to reach Coco Server: ${error.message}`
              : 'Failed to reach Coco Server.',
        },
        { status: 502 },
      );
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }

    if (REDIRECT_STATUSES.has(upstreamRes.status)) {
      const location = upstreamRes.headers.get('location');
      if (!location || hop === MAX_REDIRECT_HOPS) {
        return Response.json({ error: 'Coco Server returned an unsupported redirect.' }, { status: 502 });
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
        validateCocoServerOrigin(nextUrl.origin);
      } catch {
        return Response.json({ error: 'Coco Server redirect target is forbidden.' }, { status: 502 });
      }
      if (nextUrl.origin !== parsedTarget.targetOrigin) {
        return Response.json({ error: 'Cross-origin redirects from Coco Server are blocked.' }, { status: 502 });
      }
      stripCrossOriginQueryCredentials(currentUrl, nextUrl, activeSecrets);
      if (upstreamRes.status === 303) currentMethod = 'GET';
      currentUrl = nextUrl;
      continue;
    }

    const outHeaders = new Headers();
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        outHeaders.set(key, value);
      }
    });
    outHeaders.set('cache-control', 'no-store');
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: outHeaders,
    });
  }

  return Response.json({ error: 'Too many redirects from Coco Server.' }, { status: 502 });
}

export async function testCocoConnection(input: {
  readonly serverUrl: string;
  readonly apiToken: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<CocoConnectionTestResult> {
  const fetchImpl = input.fetchImpl ?? globalThis.fetch;
  let serverUrl: string;
  let apiToken: string;
  try {
    serverUrl = normalizeCocoServerUrl(input.serverUrl);
    apiToken = validateCocoApiToken(input.apiToken);
  } catch (error) {
    return {
      ok: false,
      statusCode: error instanceof CocoProxyValidationError ? error.statusCode : 400,
      error: error instanceof Error ? error.message : 'Invalid Coco Server settings.',
    };
  }

  const serverOrigin = new URL(serverUrl).origin;
  const headers = {
    accept: 'application/json',
    'x-api-token': apiToken,
  };

  try {
    const profileRes = await fetchImpl(`${serverUrl}/account/profile`, {
      method: 'GET',
      headers,
      redirect: 'manual',
    });

    if (profileRes.status === 401 || profileRes.status === 403) {
      return {
        ok: false,
        statusCode: profileRes.status,
        error: `Coco Server rejected X-API-TOKEN (HTTP ${profileRes.status}).`,
      };
    }

    let accountName: string | null = null;
    let accountEmail: string | null = null;
    if (profileRes.ok) {
      const p = (await profileRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (p) {
        accountName =
          typeof p.name === 'string'
            ? p.name
            : typeof p.username === 'string'
              ? p.username
              : null;
        accountEmail = typeof p.email === 'string' ? p.email : null;
      }
    }

    const dsRes = await fetchImpl(`${serverUrl}/datasource/_search?from=0&size=20`, {
      method: 'POST',
      headers,
      redirect: 'manual',
    });

    if (!dsRes.ok && !profileRes.ok) {
      return {
        ok: false,
        statusCode: dsRes.status,
        error: `Coco Server returned HTTP ${dsRes.status} on /datasource/_search.`,
      };
    }

    let datasourceCount: number | undefined;
    if (dsRes.ok) {
      const dsData = (await dsRes.json().catch(() => null)) as {
        hits?: { hits?: unknown[]; total?: { value?: number } };
      } | null;
      datasourceCount =
        typeof dsData?.hits?.total?.value === 'number'
          ? dsData.hits.total.value
          : Array.isArray(dsData?.hits?.hits)
            ? dsData.hits.hits.length
            : 0;
    }

    return {
      ok: true,
      statusCode: profileRes.ok ? profileRes.status : dsRes.status,
      serverUrl,
      serverOrigin,
      accountName,
      accountEmail,
      datasourceCount,
    };
  } catch (error) {
    return {
      ok: false,
      statusCode: 0,
      error:
        error instanceof Error
          ? `Could not connect to Coco Server: ${error.message}`
          : 'Could not connect to Coco Server.',
    };
  }
}
