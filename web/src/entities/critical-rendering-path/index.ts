import {
  createPipelineModule,
  type LessonLevel,
  type PipelinePreviewMeta,
  type PipelineStepDef,
  type PipelineTone,
} from '@shared/lib';

export type CrpScenarioId =
  | 'blocking_script'
  | 'async_defer'
  | 'blocking_css'
  | 'full_pipeline'
  | 'paint_only'
  | 'gpu_only'
  | 'thrashing'
  | 'batch_dom'
  | 'will_change'
  | 'fout_foit'
  | 'cls'
  | 'content_vis'
  | 'dom_cssom_tree'
  | 'selector_recalc'
  | 'script_module_defer'
  | 'preload_vs_prefetch'
  | 'media_attr_css'
  | 'decode_async_image'
  | 'contain_layout'
  | 'aspect_ratio_skeleton'
  | 'font_fallback_metrics'
  | 'implicit_layers'
  | 'inp_interaction'
  | 'lcp_priority'
  | 'backdrop_filter_cost';

export interface CrpInput {
  presetId?: string;
  scenario: CrpScenarioId;
  flags?: Record<string, boolean>;
}

const LANES = ['Parser', 'Layout', 'Paint', 'Composite'];

interface StepDef {
  dur: number;
  actor: string;
  edge?: number;
  edgeTone?: PipelineTone;
  lane: string;
  tone: PipelineTone;
  t: [string, string];
  e: [string, string];
  p?: { label: string; tag?: string; tone?: PipelineTone }[];
  l?: { label: string; tag?: string; tone?: PipelineTone }[];
  pt?: { label: string; tag?: string; tone?: PipelineTone }[];
  c?: { label: string; tag?: string; tone?: PipelineTone }[];
  layouts?: number;
  paints?: number;
  shifts?: number;
  diffs?: { path: string; kind: 'added' | 'removed' | 'updated'; ru: string; en: string }[];
}

interface Meta {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'pattern' | 'bug' | 'edge';
  scenario: CrpScenarioId;
  title: [string, string];
  summary: [string, string];
  flagLabel: [string, string];
  defaultEnabled?: boolean;
  mechanics: [string[], string[]];
  gotcha: [string, string];
  takeaway: [string, string];
  code: string;
  build: (opt: boolean) => StepDef[];
}

