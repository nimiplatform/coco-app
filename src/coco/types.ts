export interface CocoConnectionInfo {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly proxyBaseUrl: string;
  readonly label: string;
  readonly hasApiToken: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface CocoReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly reason:
    | 'legacy-plaintext-purged'
    | 'encryption-unavailable'
    | 'session-only-reconnect';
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

export interface CocoHostBridge {
  readonly getConnection: () => Promise<CocoConnectionInfo | null>;
  readonly getReconnectHint: () => Promise<CocoReconnectHint | null>;
  readonly testConnection: (input: {
    readonly serverUrl: string;
    readonly apiToken: string;
  }) => Promise<CocoConnectionTestResult>;
  readonly saveConnection: (input: {
    readonly serverUrl: string;
    readonly apiToken: string;
    readonly label?: string;
  }) => Promise<CocoConnectionInfo>;
  readonly openDocumentUrl: (url: string) => Promise<{ readonly ok: boolean }>;
  readonly disconnect: () => Promise<{ readonly ok: boolean }>;
}

export interface CocoAccountProfile {
  readonly name: string | null;
  readonly email: string | null;
}

export interface CocoDatasource {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly enabled?: boolean;
}

export interface CocoAssistant {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
}

export interface CocoSearchDocument {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly url: string | null;
  readonly category: string | null;
  readonly sourceId: string | null;
  readonly sourceName: string | null;
  readonly sourceType: string | null;
  readonly score: number;
  readonly updated: string | null;
  readonly owner: string | null;
}

export interface CocoSearchResponse {
  readonly query: string;
  readonly datasourceId: string | null;
  readonly total: number;
  readonly hits: readonly CocoSearchDocument[];
  readonly searchedAtIso: string;
}

export interface CocoWorkspaceOverview {
  readonly profile: CocoAccountProfile | null;
  readonly datasources: readonly CocoDatasource[];
  readonly assistants: readonly CocoAssistant[];
  readonly syncedAtIso: string;
}
