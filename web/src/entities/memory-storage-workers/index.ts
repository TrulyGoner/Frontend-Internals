import {
  createPipelineModule,
  type LessonLevel,
  type PipelinePreviewMeta,
  type PipelineStepDef,
  type PipelineTone,
} from '@shared/lib';

export type MemoryWorkersScenarioId =
  | 'mark_sweep'
  | 'listener_leak'
  | 'detached_dom'
  | 'weakmap'
  | 'web_worker'
  | 'structured_clone'
  | 'transferable'
  | 'broadcast_channel'
  | 'localstorage_block'
  | 'indexeddb_async'
  | 'sw_strategy'
  | 'sw_lifecycle'
  | 'generational_gc'
  | 'closure_scope_leak'
  | 'timer_interval_leak'
  | 'console_log_leak'
  | 'weakref_finalization'
  | 'bounded_lru_cache'
  | 'shared_array_buffer'
  | 'shared_worker_hub'
  | 'storage_event_sync'
  | 'cookie_vs_storage'
  | 'opfs_fast_io'
  | 'storage_quota_estimate'
  | 'sw_navigation_preload';

export interface MemoryWorkersInput {
  presetId?: string;
  scenario: MemoryWorkersScenarioId;
  flags?: Record<string, boolean>;
}

const LANES = ['Main Thread', 'Heap / Storage', 'Worker Thread'];

interface StepDef {
  dur: number;
  actor: string;
  edge?: number;
  edgeTone?: PipelineTone;
  lane: string;
  tone: PipelineTone;
  t: [string, string];
  e: [string, string];
  main?: { label: string; tag?: string; tone?: PipelineTone }[];
  heap?: { label: string; tag?: string; tone?: PipelineTone }[];
  worker?: { label: string; tag?: string; tone?: PipelineTone }[];
  mb?: number;
  leaks?: number;
  blocks?: number;
  diffs?: { path: string; kind: 'added' | 'removed' | 'updated'; ru: string; en: string }[];
}