const SCENARIOS: Meta[] = [
  {
    id: 'parser-blocking-script', level: 1, order: 1, category: 'bug', scenario: 'blocking_script',
    title: ['Блокировка <script>', 'Blocking <script>'],
    summary: ['Остановка построения DOM на время загрузки и выполнения JS.', 'Stops HTML parsing while JS downloads and runs.'],
    flagLabel: ['defer / type="module"', 'defer / type="module"'],
    mechanics: [['Парсер встречает <script> в <head> и ставит DOM на паузу.', 'После загрузки и выполнения парсинг продолжается.'], ['Parser pauses on <script> inside <head>.', 'Parsing resumes only after fetch and execution.']],
    gotcha: ['Большой JS без defer задерживает первый экран (FCP).', 'Scripts without defer delay First Contentful Paint.'],
    takeaway: ['Используйте defer или type="module" для скриптов.', 'Add defer or type="module" on script tags.'],
    code: '<script src="/app.js" defer></script>',
    build: (opt) => opt
      ? [{ dur: 12, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Parser', tone: 'ok', t: ['DOM + параллельный fetch (defer)', 'DOM + parallel fetch (defer)'], e: ['Парсер дочитывает HTML без паузы; app.js стартует после DOMContentLoaded (FCP 12 ms).', 'Parser finishes HTML without stalling; app.js executes after DOM parsing (FCP 12 ms).'], p: [{ label: 'HTML parsed', tag: 'parallel', tone: 'ok' }], c: [{ label: 'FCP', tag: '12ms', tone: 'ok' }], paints: 1, diffs: [{ path: 'parser', kind: 'updated', ru: 'HTML без паузы', en: 'HTML unblocked' }, { path: 'fcp', kind: 'added', ru: 'FCP: 12 ms (-33 ms)', en: 'FCP: 12 ms (-33 ms)' }] }]
      : [{ dur: 45, actor: 'Parser', edge: 0, edgeTone: 'error', lane: 'Parser', tone: 'error', t: ['Парсер заблокирован (45 ms)', 'Parser stalled (45 ms)'], e: ['HTML ждёт скачивания и выполнения app.js; первый экран отложен до 45 ms.', 'HTML stalls waiting for app.js download and run; FCP delayed to 45 ms.'], p: [{ label: '<script>', tag: 'blocked', tone: 'error' }], diffs: [{ path: 'parser', kind: 'added', ru: 'блок парсера (+33 ms)', en: 'parser blocked (+33 ms)' }] }],
  },
  {
    id: 'async-vs-defer', level: 1, order: 2, category: 'basics', scenario: 'async_defer',
    title: ['async vs defer', 'async vs defer'],
    summary: ['Оба грузят скрипт параллельно, но различаются моментом запуска.', 'Both download in parallel; execution timing differs.'],
    flagLabel: ['defer (вместо async)', 'defer (vs async)'],
    mechanics: [['async выполняется после загрузки и может прервать парсер.', 'defer ждёт завершения HTML и сохраняет порядок скриптов.'], ['async executes once downloaded and can interrupt parsing.', 'defer waits for HTML parsing and preserves order.']],
    gotcha: ['async нарушает порядок зависимых библиотек.', 'async can execute dependent scripts out of order.'],
    takeaway: ['defer для кода приложения, async для независимой аналитики.', 'Use defer for app bundles and async for independent analytics.'],
    code: '<script async src="/metrics.js"></script>\n<script defer src="/app.js"></script>',
    build: (opt) => opt
      ? [{ dur: 16, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Parser', tone: 'ok', t: ['defer: порядок сохранён', 'defer: order preserved'], e: ['HTML завершился без прерываний; скрипты запустились по порядку за 16 ms.', 'HTML finished uninterrupted; scripts executed in order at 16 ms.'], p: [{ label: 'defer app.js', tag: 'ordered', tone: 'ok' }], paints: 1, diffs: [{ path: 'order', kind: 'updated', ru: 'порядок сохранён (defer)', en: 'order preserved (defer)' }] }]
      : [{ dur: 22, actor: 'Parser', edge: 0, edgeTone: 'warn', lane: 'Parser', tone: 'warn', t: ['async: пауза парсера', 'async: mid-parse run'], e: ['Скрипт прервал парсер в момент окончания загрузки (22 ms).', 'Script interrupted HTML parsing as soon as download completed (22 ms).'], p: [{ label: 'async js', tag: 'interrupt', tone: 'warn' }], diffs: [{ path: 'parser', kind: 'added', ru: 'прерывание парсера', en: 'parser interrupted' }] }],
  },
  {
    id: 'module-script-defer', level: 1, order: 3, category: 'basics', scenario: 'script_module_defer',
    title: ['type="module" по умолчанию defer', 'type="module" defers by default'],
    summary: ['ES-модули грузятся параллельно с HTML и не блокируют парсер DOM.', 'ES modules download in parallel and defer execution automatically.'],
    flagLabel: ['type="module"', 'type="module"'],
    mechanics: [['Браузер распознаёт module-скрипт и продолжает парсинг HTML.', 'Выполнение запускается после DOMContentLoaded в исходном порядке.'], ['Browser keeps parsing HTML while fetching module scripts.', 'Modules run in document order after parsing completes.']],
    gotcha: ['Большое дерево мелких ESM-импортов создаёт сетевой водопад без бандлера.', 'Unbundled ESM graphs cause deep request waterfalls.'],
    takeaway: ['Используйте type="module" для современного JS и бандлите граф модулей для продакшна.', 'Ship type="module" scripts and bundle graphs for production.'],
    code: '<script type="module" src="/assets/main.js"></script>',
    build: (opt) => opt
      ? [{ dur: 10, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Parser', tone: 'ok', t: ['Module defer: DOM свободен', 'Module defer: DOM unblocked'], e: ['HTML построился за 10 ms параллельно загрузке main.js.', 'HTML finished in 10 ms alongside main.js download.'], p: [{ label: 'type="module"', tag: 'deferred', tone: 'ok' }], paints: 1, diffs: [{ path: 'parser', kind: 'updated', ru: 'парсер не остановлен', en: 'parser never blocked' }] }]
      : [{ dur: 36, actor: 'Parser', edge: 0, edgeTone: 'error', lane: 'Parser', tone: 'error', t: ['Классический script (36 ms)', 'Classic script (36 ms)'], e: ['Парсер ждал скачивания и выполнения синхронного скрипта.', 'Parser halted until the classic script downloaded and ran.'], p: [{ label: 'classic js', tag: 'blocked', tone: 'error' }], diffs: [{ path: 'parser', kind: 'added', ru: 'пауза парсера 36 ms', en: '36 ms parser pause' }] }],
  },
  {
    id: 'preload-vs-prefetch', level: 1, order: 4, category: 'pattern', scenario: 'preload_vs_prefetch',
    title: ['preload vs prefetch', 'preload vs prefetch'],
    summary: ['preload качает критичный ресурс текущей страницы, prefetch готовит следующий маршрут в простое.', 'preload grabs current-page critical assets; prefetch warms next-route files during idle time.'],
    flagLabel: ['Правильный hint (prefetch)', 'Right hint (prefetch)'],
    mechanics: [['preload получает высокий приоритет и делит канал с CSS/LCP.', 'prefetch стартует только после загрузки текущей страницы.'], ['preload competes at high priority for current view.', 'prefetch runs at lowest priority after load.']],
    gotcha: ['Если пометить будущие маршруты как preload, они замедлят текущий LCP.', 'Preloading next-route chunks steals bandwidth from the current LCP.'],
    takeaway: ['Используйте preload для текущего экрана и prefetch для вероятного следующего перехода.', 'Reserve preload for current view; prefetch likely next navigations.'],
    code: '<link rel="prefetch" href="/settings-chunk.js" />',
    build: (opt) => opt
      ? [{ dur: 14, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Composite', tone: 'ok', t: ['LCP не пострадал (14 ms)', 'LCP protected (14 ms)'], e: ['prefetch дождался простоя канала, текущий экран отрисовался быстро.', 'prefetch waited for idle bandwidth; current view painted fast.'], c: [{ label: 'LCP first', tag: '14ms', tone: 'ok' }], paints: 1, diffs: [{ path: 'net', kind: 'updated', ru: 'приоритет сохранён', en: 'priority preserved' }] }]
      : [{ dur: 38, actor: 'Parser', edge: 0, edgeTone: 'warn', lane: 'Parser', tone: 'warn', t: ['Конкуренция preload (38 ms)', 'preload contention (38 ms)'], e: ['Ненужный preload забрал полосу у критических стилей (+24 ms к LCP).', 'Excess preload stole bandwidth from critical CSS (+24 ms LCP).'], p: [{ label: 'wasted preload', tag: '38ms', tone: 'error' }], paints: 1, diffs: [{ path: 'net', kind: 'added', ru: 'задержка LCP на 24 ms', en: '+24 ms LCP contention' }] }],
  },
  {
    id: 'render-blocking-css', level: 1, order: 5, category: 'edge', scenario: 'blocking_css', defaultEnabled: false,
    title: ['Render-blocking CSS', 'Render-blocking CSS'],
    summary: ['Браузер ждёт CSSOM перед первым кадром (FCP).', 'Browser waits for CSSOM before painting the first frame.'],
    flagLabel: ['Critical CSS inline', 'Critical CSS inline'],
    mechanics: [['DOM готов, но paint ждёт styles.css.', 'Без CSSOM экран мог бы мигнуть без стилей (FOUC).'], ['DOM completes while Paint awaits CSSOM.', 'Prevents flashing unstyled HTML (FOUC).']],
    gotcha: ['Неиспользуемые CSS-бандлы тормозят FCP на мобильных сетях.', 'Bloated stylesheets stall FCP on slow links.'],
    takeaway: ['Инлайните критичный CSS и режьте неиспользуемые стили.', 'Inline critical CSS and drop unused rules.'],
    code: '<link rel="stylesheet" href="/print.css" media="print" />',
    build: (opt) => opt
      ? [
          { dur: 6, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Parser', tone: 'ok', t: ['Inline critical CSS', 'Inline critical CSS'], e: ['Стили первого экрана уже в HTML; print.css не блокирует рендер.', 'Above-the-fold CSS lives in HTML; print.css does not block render.'], p: [{ label: 'DOM + CSSOM', tag: 'inline', tone: 'ok' }], diffs: [{ path: 'cssom', kind: 'updated', ru: 'critical CSS inline', en: 'critical CSS inline' }] },
          { dur: 4, actor: 'Paint', edge: 2, edgeTone: 'ok', lane: 'Paint', tone: 'ok', t: ['FCP за 10 ms', 'FCP in 10 ms'], e: ['Первый кадр отрисован на 24 ms раньше, чем с внешним styles.css.', 'First frame painted 24 ms earlier than external styles.css.'], pt: [{ label: 'FCP', tag: '10ms', tone: 'ok' }], c: [{ label: 'frame #1', tag: 'ok', tone: 'ok' }], paints: 1, diffs: [{ path: 'fcp', kind: 'added', ru: 'FCP: 10 ms (-24 ms)', en: 'FCP: 10 ms (-24 ms)' }] },
        ]
      : [
          { dur: 28, actor: 'Parser', edge: 0, edgeTone: 'warn', lane: 'Layout', tone: 'warn', t: ['Ожидание CSSOM (28 ms)', 'Waiting for CSSOM (28 ms)'], e: ['Paint отложен до загрузки внешнего styles.css (28 ms).', 'Paint blocked until external styles.css arrives (28 ms).'], p: [{ label: 'DOM ready', tag: 'ok', tone: 'ok' }], l: [{ label: 'CSSOM', tag: 'blocking', tone: 'warn' }], diffs: [{ path: 'cssom', kind: 'added', ru: 'блок CSSOM (+28 ms)', en: 'CSSOM block (+28 ms)' }] },
          { dur: 6, actor: 'Paint', edge: 2, edgeTone: 'ok', lane: 'Paint', tone: 'ok', t: ['Render Tree -> FCP (34 ms)', 'Render Tree -> FCP (34 ms)'], e: ['Первый кадр отрисован без FOUC, но с задержкой 34 ms.', 'First frame paints without FOUC after 34 ms delay.'], pt: [{ label: 'FCP', tag: '34ms', tone: 'warn' }], c: [{ label: 'frame #1', tag: '34ms', tone: 'warn' }], paints: 1, diffs: [{ path: 'fcp', kind: 'added', ru: 'FCP: 34 ms', en: 'FCP: 34 ms' }] },
        ],
  },
  {
    id: 'media-query-nonblocking-css', level: 2, order: 6, category: 'pattern', scenario: 'media_attr_css',
    title: ['Неблокирующий CSS (media)', 'Non-blocking CSS (media)'],
    summary: ['Атрибут media="print" или "(min-width: 1024px)" снимает блокировку FCP на мобильных.', 'Non-matching media attributes stop stylesheets from blocking initial paint.'],
    flagLabel: ['media="print" / desktop', 'media="print" / desktop'],
    mechanics: [['Браузер всё равно скачает файл в фоне.', 'Рендер текущего экрана не ждёт неподходящий media query.'], ['Browser still downloads the stylesheet in background.', 'Initial paint proceeds without waiting for unmatched media.']],
    gotcha: ['Нельзя прятать стили первого экрана за media, иначе появится FOUC.', 'Never defer above-the-fold rules behind non-matching media queries.'],
    takeaway: ['Выделяйте print и крупные desktop-правила через атрибут media.', 'Split print and desktop-only sheets with media attributes.'],
    code: '<link rel="stylesheet" href="/desktop.css" media="(min-width: 1024px)" />',
    build: (opt) => opt
      ? [{ dur: 8, actor: 'Paint', edge: 2, edgeTone: 'ok', lane: 'Paint', tone: 'ok', t: ['Мобильный FCP за 8 ms', 'Mobile FCP in 8 ms'], e: ['desktop.css не задержал первый кадр на телефоне.', 'desktop.css stayed off the mobile critical path.'], pt: [{ label: 'FCP', tag: '8ms', tone: 'ok' }], paints: 1, diffs: [{ path: 'cssom', kind: 'removed', ru: 'ненужный CSS не блокирует', en: 'unused CSS unblocked' }] }]
      : [{ dur: 30, actor: 'Layout', edge: 0, edgeTone: 'warn', lane: 'Layout', tone: 'warn', t: ['Блокировка CSSOM (30 ms)', 'CSSOM block (30 ms)'], e: ['Телефон скачивал ненужные desktop-стили до первого кадра.', 'Mobile waited for desktop rules before painting.'], l: [{ label: 'all css', tag: 'blocking', tone: 'warn' }], paints: 1, diffs: [{ path: 'cssom', kind: 'added', ru: 'ожидание лишнего CSS', en: 'waited for unused CSS' }] }],
  },
  {
    id: 'dom-cssom-render-tree', level: 2, order: 7, category: 'basics', scenario: 'dom_cssom_tree',
    title: ['Render Tree: display vs visibility', 'Render Tree: display vs visibility'],
    summary: ['display: none удаляет узел из Render Tree, visibility: hidden оставляет коробку в Layout.', 'display: none excludes nodes from Render Tree; visibility: hidden keeps their layout box.'],
    flagLabel: ['display: none (убрать из дерева)', 'display: none (omit node)'],
    mechanics: [['Браузер объединяет DOM и CSSOM в Render Tree.', 'Узлы с display: none не участвуют в Layout и Paint.'], ['DOM and CSSOM merge into the Render Tree.', 'display: none skips Layout and Paint entirely.']],
    gotcha: ['Переключение display: none на больших списках вызывает reflow соседей.', 'Toggling display: none reflows surrounding siblings.'],
    takeaway: ['Используйте display: none для выключенных веток и visibility/opacity для стабильного места.', 'Use display: none to drop boxes; visibility/opacity to preserve space.'],
    code: '.hidden { display: none; }\n.invisible { visibility: hidden; }',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Layout', edge: 1, edgeTone: 'ok', lane: 'Layout', tone: 'ok', t: ['display: none пропущен в Layout', 'display: none omitted from Layout'], e: ['Узел не попал в Render Tree: геометрия посчитана за 4 ms.', 'Node omitted from Render Tree: layout completed in 4 ms.'], l: [{ label: '10 active nodes', tag: 'fast', tone: 'ok' }], layouts: 1, paints: 1, diffs: [{ path: 'tree', kind: 'removed', ru: 'скрытый узел вне Render Tree', en: 'hidden node skipped' }] }]
      : [{ dur: 11, actor: 'Layout', edge: 1, edgeTone: 'warn', lane: 'Layout', tone: 'warn', t: ['visibility: hidden занял место', 'visibility: hidden kept box'], e: ['Скрытый блок прошёл Layout и удерживает пустую высоту (11 ms).', 'Invisible box still went through Layout and reserves space (11 ms).'], l: [{ label: 'all 50 nodes', tag: 'boxed', tone: 'warn' }], layouts: 1, paints: 1, diffs: [{ path: 'tree', kind: 'added', ru: 'лишний расчёт скрытой коробки', en: 'extra hidden box layout' }] }],
  },
  {
    id: 'css-selector-recalc', level: 2, order: 8, category: 'bug', scenario: 'selector_recalc',
    title: ['Recalculate Style (селекторы)', 'Recalculate Style (selectors)'],
    summary: ['Глубокие каскадные селекторы увеличивают стоимость сопоставления CSSOM.', 'Deep descendant selectors increase style matching cost.'],
    flagLabel: ['Плоские классы (BEM)', 'Flat classes (BEM)'],
    mechanics: [['Браузер читает CSS-селекторы справа налево.', 'Селектор вида .list * span проверяет множество предков.'], ['CSS selectors match right-to-left.', 'Broad rules like .list * span scan many ancestors.']],
    gotcha: ['Худший случай: смена класса на body при тысячах сложных потомков.', 'Toggling a root class with deep selectors spikes Recalc Style.'],
    takeaway: ['Держите селекторы плоскими и привязывайте стили к классам компонентов.', 'Prefer flat component classes over deep descendant chains.'],
    code: '/* Быстро */\n.card-title { font-weight: 600; }',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Parser', edge: 0, edgeTone: 'ok', lane: 'Parser', tone: 'ok', t: ['Плоские классы (3 ms)', 'Flat classes (3 ms)'], e: ['Прямой lookup по классу завершил Recalc Style за 3 ms.', 'Direct class matching finished Recalc Style in 3 ms.'], p: [{ label: '.card-title', tag: '3ms', tone: 'ok' }], layouts: 1, diffs: [{ path: 'style', kind: 'updated', ru: 'Recalc Style 3 ms', en: 'Recalc Style 3 ms' }] }]
      : [{ dur: 18, actor: 'Parser', edge: 0, edgeTone: 'error', lane: 'Parser', tone: 'error', t: ['Глубокий каскад (18 ms)', 'Deep cascade (18 ms)'], e: ['Универсальный селектор перебрал предков и съел весь бюджет кадра.', 'Universal rule scanned ancestor chains and blew frame budget.'], p: [{ label: '.page * div > span', tag: '18ms', tone: 'error' }], layouts: 1, diffs: [{ path: 'style', kind: 'added', ru: 'медленный Recalc Style (18 ms)', en: 'slow Recalc Style (18 ms)' }] }],
  },
  {
    id: 'css-contain-layout', level: 2, order: 9, category: 'pattern', scenario: 'contain_layout',
    title: ['contain: layout paint', 'contain: layout paint'],
    summary: ['Изолирует пересчёт геометрии внутри виджета от остальной страницы.', 'Isolates widget reflow and repaint from the rest of the page.'],
    flagLabel: ['contain: layout paint', 'contain: layout paint'],
    mechanics: [['Браузер считает поддерево независимым контейнером.', 'Изменение текста внутри не запускает Layout соседей.'], ['Browser treats the box as an independent layout root.', 'Inner updates skip reflowing outer siblings.']],
    gotcha: ['contain: paint обрезает дочерние popups и тени, выходящие за границы блока.', 'contain: paint clips overflowing tooltips and shadows.'],
    takeaway: ['Включайте contain на независимых карточках, ячейках таблиц и графиках.', 'Scope contain onto self-contained cards and chart widgets.'],
    code: '.widget { contain: layout paint; }',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Layout', lane: 'Layout', tone: 'ok', t: ['Локальный reflow (4 ms)', 'Scoped reflow (4 ms)'], e: ['Пересчитан только изменённый виджет, соседи не затронуты.', 'Only the changed widget reflowed; siblings stayed untouched.'], l: [{ label: '1 widget', tag: 'contained', tone: 'ok' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'updated', ru: 'reflow изолирован (4 ms)', en: 'reflow isolated (4 ms)' }] }]
      : [{ dur: 21, actor: 'Layout', lane: 'Layout', tone: 'warn', t: ['Глобальный reflow (21 ms)', 'Page-wide reflow (21 ms)'], e: ['Правка внутри карточки заставила пересчитать всю сетку.', 'Inner mutation triggered full page grid reflow.'], l: [{ label: 'whole page', tag: '21ms', tone: 'warn' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'лишний reflow всей страницы', en: 'page-wide reflow' }] }],
  },
  {
    id: 'layout-paint-composite', level: 3, order: 10, category: 'bug', scenario: 'full_pipeline',
    title: ['Layout -> Paint -> Composite', 'Layout -> Paint -> Composite'],
    summary: ['Изменение width/top пересчитывает геометрию всего поддерева.', 'Animating width/top triggers full geometry reflow.'],
    flagLabel: ['transform (вместо width)', 'transform (vs width)'],
    mechanics: [['Layout пересчитывает размеры и позиции соседей.', 'Paint перерисовывает пиксели.', 'Composite склеивает слои.'], ['Layout recomputes geometry.', 'Paint redraws pixels.', 'Composite merges layers.']],
    gotcha: ['Анимация top/left в 60 FPS сильно нагружает CPU.', 'Animating top/left saturates main thread CPU.'],
    takeaway: ['Для движения используйте transform вместо top/left.', 'Animate transform instead of top/left.'],
    code: '/* Дорого: запускает Layout */\n.box { left: 100px; width: 220px; }',
    build: (opt) => opt
      ? [
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['transform: только GPU (2 ms)', 'transform: GPU only (2 ms)'], e: ['Layout и Paint пропущены: кадр уложился в 2 ms из 16 ms.', 'Layout and Paint skipped: frame finished in 2 ms out of 16 ms.'], l: [{ label: 'Layout', tag: 'skip', tone: 'ok' }], pt: [{ label: 'Paint', tag: 'skip', tone: 'ok' }], c: [{ label: 'transform GPU', tag: '2ms', tone: 'ok' }], diffs: [{ path: 'layout', kind: 'removed', ru: 'Layout + Paint пропущены', en: 'Layout + Paint skipped' }, { path: 'frame', kind: 'updated', ru: 'кадр: 2 ms (60 FPS)', en: 'frame: 2 ms (60 FPS)' }] },
        ]
      : [
          { dur: 12, actor: 'Layout', edge: 1, edgeTone: 'error', lane: 'Layout', tone: 'error', t: ['Layout (reflow, 12 ms)', 'Layout (reflow, 12 ms)'], e: ['Изменение width вызвало пересчёт геометрии соседей.', 'width change forced full subtree reflow.'], l: [{ label: 'width: 220px', tag: 'reflow', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'reflow (12 ms)', en: 'reflow (12 ms)' }] },
          { dur: 6, actor: 'Paint', edge: 2, edgeTone: 'warn', lane: 'Paint', tone: 'warn', t: ['Paint (repaint, 6 ms)', 'Paint (repaint, 6 ms)'], e: ['Браузер перерисовывает пиксели изменённой области.', 'Browser repaints affected layer pixels.'], pt: [{ label: 'rasterize', tag: 'paint', tone: 'warn' }], paints: 1, diffs: [{ path: 'paint', kind: 'added', ru: 'repaint (6 ms)', en: 'repaint (6 ms)' }] },
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'warn', t: ['Composite (итого 20 ms)', 'Composite (20 ms total)'], e: ['Кадр превысил бюджет 16 ms и уронил FPS.', 'Frame exceeded the 16 ms budget and dropped FPS.'], c: [{ label: 'commit GPU', tag: '20ms', tone: 'warn' }], diffs: [{ path: 'frame', kind: 'updated', ru: 'кадр 20 ms (> 16 ms)', en: 'frame 20 ms (> 16 ms)' }] },
        ],
  },
  {
    id: 'paint-composite-only', level: 3, order: 11, category: 'basics', scenario: 'paint_only',
    title: ['Paint -> Composite', 'Paint -> Composite'],
    summary: ['Смена color или background пропускает дорогой этап Layout.', 'color and background updates skip Layout completely.'],
    flagLabel: ['opacity (без Paint)', 'opacity (skip Paint)'],
    mechanics: [['Геометрия узлов осталась прежней.', 'Браузер переходит к Paint и Composite.'], ['Element geometry stays unchanged.', 'Browser skips straight to Paint and Composite.']],
    gotcha: ['box-shadow на больших карточках всё равно дорог при растеризации.', 'Large blurred box-shadows remain costly to rasterize.'],
    takeaway: ['Изменения цвета заметно дешевле изменений размеров.', 'Visual color changes cost far less than sizing changes.'],
    code: '.btn:hover { background-color: #3b82f6; color: #fff; }',
    build: (opt) => opt
      ? [
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['opacity на GPU (2 ms)', 'opacity on GPU (2 ms)'], e: ['Анимация opacity пропустила и Layout, и Paint.', 'opacity animation skipped both Layout and Paint.'], l: [{ label: 'Layout', tag: 'skip', tone: 'ok' }], pt: [{ label: 'Paint', tag: 'skip', tone: 'ok' }], c: [{ label: 'opacity', tag: '2ms', tone: 'ok' }], diffs: [{ path: 'paint', kind: 'removed', ru: 'Paint пропущен (GPU)', en: 'Paint skipped (GPU)' }] },
        ]
      : [
          { dur: 4, actor: 'Paint', edge: 2, edgeTone: 'info', lane: 'Paint', tone: 'info', t: ['Paint (без Layout)', 'Paint (skip Layout)'], e: ['Геометрия не менялась: Layout пропущен, перерисован фон.', 'Geometry stayed fixed: Layout skipped, background repainted.'], l: [{ label: 'Layout', tag: 'skipped', tone: 'ok' }], pt: [{ label: 'bg color', tag: 'paint', tone: 'info' }], paints: 1, diffs: [{ path: 'layout', kind: 'removed', ru: 'Layout пропущен', en: 'Layout skipped' }, { path: 'paint', kind: 'added', ru: 'Paint: background (4 ms)', en: 'Paint: background (4 ms)' }] },
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['Composite (6 ms)', 'Composite (6 ms)'], e: ['Кадр укладывается в бюджет 16 ms.', 'Frame fits inside the 16 ms budget.'], c: [{ label: 'frame ok', tag: '6ms', tone: 'ok' }], diffs: [{ path: 'frame', kind: 'updated', ru: 'кадр: 6 ms', en: 'frame: 6 ms' }] },
        ],
  },
  {
    id: 'layout-thrashing', level: 3, order: 12, category: 'bug', scenario: 'thrashing',
    title: ['Layout Thrashing', 'Layout Thrashing'],
    summary: ['Чтение offsetHeight после style.height в цикле вызывает синхронный reflow.', 'Reading offsetHeight after style.height forces synchronous layout per iteration.'],
    flagLabel: ['Батчинг чтений и записей', 'Batch reads and writes'],
    mechanics: [['Запись style.height делает layout «грязным».', 'Чтение offsetHeight заставляет браузер пересчитать геометрию прямо внутри JS.'], ['Writing style invalidates layout.', 'Reading offsetHeight forces synchronous reflow inside the loop.']],
    gotcha: ['В цикле из 100 узлов браузер выполнит 100 полных reflow.', '100 loop iterations cause 100 synchronous reflows.'],
    takeaway: ['Разделяйте все DOM-чтения и DOM-записи по фазам.', 'Separate all DOM reads from DOM writes.'],
    code: '// Баг: read-after-write в цикле\nfor (const el of els) {\n  el.style.height = el.offsetHeight + 10 + "px";\n}',
    build: (opt) => opt
      ? [{ dur: 6, actor: 'Layout', edge: 1, edgeTone: 'ok', lane: 'Layout', tone: 'ok', t: ['Батчинг: 1 Layout (6 ms)', 'Batched: 1 Layout (6 ms)'], e: ['Все чтения выполнены до записей: 1 reflow вместо 3 (экономия 36 ms).', 'All reads finished before writes: 1 reflow instead of 3 (saved 36 ms).'], l: [{ label: '1 reflow', tag: 'batched', tone: 'ok' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'updated', ru: '1 reflow (вместо 3)', en: '1 reflow (vs 3)' }] }]
      : [
          { dur: 14, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Forced Layout #1', 'Forced Layout #1'], e: ['Чтение после записи сбросило кэш геометрии.', 'Read after write flushed layout cache.'], l: [{ label: 'reflow #1', tag: 'forced', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'forced reflow #1', en: 'forced reflow #1' }] },
          { dur: 14, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Forced Layout #2', 'Forced Layout #2'], e: ['Повторный принудительный reflow на следующей итерации.', 'Another forced reflow on next loop step.'], l: [{ label: 'reflow #2', tag: 'forced', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'forced reflow #2', en: 'forced reflow #2' }] },
          { dur: 14, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Forced Layout #3 (42 ms)', 'Forced Layout #3 (42 ms)'], e: ['Главный поток заблокирован на 42 ms.', 'Main thread stalled for 42 ms.'], l: [{ label: 'reflow #3', tag: 'jank', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'jank 42 ms (3 reflow)', en: 'jank 42 ms (3 reflows)' }] },
        ],
  },
  {
    id: 'dom-read-write-batch', level: 3, order: 13, category: 'pattern', scenario: 'batch_dom',
    title: ['Батчинг DOM чтений/записей', 'DOM read/write batching'],
    summary: ['Сначала читаем все высоты, потом применяем все записи за один reflow.', 'Read every measurement first, then apply all style writes in one reflow.'],
    flagLabel: ['Разделить read и write', 'Split read and write'],
    mechanics: [['Фаза 1: heights = els.map(e => e.offsetHeight).', 'Фаза 2: цикл записей без принудительного reflow.'], ['Pass 1 measures all heights.', 'Pass 2 mutates styles once.']],
    gotcha: ['getBoundingClientRect() и scrollTop тоже триггерят forced layout.', 'getBoundingClientRect() and scrollTop also flush layout.'],
    takeaway: ['Используйте шаблон FastDOM или RequestAnimationFrame для пачки записей.', 'Batch reads before writes or schedule writes inside rAF.'],
    code: 'const heights = els.map((e) => e.offsetHeight);\nels.forEach((e, i) => (e.style.height = heights[i] + 10 + "px"));',
    build: (opt) => opt
      ? [
          { dur: 3, actor: 'Parser', lane: 'Parser', tone: 'info', t: ['Фаза чтений (3 ms)', 'Read phase (3 ms)'], e: ['Собраны все offsetHeight из кэшированного layout без сброса.', 'Collected all measurements from cached layout without flush.'], p: [{ label: 'read N nodes', tag: 'ok', tone: 'info' }], diffs: [{ path: 'read', kind: 'added', ru: 'все чтения сгруппированы', en: 'all reads grouped' }] },
          { dur: 5, actor: 'Layout', lane: 'Layout', tone: 'ok', t: ['1 общий Layout (8 ms)', '1 shared Layout (8 ms)'], e: ['Все записи применены одним пересчётом.', 'All style writes resolved in a single reflow.'], l: [{ label: '1 reflow', tag: 'ok', tone: 'ok' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'updated', ru: '1 reflow (8 ms)', en: '1 reflow (8 ms)' }] },
        ]
      : [
          { dur: 12, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Forced reflow #1', 'Forced reflow #1'], e: ['Чтение offsetHeight после записи сбросило геометрию (12 ms).', 'Reading offsetHeight after write forced layout flush (12 ms).'], l: [{ label: 'read+write #1', tag: 'forced', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'forced reflow #1', en: 'forced reflow #1' }] },
          { dur: 12, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Forced reflow #2 (24 ms)', 'Forced reflow #2 (24 ms)'], e: ['Вторая итерация повторила пересчёт (24 ms вместо 8 ms).', 'Second iteration repeated layout (24 ms vs 8 ms).'], l: [{ label: 'read+write #2', tag: 'forced', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'forced reflow #2 (24 ms)', en: 'forced reflow #2 (24 ms)' }] },
        ],
  },
  {
    id: 'content-visibility-auto', level: 3, order: 14, category: 'pattern', scenario: 'content_vis',
    title: ['content-visibility: auto', 'content-visibility: auto'],
    summary: ['Пропуск Layout и Paint для элементов за пределами viewport.', 'Skips Layout and Paint for offscreen DOM sections.'],
    flagLabel: ['content-visibility: auto', 'content-visibility: auto'],
    mechanics: [['Браузер считает только видимый экран.', 'Нижние секции рендерятся лениво при прокрутке.'], ['Only viewport content is laid out and painted.', 'Below-the-fold sections render on scroll.']],
    gotcha: ['Без contain-intrinsic-size полоса прокрутки будет прыгать по высоте.', 'Without contain-intrinsic-size scrollbar height jumps.'],
    takeaway: ['Применяйте content-visibility: auto + contain-intrinsic-size на длинных лентах.', 'Pair content-visibility: auto with contain-intrinsic-size on long feeds.'],
    code: '.feed-item {\n  content-visibility: auto;\n  contain-intrinsic-size: 0 320px;\n}',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Layout', lane: 'Layout', tone: 'ok', t: ['Offscreen пропущен (5 ms)', 'Offscreen skipped (5 ms)'], e: ['Layout и Paint посчитаны только для видимых карточек.', 'Layout and Paint ran only for visible cards.'], l: [{ label: 'offscreen', tag: 'skipped', tone: 'ok' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'removed', ru: 'offscreen пропущен (-27 ms)', en: 'offscreen skipped (-27 ms)' }] }]
      : [{ dur: 32, actor: 'Layout', lane: 'Layout', tone: 'warn', t: ['Рендерится весь DOM (32 ms)', 'Full DOM layout (32 ms)'], e: ['Даже невидимые секции проходят полный Layout и Paint.', 'Offscreen sections still pay full Layout/Paint cost.'], l: [{ label: 'all 500 items', tag: '32ms', tone: 'warn' }], layouts: 1, paints: 1, diffs: [{ path: 'layout', kind: 'added', ru: '500 узлов (32 ms)', en: '500 nodes (32 ms)' }] }],
  },
  {
    id: 'inp-event-handler-cost', level: 3, order: 15, category: 'bug', scenario: 'inp_interaction',
    title: ['INP: тяжёлый клик до Paint', 'INP: heavy click before Paint'],
    summary: ['Долгая обработка события блокирует визуальный отклик на клик пользователя.', 'Slow event handlers delay next paint and degrade Interaction to Next Paint (INP).'],
    flagLabel: ['Yield до следующей задачи', 'Yield before heavy work'],
    mechanics: [['INP меряет время от клика до следующего Paint.', 'Синхронная сортировка и аналитика задерживают подсветку кнопки.'], ['INP measures click-to-next-paint latency.', 'Heavy sync work blocks button feedback.']],
    gotcha: ['Цель Core Web Vitals для INP составляет менее 200 ms.', 'Good Core Web Vitals require INP under 200 ms.'],
    takeaway: ['Сначала обновите UI, а тяжёлую работу отложите через setTimeout(0) или scheduler.yield().', 'Paint UI feedback first and defer heavy work into a follow-up task.'],
    code: 'setActive(true);\nsetTimeout(() => runAnalytics(), 0);',
    build: (opt) => opt
      ? [{ dur: 12, actor: 'Paint', lane: 'Paint', tone: 'ok', t: ['INP 12 ms (отклик мгновенный)', 'INP 12 ms (snappy paint)'], e: ['Визуальное состояние отрисовалось сразу; тяжёлая задача ушла дальше.', 'Feedback painted first while heavy work yielded.'], pt: [{ label: 'INP 12ms', tag: 'good', tone: 'ok' }], paints: 1, diffs: [{ path: 'inp', kind: 'updated', ru: 'INP 12 ms (< 200 ms)', en: 'INP 12 ms (< 200 ms)' }] }]
      : [{ dur: 240, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['INP 240 ms (зависание клика)', 'INP 240 ms (sluggish click)'], e: ['Синхронный расчёт задержал отрисовку отклика выше порога 200 ms.', 'Sync handler delayed feedback past the 200 ms INP budget.'], l: [{ label: 'blocked 240ms', tag: 'poor', tone: 'error' }], layouts: 1, paints: 1, diffs: [{ path: 'inp', kind: 'added', ru: 'INP 240 ms (> 200 ms)', en: 'INP 240 ms (> 200 ms)' }] }],
  },
  {
    id: 'composite-gpu-only', level: 4, order: 16, category: 'pattern', scenario: 'gpu_only',
    title: ['Composite (GPU 60 FPS)', 'Composite (GPU 60 FPS)'],
    summary: ['transform и opacity работают на отдельном GPU-слое без Layout и Paint.', 'transform and opacity animate on the compositor thread with zero Layout/Paint.'],
    flagLabel: ['GPU transform / opacity', 'GPU transform / opacity'],
    mechanics: [['Layout и Paint полностью пропущены.', 'Композитор двигает готовую текстуру на GPU за 1-2 ms.'], ['Both Layout and Paint are skipped.', 'Compositor shifts the cached GPU texture in 1-2 ms.']],
    gotcha: ['Следите за числом слоёв: лишние GPU-слои тратят VRAM.', 'Too many promoted layers consume GPU memory.'],
    takeaway: ['Анимируйте исключительно transform и opacity.', 'Stick to transform and opacity for smooth 60+ FPS motion.'],
    code: '.drawer { transform: translateX(0); opacity: 1; }',
    build: (opt) => opt
      ? [
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['GPU Composite (2 ms)', 'GPU Composite (2 ms)'], e: ['Layout и Paint пропущены; плавные 60+ FPS.', 'Zero Layout or Paint; smooth 60+ FPS.'], l: [{ label: 'Layout', tag: 'skip', tone: 'ok' }], pt: [{ label: 'Paint', tag: 'skip', tone: 'ok' }], c: [{ label: 'transform GPU', tag: '2ms', tone: 'ok' }], diffs: [{ path: 'gpu', kind: 'updated', ru: 'GPU composite (2 ms)', en: 'GPU composite (2 ms)' }] },
        ]
      : [
          { dur: 10, actor: 'Layout', edge: 1, edgeTone: 'error', lane: 'Layout', tone: 'error', t: ['top/left -> Layout (10 ms)', 'top/left -> Layout (10 ms)'], e: ['Движение через top/left заставило браузер пересчитать макет.', 'Animating top/left forced a main-thread layout pass.'], l: [{ label: 'top/left', tag: 'reflow', tone: 'error' }], layouts: 1, diffs: [{ path: 'layout', kind: 'added', ru: 'reflow от top/left', en: 'reflow from top/left' }] },
          { dur: 5, actor: 'Paint', edge: 2, edgeTone: 'warn', lane: 'Paint', tone: 'warn', t: ['Paint (5 ms)', 'Paint (5 ms)'], e: ['Растеризация смещённой области.', 'Rasterizing moved element pixels.'], pt: [{ label: 'repaint', tag: '5ms', tone: 'warn' }], paints: 1, diffs: [{ path: 'paint', kind: 'added', ru: 'repaint (5 ms)', en: 'repaint (5 ms)' }] },
          { dur: 2, actor: 'Composite', lane: 'Composite', tone: 'error', t: ['Кадр 17 ms (drop)', 'Frame 17 ms (drop)'], e: ['Выход за 16.6 ms вызывает пропуск кадра.', 'Exceeding 16.6 ms drops the frame.'], c: [{ label: 'jank', tag: '17ms', tone: 'error' }], diffs: [{ path: 'frame', kind: 'updated', ru: 'пропуск кадра (17 ms)', en: 'frame drop (17 ms)' }] },
        ],
  },
  {
    id: 'will-change-layer', level: 4, order: 17, category: 'edge', scenario: 'will_change', defaultEnabled: false,
    title: ['will-change и слои', 'will-change layer'],
    summary: ['Продвигает элемент в отдельный GPU-слой, но расходует видеопамять.', 'Promotes an element onto a GPU layer at the cost of extra VRAM.'],
    flagLabel: ['Точечный will-change', 'Scoped will-change'],
    mechanics: [['will-change: transform заранее выделяет текстуру.', 'Композитор двигает элемент без repaint.'], ['will-change reserves a GPU texture ahead of animation.', 'Motion skips repaint completely.']],
    gotcha: ['* { will-change: transform; } на сотнях карточек вызывает OOM на мобильных.', 'Applying will-change globally blows mobile GPU memory.'],
    takeaway: ['Включайте will-change точечно на время активной анимации.', 'Scope will-change strictly to actively animating elements.'],
    code: '.card.is-animating { will-change: transform; }',
    build: (opt) => opt
      ? [
          { dur: 3, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['1 GPU-слой (точечно)', '1 GPU layer (scoped)'], e: ['Отдельная текстура ускоряет активную карточку без перерасхода VRAM.', 'Single texture speeds up the active card without blowing VRAM.'], c: [{ label: '1 layer', tag: 'ok', tone: 'ok' }], diffs: [{ path: 'gpu', kind: 'updated', ru: '1 слой (минимум VRAM)', en: '1 layer (minimal VRAM)' }] },
        ]
      : [
          { dur: 14, actor: 'Composite', lane: 'Composite', tone: 'error', t: ['120 GPU-слоёв (* selector)', '120 GPU layers (* selector)'], e: ['Глобальный will-change выделил десятки мегабайт текстур и замедлил композитор (14 ms).', 'Global will-change allocated tens of MB of textures and slowed compositing (14 ms).'], c: [{ label: '120 layers', tag: 'VRAM spike', tone: 'error' }], diffs: [{ path: 'vram', kind: 'added', ru: 'перерасход VRAM (120 слоёв)', en: 'VRAM spike (120 layers)' }] },
        ],
  },
  {
    id: 'implicit-compositing-layers', level: 4, order: 18, category: 'edge', scenario: 'implicit_layers', defaultEnabled: false,
    title: ['Layer Explosion (неявные слои)', 'Implicit layer explosion'],
    summary: ['Наложение элементов поверх transform-слоя создаёт скрытые GPU-текстуры.', 'Overlapping boxes above a transformed layer trigger implicit GPU layers.'],
    flagLabel: ['Упорядочить z-index / слои', 'Fix overlap / z-index'],
    mechanics: [['Если узел рисуется выше GPU-слоя, браузер выносит и его в отдельный слой.', 'Цепочка из десятков перекрытий раздувает расход VRAM.'], ['Content stacked above a promoted layer is implicitly promoted too.', 'Stacked overlaps balloon GPU texture memory.']],
    gotcha: ['Баг незаметен на десктопе, но крашит вкладки iOS Safari по памяти.', 'Desktop hides the VRAM cost until mobile tabs crash.'],
    takeaway: ['Проверяйте панель Layers в DevTools и не злоупотребляйте z-index поверх transform.', 'Audit Chrome Layers panel for unexpected overlapping promotions.'],
    code: '/* Проверяйте наложения поверх transform-элементов */',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['2 контролируемых слоя', '2 controlled layers'], e: ['Изоляция слоёв держит расход VRAM минимальным (3 ms).', 'Clean stacking order keeps VRAM minimal (3 ms).'], c: [{ label: '2 layers', tag: 'ok', tone: 'ok' }], diffs: [{ path: 'gpu', kind: 'updated', ru: '2 GPU-слоя', en: '2 GPU layers' }] }]
      : [{ dur: 17, actor: 'Composite', lane: 'Composite', tone: 'error', t: ['34 неявных GPU-слоя', '34 implicit GPU layers'], e: ['Перекрытие с фоновым анимационным слоем раздуло композитор.', 'Overlaps above transformed element spawned 34 extra layers.'], c: [{ label: '34 layers', tag: 'VRAM!', tone: 'error' }], diffs: [{ path: 'gpu', kind: 'added', ru: 'утечка VRAM: 34 слоя', en: 'VRAM bloat: 34 layers' }] }],
  },
  {
    id: 'filter-blur-raster-cost', level: 4, order: 19, category: 'edge', scenario: 'backdrop_filter_cost', defaultEnabled: false,
    title: ['backdrop-filter: blur() и GPU', 'backdrop-filter: blur() cost'],
    summary: ['Размытие большой области на каждом кадре скролла резко нагружает растеризатор GPU.', 'Large blurred overlays during scroll heavily tax GPU rasterization.'],
    flagLabel: ['Полупрозрачный фон (без blur)', 'Translucent fill (no blur)'],
    mechanics: [['backdrop-filter читает пиксели под слоем и применяет Гаусса на каждом сдвиге.', 'Обычный полупрозрачный цвет смешивается в композиторе почти бесплатно.'], ['backdrop-filter samples and blurs underlying pixels every frame.', 'Simple translucent fill blends cheaply on the GPU.']],
    gotcha: ['Большой blur(24px) на мобильных Android может уронить скролл до 20-30 FPS.', 'Heavy blur(24px) can cut mobile scroll FPS in half.'],
    takeaway: ['Держите радиус blur малым и не накладывайте несколько blur-панелей друг на друга.', 'Keep blur radii modest and avoid stacking blurred panels.'],
    code: '.modal-bg { background: rgba(15, 23, 42, 0.72); } /* быстрее blur(24px) */',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Composite', lane: 'Composite', tone: 'ok', t: ['Alpha blend (3 ms)', 'Alpha blend (3 ms)'], e: ['Скролл под полупрозрачной шапкой стабильно держит 60 FPS.', 'Scrolling under translucent chrome stays locked at 60 FPS.'], c: [{ label: 'alpha ok', tag: '3ms', tone: 'ok' }], diffs: [{ path: 'gpu', kind: 'updated', ru: '60 FPS без blur', en: '60 FPS without blur' }] }]
      : [{ dur: 22, actor: 'Paint', lane: 'Paint', tone: 'error', t: ['blur(24px): 22 ms на кадр', 'blur(24px): 22 ms/frame'], e: ['Повторное размытие фона при скролле превысило бюджет 16.6 ms.', 'Per-frame Gaussian blur exceeded the 16.6 ms frame budget.'], pt: [{ label: 'blur 24px', tag: '22ms', tone: 'error' }], paints: 1, diffs: [{ path: 'gpu', kind: 'added', ru: 'перегрузка GPU blur', en: 'GPU blur overload' }] }],
  },
  {
    id: 'decode-async-image', level: 4, order: 20, category: 'pattern', scenario: 'decode_async_image',
    title: ['decoding="async" для картинок', 'decoding="async" images'],
    summary: ['Выносит декодирование растровых изображений из синхронного пути Paint.', 'Moves image decoding off the synchronous paint path.'],
    flagLabel: ['decoding="async"', 'decoding="async"'],
    mechanics: [['Синхронное декодирование JPEG/WebP тормозит кадр на мобильных CPU.', 'decoding="async" рисует текст без ожидания растрирования картинки.'], ['Sync image decode stalls slow mobile frames.', 'Async decode lets text paint immediately.']],
    gotcha: ['Для главной hero-картинки LCP иногда лучше decoding="sync" или eager.', 'Hero LCP images often prefer decoding="sync" and eager loading.'],
    takeaway: ['Ставьте decoding="async" на списки и нижележащие иллюстрации.', 'Apply decoding="async" to below-the-fold cards and lists.'],
    code: '<img src="/card.webp" loading="lazy" decoding="async" alt="Card" />',
    build: (opt) => opt
      ? [{ dur: 6, actor: 'Composite', edge: 2, edgeTone: 'ok', lane: 'Composite', tone: 'ok', t: ['Плавный кадр (6 ms)', 'Smooth frame (6 ms)'], e: ['Текст отрендерен сразу, картинка декодировалась в фоне.', 'Text painted cleanly while image decoded asynchronously.'], c: [{ label: 'async decode', tag: '6ms', tone: 'ok' }], paints: 1, diffs: [{ path: 'decode', kind: 'updated', ru: 'декодирование в фоне', en: 'decoded off critical path' }] }]
      : [{ dur: 26, actor: 'Paint', edge: 2, edgeTone: 'error', lane: 'Paint', tone: 'error', t: ['Фриз декодирования (26 ms)', 'Sync decode stall (26 ms)'], e: ['Большой JPEG заблокировал поток Paint на 26 ms.', 'Large JPEG stalled main-thread Paint for 26 ms.'], pt: [{ label: 'sync decode', tag: '26ms', tone: 'error' }], paints: 1, diffs: [{ path: 'decode', kind: 'added', ru: 'блок Paint 26 ms', en: '26 ms Paint block' }] }],
  },
  {
    id: 'fout-vs-foit', level: 5, order: 21, category: 'pattern', scenario: 'fout_foit',
    title: ['FOUT vs FOIT', 'FOUT vs FOIT'],
    summary: ['font-display: swap показывает запасной шрифт без скрытия текста.', 'font-display: swap paints fallback text instead of hiding it.'],
    flagLabel: ['font-display: swap', 'font-display: swap'],
    mechanics: [['FOIT держит текст невидимым до 3 секунд.', 'FOUT (swap) показывает текст запасным шрифтом и потом меняет начертание.'], ['FOIT leaves text invisible until webfont loads.', 'FOUT renders fallback text and swaps once loaded.']],
    gotcha: ['Подмена шрифта без совпадения метрик вызывает небольшой сдвиг строк.', 'Mismatched fallback metrics can cause subtle CLS.'],
    takeaway: ['Используйте font-display: swap и preload для основного шрифта.', 'Set font-display: swap and preload your primary font file.'],
    code: '@font-face { font-family: "Inter"; font-display: swap; }',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Paint', lane: 'Paint', tone: 'ok', t: ['FOUT: текст виден (4 ms)', 'FOUT: visible text (4 ms)'], e: ['font-display: swap отобразил системный шрифт без паузы.', 'Fallback font painted with zero invisible delay.'], pt: [{ label: 'swap text', tag: 'visible', tone: 'ok' }], paints: 1, diffs: [{ path: 'font', kind: 'updated', ru: 'fallback текст показан', en: 'fallback text visible' }] }]
      : [{ dur: 35, actor: 'Paint', lane: 'Paint', tone: 'error', t: ['FOIT: невидимый текст (35 ms)', 'FOIT: invisible text (35 ms)'], e: ['Пользователь ждёт загрузки веб-шрифта на пустом экране.', 'User stares at blank space waiting for webfont load.'], pt: [{ label: 'hidden', tag: 'FOIT', tone: 'error' }], diffs: [{ path: 'font', kind: 'added', ru: 'текст скрыт (FOIT)', en: 'text hidden (FOIT)' }] }],
  },
  {
    id: 'font-fallback-metrics', level: 5, order: 22, category: 'edge', scenario: 'font_fallback_metrics',
    title: ['size-adjust (метрики шрифта)', 'size-adjust font metrics'],
    summary: ['Подгоняет высоту запасного шрифта под веб-шрифт, чтобы текст не прыгал при swap.', 'Matches fallback font metrics to curb shift when webfont swaps in.'],
    flagLabel: ['size-adjust + ascent-override', 'size-adjust + ascent-override'],
    mechanics: [['@font-face описывает запасной шрифт с подогнанными метриками.', 'После загрузки Inter строки остаются на тех же местах.'], ['@font-face tunes fallback metrics to match Inter.', 'Line wrapping stays identical on swap.']],
    gotcha: ['Несовпадение ширины букв меняет перенос строк в заголовках и даёт скрытый CLS.', 'Mismatched character widths rewrap headings and spike CLS.'],
    takeaway: ['Настраивайте fallback metric overrides (как next/font) для главных заголовков.', 'Override fallback metrics for primary display fonts.'],
    code: '@font-face { font-family: "Inter-Fallback"; src: local("Arial"); size-adjust: 107%; }',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Paint', lane: 'Paint', tone: 'ok', t: ['Swap без сдвига строк', 'Swap with matched metrics'], e: ['Высота абзаца сохранилась при переходе с fallback на Inter.', 'Paragraph height held steady on webfont swap.'], pt: [{ label: 'matched swap', tag: 'CLS 0', tone: 'ok' }], paints: 1, diffs: [{ path: 'font', kind: 'updated', ru: 'перенос строк сохранён', en: 'line wrap preserved' }] }]
      : [{ dur: 16, actor: 'Layout', lane: 'Layout', tone: 'warn', t: ['Скачок строк при swap', 'Reflow jump on font swap'], e: ['Веб-шрифт шире системного: заголовок перенёсся на лишнюю строку.', 'Webfont ran wider and wrapped headline onto an extra line.'], l: [{ label: 'font CLS', tag: 'shift', tone: 'warn' }], layouts: 1, shifts: 1, diffs: [{ path: 'font', kind: 'added', ru: 'лишний перенос строк', en: 'headline rewrapped' }] }],
  },
  {
    id: 'cls-image-shift', level: 5, order: 23, category: 'bug', scenario: 'cls',
    title: ['CLS (сдвиг макета)', 'CLS (layout shift)'],
    summary: ['Картинка без width/height толкает текст вниз после загрузки.', 'An image without width/height pushes content downward when decoded.'],
    flagLabel: ['width/height (aspect-ratio)', 'width/height (aspect-ratio)'],
    mechanics: [['Сначала текст рисуется наверху.', 'После загрузки <img> вставляется 300px высоты и сдвигает весь блок.'], ['Text initially renders at top.', 'Loaded image injects 300px height and shifts text down.']],
    gotcha: ['CLS выше 0.1 ухудшает Core Web Vitals и вызывает промахи при кликах.', 'CLS above 0.1 hurts Core Web Vitals and causes misclicks.'],
    takeaway: ['Всегда задавайте width/height или aspect-ratio на изображениях и баннерах.', 'Always declare width/height or aspect-ratio on images and embeds.'],
    code: '<img src="/hero.jpg" width="800" height="450" alt="Hero" />',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Layout', lane: 'Layout', tone: 'ok', t: ['Место зарезервировано', 'Space reserved'], e: ['aspect-ratio убрал сдвиг макета (CLS = 0.00).', 'aspect-ratio eliminated layout shift (CLS = 0.00).'], l: [{ label: 'CLS: 0.00', tag: 'ok', tone: 'ok' }], paints: 1, diffs: [{ path: 'cls', kind: 'updated', ru: 'CLS: 0.00', en: 'CLS: 0.00' }] }]
      : [{ dur: 18, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Сдвиг макета (CLS 0.24)', 'Layout shift (CLS 0.24)'], e: ['Изображение без размеров сдвинуло текст вниз после декодирования.', 'Unsized image pushed content downward after decoding.'], l: [{ label: 'CLS: 0.24', tag: 'shift', tone: 'error' }], layouts: 1, shifts: 1, diffs: [{ path: 'cls', kind: 'added', ru: 'сдвиг CLS 0.24', en: 'shift CLS 0.24' }] }],
  },
  {
    id: 'aspect-ratio-skeleton', level: 5, order: 24, category: 'pattern', scenario: 'aspect_ratio_skeleton',
    title: ['aspect-ratio для iframe и видео', 'aspect-ratio for embeds'],
    summary: ['Заранее резервирует высоту встроенных плееров и карточек с разным экраном.', 'Reserves responsive height for embeds and media before bytes arrive.'],
    flagLabel: ['aspect-ratio: 16 / 9', 'aspect-ratio: 16 / 9'],
    mechanics: [['CSS вычисляет высоту от ширины контейнера на первом Layout.', 'Вставка iframe или рекламы не двигает текст ниже.'], ['CSS reserves proportional height on the very first Layout pass.', 'Loaded embeds slot in with zero jump.']],
    gotcha: ['Если контейнер меняет высоту после ответа JS, резерв не спасёт CLS.', 'Dynamic JS height expansion still causes shifts unless capped.'],
    takeaway: ['Задавайте aspect-ratio на видео, картах, виджетах и рекламных слотах.', 'Add aspect-ratio to video embeds, maps, and ad slots.'],
    code: '.video-slot { width: 100%; aspect-ratio: 16 / 9; }',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Layout', lane: 'Layout', tone: 'ok', t: ['Высота зарезервирована (CLS 0)', 'Height reserved (CLS 0)'], e: ['Плеер заполнил готовый прямоугольник без сдвига абзацев.', 'Player filled reserved space with zero shift.'], l: [{ label: '16/9 slot', tag: 'CLS 0', tone: 'ok' }], paints: 1, diffs: [{ path: 'cls', kind: 'updated', ru: 'CLS = 0.00', en: 'CLS = 0.00' }] }]
      : [{ dur: 19, actor: 'Layout', lane: 'Layout', tone: 'error', t: ['Прыжок iframe (CLS 0.19)', 'Embed jump (CLS 0.19)'], e: ['Встроенный блок раздвинул страницу после загрузки скрипта.', 'Injected embed pushed text downward on load.'], l: [{ label: 'no ratio', tag: 'shift', tone: 'error' }], layouts: 1, shifts: 1, diffs: [{ path: 'cls', kind: 'added', ru: 'сдвиг от embed (0.19)', en: 'embed shift (0.19)' }] }],
  },
  {
    id: 'lcp-fetchpriority-high', level: 5, order: 25, category: 'pattern', scenario: 'lcp_priority',
    title: ['LCP и fetchpriority="high"', 'LCP & fetchpriority="high"'],
    summary: ['Поднимает приоритет главного hero-изображения относительно второстепенных ассетов.', 'Boosts hero image download priority ahead of non-critical images.'],
    flagLabel: ['fetchpriority="high" (eager)', 'fetchpriority="high" (eager)'],
    mechanics: [['Без подсказки hero делит очередь с картинками под скроллом.', 'loading="lazy" на LCP-банере искусственно тормозит первый экран.'], ['Without a hint, hero competes with lower images.', 'Lazy-loading the LCP banner severely delays paint.']],
    gotcha: ['Ставить fetchpriority="high" на все картинки бессмысленно: приоритеты схлопнутся.', 'Putting high priority on every image cancels out the boost.'],
    takeaway: ['Используйте loading="eager" + fetchpriority="high" ровно на одном LCP-элементе.', 'Apply eager + fetchpriority="high" strictly to the hero LCP image.'],
    code: '<img src="/hero.webp" fetchpriority="high" decoding="sync" alt="Hero" />',
    build: (opt) => opt
      ? [{ dur: 14, actor: 'Paint', lane: 'Paint', tone: 'ok', t: ['Hero LCP за 14 ms', 'Hero LCP in 14 ms'], e: ['Браузер скачал hero первым и быстро завершил Largest Contentful Paint.', 'Browser prioritized hero asset and completed LCP early.'], pt: [{ label: 'LCP 14ms', tag: 'high', tone: 'ok' }], paints: 1, diffs: [{ path: 'lcp', kind: 'updated', ru: 'приоритет hero поднят', en: 'hero prioritized' }] }]
      : [{ dur: 46, actor: 'Paint', lane: 'Paint', tone: 'warn', t: ['LCP задержан (46 ms)', 'LCP delayed (46 ms)'], e: ['Hero попал в низкий приоритет из-за lazy loading и очереди картинок.', 'Lazy loading queued the hero image behind later assets.'], pt: [{ label: 'LCP 46ms', tag: 'lazy bug', tone: 'warn' }], paints: 1, diffs: [{ path: 'lcp', kind: 'added', ru: 'LCP медленнее на 32 ms', en: 'LCP slowed by 32 ms' }] }],
  },
];

const toStep = (d: StepDef): PipelineStepDef => ({
  dur: d.dur,
  actor: d.actor,
  edge: d.edge,
  edgeTone: d.edgeTone,
  lane: d.lane,
  tone: d.tone,
  title: d.t,
  explanation: d.e,
  cols: [d.p ?? [], d.l ?? [], d.pt ?? [], d.c ?? []],
  deltas: [d.layouts ?? 0, d.paints ?? 0, d.shifts ?? 0],
  diffs: d.diffs,
});

const PREVIEW_META: Partial<Record<CrpScenarioId, PipelinePreviewMeta>> = {
  full_pipeline: { isJankWhenOff: true },
  gpu_only: { isJankWhenOff: true },
  thrashing: { isJankWhenOff: true },
  batch_dom: { isJankWhenOff: true },
  will_change: { isJankWhenOff: true },
  script_module_defer: {
    card: {
      onTitle: ['type="module": HTML строится параллельно', 'type="module": HTML parses in parallel'],
      offTitle: ['Классический <script>: парсер остановлен', 'Classic <script>: parser stalled'],
      onBadge: ['10 ms', '10 ms'],
      offBadge: ['36 ms', '36 ms'],
      onMsg: ['Отложенный ESM стартует после HTML (10 ms).', 'Deferred ESM runs after DOM finishes (10 ms).'],
      offMsg: ['Парсер ждёт загрузки и запуска JS (36 ms).', 'Parser waits for download and execution (36 ms).'],
    },
  },
  preload_vs_prefetch: {
    card: {
      onTitle: ['prefetch ждёт простоя канала', 'prefetch waits for idle bandwidth'],
      offTitle: ['Лишний preload мешает LCP', 'Unneeded preload competes with LCP'],
      onBadge: ['LCP 14 ms', 'LCP 14 ms'],
      offBadge: ['LCP 38 ms', 'LCP 38 ms'],
      onMsg: ['Главный экран отрисован первым (14 ms).', 'Current hero paints first (14 ms).'],
      offMsg: ['Будущий чанк задержал CSS (+24 ms).', 'Future chunk delayed critical CSS (+24 ms).'],
    },
  },
  media_attr_css: {
    card: {
      onTitle: ['Неподходящий media не блокирует кадр', 'Non-matching media skips render block'],
      offTitle: ['Телефон ждёт лишний desktop.css', 'Mobile waits for unused desktop CSS'],
      onBadge: ['FCP 8 ms', 'FCP 8 ms'],
      offBadge: ['FCP 30 ms', 'FCP 30 ms'],
      onMsg: ['Первый кадр готов за 8 ms.', 'First paint completes in 8 ms.'],
      offMsg: ['Ожидание CSSOM добавляет 22 ms к FCP.', 'CSSOM stall adds 22 ms before FCP.'],
    },
  },
  dom_cssom_tree: {
    card: {
      onTitle: ['display: none вне Render Tree', 'display: none omitted from Render Tree'],
      offTitle: ['visibility: hidden занимает место', 'visibility: hidden keeps layout box'],
      onBadge: ['4 ms', '4 ms'],
      offBadge: ['11 ms', '11 ms'],
      onMsg: ['Скрытая ветка пропущена в Layout (4 ms).', 'Hidden subtree skips Layout (4 ms).'],
      offMsg: ['Невидимые узлы проходят Layout (11 ms).', 'Invisible nodes still run Layout (11 ms).'],
    },
  },
  selector_recalc: {
    isJankWhenOff: true,
    card: {
      onTitle: ['Плоский класс (.card-title)', 'Flat class selector (.card-title)'],
      offTitle: ['Глубокий каскад (.page * div > span)', 'Deep cascade (.page * div > span)'],
      onBadge: ['3 ms', '3 ms'],
      offBadge: ['18 ms', '18 ms'],
      onMsg: ['Прямой поиск: Recalc Style за 3 ms.', 'Direct lookup finishes Recalc Style in 3 ms.'],
      offMsg: ['Обход предков съедает 18 ms кадра.', 'Ancestor scans eat 18 ms of frame budget.'],
    },
  },
  contain_layout: {
    card: {
      onTitle: ['contain: layout paint (1 виджет)', 'contain: layout paint (1 widget)'],
      offTitle: ['Reflow всей страницы (без contain)', 'Page-wide reflow (no contain)'],
      onBadge: ['4 ms', '4 ms'],
      offBadge: ['21 ms', '21 ms'],
      onMsg: ['Соседние блоки не пересчитываются (4 ms).', 'Siblings skip recalculation (4 ms).'],
      offMsg: ['Правка внутри пересчитывает всю сетку (21 ms).', 'Inner edit reflows whole grid (21 ms).'],
    },
  },
  inp_interaction: {
    isJankWhenOff: true,
    card: {
      onTitle: ['Отложенная работа (INP 12 ms)', 'Yielded click handler (INP 12 ms)'],
      offTitle: ['Тяжёлый клик до Paint (INP 240 ms)', 'Blocking click handler (INP 240 ms)'],
      onBadge: ['< 200 ms', '< 200 ms'],
      offBadge: ['240 ms', '240 ms'],
      onMsg: ['Отклик кнопки рисуется мгновенно.', 'Visual feedback paints inside budget.'],
      offMsg: ['Синхронный расчёт задержал кадр выше 200 ms.', 'Sync handler freezes paint above 200 ms.'],
    },
  },
  implicit_layers: {
    isJankWhenOff: true,
    card: {
      onTitle: ['Чистый порядок слоёв (2 GPU-слоя)', 'Clean stacking order (2 GPU layers)'],
      offTitle: ['Взрыв наложений (34 GPU-слоя)', 'Overlap explosion (34 GPU layers)'],
      onBadge: ['2 layers', '2 layers'],
      offBadge: ['34 layers', '34 layers'],
      onMsg: ['Композитор тратит минимум VRAM (3 ms).', 'Compositor stays lean (3 ms).'],
      offMsg: ['Неявные слои раздувают VRAM (17 ms).', 'Implicit promotions spike VRAM (17 ms).'],
    },
  },
  backdrop_filter_cost: {
    isJankWhenOff: true,
    card: {
      onTitle: ['Полупрозрачный фон (без blur)', 'Translucent fill (alpha blend)'],
      offTitle: ['backdrop-filter: blur(24px)', 'backdrop-filter: blur(24px)'],
      onBadge: ['3 ms', '3 ms'],
      offBadge: ['22 ms', '22 ms'],
      onMsg: ['Стабильные 60 FPS при скролле (3 ms).', 'Steady 60 FPS during scroll (3 ms).'],
      offMsg: ['Размытие каждого кадра грузит GPU (22 ms).', 'Per-frame Gaussian blur stalls GPU (22 ms).'],
    },
  },
  decode_async_image: {
    isJankWhenOff: true,
    card: {
      onTitle: ['decoding="async": текст рисуется сразу', 'decoding="async": text paints first'],
      offTitle: ['Синхронное декодирование стопорит Paint', 'Sync image decode stalls Paint'],
      onBadge: ['6 ms', '6 ms'],
      offBadge: ['26 ms', '26 ms'],
      onMsg: ['Растрирование ушло в фон (6 ms).', 'Raster decode finishes off critical path (6 ms).'],
      offMsg: ['Большой JPEG заморозил кадр на 26 ms.', 'Large JPEG pauses frame for 26 ms.'],
    },
  },
  font_fallback_metrics: {
    card: {
      onTitle: ['size-adjust совпадает с веб-шрифтом', 'size-adjust matches webfont height'],
      offTitle: ['Разные метрики сдвигают перенос строк', 'Mismatched fallback wraps lines'],
      onBadge: ['CLS 0.00', 'CLS 0.00'],
      offBadge: ['CLS shift', 'CLS shift'],
      onMsg: ['Подмена не сдвигает строки (CLS 0.00).', 'Swap keeps paragraph height (CLS 0.00).'],
      offMsg: ['Заголовок переносится на лишнюю строку.', 'Headline reflows onto an extra line.'],
    },
  },
  aspect_ratio_skeleton: {
    card: {
      onTitle: ['Место 16 / 9 зарезервировано', 'aspect-ratio: 16 / 9 reserved'],
      offTitle: ['iframe без высоты сдвигает текст', 'Unsized iframe shifts article'],
      onBadge: ['CLS 0.00', 'CLS 0.00'],
      offBadge: ['CLS 0.19', 'CLS 0.19'],
      onMsg: ['Плеер встаёт без скачка макета (CLS 0.00).', 'Embed slots in with zero jump (CLS 0.00).'],
      offMsg: ['Встроенный блок толкает текст (CLS 0.19).', 'Late embed pushes content down (CLS 0.19).'],
    },
  },
  lcp_priority: {
    card: {
      onTitle: ['Hero: fetchpriority="high" (eager)', 'Hero: fetchpriority="high" (eager)'],
      offTitle: ['Hero задержан из-за loading="lazy"', 'Hero delayed by loading="lazy"'],
      onBadge: ['14 ms', '14 ms'],
      offBadge: ['46 ms', '46 ms'],
      onMsg: ['Браузер качает hero первым (LCP 14 ms).', 'Browser fetches hero first (LCP 14 ms).'],
      offMsg: ['Hero ждёт нижние картинки (LCP 46 ms).', 'Hero queued behind lower images (LCP 46 ms).'],
    },
  },
};

const api = createPipelineModule<CrpScenarioId>({
  id: 'critical-rendering-path',
  moduleTitle: ['Рендеринг (CRP)', 'Rendering (CRP)'],
  lanes: LANES,
  columns: ['Parser', 'Style / Layout', 'Paint', 'Composite'],
  metricKeys: ['Layouts', 'Paints', 'CLS shifts'],
  initActor: 'Parser',
  initHint: {
    on: [
      'Флаг «{flag}» включён. Нажмите Пуск или двигайте курсор, чтобы увидеть фазы кадра.',
      'Flag "{flag}" is enabled. Press Play or scrub the timeline to inspect each frame phase.',
    ],
    off: [
      'Флаг «{flag}» выключен. Сравните число Layout, Paint и итоговую длительность кадра.',
      'Flag "{flag}" is disabled. Compare Layout, Paint counts, and total frame duration.',
    ],
  },
  scenarios: SCENARIOS.map((s) => ({
    ...s,
    preview: PREVIEW_META[s.scenario],
    build: (opt) => s.build(opt).map(toStep),
  })),
});

export const CRP_PRESETS = api.presets;
export const validateCrpInput = api.validateInput;
export const getCrpFlagLabel = api.getFlagLabel;
export const runCrpEngine = api.run;
export const translateCrp = api.translate;
export const getCrpTheory = api.getTheory;
export const crpModule = api.module;
