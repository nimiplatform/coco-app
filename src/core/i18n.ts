import type { ConnectorSource, Locale } from './types';

export interface CocoCopy {
  readonly appTitle: string;
  readonly appSubtitle: string;
  readonly docsCountLabel: (count: number) => string;
  readonly navSearch: string;
  readonly navSources: string;
  readonly addDocButton: string;
  readonly aiSynthesizerButton: string;
  readonly searchPlaceholder: string;
  readonly searchEngineBadge: string;
  readonly shortcutHint: string;
  readonly clearQuery: string;
  readonly allSources: string;
  readonly activeFilters: string;
  readonly clearFilters: string;
  readonly recentQueries: string;
  readonly resultsSummary: (shown: number, totalEnabled: number, elapsedMs: string) => string;
  readonly browseSummary: (shown: number) => string;
  readonly keyboardHints: string;
  readonly noResultsTitle: string;
  readonly noResultsBody: string;
  readonly resetFiltersBtn: string;
  readonly previewEmptyTitle: string;
  readonly previewEmptyBody: string;
  readonly askAiAboutDoc: string;
  readonly pinDoc: string;
  readonly unpinDoc: string;
  readonly copyBody: string;
  readonly copiedToast: string;
  readonly deleteDoc: string;
  readonly sourceLabel: string;
  readonly updatedLabel: string;
  readonly hybridScoreLabel: string;
  readonly bm25Label: string;
  readonly tfidfLabel: string;
  readonly quickAddTitle: string;
  readonly quickAddSubtitle: string;
  readonly fieldTitle: string;
  readonly fieldTitlePlaceholder: string;
  readonly fieldSource: string;
  readonly fieldTags: string;
  readonly fieldTagsPlaceholder: string;
  readonly fieldUrlOrPath: string;
  readonly fieldUrlOrPathPlaceholder: string;
  readonly fieldBody: string;
  readonly fieldBodyPlaceholder: string;
  readonly cancelBtn: string;
  readonly saveDocBtn: string;
  readonly connectorsHeading: string;
  readonly connectorsSubtitle: string;
  readonly statTotalDocs: string;
  readonly statEnabledDocs: string;
  readonly statUniqueTerms: string;
  readonly statTotalTokens: string;
  readonly statAvgLength: string;
  readonly distributionTitle: string;
  readonly distributionSubtitle: string;
  readonly connectorEnabled: string;
  readonly connectorPaused: string;
  readonly docsUnit: string;
  readonly tokensUnit: string;
  readonly uploadHeading: string;
  readonly uploadSubtitle: string;
  readonly uploadTargetLabel: string;
  readonly uploadAutoDetect: string;
  readonly uploadDropLabel: string;
  readonly uploadBrowseBtn: string;
  readonly uploadAcceptedHint: string;
  readonly portabilityHeading: string;
  readonly portabilitySubtitle: string;
  readonly exportIndexBtn: string;
  readonly importMergeBtn: string;
  readonly importReplaceBtn: string;
  readonly resetDemoBtn: string;
  readonly aiDrawerTitle: string;
  readonly aiDrawerSubtitle: string;
  readonly aiSampleChip: string;
  readonly aiInputPlaceholder: string;
  readonly aiGenerateBtn: string;
  readonly aiGeneratingBtn: string;
  readonly aiCancelBtn: string;
  readonly aiRetrievedHeading: (count: number) => string;
  readonly aiNoRetrievedDocs: string;
  readonly aiAnswerHeading: string;
  readonly aiKeyPointsHeading: string;
  readonly aiCitationsHeading: string;
  readonly aiSaveBriefBtn: string;
  readonly aiSavedBriefBtn: string;
  readonly aiNotice: string;
  readonly aiConnectionRequiredPrefix: string;
  readonly themeToDark: string;
  readonly themeToLight: string;
}