interface Meta {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'pattern' | 'bug' | 'edge';
  scenario: MemoryWorkersScenarioId;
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
    id: 'mark-and-sweep-gc', level: 1, order: 1, category: 'basics', scenario: 'mark_sweep',
    title: ['Mark-and-Sweep GC в V8', 'V8 Mark-and-Sweep GC'],
    summary: ['Сборщик мусора помечает объекты от корней и очищает недостижимые узлы.', 'GC marks objects reachable from roots and sweeps unreachable nodes.'],
    flagLabel: ['Обнулить ссылку на кэш', 'Release cache reference'],
    mechanics: [['GC стартует от корней (window, call stack).', 'Недостижимые объекты освобождаются в фазе Sweep.'], ['GC walks from GC roots (window, active stack).', 'Unreachable nodes are freed during Sweep.']],
    gotcha: ['Если ссылка осталась в глобальном Map, GC не может удалить даже "ненужный" объект.', 'Any live reference in a global Map prevents reclamation.'],
    takeaway: ['Держите долгоживущие ссылки минимальными и сбрасывайте временные буферы.', 'Release temporary references once work completes.'],
    code: 'let bigCache: object | null = loadBig();\nbigCache = null; // теперь узел недостижим для GC',
    build: (opt) => opt
      ? [
          { dur: 12, actor: 'Main Thread', edge: 0, edgeTone: 'info', lane: 'Main Thread', tone: 'info', t: ['Mark от GC roots', 'Mark from GC roots'], e: ['Ссылка bigCache обнулена: блок 24 MB не помечен.', 'bigCache set to null: 24 MB block stays unmarked.'], main: [{ label: 'bigCache = null', tag: 'unlinked', tone: 'ok' }], heap: [{ label: '24 MB', tag: 'unreachable', tone: 'warn' }], mb: 24, diffs: [{ path: 'gc', kind: 'updated', ru: 'узел недостижим', en: 'node unreachable' }] },
          { dur: 6, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Sweep освободил 24 MB', 'Sweep freed 24 MB'], e: ['Heap вернулся в норму без утечек.', 'Heap reclaimed cleanly with zero leaks.'], heap: [{ label: '0 MB', tag: 'freed', tone: 'ok' }], mb: 0, diffs: [{ path: 'heap', kind: 'removed', ru: '-24 MB освобождено', en: '-24 MB reclaimed' }] },
        ]
      : [
          { dur: 18, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['GC сохранил 24 MB', 'GC retained 24 MB'], e: ['Глобальная ссылка осталась живой: память не освобождена.', 'Live root reference pins the 24 MB block in heap.'], main: [{ label: 'window.cache', tag: 'pinned', tone: 'error' }], heap: [{ label: '24 MB', tag: 'retained', tone: 'error' }], mb: 24, leaks: 1, diffs: [{ path: 'heap', kind: 'added', ru: 'утечка 24 MB', en: '24 MB retained' }] },
        ],
  },
  {
    id: 'v8-scavenger-young-gen', level: 1, order: 2, category: 'basics', scenario: 'generational_gc',
    title: ['V8 Scavenger (Young Gen GC)', 'V8 Scavenger (Young Gen)'],
    summary: ['Короткоживущие объекты дёшево удаляются в Young Space без долгой паузы.', 'Short-lived objects die cheaply in Young Generation without major GC pauses.'],
    flagLabel: ['Короткий срок жизни', 'Short-lived allocation'],
    mechanics: [['Большинство объектов умирают в первые миллисекунды.', 'Выжившие после двух сборок переезжают в дорогой Old Space.'], ['Most objects die quickly in young space.', 'Survivors promote into expensive Old Space.']],
    gotcha: ['Хранение временных объектов в глобальном массиве проталкивает их в Old Space.', 'Retaining temp items in global caches promotes them to Old Space.'],
    takeaway: ['Не держите временные буферы в долгоживущих ссылках, чтобы избежать Major GC.', 'Keep temporary objects local so Scavenger clears them fast.'],
    code: 'function calc(list: number[]) {\n  const temp = list.map((x) => x * 2); // умрёт в Young Gen\n  return temp.reduce((a, b) => a + b, 0);\n}',
    build: (opt) => opt
      ? [{ dur: 2, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Minor GC (2 ms)', 'Minor GC (2 ms)'], e: ['Временный массив очищен прямо в Young Space.', 'Temp array swept cheaply inside Young Generation.'], heap: [{ label: 'Young Gen', tag: 'freed', tone: 'ok' }], mb: 1, diffs: [{ path: 'gc', kind: 'removed', ru: 'очистка за 2 ms', en: 'swept in 2 ms' }] }]
      : [{ dur: 32, actor: 'Main Thread', edge: 0, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['Major GC pause (32 ms)', 'Major GC pause (32 ms)'], e: ['Выжившие буферы попали в Old Space и вызвали паузу Stop-The-World.', 'Promoted buffers forced a 32 ms Major GC pause.'], main: [{ label: 'STW 32ms', tag: 'jank', tone: 'error' }], mb: 64, blocks: 1, diffs: [{ path: 'gc', kind: 'added', ru: 'пауза Major GC 32 ms', en: '32 ms Major GC pause' }] }],
  },
  {
    id: 'weakmap-weakset', level: 1, order: 3, category: 'pattern', scenario: 'weakmap',
    title: ['WeakMap / WeakSet', 'WeakMap / WeakSet'],
    summary: ['Автоматически удаляет метаданные при сборке объекта-ключа.', 'Automatically drops metadata when its key object is garbage collected.'],
    flagLabel: ['WeakMap (вместо Map)', 'WeakMap (vs Map)'],
    mechanics: [['WeakMap держит слабую ссылку на ключ-объект.', 'Как только других ссылок нет, GC чистит запись без ручного delete().'], ['WeakMap holds weak references to object keys.', 'Once no strong refs remain, GC clears the entry automatically.']],
    gotcha: ['WeakMap нельзя итерировать и у него нет .size.', 'WeakMap is non-iterable and exposes no .size.'],
    takeaway: ['Используйте WeakMap для кэша вычислений и метаданных DOM-узлов.', 'Use WeakMap for derived caches and DOM metadata.'],
    code: 'const meta = new WeakMap<Element, State>();\nmeta.set(node, { clicks: 0 });',
    build: (opt) => opt
      ? [
          { dur: 8, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Автоочистка WeakMap', 'WeakMap auto-evicted'], e: ['Ключ-объект удалён: запись исчезла из памяти без утечки.', 'Key dropped: metadata vanished automatically.'], heap: [{ label: 'WeakMap', tag: '0 MB', tone: 'ok' }], mb: 0, diffs: [{ path: 'map', kind: 'removed', ru: 'запись удалена GC', en: 'entry swept by GC' }] },
        ]
      : [
          { dur: 22, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Map удержал ключ (16 MB)', 'Map pinned key (16 MB)'], e: ['Обычный Map хранит сильную ссылку и мешает GC.', 'Standard Map keeps a strong reference and blocks GC.'], heap: [{ label: 'Map leak', tag: '16 MB', tone: 'error' }], mb: 16, leaks: 1, diffs: [{ path: 'map', kind: 'added', ru: 'ключ удержан Map (16 MB)', en: 'key pinned by Map (16 MB)' }] },
        ],
  },
  {
    id: 'weakref-cache-eviction', level: 1, order: 4, category: 'edge', scenario: 'weakref_finalization',
    title: ['WeakRef + FinalizationRegistry', 'WeakRef & FinalizationRegistry'],
    summary: ['Позволяет строить самоочищаемый кэш, не мешая сборщику мусора.', 'Enables reclaimable caches that never block garbage collection.'],
    flagLabel: ['WeakRef кэш', 'WeakRef cache'],
    mechanics: [['WeakRef.deref() вернёт объект или undefined после GC.', 'FinalizationRegistry чистит ключ из Map при сборке значения.'], ['WeakRef.deref() yields the object or undefined post-GC.', 'FinalizationRegistry removes stale map keys afterward.']],
    gotcha: ['Время запуска GC недетерминировано: не кладите критичную бизнес-логику в финализатор.', 'GC timing is unpredictable; avoid critical logic in finalizers.'],
    takeaway: ['Используйте WeakRef только для необязательных крупных кэшей (картинки, AST).', 'Reserve WeakRef strictly for optional large caches.'],
    code: 'const ref = new WeakRef(bigAsset);\nconst hit = ref.deref(); // undefined после GC',
    build: (opt) => opt
      ? [{ dur: 6, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['GC очистил WeakRef', 'GC reclaimed WeakRef'], e: ['При нехватке RAM объект удалён без ручной инвалидации.', 'Under memory pressure, GC cleared the cached object cleanly.'], heap: [{ label: 'deref()=undef', tag: '0 MB', tone: 'ok' }], mb: 0, diffs: [{ path: 'ref', kind: 'removed', ru: 'кэш освобождён GC', en: 'cache reclaimed by GC' }] }]
      : [{ dur: 20, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Сильная ссылка держит 30 MB', 'Strong ref pins 30 MB'], e: ['Обычный кэш не отдаёт память даже под давлением ОС.', 'Strong Map refuses to release 30 MB under RAM pressure.'], heap: [{ label: 'strong Map', tag: '30 MB', tone: 'error' }], mb: 30, leaks: 1, diffs: [{ path: 'ref', kind: 'added', ru: 'неосвобождаемый кэш', en: 'unbounded strong cache' }] }],
  },
  {
    id: 'event-listener-leak', level: 2, order: 5, category: 'bug', scenario: 'listener_leak',
    title: ['Утечка: забытый listener', 'Forgotten event listener'],
    summary: ['Подписка без removeEventListener удерживает замыкание и DOM-узел.', 'Listener without cleanup retains closure and DOM node.'],
    flagLabel: ['removeEventListener при unmount', 'removeEventListener on unmount'],
    mechanics: [['window хранит ссылку на коллбэк после удаления компонента.', 'Вместе с коллбэком в куче застревают все переменные замыкания.'], ['window holds the callback past component unmount.', 'All closed-over objects remain trapped in heap.']],
    gotcha: ['Каждый переход туда-обратно добавляет ещё одну копию слушателя.', 'Each route toggle leaks another listener instance.'],
    takeaway: ['Всегда очищайте подписки в return из useEffect или через AbortSignal.', 'Remove listeners in cleanup or via { signal }.'],
    code: 'window.addEventListener("resize", onResize, { signal: ctrl.signal });\nreturn () => ctrl.abort();',
    build: (opt) => opt
      ? [
          { dur: 8, actor: 'Main Thread', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Cleanup снял listener', 'Cleanup removed listener'], e: ['Unmount вызвал ctrl.abort(): замыкание и DOM освобождены.', 'Unmount aborted signal: closure and DOM released.'], heap: [{ label: '0 listeners', tag: 'clean', tone: 'ok' }], mb: 0, diffs: [{ path: 'listener', kind: 'removed', ru: 'listener удалён', en: 'listener removed' }] },
        ]
      : [
          { dur: 20, actor: 'Heap / Storage', edge: 0, edgeTone: 'warn', lane: 'Heap / Storage', tone: 'warn', t: ['Unmount: listener жив', 'Unmount: listener alive'], e: ['Компонент исчез, но window держит 12 MB замыкание.', 'Component gone yet window pins a 12 MB closure.'], heap: [{ label: '1 leaked', tag: '12 MB', tone: 'warn' }], mb: 12, leaks: 1, diffs: [{ path: 'leak', kind: 'added', ru: '+1 listener (12 MB)', en: '+1 listener (12 MB)' }] },
          { dur: 20, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['3 перехода = 36 MB', '3 visits = 36 MB'], e: ['Память растёт линейно до падения вкладки.', 'Heap grows monotonically across navigations.'], heap: [{ label: '3 leaked', tag: '36 MB', tone: 'error' }], mb: 24, leaks: 2, diffs: [{ path: 'leak', kind: 'updated', ru: 'итого 36 MB утечки', en: '36 MB leaked total' }] },
        ],
  },
  {
    id: 'detached-dom-tree', level: 2, order: 6, category: 'bug', scenario: 'detached_dom',
    title: ['Detached DOM Tree', 'Detached DOM Tree'],
    summary: ['Узел удалён из страницы, но ссылка в JS-массиве удерживает всё поддерево.', 'Node left the document, yet a JS array pins its entire subtree.'],
    flagLabel: ['Очистить JS-ссылку на DOM', 'Clear JS DOM reference'],
    mechanics: [['el.remove() отрывает элемент от document.', 'Если массив cachedNodes хранит el, GC не трогает дерево.'], ['el.remove() detaches element from document.', 'Retained array entry keeps the full subtree allocated.']],
    gotcha: ['В DevTools Memory Snapshot ищите фильтр "Detached HTML".', 'Filter Heap Snapshots by "Detached" to catch pinned trees.'],
    takeaway: ['Храните идентификаторы (string/id) вместо прямых ссылок на DOM-узлы.', 'Store IDs instead of long-lived DOM element references.'],
    code: 'el.remove();\ncachedNodes.clear(); // иначе detached tree останется в heap',
    build: (opt) => opt
      ? [
          { dur: 10, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['DOM освобождён (0 MB)', 'DOM freed (0 MB)'], e: ['После el.remove() массив очищен: всё поддерево собрано GC.', 'Array cleared on remove: GC reclaimed the whole subtree.'], heap: [{ label: '0 detached', tag: 'ok', tone: 'ok' }], mb: 0, diffs: [{ path: 'dom', kind: 'removed', ru: 'detached DOM очищен', en: 'detached DOM cleared' }] },
        ]
      : [
          { dur: 28, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Detached: 18 MB заперто', 'Detached: 18 MB pinned'], e: ['Узел невидим в DOM, но массив держит его и всех детей.', 'Invisible element and its children remain pinned in heap.'], heap: [{ label: 'Detached div', tag: '18 MB', tone: 'error' }], mb: 18, leaks: 1, diffs: [{ path: 'dom', kind: 'added', ru: 'detached tree (18 MB)', en: 'detached tree (18 MB)' }] },
        ],
  },
  {
    id: 'closure-retains-large-buffer', level: 2, order: 7, category: 'bug', scenario: 'closure_scope_leak',
    title: ['Утечка через общий scope замыкания', 'Closure shared-scope leak'],
    summary: ['Соседняя функция в одной области видимости удерживает ненужный большой буфер.', 'A sibling closure keeps an unused huge buffer alive in the shared scope context.'],
    flagLabel: ['Обнулить большой буфер', 'Clear unused buffer'],
    mechanics: [['V8 создаёт один объект контекста замыкания на все внутренние функции.', 'Пока жива хоть одна функция, большой массив не удаляется GC.'], ['V8 shares one context object across sibling closures.', 'Any live inner callback pins the whole shared context.']],
    gotcha: ['Баг выглядит невидимо, потому что функция, которая «держит» буфер, его не читает.', 'The leak hides inside a callback that never references the big array.'],
    takeaway: ['Выделяйте большие временные данные вне области видимости долгоживущих коллбэков.', 'Keep large buffers out of scopes shared with long-lived callbacks.'],
    code: 'let huge: Uint8Array | null = new Uint8Array(16e6);\nconst len = huge.length;\nhuge = null; // разрываем ссылку в замыкании',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Буфер освобождён (16 MB)', 'Buffer freed (16 MB)'], e: ['Ссылка сброшена: замыкание держит только число len.', 'Reference cleared: closure retains only primitive len.'], heap: [{ label: 'len only', tag: '0 MB', tone: 'ok' }], mb: 0, diffs: [{ path: 'scope', kind: 'removed', ru: '-16 MB из closure', en: '-16 MB from closure' }] }]
      : [{ dur: 22, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Scope удержал 16 MB', 'Scope retained 16 MB'], e: ['Долгоживущий коллбэк запер массив в общем контексте V8.', 'Live callback pinned the buffer in V8 shared context.'], heap: [{ label: 'pinned buf', tag: '16 MB', tone: 'error' }], mb: 16, leaks: 1, diffs: [{ path: 'scope', kind: 'added', ru: 'утечка через closure', en: 'closure scope leak' }] }],
  },
  {
    id: 'forgotten-interval-leak', level: 2, order: 8, category: 'bug', scenario: 'timer_interval_leak',
    title: ['Утечка: забытый setInterval', 'Forgotten setInterval leak'],
    summary: ['Таймер без clearInterval продолжает жить и удерживать старое дерево компонентов.', 'Un-cleared intervals fire forever and pin stale component closures.'],
    flagLabel: ['clearInterval в cleanup', 'clearInterval on cleanup'],
    mechanics: [['Пока интервал активен, корень планировщика держит его коллбэк.', 'Каждый повторный mount плодит новый работающий цикл.'], ['Scheduler roots keep active interval callbacks alive.', 'Each remount multiplies running loops.']],
    gotcha: ['Забытый интервал жжёт одновременно и память, и CPU.', 'Leaked intervals burn both heap memory and CPU cycles.'],
    takeaway: ['Всегда возвращайте clearInterval / clearTimeout в функции очистки эффекта.', 'Always clear timers inside effect teardown callbacks.'],
    code: 'useEffect(() => {\n  const id = setInterval(tick, 1000);\n  return () => clearInterval(id);\n}, []);',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Main Thread', edge: 0, edgeTone: 'ok', lane: 'Main Thread', tone: 'ok', t: ['Таймер очищен', 'Interval cleared'], e: ['clearInterval разорвал ссылку: CPU и память в норме.', 'clearInterval released the callback and CPU work.'], main: [{ label: '0 timers', tag: 'clean', tone: 'ok' }], mb: 0, diffs: [{ path: 'timer', kind: 'removed', ru: 'интервал остановлен', en: 'interval stopped' }] }]
      : [{ dur: 30, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['3 зомби-интервала (24 MB)', '3 zombie intervals (24 MB)'], e: ['После трёх открытий вкладки все старые коллбэки продолжают тикать.', 'Three closed views still tick and retain closures.'], heap: [{ label: '3 timers', tag: '24 MB', tone: 'error' }], mb: 24, leaks: 3, diffs: [{ path: 'timer', kind: 'added', ru: '3 утечки setInterval', en: '3 leaked intervals' }] }],
  },
  {
    id: 'console-log-retains-object', level: 2, order: 9, category: 'edge', scenario: 'console_log_leak', defaultEnabled: false,
    title: ['console.log удерживает объекты', 'console.log retains objects'],
    summary: ['Вывод больших объектов в консоль закрепляет ссылки, пока открыт DevTools.', 'Logging large objects pins references in the DevTools console buffer.'],
    flagLabel: ['Убрать log / логировать id', 'Log primitive ID only'],
    mechanics: [['DevTools хранит живую ссылку, чтобы раскрывать дерево свойств позже.', 'Тысячи логов крупных JSON-ответов съедают сотни мегабайт.'], ['DevTools keeps live object refs for lazy expansion.', 'Heavy logs accumulate hundreds of MB during sessions.']],
    gotcha: ['При тестировании утечек в DevTools обязательно очищайте консоль.', 'Always clear DevTools console when taking Heap Snapshots.'],
    takeaway: ['В продакшне вырезайте debug-логи и пишите только краткие идентификаторы.', 'Strip verbose logs in prod and log concise IDs instead.'],
    code: 'console.log("loaded id=", user.id); // вместо всего объекта',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Лог строки: 0 MB', 'Primitive log: 0 MB'], e: ['Строка id не удерживает граф ответа в памяти.', 'Logging scalar id pins zero graph memory.'], heap: [{ label: 'scalar id', tag: '0 MB', tone: 'ok' }], mb: 0, diffs: [{ path: 'log', kind: 'updated', ru: 'нет ссылки на объект', en: 'no object pinned' }] }]
      : [{ dur: 18, actor: 'Heap / Storage', edge: 0, edgeTone: 'warn', lane: 'Heap / Storage', tone: 'warn', t: ['Буфер консоли: +20 MB', 'Console buffer: +20 MB'], e: ['DevTools удерживает старые ответы для ленивого раскрытия.', 'DevTools pins logged payloads for inspection.'], heap: [{ label: 'console refs', tag: '20 MB', tone: 'warn' }], mb: 20, leaks: 1, diffs: [{ path: 'log', kind: 'added', ru: '20 MB в буфере консоли', en: '20 MB console leak' }] }],
  },
  {
    id: 'bounded-lru-cache', level: 2, order: 10, category: 'pattern', scenario: 'bounded_lru_cache',
    title: ['Ограниченный LRU-кэш', 'Bounded LRU cache'],
    summary: ['Вытесняет самые старые записи при превышении лимита, защищая SPA от OOM.', 'Evicts least-recently-used entries at cap to shield long-running SPAs from OOM.'],
    flagLabel: ['Лимит max=50 (LRU)', 'Cap max=50 (LRU)'],
    mechanics: [['Нативный Map сохраняет порядок вставки.', 'При достижении лимита удаляется первый (самый старый) ключ.'], ['Native Map preserves insertion order.', 'Exceeding cap evicts the oldest key in O(1).']],
    gotcha: ['Неограниченный глобальный объект кэша в SPA растёт всю рабочую смену.', 'Unbounded SPA caches grow endlessly over an 8-hour tab session.'],
    takeaway: ['Всегда ставьте лимит размера или TTL на любой самописный in-memory кэш.', 'Always bound custom in-memory caches by max entries or TTL.'],
    code: 'if (cache.size > 50) cache.delete(cache.keys().next().value);',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Память стабильна: 4 MB', 'Heap capped at 4 MB'], e: ['Старые страницы вытесняются автоматически при навигации.', 'Old entries evict smoothly as user navigates.'], heap: [{ label: 'LRU 50 max', tag: '4 MB', tone: 'ok' }], mb: 4, diffs: [{ path: 'lru', kind: 'updated', ru: 'плато памяти 4 MB', en: 'flat 4 MB memory' }] }]
      : [{ dur: 25, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Бесконечный рост: 92 MB', 'Unbounded growth: 92 MB'], e: ['За час работы Map накопил 1200 страниц без вытеснения.', 'Map accumulated 1200 views with zero eviction.'], heap: [{ label: '1200 items', tag: '92 MB', tone: 'error' }], mb: 92, leaks: 1, diffs: [{ path: 'lru', kind: 'added', ru: 'линейная утечка памяти', en: 'monotonic heap growth' }] }],
  },
  {
    id: 'web-worker-offload', level: 3, order: 11, category: 'pattern', scenario: 'web_worker',
    title: ['Блокировка UI vs Web Worker', 'UI block vs Web Worker'],
    summary: ['Выносит тяжёлый парсинг JSON в отдельный поток без фризов интерфейса.', 'Moves heavy JSON parsing onto a worker thread with zero UI jank.'],
    flagLabel: ['Вынести в Web Worker', 'Offload to Web Worker'],
    mechanics: [['Main Thread остаётся свободным для кликов и 60 FPS анимации.', 'Worker считает в параллельном потоке и возвращает результат.'], ['Main thread stays responsive for input and 60 FPS.', 'Worker executes in parallel and sends the result back.']],
    gotcha: ['У Web Worker нет прямого доступа к DOM и window.', 'Workers cannot access DOM or window directly.'],
    takeaway: ['Выносите тяжёлые вычисления (>50 ms) в Web Worker.', 'Move heavy CPU tasks (>50 ms) into a Web Worker.'],
    code: 'const worker = new Worker(new URL("./parse.worker.ts", import.meta.url));\nworker.postMessage(rawJson);',
    build: (opt) => opt
      ? [
          { dur: 14, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['Парсинг в Worker (0 ms UI)', 'Parsed in Worker (0 ms UI)'], e: ['Интерфейс сохранил 60 FPS, пока Worker разбирал JSON.', 'UI stayed at 60 FPS while Worker parsed JSON.'], main: [{ label: 'UI 60 FPS', tag: 'free', tone: 'ok' }], worker: [{ label: 'JSON.parse', tag: '14ms', tone: 'ok' }], diffs: [{ path: 'thread', kind: 'updated', ru: '0 ms блокировки UI', en: '0 ms UI blocking' }] },
        ]
      : [
          { dur: 85, actor: 'Main Thread', edge: 0, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['Main Thread завис (85 ms)', 'Main Thread frozen (85 ms)'], e: ['Клики и анимации остановились на время JSON.parse.', 'Clicks and animations froze during synchronous JSON.parse.'], main: [{ label: 'JSON.parse', tag: 'JANK 85ms', tone: 'error' }], blocks: 1, diffs: [{ path: 'ui', kind: 'added', ru: 'фриз UI 85 ms', en: 'UI jank 85 ms' }] },
        ],
  },
  {
    id: 'structured-clone-cost', level: 3, order: 12, category: 'edge', scenario: 'structured_clone', defaultEnabled: false,
    title: ['postMessage (Structured Clone)', 'postMessage (Structured Clone)'],
    summary: ['Копирование больших объектов между потоками тратит CPU и удваивает память.', 'Cloning large objects across threads burns CPU and doubles RAM.'],
    flagLabel: ['Компактный payload (vs 50 MB)', 'Compact payload (vs 50 MB)'],
    mechanics: [['postMessage по умолчанию глубоко копирует объект.', 'При 50 MB это стоит 40-80 ms на сериализацию.'], ['Default postMessage deep-clones the payload.', 'A 50 MB object costs 40-80 ms of CPU and RAM spike.']],
    gotcha: ['Функции, DOM-узлы и замыкания не сериализуются (DataCloneError).', 'Functions and DOM nodes throw DataCloneError.'],
    takeaway: ['Шлите минимум полей или переходите на Transferable Objects.', 'Send minimal diffs or switch to Transferable Objects.'],
    code: 'worker.postMessage(largeObj); // глубокая копия',
    build: (opt) => opt
      ? [
          { dur: 4, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['Мини-пейлоад (200 KB, 4 ms)', 'Tiny payload (200 KB, 4 ms)'], e: ['Переданы только нужные поля: память почти не выросла.', 'Only needed fields copied: negligible RAM spike.'], worker: [{ label: 'cloned 200KB', tag: '4ms', tone: 'ok' }], mb: 1, diffs: [{ path: 'clone', kind: 'updated', ru: 'копия 200 KB (4 ms)', en: 'cloned 200 KB (4 ms)' }] },
        ]
      : [
          { dur: 48, actor: 'Main Thread', edge: 1, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Клон 50 MB (+50 MB RAM)', 'Clone 50 MB (+50 MB RAM)'], e: ['В памяти одновременно лежат оригинал и копия.', 'Original and cloned buffers coexist, spiking RAM by 50 MB.'], heap: [{ label: '50 + 50 MB', tag: '100 MB', tone: 'error' }], mb: 100, blocks: 1, diffs: [{ path: 'clone', kind: 'added', ru: '+50 MB копия (48 ms)', en: '+50 MB clone (48 ms)' }] },
        ],
  },
  {
    id: 'transferable-zero-copy', level: 3, order: 13, category: 'pattern', scenario: 'transferable',
    title: ['Transferable Objects (Zero-copy)', 'Transferable Objects (Zero-copy)'],
    summary: ['Передаёт владение ArrayBuffer воркеру без копирования байтов.', 'Transfers ArrayBuffer ownership to a worker with zero byte copy.'],
    flagLabel: ['Transferable [buf] (zero-copy)', 'Transferable [buf] (zero-copy)'],
    mechanics: [['Второй аргумент postMessage(msg, [buffer]) отдаёт указатель.', 'В исходном потоке buffer становится detached (byteLength = 0).'], ['Second argument postMessage(msg, [buffer]) hands off the pointer.', 'Sender buffer becomes detached (byteLength = 0).']],
    gotcha: ['После передачи нельзя читать старый buffer в главном потоке.', 'Reading the sender buffer after transfer throws or sees length 0.'],
    takeaway: ['Используйте Transferable для видео, аудио, canvas и бинарных файлов.', 'Use Transferable for media frames and large binary buffers.'],
    code: 'worker.postMessage(buf, [buf.buffer]); // zero-copy',
    build: (opt) => opt
      ? [
          { dur: 1, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['Передача владения (1 ms)', 'Ownership transferred (1 ms)'], e: ['Указатель передан за 1 ms, лишней памяти 0 MB.', 'Pointer transferred in 1 ms with 0 MB extra copy.'], main: [{ label: 'buf: detached', tag: '0 B', tone: 'ok' }], worker: [{ label: 'buf: 50 MB', tag: '1ms', tone: 'ok' }], mb: 50, diffs: [{ path: 'transfer', kind: 'updated', ru: 'zero-copy (1 ms)', en: 'zero-copy (1 ms)' }] },
        ]
      : [
          { dur: 48, actor: 'Heap / Storage', edge: 1, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Копирование 50 MB (48 ms)', 'Copied 50 MB (48 ms)'], e: ['Без transfer list байты копируются, RAM удваивается до 100 MB.', 'Without transfer list RAM doubles to 100 MB over 48 ms.'], heap: [{ label: '2 × 50 MB', tag: 'copy', tone: 'error' }], mb: 100, blocks: 1, diffs: [{ path: 'transfer', kind: 'added', ru: 'копия 100 MB (48 ms)', en: 'copied 100 MB (48 ms)' }] },
        ],
  },
  {
    id: 'shared-array-buffer-atomics', level: 3, order: 14, category: 'edge', scenario: 'shared_array_buffer', defaultEnabled: false,
    title: ['SharedArrayBuffer + Atomics', 'SharedArrayBuffer & Atomics'],
    summary: ['Общая память между главным потоком и воркером без копирования и передачи владения.', 'Shares memory across threads with zero copy or ownership transfer.'],
    flagLabel: ['Atomics.add (синхронно)', 'Atomics.add (atomic)'],
    mechanics: [['Требуются заголовки COOP: same-origin и COEP: require-corp.', 'Atomics предотвращают гонку чтения-записи между потоками.'], ['Requires COOP: same-origin and COEP: require-corp headers.', 'Atomics prevent data races on shared bytes.']],
    gotcha: ['Без Atomics два потока перезапишут соседние инкременты счётчика.', 'Without Atomics, concurrent writes clobber counter updates.'],
    takeaway: ['Берите SharedArrayBuffer для WASM-движков, аудио и видеопотоков.', 'Use SharedArrayBuffer for WASM workers and real-time media.'],
    code: 'Atomics.add(view, 0, 1); // потокобезопасный инкремент',
    build: (opt) => opt
      ? [{ dur: 2, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['Atomics: 0 потерь (2 ms)', 'Atomics: 0 lost writes'], e: ['Оба потока обновили общий счётчик точно без копирования.', 'Both threads incremented the shared cell atomically.'], worker: [{ label: 'SAB shared', tag: 'atomic', tone: 'ok' }], mb: 4, diffs: [{ path: 'sab', kind: 'updated', ru: 'потокобезопасная память', en: 'atomic shared memory' }] }]
      : [{ dur: 12, actor: 'Heap / Storage', edge: 1, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Data race на буфере', 'Data race on buffer'], e: ['Без Atomics часть инкрементов перезаписалась между потоками.', 'Non-atomic updates lost concurrent increments.'], heap: [{ label: 'race count', tag: 'corrupt', tone: 'error' }], mb: 4, leaks: 1, diffs: [{ path: 'sab', kind: 'added', ru: 'гонка записи в SAB', en: 'SAB data race' }] }],
  },
  {
    id: 'shared-worker-single-socket', level: 3, order: 15, category: 'pattern', scenario: 'shared_worker_hub',
    title: ['SharedWorker (1 сокет на вкладки)', 'SharedWorker single socket'],
    summary: ['Делит одно WebSocket-соединение между всеми открытыми вкладками одного домена.', 'Multiplexes one WebSocket connection across all open same-origin tabs.'],
    flagLabel: ['SharedWorker hub', 'SharedWorker hub'],
    mechanics: [['Первая вкладка запускает SharedWorker и открывает WS.', 'Новые вкладки подключаются через MessagePort без лишних сокетов.'], ['First tab boots SharedWorker and opens the WS.', 'Additional tabs attach via MessagePort.']],
    gotcha: ['Если вкладка открывает WS напрямую, 10 вкладок создадут 10 соединений на сервер.', 'Direct per-tab sockets multiply backend fan-out by open tab count.'],
    takeaway: ['Используйте SharedWorker для дешёвого мультиплексирования live-соединений.', 'Use SharedWorker to deduplicate live sockets across tabs.'],
    code: 'const sw = new SharedWorker("/ws-hub.js");\nsw.port.start();',
    build: (opt) => opt
      ? [{ dur: 8, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['1 WS на 5 вкладок', '1 WS for 5 tabs'], e: ['Все вкладки получают события через один общий порт.', 'All 5 tabs share a single upstream socket.'], worker: [{ label: '1 socket', tag: '5 tabs', tone: 'ok' }], diffs: [{ path: 'ws', kind: 'updated', ru: 'экономия 4 сокетов', en: '4 sockets saved' }] }]
      : [{ dur: 28, actor: 'Main Thread', edge: 0, edgeTone: 'warn', lane: 'Main Thread', tone: 'warn', t: ['5 дублирующихся сокетов', '5 duplicate sockets'], e: ['Каждая открытая вкладка держит собственное соединение и опрос.', 'Every tab opens its own duplicate socket to origin.'], main: [{ label: '5 WS open', tag: 'waste', tone: 'warn' }], blocks: 1, diffs: [{ path: 'ws', kind: 'added', ru: 'лишняя нагрузка на сервер', en: '5x socket fan-out' }] }],
  },
  {
    id: 'localstorage-sync-block', level: 4, order: 16, category: 'bug', scenario: 'localstorage_block',
    title: ['localStorage (синхронный блок)', 'localStorage sync block'],
    summary: ['Синхронная запись больших строк тормозит главный поток и ограничена ~5 MB.', 'Synchronous large writes stall the main thread (~5 MB quota).'],
    flagLabel: ['Асинхронная запись (IndexedDB)', 'Async write (IndexedDB)'],
    mechanics: [['localStorage.setItem блокирует JS до сброса на диск.', 'При переполнении 5 MB кидается QuotaExceededError.'], ['localStorage.setItem blocks JS while serializing to disk.', 'Exceeding ~5 MB throws QuotaExceededError.']],
    gotcha: ['Никогда не храните JWT refresh-токены или многомегабайтные списки в localStorage.', 'Never store large datasets or sensitive tokens in localStorage.'],
    takeaway: ['localStorage только для мелких настроек (тема, язык).', 'Reserve localStorage for tiny preferences (theme, locale).'],
    code: 'localStorage.setItem("theme", "dark"); // ок (< 1 KB)',
    build: (opt) => opt
      ? [
          { dur: 5, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Неблокирующая запись (5 ms)', 'Non-blocking write (5 ms)'], e: ['Большие данные ушли в асинхронное хранилище без фриза UI.', 'Large payload stored asynchronously with zero UI stall.'], main: [{ label: 'UI 60 FPS', tag: 'free', tone: 'ok' }], heap: [{ label: 'IDB async', tag: '4 MB', tone: 'ok' }], mb: 4, diffs: [{ path: 'storage', kind: 'updated', ru: 'UI свободен (0 ms блока)', en: 'UI unblocked (0 ms)' }] },
        ]
      : [
          { dur: 52, actor: 'Main Thread', edge: 0, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['Фриз setItem (52 ms)', 'Blocked setItem (52 ms)'], e: ['Синхронная запись 4 MB заблокировала кадры и события ввода.', 'Synchronous 4 MB write froze rendering and input for 52 ms.'], main: [{ label: 'setItem 4MB', tag: 'BLOCKED', tone: 'error' }], mb: 4, blocks: 1, diffs: [{ path: 'storage', kind: 'added', ru: 'блок главного потока 52 ms', en: 'main thread stall 52 ms' }] },
        ],
  },
  {
    id: 'indexeddb-async-tx', level: 4, order: 17, category: 'pattern', scenario: 'indexeddb_async',
    title: ['IndexedDB (асинхронная транзакция)', 'IndexedDB async transaction'],
    summary: ['Хранит десятки и сотни мегабайт без блокировки главного потока.', 'Stores large structured datasets asynchronously without UI jank.'],
    flagLabel: ['IndexedDB транзакция', 'IndexedDB transaction'],
    mechanics: [['Чтение и запись идут через транзакции и индексы.', 'События и рендер остаются плавными во время I/O.'], ['Reads and writes execute via async transactions and indexes.', 'Rendering and input stay smooth during disk I/O.']],
    gotcha: ['Хранилище может очищаться браузером при нехватке диска (используйте persist()).', 'Browser may evict storage under disk pressure.'],
    takeaway: ['Используйте IndexedDB (через idb/Dexie) для offline-данных и кэшей.', 'Use IndexedDB for offline-first datasets.'],
    code: 'const tx = db.transaction("items", "readwrite");\ntx.objectStore("items").put(payload);',
    build: (opt) => opt
      ? [
          { dur: 12, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['IDB put 20 MB (асинхронно)', 'IDB put 20 MB (async)'], e: ['Диск записан в фоне, UI продолжил рисовать 60 FPS.', 'Disk flushed asynchronously while UI kept 60 FPS.'], main: [{ label: 'UI responsive', tag: 'ok', tone: 'ok' }], heap: [{ label: 'IndexedDB', tag: '20 MB', tone: 'ok' }], mb: 20, diffs: [{ path: 'idb', kind: 'added', ru: '20 MB без блокировки', en: '20 MB non-blocking' }] },
        ]
      : [
          { dur: 70, actor: 'Main Thread', edge: 0, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['QuotaExceeded / блок (70 ms)', 'QuotaExceeded / stall (70 ms)'], e: ['localStorage не вмещает 20 MB и тормозит JS-поток.', 'localStorage cannot hold 20 MB and stalls the main thread.'], heap: [{ label: 'QuotaError', tag: 'FAIL', tone: 'error' }], blocks: 1, diffs: [{ path: 'idb', kind: 'added', ru: 'превышена квота 5 MB', en: '5 MB quota exceeded' }] },
        ],
  },
  {
    id: 'opfs-worker-sync-handle', level: 4, order: 18, category: 'pattern', scenario: 'opfs_fast_io',
    title: ['OPFS (быстрый I/O в Worker)', 'OPFS fast file I/O in Worker'],
    summary: ['Origin Private File System даёт синхронную запись файлов внутри Worker без фризов UI.', 'OPFS grants fast synchronous file handles inside Workers without blocking UI.'],
    flagLabel: ['OPFS в Worker', 'OPFS in Worker'],
    mechanics: [['createSyncAccessHandle() работает только в Web Worker.', 'SQLite WASM и видеоредакторы пишут бинарные файлы с близкой к нативной скоростью.'], ['createSyncAccessHandle() runs strictly inside Workers.', 'Delivers near-native binary throughput for WASM DBs and media.']],
    gotcha: ['Большие бинарные записи в IndexedDB заметно медленнее из-за транзакций и копий.', 'Heavy binary writes in IndexedDB incur transaction overhead.'],
    takeaway: ['Выбирайте OPFS для крупных локальных файлов, SQLite WASM и медиа-кэшей.', 'Use OPFS for large local binaries and embedded SQLite WASM.'],
    code: 'const handle = await fileHandle.createSyncAccessHandle();\nhandle.write(chunk);',
    build: (opt) => opt
      ? [{ dur: 7, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['OPFS запись 16 MB (7 ms)', 'OPFS write 16 MB (7 ms)'], e: ['Быстрая блочная запись в воркере без задержек интерфейса.', 'Fast block write inside Worker with zero UI stall.'], worker: [{ label: 'OPFS sync', tag: '7ms', tone: 'ok' }], mb: 16, diffs: [{ path: 'io', kind: 'updated', ru: 'запись 16 MB за 7 ms', en: 'wrote 16 MB in 7 ms' }] }]
      : [{ dur: 46, actor: 'Heap / Storage', edge: 0, edgeTone: 'warn', lane: 'Heap / Storage', tone: 'warn', t: ['IDB запись 16 MB (46 ms)', 'IDB write 16 MB (46 ms)'], e: ['Сериализация и транзакция IndexedDB заняли в 6x больше времени.', 'IndexedDB overhead ran 6x slower for raw binary chunks.'], heap: [{ label: 'IDB blob', tag: '46ms', tone: 'warn' }], mb: 16, blocks: 1, diffs: [{ path: 'io', kind: 'added', ru: 'медленная запись в IDB', en: 'slow IDB write' }] }],
  },
  {
    id: 'storage-quota-estimate', level: 4, order: 19, category: 'edge', scenario: 'storage_quota_estimate', defaultEnabled: false,
    title: ['Квота хранилища и eviction', 'Storage quota & eviction'],
    summary: ['navigator.storage.estimate() следит за расходом диска до срабатывания тихой очистки.', 'navigator.storage.estimate() tracks quota before browsers evict offline caches.'],
    flagLabel: ['Проверка квоты + persist()', 'Check quota + persist()'],
    mechanics: [['При заполнении диска браузер чистит origin по политике LRU.', 'Запрос estimate() помогает заранее удалить старые оффлайн-кэши.'], ['Under disk pressure browsers evict origin storage LRU.', 'Checking estimate() lets apps prune stale caches proactively.']],
    gotcha: ['Нельзя полагаться на кэш как на единственную копию данных без флага persisted.', 'Never treat non-persisted storage as permanent data.'],
    takeaway: ['Удаляйте устаревшие Cache Storage бакеты при обновлении Service Worker.', 'Prune old Cache Storage buckets during SW activate.'],
    code: 'const { usage, quota } = await navigator.storage.estimate();',
    build: (opt) => opt
      ? [{ dur: 5, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['Очищены старые бакеты (18% квоты)', 'Pruned old caches (18% quota)'], e: ['Офлайн-данные защищены от аварийного удаления браузером.', 'Offline data stays safely inside quota headroom.'], heap: [{ label: '18% used', tag: 'safe', tone: 'ok' }], mb: 18, diffs: [{ path: 'quota', kind: 'removed', ru: 'старые кэши очищены', en: 'old buckets pruned' }] }]
      : [{ dur: 24, actor: 'Heap / Storage', edge: 0, edgeTone: 'error', lane: 'Heap / Storage', tone: 'error', t: ['Переполнение: eviction (98%)', 'Full quota: eviction (98%)'], e: ['Браузер стёр весь Cache Storage и оффлайн-состояние приложения.', 'Browser evicted Cache Storage and wiped offline state.'], heap: [{ label: 'EVICTED', tag: '98%', tone: 'error' }], mb: 98, leaks: 1, diffs: [{ path: 'quota', kind: 'added', ru: 'сброс хранилища браузером', en: 'origin storage evicted' }] }],
  },
  {
    id: 'httponly-cookie-vs-storage', level: 4, order: 20, category: 'bug', scenario: 'cookie_vs_storage',
    title: ['HttpOnly Cookie vs localStorage', 'HttpOnly Cookie vs localStorage'],
    summary: ['JWT в localStorage читается XSS-скриптом, а HttpOnly cookie скрыт от JS.', 'XSS reads JWT from localStorage; HttpOnly cookie stays hidden from JS.'],
    flagLabel: ['HttpOnly; Secure; SameSite', 'HttpOnly; Secure; SameSite'],
    mechanics: [['Браузер сам прикрепляет cookie к запросам.', 'document.cookie и любой сторонний скрипт не видят значение токена.'], ['Browser sends cookie automatically.', 'JS and injected scripts cannot read the token value.']],
    gotcha: ['JWT в localStorage утекает при любой XSS-уязвимости в зависимости или разметке.', 'Tokens in localStorage can be read by any XSS payload.'],
    takeaway: ['Храните сессионные токены в HttpOnly cookie, а не в localStorage.', 'Store session tokens inside HttpOnly cookies, not localStorage.'],
    code: 'Set-Cookie: sid=abc; HttpOnly; Secure; SameSite=Lax; Path=/',
    build: (opt) => opt
      ? [{ dur: 4, actor: 'Heap / Storage', edge: 0, edgeTone: 'ok', lane: 'Heap / Storage', tone: 'ok', t: ['XSS не прочитал HttpOnly', 'XSS blocked from HttpOnly'], e: ['Токен невидим для JS: кража сессии через localStorage невозможна.', 'Token hidden from JS; exfiltration blocked.'], heap: [{ label: 'HttpOnly', tag: 'safe', tone: 'ok' }], diffs: [{ path: 'auth', kind: 'updated', ru: 'токен защищён от XSS', en: 'token shielded from XSS' }] }]
      : [{ dur: 14, actor: 'Main Thread', edge: 0, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['XSS украл JWT из localStorage', 'XSS stole JWT from storage'], e: ['Вредоносный скрипт вызвал localStorage.getItem("token").', 'Injected script read localStorage.getItem("token").'], main: [{ label: 'token leaked', tag: 'XSS', tone: 'error' }], leaks: 1, diffs: [{ path: 'auth', kind: 'added', ru: 'утечка сессии через XSS', en: 'session stolen via XSS' }] }],
  },
  {
    id: 'broadcast-channel-sync', level: 5, order: 21, category: 'pattern', scenario: 'broadcast_channel',
    title: ['BroadcastChannel (вкладки)', 'BroadcastChannel tab sync'],
    summary: ['Рассылает logout или инвалидацию кэша во все открытые вкладки домена.', 'Broadcasts logout or cache invalidation to all same-origin tabs.'],
    flagLabel: ['BroadcastChannel включён', 'BroadcastChannel enabled'],
    mechanics: [['Вкладка A публикует { type: "LOGOUT" }.', 'Вкладка B получает сообщение без обращения к серверу.'], ['Tab A posts { type: "LOGOUT" }.', 'Tab B updates immediately without polling the origin.']],
    gotcha: ['Отправляющая вкладка сама не получает собственное сообщение.', 'The sending tab does not receive its own broadcast.'],
    takeaway: ['Закрывайте channel.close() при размонтировании приложения.', 'Close channels cleanly on teardown.'],
    code: 'const ch = new BroadcastChannel("auth");\nch.postMessage({ type: "LOGOUT" });',
    build: (opt) => opt
      ? [
          { dur: 3, actor: 'Main Thread', edge: 0, edgeTone: 'ok', lane: 'Main Thread', tone: 'ok', t: ['Все вкладки разлогинены', 'All tabs logged out'], e: ['BroadcastChannel доставил событие во вкладку B за 3 ms.', 'BroadcastChannel synced Tab B in 3 ms with zero polling.'], main: [{ label: 'Tab A: logout', tag: 'sent', tone: 'ok' }, { label: 'Tab B: logout', tag: '3ms', tone: 'ok' }], diffs: [{ path: 'tabs', kind: 'updated', ru: 'синхронизировано (3 ms)', en: 'synced (3 ms)' }] },
        ]
      : [
          { dur: 40, actor: 'Heap / Storage', edge: 0, edgeTone: 'warn', lane: 'Heap / Storage', tone: 'warn', t: ['Вкладка B устарела', 'Tab B remains stale'], e: ['Без BroadcastChannel вкладка B продолжает показывать чужой профиль до F5.', 'Without BroadcastChannel, Tab B shows stale auth until reload.'], main: [{ label: 'Tab A: logout', tag: 'ok', tone: 'ok' }, { label: 'Tab B: stale', tag: 'risk', tone: 'error' }], leaks: 1, diffs: [{ path: 'tabs', kind: 'added', ru: 'рассинхрон вкладок', en: 'tabs out of sync' }] },
        ],
  },
  {
    id: 'storage-event-vs-broadcast', level: 5, order: 22, category: 'basics', scenario: 'storage_event_sync',
    title: ['Событие storage между вкладками', 'storage event cross-tab sync'],
    summary: ['Браузер уведомляет другие вкладки о смене localStorage без таймеров опроса.', 'Browser fires storage events in sibling tabs when localStorage mutates.'],
    flagLabel: ['Подписка window.storage', 'window.storage listener'],
    mechanics: [['Смена темы в вкладке A триггерит событие storage во вкладке B.', 'На самой вкладке A это событие не вызывается.'], ['Theme write in Tab A triggers storage event in Tab B.', 'The originating tab does not receive its own event.']],
    gotcha: ['Событие не срабатывает, если записать то же самое значение или менять sessionStorage.', 'Identical values and sessionStorage do not emit storage events.'],
    takeaway: ['Для темы и простых флагов хватает storage; для сложных событий берите BroadcastChannel.', 'Use storage event for prefs; BroadcastChannel for rich events.'],
    code: 'window.addEventListener("storage", (e) => { if (e.key === "theme") sync(e.newValue); });',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Main Thread', edge: 0, edgeTone: 'ok', lane: 'Main Thread', tone: 'ok', t: ['Вкладка B обновила тему', 'Tab B synced theme'], e: ['Событие storage сработало сразу без polling.', 'storage event updated sibling tab with zero polling.'], main: [{ label: 'theme: dark', tag: 'synced', tone: 'ok' }], diffs: [{ path: 'tabs', kind: 'updated', ru: 'тема синхронизирована', en: 'theme synced' }] }]
      : [{ dur: 30, actor: 'Heap / Storage', edge: 0, edgeTone: 'warn', lane: 'Heap / Storage', tone: 'warn', t: ['Рассинхрон темы до F5', 'Theme stale until reload'], e: ['Без слушателя соседняя вкладка не узнает о смене настройки.', 'Sibling tab stays out of sync until manually reloaded.'], heap: [{ label: 'stale pref', tag: 'old', tone: 'warn' }], leaks: 1, diffs: [{ path: 'tabs', kind: 'added', ru: 'рассинхрон UI между вкладками', en: 'tabs out of sync' }] }],
  },
  {
    id: 'sw-cache-vs-network', level: 5, order: 23, category: 'pattern', scenario: 'sw_strategy',
    title: ['SW: Cache First vs Network First', 'SW: Cache First vs Network First'],
    summary: ['Service Worker перехватывает fetch и поддерживает работу приложения offline.', 'Service Worker intercepts fetch to serve apps offline.'],
    flagLabel: ['Cache First (offline ok)', 'Cache First (offline ok)'],
    mechanics: [['Cache First отдаёт ассет из Cache Storage без сети.', 'Network First пробует сервер и падает в кэш только при сбое.'], ['Cache First replies from Cache Storage offline.', 'Network First tries origin and falls back to cache on error.']],
    gotcha: ['Cache First на API без ревалидации покажет устаревшие данные.', 'Cache First on dynamic APIs risks stale data.'],
    takeaway: ['Cache First для статики, Network First для HTML и API.', 'Cache First for static assets; Network First for HTML/APIs.'],
    code: 'event.respondWith(\n  caches.match(req).then((hit) => hit || fetch(req))\n);',
    build: (opt) => opt
      ? [
          { dur: 4, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['SW Cache hit (offline OK)', 'SW Cache hit (offline OK)'], e: ['Service Worker вернул shell из Cache Storage за 4 ms без интернета.', 'Service Worker served app shell in 4 ms while offline.'], worker: [{ label: 'Cache Storage', tag: 'hit 4ms', tone: 'ok' }], main: [{ label: 'app loaded', tag: 'offline', tone: 'ok' }], diffs: [{ path: 'sw', kind: 'updated', ru: 'offline hit (4 ms)', en: 'offline hit (4 ms)' }] },
        ]
      : [
          { dur: 45, actor: 'Worker Thread', edge: 1, edgeTone: 'error', lane: 'Main Thread', tone: 'error', t: ['Нет сети: ошибка загрузки', 'Offline: fetch failed'], e: ['Без кэш-стратегии offline пользователь видит страницу ошибки.', 'Without cache fallback, offline users hit network error.'], main: [{ label: 'ERR_OFFLINE', tag: 'fail', tone: 'error' }], blocks: 1, diffs: [{ path: 'sw', kind: 'added', ru: 'ошибка offline', en: 'offline failure' }] },
        ],
  },
  {
    id: 'sw-lifecycle-skip-waiting', level: 5, order: 24, category: 'edge', scenario: 'sw_lifecycle', defaultEnabled: false,
    title: ['SW lifecycle и skipWaiting', 'SW lifecycle & skipWaiting'],
    summary: ['Новый Service Worker ждёт закрытия старых вкладок без skipWaiting().', 'New Service Worker waits until old tabs close without skipWaiting().'],
    flagLabel: ['self.skipWaiting() + claim', 'self.skipWaiting() + claim'],
    mechanics: [['Установка -> Waiting (пока открыты старые вкладки) -> Activated.', 'skipWaiting() переводит новую версию в активную сразу.'], ['Install -> Waiting (while old tabs live) -> Activated.', 'skipWaiting() promotes the new worker right away.']],
    gotcha: ['Резкая активация может поломать lazy-чанки старой уже открытой вкладки.', 'Forcing activation can mismatch lazy chunks on open tabs.'],
    takeaway: ['Показывайте баннер "Доступно обновление" перед активацией.', 'Prompt users to reload before claiming active tabs.'],
    code: 'self.addEventListener("install", () => self.skipWaiting());',
    build: (opt) => opt
      ? [
          { dur: 6, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['SW v2 активирован сразу', 'SW v2 activated right away'], e: ['skipWaiting() + clients.claim() переключили вкладки на v2.', 'skipWaiting() + clients.claim() promoted v2 cleanly.'], worker: [{ label: 'SW v2', tag: 'activated', tone: 'ok' }], diffs: [{ path: 'sw', kind: 'updated', ru: 'статус: activated (v2)', en: 'state: activated (v2)' }] },
        ]
      : [
          { dur: 45, actor: 'Worker Thread', edge: 1, edgeTone: 'warn', lane: 'Worker Thread', tone: 'warn', t: ['SW v2 застрял в waiting', 'SW v2 stuck in waiting'], e: ['Пока открыта старая вкладка, пользователи сидят на v1.', 'Old open tabs keep serving SW v1 while v2 sits waiting.'], worker: [{ label: 'SW v2', tag: 'waiting', tone: 'warn' }], main: [{ label: 'Tab on v1', tag: 'stale', tone: 'warn' }], leaks: 1, diffs: [{ path: 'sw', kind: 'added', ru: 'ожидание закрытия вкладок', en: 'waiting for tab close' }] },
        ],
  },
  {
    id: 'sw-navigation-preload', level: 5, order: 25, category: 'pattern', scenario: 'sw_navigation_preload',
    title: ['SW Navigation Preload', 'SW Navigation Preload'],
    summary: ['Стартует сетевой GET HTML одновременно с запуском спящего Service Worker.', 'Starts HTML navigation fetch in parallel with booting an idle Service Worker.'],
    flagLabel: ['navigationPreload.enable()', 'navigationPreload.enable()'],
    mechanics: [['После простоя браузер выгружает Service Worker из памяти.', 'Navigation Preload убирает 50-150 ms задержки пробуждения перед запросом.'], ['Idle Service Workers terminate and must boot on navigation.', 'Navigation Preload overlaps boot time with origin fetch.']],
    gotcha: ['Если SW отдаёт ответ из кэша, предзагруженный поток стоит корректно пропускать.', 'Only consume preloadResponse when hitting the network path.'],
    takeaway: ['Включайте navigationPreload на SSR-сайтах с активным Service Worker.', 'Enable navigationPreload on SSR sites using Service Workers.'],
    code: 'await self.registration.navigationPreload.enable();',
    build: (opt) => opt
      ? [{ dur: 45, actor: 'Worker Thread', edge: 1, edgeTone: 'ok', lane: 'Worker Thread', tone: 'ok', t: ['Boot SW + GET параллельно', 'SW boot + GET in parallel'], e: ['Сеть пошла сразу при переходе: сэкономлены 60 ms запуска воркера.', 'Fetch began immediately while SW booted (saved 60 ms).'], worker: [{ label: 'preloadResponse', tag: '45ms', tone: 'ok' }], diffs: [{ path: 'sw', kind: 'updated', ru: 'перекрыт старт SW', en: 'SW boot overlapped' }] }]
      : [{ dur: 105, actor: 'Worker Thread', edge: 1, edgeTone: 'warn', lane: 'Main Thread', tone: 'warn', t: ['Ожидание старта SW (105 ms)', 'Waited for SW boot (105 ms)'], e: ['Браузер ждал пробуждения воркера перед отправкой GET HTML.', 'Browser stalled sending GET HTML until SW booted.'], main: [{ label: 'SW cold start', tag: '105ms', tone: 'warn' }], blocks: 1, diffs: [{ path: 'sw', kind: 'added', ru: 'холодный старт SW +60 ms', en: '+60 ms SW boot penalty' }] }],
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
  cols: [d.main ?? [], d.heap ?? [], d.worker ?? []],
  deltas: [d.mb ?? 0, d.leaks ?? 0, d.blocks ?? 0],
  diffs: d.diffs,
});

const PREVIEW_META: Partial<Record<MemoryWorkersScenarioId, PipelinePreviewMeta>> = {
  listener_leak: { heap: { okLabel: 'cleanup: 0 retained', badPrefix: 'Listener #', badSuffix: ' (12 MB)' } },
  detached_dom: { heap: { okLabel: 'cleanup: 0 retained', badPrefix: 'Detached div #' } },
  weakmap: { heap: { okLabel: 'WeakMap: auto-evicted', badPrefix: 'Map ref #' } },
  closure_scope_leak: { heap: { okLabel: 'buf = null (freed)', badPrefix: 'Closure buf #' } },
  timer_interval_leak: { heap: { okLabel: 'clearInterval: 0 timers', badPrefix: 'Zombie interval #' } },
  console_log_leak: { heap: { okLabel: 'log id only (0 MB)', badPrefix: 'Console obj #' } },
  weakref_finalization: { heap: { okLabel: 'WeakRef: GC reclaimed', badPrefix: 'Strong Map #' } },
  bounded_lru_cache: { heap: { okLabel: 'LRU cap: 50 max', badPrefix: 'Cached page #', badStep: 400 } },
  generational_gc: {
    card: {
      bar: 'V8 GC',
      onBadge: ['Minor 2 ms', 'Minor 2 ms'],
      offBadge: ['STW 32 ms', 'STW 32 ms'],
      onMsg: ['Временный массив очищен в Young Space за 2 ms.', 'Short-lived array swept cheaply in Young Gen.'],
      offMsg: ['Буфер в Old Space вызвал паузу Major GC 32 ms.', 'Promoted buffer forced 32 ms Major GC pause.'],
    },
  },
  shared_array_buffer: {
    card: {
      bar: 'SAB + Atomics',
      onBadge: ['atomic ok', 'atomic ok'],
      offBadge: ['data race', 'data race'],
      onMsg: ['Оба потока обновили общий счётчик без гонки.', 'Shared counter updated safely across threads.'],
      offMsg: ['Без Atomics часть инкрементов перезаписалась.', 'Non-atomic writes lost concurrent increments.'],
    },
  },
  shared_worker_hub: {
    card: {
      bar: 'WS sockets',
      onBadge: ['1 / 5 tabs', '1 / 5 tabs'],
      offBadge: ['5 sockets', '5 sockets'],
      onMsg: ['5 вкладок делят 1 WebSocket через SharedWorker.', '5 tabs share a single WebSocket through hub.'],
      offMsg: ['Каждая вкладка открыла отдельный лишний WS.', 'Every open tab created its own duplicate WS.'],
    },
  },
  opfs_fast_io: {
    card: {
      bar: '16 MB I/O',
      onBadge: ['OPFS 7 ms', 'OPFS 7 ms'],
      offBadge: ['IDB 46 ms', 'IDB 46 ms'],
      onMsg: ['OPFS в Worker пишет бинарный файл в 6x быстрее.', 'Sync OPFS handle inside Worker writes 6x faster.'],
      offMsg: ['Транзакция IndexedDB замедлила запись до 46 ms.', 'IndexedDB transaction overhead slowed raw write.'],
    },
  },
  storage_quota_estimate: {
    card: {
      bar: 'quota',
      onBadge: ['18% safe', '18% safe'],
      offBadge: ['98% EVICT', '98% EVICT'],
      onMsg: ['Старые кэши очищены: офлайн-данные в безопасности.', 'Old buckets pruned; offline cache protected.'],
      offMsg: ['Переполнение квоты вызвало тихий сброс кэша.', 'Full quota triggered silent browser eviction.'],
    },
  },
  cookie_vs_storage: {
    card: {
      bar: 'XSS probe',
      onBadge: ['HttpOnly', 'HttpOnly'],
      offBadge: ['JWT leak', 'JWT leak'],
      onMsg: ['HttpOnly cookie недоступен для JS и XSS.', 'HttpOnly cookie stays invisible to JS and XSS.'],
      offMsg: ['XSS-скрипт прочитал JWT из localStorage.', 'Injected script read JWT from localStorage.'],
    },
  },
  storage_event_sync: {
    card: {
      bar: 'Tab A -> B',
      onBadge: ['synced', 'synced'],
      offBadge: ['stale', 'stale'],
      onMsg: ['Событие storage обновило тему во вкладке B.', 'window.storage synced theme into sibling tab.'],
      offMsg: ['Вкладка B осталась старой до перезагрузки.', 'Sibling tab stayed stale until manual reload.'],
    },
  },
  sw_navigation_preload: {
    card: {
      bar: 'SW + GET',
      onBadge: ['45 ms', '45 ms'],
      offBadge: ['105 ms', '105 ms'],
      onMsg: ['GET HTML шёл параллельно с запуском воркера.', 'HTML fetch ran in parallel with SW cold boot.'],
      offMsg: ['Переход ждал пробуждения SW лишние 60 ms.', 'Navigation stalled 60 ms waiting for SW boot.'],
    },
  },
};

const api = createPipelineModule<MemoryWorkersScenarioId>({
  id: 'memory-storage-workers',
  moduleTitle: ['Память и Workers', 'Memory & Workers'],
  lanes: LANES,
  columns: ['Main Thread', 'Heap / Storage', 'Worker Thread'],
  metricKeys: ['RAM MB', 'Leaks', 'UI blocks'],
  initActor: 'Main Thread',
  initHint: {
    on: [
      'Флаг «{flag}» включён. Нажмите Пуск или двигайте курсор, чтобы увидеть поведение памяти и потоков.',
      'Flag "{flag}" is enabled. Press Play or scrub to inspect memory and threads.',
    ],
    off: [
      'Флаг «{flag}» выключен. Сравните утечки, расход памяти и блокировку UI.',
      'Flag "{flag}" is disabled. Compare leaks, RAM usage, and UI blocking.',
    ],
  },
  scenarios: SCENARIOS.map((s) => ({
    ...s,
    preview: PREVIEW_META[s.scenario],
    build: (opt) => s.build(opt).map(toStep),
  })),
});

export const MEMORY_WORKERS_PRESETS = api.presets;
export const validateMemoryWorkersInput = api.validateInput;
export const getMemoryWorkersFlagLabel = api.getFlagLabel;
export const runMemoryWorkersEngine = api.run;
export const translateMemoryWorkers = api.translate;
export const getMemoryWorkersTheory = api.getTheory;
export const memoryWorkersModule = api.module;
