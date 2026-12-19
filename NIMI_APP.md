# Coco AI

Search, filter, and synthesize knowledge across your local notes, bookmarks, code snippets, PDF/doc abstracts, and team wiki in one bilingual Spotlight-style workspace—100% local-first and ready immediately with no account required.

## What you can do today

- **Run instant bilingual hybrid search**: Type English, Simplified Chinese, or mixed technical queries into the Spotlight bar to rank matching documents with a client-side BM25 and TF-IDF cosine-similarity engine. Narrow results by enabled source connectors or tags, step through hits with arrow keys and Enter, inspect highlighted matching snippets in the split-pane preview, and add new local notes or clips anytime.
- **Manage local connectors and ingest files**: Open **Connectors & Index** to toggle any of the five built-in source connectors (*Local Notes*, *Bookmarks & Web Clips*, *Code Snippets*, *PDF/Docs Index*, *Team Wiki*) on or off, upload or drop `.md`, `.txt`, `.json`, or `.csv` files directly into your search index, and inspect live vocabulary and per-source token distribution metrics.
- **Export and import portable `.coco-index.json` snapshots**: Back up your complete local index and connector preferences to a `.coco-index.json` file or merge/replace an existing snapshot from another browser or device.
- **Synthesize grounded answers on demand (`search_synthesizer`)**: Open the **AI Synthesizer** slide-over drawer to ask cross-source questions grounded in your top BM25 and TF-IDF retrieved local documents with inline `[1]` and `[2]` citations, then save the structured research brief straight back into your local index in one click.
- **Share local search with authorized Nimi apps (`io.github.nimiplatform.coco_app.search.v1`)**: When granted in Nimi Home Integrations, connected local Nimi apps can query your enabled local sources (`search.query`) and inspect source counts (`search.list_sources`).

## First steps

1. Type a query such as `BM25`, `hybrid search`, or `混合检索` in the Spotlight search bar to test bilingual ranking and highlighted snippet previews across preloaded sample documents.
2. Click source connector pills or tag chips to focus results, use the up and down arrow keys to preview matching documents, or click **Add Document** to index your own note or bookmark immediately.
3. Switch to **Connectors & Index** to toggle connectors, drop local `.md`, `.txt`, `.json`, or `.csv` files into the index, or export a `.coco-index.json` backup.
4. Click **AI Synthesizer** in the header whenever you want to synthesize a cited research brief across your top retrieved local documents and save it back to *Local Notes*.

## Configuration and sign-in

- No sign-in or Nimi PC connection is required to search, filter, preview, add documents, ingest local files, toggle connectors, or import and export `.coco-index.json` snapshots.
- Connecting to Nimi PC is requested only on demand when you run a generation inside the optional **AI Synthesizer** drawer (`search_synthesizer` text slot). Model selection is managed inside Nimi Center, and cross-app search access is managed under Nimi Home Integrations.

## Data handling

- All indexed documents, connector toggle states, recent queries, language preferences, and theme settings are stored locally in your browser's `localStorage` on your device.
- This app sends no telemetry, search queries, or documents to external publisher servers.
- When you invoke the optional **AI Synthesizer**, only your entered prompt and excerpts from the top locally retrieved documents are sent to your configured Nimi Runtime model to generate the cited answer.

## Limitations and help

- This local-first workspace indexes in-browser notes, manually added items, imported `.coco-index.json` snapshots, and uploaded `.md`, `.txt`, `.json`, and `.csv` text files. It does not crawl external cloud SaaS accounts or watch arbitrary operating-system folders outside files you explicitly drop or select.
- Binary PDF parsing is not performed directly inside the browser sandbox; index plain-text or Markdown excerpts into the *PDF/Docs Index* connector instead.
- Always verify inline `[1]` and `[2]` citations in AI-synthesized briefs against the original source documents in your preview pane before acting on them.
- Adapted under the MIT License from [infinilabs/coco-app](https://github.com/infinilabs/coco-app) by INFINI Labs & INFINI LIMITED. Report Nimi adaptation issues at [nimiplatform/coco-app](https://github.com/nimiplatform/coco-app/issues).