const EN_COPY: CocoCopy = {
  appTitle: 'Coco AI',
  appSubtitle: 'Local Semantic & Federated Search',
  docsCountLabel: (count) => `${count} docs`,
  navSearch: 'Spotlight Search',
  navSources: 'Connectors & Index',
  addDocButton: 'Add Doc',
  aiSynthesizerButton: 'AI Synthesizer',
  searchPlaceholder: 'Search notes, bookmarks, code snippets, docs & wiki (EN / 中文)...',
  searchEngineBadge: 'BM25 + TF-IDF',
  shortcutHint: '↑↓ navigate · Enter preview',
  clearQuery: 'Clear query',
  allSources: 'All Sources',
  activeFilters: 'Tags',
  clearFilters: 'Clear filters',
  recentQueries: 'Try',
  resultsSummary: (shown, totalEnabled, elapsedMs) =>
    `${shown} matches across ${totalEnabled} active docs · ${elapsedMs} ms`,
  browseSummary: (shown) => `Showing ${shown} indexed documents`,
  keyboardHints: '↑ / ↓ move · Enter inspect · Esc clear',
  noResultsTitle: 'No matching local documents',
  noResultsBody:
    'Try broadening your query, clearing tag/source filters, or enabling paused connectors.',
  resetFiltersBtn: 'Reset search & filters',
  previewEmptyTitle: 'Select a document to inspect',
  previewEmptyBody:
    'Choose any ranked search hit on the left or press ArrowDown to preview matching content.',
  askAiAboutDoc: 'Synthesize with AI',
  pinDoc: 'Pin',
  unpinDoc: 'Pinned',
  copyBody: 'Copy',
  copiedToast: 'Copied',
  deleteDoc: 'Delete',
  sourceLabel: 'Connector',
  updatedLabel: 'Updated',
  hybridScoreLabel: 'Match',
  bm25Label: 'BM25',
  tfidfLabel: 'TF-IDF',
  quickAddTitle: 'Quick-Add to Local Index',
  quickAddSubtitle: 'Immediately indexed into the client-side BM25 + TF-IDF search engine.',
  fieldTitle: 'Title',
  fieldTitlePlaceholder: 'e.g., Vector + BM25 Hybrid Search Notes',
  fieldSource: 'Source Connector',
  fieldTags: 'Tags (comma-separated)',
  fieldTagsPlaceholder: 'search, architecture, notes',
  fieldUrlOrPath: 'Source Path or URL (optional)',
  fieldUrlOrPathPlaceholder: 'https://... or ~/notes/topic.md',
  fieldBody: 'Content',
  fieldBodyPlaceholder: 'Paste Markdown, notes, snippet, or bilingual excerpt...',
  cancelBtn: 'Cancel',
  saveDocBtn: 'Add to Index',
  connectorsHeading: 'Connectors & Local Index',
  connectorsSubtitle:
    'Toggle federated sources, ingest local text files, inspect vocabulary statistics, or back up via .coco-index.json.',
  statTotalDocs: 'Indexed Docs',
  statEnabledDocs: 'Active Searchable',
  statUniqueTerms: 'Vocabulary Terms',
  statTotalTokens: 'Indexed Tokens',
  statAvgLength: 'Avg Doc Tokens',
  distributionTitle: 'Per-Source Index Distribution',
  distributionSubtitle: 'Document volume and indexed token share across all five connectors.',
  connectorEnabled: 'Active',
  connectorPaused: 'Paused',
  docsUnit: 'docs',
  tokensUnit: 'tokens',
  uploadHeading: 'Ingest Local Files',
  uploadSubtitle: 'Drop or select .md, .txt, .json, or .csv files to index locally in browser storage.',
  uploadTargetLabel: 'Target Connector',
  uploadAutoDetect: 'Auto-detect by file type',
  uploadDropLabel: 'Drop .md, .txt, .json, or .csv files here',
  uploadBrowseBtn: 'Browse Local Files',
  uploadAcceptedHint: 'Processed 100% locally — files never leave your browser.',
  portabilityHeading: 'Index Portability (.coco-index.json)',
  portabilitySubtitle: 'Export your complete local workspace or import a portable Coco index snapshot.',
  exportIndexBtn: 'Export .coco-index.json',
  importMergeBtn: 'Import & Merge',
  importReplaceBtn: 'Import & Replace',
  resetDemoBtn: 'Restore Demo Index',
  aiDrawerTitle: 'AI Federated Answer Synthesizer',
  aiDrawerSubtitle: 'Grounded synthesis citing top BM25 + TF-IDF retrieved local documents.',
  aiSampleChip: 'Sample: Compare hybrid BM25 retrieval & local-first privacy guidelines',
  aiInputPlaceholder:
    'Ask a cross-source question across your local notes, bookmarks, snippets, PDFs & wiki...',
  aiGenerateBtn: 'Synthesize Answer',
  aiGeneratingBtn: 'Synthesizing...',
  aiCancelBtn: 'Stop',
  aiRetrievedHeading: (count) => `Top Retrieved Context (${count} local sources)`,
  aiNoRetrievedDocs: 'No enabled documents match yet — enable a connector or add notes first.',
  aiAnswerHeading: 'Grounded Answer',
  aiKeyPointsHeading: 'Key Takeaways',
  aiCitationsHeading: 'Cited Local Sources',
  aiSaveBriefBtn: 'Save Research Brief to Index',
  aiSavedBriefBtn: 'Saved to Local Notes',
  aiNotice:
    'AI-generated synthesis grounded in your local index. Always verify [1]/[2] citations against source previews.',
  aiConnectionRequiredPrefix:
    'Nimi PC connection is required to run on-demand AI synthesis. All local search and connector tools remain 100% available offline.',
  themeToDark: 'Switch to dark theme',
  themeToLight: 'Switch to light theme',
};

