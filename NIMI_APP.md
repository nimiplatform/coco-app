# Coco AI — Native Enterprise Search Companion

Connect Nimi Desktop directly to your self-hosted `infinilabs/coco-server` enterprise search instance (zero fake connectors, zero mock local documents).

## What You Can Do

- **Secure `coco-server` Authentication**: Connect to your self-hosted Coco Server URL with an `X-API-TOKEN` encrypted at rest via OS-level Electron `safeStorage` (atomic `0600` writes, never plaintext, never exposed to the renderer).
- **Live Federated Enterprise Search**: Query `/query/_search` across your real Easysearch-backed enterprise datasources, filter by live authorized datasources (`/datasource/_search`), inspect server assistants (`/assistant/_search`) and MCP servers (`/mcp_server/_search`), preview retrieved snippets, and open validated original document URLs directly in your browser.
- **Fail-Closed Read-Only Search Proxy**: The Electron main-process proxy enforces a strict read-only search allowlist (`/account/profile`, `/query/_search`, `/datasource/_search`, `/assistant/_search`, `/mcp_server/_search`) and blocks any write, delete, or admin mutation requests fail-closed (HTTP 403).
- **On-Demand Nimi AI Answer Synthesizer**: Synthesize cited briefs strictly from live retrieved `coco-server` hits using your configured Nimi model (`search_synthesizer`, `text.generate`), completely separate from `coco-server`'s own chat endpoints.

## First Steps

1. Start your self-hosted `infinilabs/coco-server` (for example `http://127.0.0.1:9000`) and copy your `X-API-TOKEN`.
2. Enter your Coco Server URL and `X-API-TOKEN`, click **Test Connection**, and click **Connect & Encrypt Token**.
3. Run live federated searches, narrow results by authorized datasource, inspect document details, or open the original source item.

## Data Handling & Limitations

- All `coco-server` HTTP requests are proxied through the Electron main process strictly to your configured server origin with SSRF protection and credential stripping.
- Signing out or revoking your Nimi session immediately clears stored tokens and resets the account-scoped renderer.
- This companion does not run a local Easysearch cluster or OS-wide global Spotlight hotkey.
- Report issues at [Nimi Issues](https://github.com/nimiplatform/nimi/issues).
