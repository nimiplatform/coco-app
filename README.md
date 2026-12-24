> **Independent Nimi adaptation** of [infinilabs/coco-app](https://github.com/infinilabs/coco-app)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Coco AI — Nimi v2 Local Semantic & Federated Search Hub

Local-first bilingual (`EN`/`ZH`) semantic and federated search workspace adapted from [infinilabs/coco-app](https://github.com/infinilabs/coco-app) for Nimi v2 (`managed-web` + `web`).

## Features

- **Bilingual Hybrid Search Engine (`src/core/`)**: Pure TypeScript CJK + Latin tokenizer and BM25 + TF-IDF cosine-similarity ranking across five local source connectors (*Local Notes*, *Bookmarks & Web Clips*, *Code Snippets*, *PDF/Docs Index*, *Team Wiki*).
- **Spotlight Unified Workspace**: Instant faceted filtering by connector and tag, roving keyboard navigation (`↑`/`↓`/`Enter`), highlighted split-pane document preview, and Quick-Add document modal persisted in `localStorage`.
- **Connectors & Index Manager**: Per-source enable/disable toggles, drag-and-drop `.md`/`.txt`/`.json`/`.csv` ingestion, live vocabulary & token distribution analytics, and `.coco-index.json` export/import.
- **On-Demand AI Federated Answer Synthesizer (`src/nimi/synthesizer.ts`)**: Slide-over drawer hosting `<nimi-model-pill slot-id="search_synthesizer">`, gated via `requireNimiRuntime` only when invoked, returning structured grounded answers with `[1]`/`[2]` citations and 1-click Save Research Brief to Index.
- **Cross-App Search Provider (`src/nimi/search-provider.ts`)**: Passively exposes `io.github.nimiplatform.coco_app.search.v1` (`search.query`, `search.list_sources`) via `scope.client.integration`.

## Development

```bash
pnpm install
pnpm run sync
pnpm run dev:web        # http://127.0.0.1:4526
pnpm run typecheck
pnpm test
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```

## License

Preserves the upstream [MIT License](LICENSE) — Copyright (C) INFINI Labs & INFINI LIMITED.
