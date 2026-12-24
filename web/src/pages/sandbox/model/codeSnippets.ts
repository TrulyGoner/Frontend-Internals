import type { CodeSnippet } from '@shared/lib';

export const QUERY_CACHE_SNIPPETS: ReadonlyArray<CodeSnippet> = [
  {
    id: 'fresh-hit',
    label: { ru: 'Свежий cache hit', en: 'Fresh cache hit' },
    code: [
      'queryClient.configure({',
      '  queryKey: \'["user", 1]\',',
      '  staleTimeMs: 5000,',
      '  gcTimeMs: 10000,',
      '  latencyMs: 600,',
      '});',
      '',
      "queryClient.mount('Header');",
      'queryClient.advanceTime(2000);',
      "queryClient.mount('Profile');",
      'queryClient.advanceTime(4000);',
    ].join('\n'),
  },
  {
    id: 'dedup',
    label: { ru: 'Дедупликация', en: 'Deduplication' },
    code: [
      'queryClient.configure({',
      '  queryKey: \'["me"]\',',
      '  staleTimeMs: 4000,',
      '  latencyMs: 800,',
      '});',
      '',
      "queryClient.mount('Navbar');",
      'queryClient.advanceTime(150);',
      "queryClient.mount('Avatar');",
      'queryClient.advanceTime(150);',
      "queryClient.mount('Settings');",
    ].join('\n'),
  },
  {
    id: 'retry-invalidate',
    label: { ru: 'Инвалидация и retry', en: 'Invalidate & retry' },
    code: [
      'queryClient.configure({',
      '  queryKey: \'["orders"]\',',
      '  staleTimeMs: 1000,',
      '  retryCount: 2,',
      '  failFirstNAttempts: 1,',
      '});',
      '',
      "queryClient.fetchQuery('OrdersPage');",
      'queryClient.advanceTime(2500);',
      'queryClient.invalidateQueries();',
      'queryClient.advanceTime(1500);',
    ].join('\n'),
  },
];

export const REACT_RENDER_SNIPPETS: ReadonlyArray<CodeSnippet> = [
  {
    id: 'memo-unstable',
    label: { ru: 'memo + нестабильные props', en: 'memo + unstable props' },
    code: [
      "renderScenario('memo_unstable', {",
      '  useMemo: true,',
      '  stableProps: false,',
      '});',
    ].join('\n'),
  },
  {
    id: 'context-split',
    label: { ru: 'Разделение Context', en: 'Split Context' },
    code: [
      "react.scenario('context_split');",
      'react.setSplitContext(true);',
      'react.setBatch(3);',
    ].join('\n'),
  },
  {
    id: 'suspense',
    label: { ru: 'Suspense waterfall', en: 'Suspense waterfall' },
    code: [
      "renderScenario('suspense_water', {",
      '  parallelFetch: true,',
      '  strictMode: false,',
      '});',
    ].join('\n'),
  },
];

export const PIPELINE_SNIPPETS: Record<
  'http-cache' | 'crp' | 'async-races' | 'memory-workers',
  ReadonlyArray<CodeSnippet>
> = {
  'http-cache': [
    { id: 'max-age', label: { ru: 'max-age', en: 'max-age' }, code: "run('max_age', { enabled: true });" },
    { id: 'etag', label: { ru: 'ETag 304', en: 'ETag 304' }, code: "run('etag_304', { enabled: true });" },
    { id: 'swr', label: { ru: 'SWR (сравнить)', en: 'SWR (compare)' }, code: "run('swr', { enabled: false });" },
  ],
  crp: [
    { id: 'script', label: { ru: 'defer script', en: 'defer script' }, code: "run('blocking_script', { enabled: true });" },
    { id: 'thrash', label: { ru: 'Layout thrashing', en: 'Layout thrashing' }, code: "run('thrashing', { enabled: false });" },
    { id: 'cls', label: { ru: 'CLS aspect-ratio', en: 'CLS aspect-ratio' }, code: "run('cls', { enabled: true });" },
  ],
  'async-races': [
    { id: 'search', label: { ru: 'Гонка в поиске', en: 'Search race' }, code: "run('search_race', { enabled: false });" },
    { id: 'abort', label: { ru: 'AbortController', en: 'AbortController' }, code: "run('abort_controller', { enabled: true });" },
    { id: 'pool', label: { ru: 'Concurrency Pool', en: 'Concurrency Pool' }, code: "run('concurrency_pool', { enabled: true });" },
  ],
  'memory-workers': [
    { id: 'gc', label: { ru: 'Mark-and-Sweep', en: 'Mark-and-Sweep' }, code: "run('mark_sweep', { enabled: true });" },
    { id: 'leak', label: { ru: 'Listener leak', en: 'Listener leak' }, code: "run('listener_leak', { enabled: false });" },
    { id: 'transfer', label: { ru: 'Transferable', en: 'Transferable' }, code: "run('transferable', { enabled: true });" },
  ],
};