const ZH_COPY: CocoCopy = {
  appTitle: 'Coco AI',
  appSubtitle: '本地联邦语义搜索中枢',
  docsCountLabel: (count) => `${count} 篇文档`,
  navSearch: '聚合搜索',
  navSources: '数据源与索引',
  addDocButton: '新建文档',
  aiSynthesizerButton: 'AI 问答合成',
  searchPlaceholder: '统一检索本地笔记、书签剪藏、代码片段、文档与团队维基（支持中英文）...',
  searchEngineBadge: 'BM25 + TF-IDF',
  shortcutHint: '↑↓ 切换 · Enter 预览',
  clearQuery: '清空查询',
  allSources: '全部数据源',
  activeFilters: '标签筛选',
  clearFilters: '重置筛选',
  recentQueries: '试试搜',
  resultsSummary: (shown, totalEnabled, elapsedMs) =>
    `在 ${totalEnabled} 篇已启用文档中找到 ${shown} 条匹配 · ${elapsedMs} ms`,
  browseSummary: (shown) => `当前展示 ${shown} 篇已索引文档`,
  keyboardHints: '↑ / ↓ 移动 · Enter 查看 · Esc 清空',
  noResultsTitle: '未找到匹配的本地文档',
  noResultsBody: '请尝试放宽关键词、清除标签/数据源过滤，或在“数据源与索引”中启用被暂停的连接器。',
  resetFiltersBtn: '清除搜索与筛选',
  previewEmptyTitle: '选择一篇文档进行预览',
  previewEmptyBody: '点击左侧任意搜索命中项，或按方向键 ↓ 即时预览高亮正文。',
  askAiAboutDoc: '基于此文档 AI 合成',
  pinDoc: '置顶',
  unpinDoc: '已置顶',
  copyBody: '复制正文',
  copiedToast: '已复制',
  deleteDoc: '删除',
  sourceLabel: '所属数据源',
  updatedLabel: '更新于',
  hybridScoreLabel: '相关度',
  bm25Label: 'BM25',
  tfidfLabel: 'TF-IDF',
  quickAddTitle: '快速录入本地搜索索引',
  quickAddSubtitle: '保存后将立即写入端侧 BM25 + TF-IDF 双语混合检索引擎。',
  fieldTitle: '文档标题',
  fieldTitlePlaceholder: '例如：BM25 混合检索架构备忘',
  fieldSource: '归属数据源连接器',
  fieldTags: '标签（英文逗号分隔）',
  fieldTagsPlaceholder: '混合检索, architecture, notes',
  fieldUrlOrPath: '来源路径或链接（可选）',
  fieldUrlOrPathPlaceholder: 'https://... 或 ~/notes/topic.md',
  fieldBody: '正文内容',
  fieldBodyPlaceholder: '输入 Markdown 笔记、代码片段或中英文摘录...',
  cancelBtn: '取消',
  saveDocBtn: '写入索引',
  connectorsHeading: '数据源连接器与本地索引',
  connectorsSubtitle: '启用或暂停联邦数据源、拖入本地文本文件建索、查看词表统计或导入导出 .coco-index.json。',
  statTotalDocs: '总索引文档',
  statEnabledDocs: '已启用可检索',
  statUniqueTerms: '独立词表词项',
  statTotalTokens: '总索引词元',
  statAvgLength: '平均文档词长',
  distributionTitle: '各数据源索引分布',
  distributionSubtitle: '五个本地连接器的文档数量与词元占比实时统计。',
  connectorEnabled: '已启用',
  connectorPaused: '已暂停',
  docsUnit: '篇',
  tokensUnit: '词元',
  uploadHeading: '本地文件直接建索',
  uploadSubtitle: '拖放或选择 .md、.txt、.json、.csv 文件，立即解析并写入浏览器本地索引。',
  uploadTargetLabel: '目标数据源',
  uploadAutoDetect: '按文件类型自动识别',
  uploadDropLabel: '将 .md / .txt / .json / .csv 文件拖放到此处',
  uploadBrowseBtn: '选择本地文件',
  uploadAcceptedHint: '100% 在本地浏览器完成解析，文件不会上传至任何服务器。',
  portabilityHeading: '索引快照迁移 (.coco-index.json)',
  portabilitySubtitle: '将完整本地索引与连接器状态导出为标准 JSON，或从备份文件合并/替换导入。',
  exportIndexBtn: '导出 .coco-index.json',
  importMergeBtn: '合并导入',
  importReplaceBtn: '替换导入',
  resetDemoBtn: '恢复示例索引',
  aiDrawerTitle: 'AI 联邦问答合成器',
  aiDrawerSubtitle: '基于 BM25 + TF-IDF 实时召回的本地文档生成带 [1]/[2] 引用标注的聚合回答。',
  aiSampleChip: '示例：对比混合检索方案与本地优先隐私规范，总结核心实践',
  aiInputPlaceholder: '针对你的本地笔记、书签、代码片段、文档与团队维基提出跨源综合问题...',
  aiGenerateBtn: '生成引用回答',
  aiGeneratingBtn: '正在合成回答...',
  aiCancelBtn: '停止生成',
  aiRetrievedHeading: (count) => `当前召回的本地上下文（${count} 篇）`,
  aiNoRetrievedDocs: '暂无已启用的可召回文档，请先启用数据源或新增文档。',
  aiAnswerHeading: '基于本地索引的聚合回答',
  aiKeyPointsHeading: '核心要点',
  aiCitationsHeading: '引用的本地文档',
  aiSaveBriefBtn: '保存研究简报至索引',
  aiSavedBriefBtn: '已保存至本地笔记',
  aiNotice: '回答由 AI 基于本地检索片段按需合成，使用前请对照 [1]/[2] 引用原文核实细节。',
  aiConnectionRequiredPrefix:
    '按需运行 AI 回答合成前需要连接 Nimi PC。本地联邦检索、文件建索与导入导出始终可离线使用。',
  themeToDark: '切换至深色主题',
  themeToLight: '切换至浅色主题',
};

export function getCopy(locale: Locale): CocoCopy {
  return locale === 'zh' ? ZH_COPY : EN_COPY;
}

export function getConnectorName(connector: ConnectorSource, locale: Locale): string {
  return locale === 'zh' ? connector.nameZh : connector.nameEn;
}

export function getConnectorDescription(
  connector: ConnectorSource,
  locale: Locale,
): string {
  return locale === 'zh' ? connector.descriptionZh : connector.descriptionEn;
}
