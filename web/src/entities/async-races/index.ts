import {
  createPipelineModule,
  type LessonLevel,
  type PipelinePreviewMeta,
  type PipelineStepDef,
  type PipelineTone,
} from '@shared/lib';

export type AsyncRacesScenarioId =
  | 'search_race'
  | 'abort_controller'
  | 'ignore_flag'
  | 'debounce'
  | 'throttle'
  | 'double_submit'
  | 'promise_all'
  | 'promise_all_settled'
  | 'promise_race_timeout'
  | 'concurrency_pool'
  | 'short_polling'
  | 'realtime_compare'
  | 'request_seq_token'
  | 'leading_vs_trailing'
  | 'retry_jitter'
  | 'optimistic_rollback_race'
  | 'unmount_setstate_guard'
  | 'single_flight_refresh'
  | 'promise_any_mirrors'
  | 'promise_all_abort'
  | 'circuit_breaker'
  | 'queue_backpressure'
  | 'sse_last_event_id'
  | 'ws_heartbeat_ping'
  | 'offline_mutation_queue';

export interface AsyncRacesInput {
  presetId?: string;
  scenario: AsyncRacesScenarioId;
  flags?: Record<string, boolean>;
}

const LANES = ['Input', 'Scheduler', 'Network', 'UI State'];

interface StepDef {
  dur: number;
  actor: string;
  edge?: number;
  edgeTone?: PipelineTone;
  lane: string;
  tone: PipelineTone;
  t: [string, string];
  e: [string, string];
  inp?: { label: string; tag?: string; tone?: PipelineTone }[];
  sch?: { label: string; tag?: string; tone?: PipelineTone }[];
  net?: { label: string; tag?: string; tone?: PipelineTone }[];
  ui?: { label: string; tag?: string; tone?: PipelineTone }[];
  reqs?: number;
  aborted?: number;
  stale?: number;
  diffs?: { path: string; kind: 'added' | 'removed' | 'updated'; ru: string; en: string }[];
}

interface Meta {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'pattern' | 'bug' | 'edge';
  scenario: AsyncRacesScenarioId;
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
    id: 'search-race-condition', level: 1, order: 1, category: 'bug', scenario: 'search_race',
    title: ['Race Condition в поиске', 'Search race condition'],
    summary: ['Медленный ответ "re" приходит позже "react" и перезаписывает свежий UI.', 'Slow "re" reply arrives after "react" and overwrites fresh UI.'],
    flagLabel: ['Защита от гонки (latest wins)', 'Race guard (latest wins)'],
    mechanics: [['Ввод "re" запускает запрос #1 (медленный, 90 ms).', 'Ввод "react" запускает запрос #2 (быстрый, 30 ms), а старый #1 приходит последним.'], ['Typing "re" sends slow request #1 (90 ms).', 'Typing "react" sends fast #2 (30 ms), then stale #1 resolves last.']],
    gotcha: ['Сетевой порядок ответов никогда не гарантирован.', 'Network responses never guarantee FIFO arrival order.'],
    takeaway: ['Всегда отменяйте прошлый запрос или проверяйте requestId.', 'Always abort previous calls or validate requestId.'],
    code: 'let activeId = 0;\nasync function search(q: string) {\n  const id = ++activeId;\n  const data = await fetchSearch(q);\n  if (id === activeId) setResults(data);\n}',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Input', edge: 0, edgeTone: 'info', lane: 'Input', tone: 'info', t: ['Запросы "re" и "react"', 'Requests "re" and "react"'], e: ['Пользователь быстро дописал "react": актуальным помечен id=2.', 'User typed "react": request id=2 becomes latest.'], inp: [{ label: '"react"', tag: 'id=2', tone: 'info' }], net: [{ label: '#1 "re"', tag: 'slow', tone: 'warn' }, { label: '#2 "react"', tag: 'fast', tone: 'info' }], reqs: 2, diffs: [{ path: 'req', kind: 'added', ru: 'req #1 ("re"), #2 ("react")', en: 'req #1 ("re"), #2 ("react")' }] },
          { dur: 30, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Ответ #2 ("react")', 'Reply #2 ("react")'], e: ['id=2 совпал с activeId: UI показывает результаты для "react".', 'id=2 matches activeId: UI renders "react" results.'], ui: [{ label: 'results: "react"', tag: 'fresh', tone: 'ok' }], diffs: [{ path: 'ui', kind: 'updated', ru: 'UI: "react"', en: 'UI: "react"' }] },
          { dur: 35, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Старый #1 отброшен', 'Stale #1 dropped'], e: ['Пришёл #1 ("re"), но id=1 < activeId=2: перезапись заблокирована.', 'Reply #1 ("re") arrives with id=1 < 2: ignored safely.'], sch: [{ label: 'drop id=1', tag: 'stale', tone: 'ok' }], ui: [{ label: 'results: "react"', tag: 'kept', tone: 'ok' }], aborted: 1, diffs: [{ path: 'race', kind: 'removed', ru: 'ответ #1 отброшен', en: 'reply #1 discarded' }] },
        ]
      : [
          { dur: 25, actor: 'Input', edge: 0, edgeTone: 'info', lane: 'Input', tone: 'info', t: ['Запросы "re" и "react"', 'Requests "re" and "react"'], e: ['Оба запроса ушли в сеть без контроля порядка.', 'Both requests fly concurrently without ordering guard.'], inp: [{ label: '"react"', tag: 'latest', tone: 'info' }], net: [{ label: '#1 "re"', tag: '90ms', tone: 'warn' }, { label: '#2 "react"', tag: '30ms', tone: 'info' }], reqs: 2, diffs: [{ path: 'req', kind: 'added', ru: '2 запроса без защиты', en: '2 unguarded requests' }] },
          { dur: 30, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Ответ #2 ("react")', 'Reply #2 ("react")'], e: ['Быстрый ответ #2 временно показал нужный список "react".', 'Fast #2 briefly renders the right "react" list.'], ui: [{ label: 'results: "react"', tag: 'ok', tone: 'ok' }], diffs: [{ path: 'ui', kind: 'updated', ru: 'UI: "react"', en: 'UI: "react"' }] },
          { dur: 45, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Баг: #1 перезаписал UI', 'Bug: #1 overwrote UI'], e: ['Поздний ответ "re" стёр результаты "react" при актуальном тексте в инпуте.', 'Late "re" response replaced "react" results while input says "react".'], ui: [{ label: 'results: "re"', tag: 'STALE BUG', tone: 'error' }], stale: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'перезапись устаревшим "re"', en: 'overwritten by stale "re"' }] },
        ],
  },
  {
    id: 'abort-controller-race', level: 1, order: 2, category: 'pattern', scenario: 'abort_controller',
    title: ['AbortController', 'AbortController'],
    summary: ['Отменяет устаревший HTTP-запрос при новом вводе и экономит трафик.', 'Aborts the obsolete HTTP request on new input to save bandwidth.'],
    flagLabel: ['ctrl.abort() на новом вводе', 'ctrl.abort() on new input'],
    mechanics: [['Новый ввод вызывает previous.abort().', 'Браузер закрывает поток и отклоняет промис с AbortError.'], ['New input triggers previous.abort().', 'Browser closes the stream and rejects with AbortError.']],
    gotcha: ['Игнорируйте err.name === "AbortError", иначе покажете ложный тост ошибки.', 'Ignore err.name === "AbortError" so users never see fake errors.'],
    takeaway: ['Передавайте signal в каждый fetch внутри useEffect.', 'Pass signal into every fetch inside effects.'],
    code: 'useEffect(() => {\n  const ctrl = new AbortController();\n  fetch(url, { signal: ctrl.signal }).then(setData).catch(() => {});\n  return () => ctrl.abort();\n}, [url]);',
    build: (opt) => opt
      ? [
          { dur: 20, actor: 'Input', edge: 0, edgeTone: 'info', lane: 'Input', tone: 'info', t: ['fetch #1 с AbortSignal', 'fetch #1 with AbortSignal'], e: ['Стартовал запрос #1, контроллер сохранён для отмены.', 'Request #1 launched with attached AbortSignal.'], net: [{ label: '#1', tag: 'in-flight', tone: 'info' }], reqs: 1, diffs: [{ path: 'signal', kind: 'added', ru: 'AbortSignal прикреплён', en: 'AbortSignal attached' }] },
          { dur: 10, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['abort() отменил #1', 'abort() cancelled #1'], e: ['Новый ввод оборвал #1 до скачивания тела и запустил #2.', 'New input aborted #1 before download finished and launched #2.'], sch: [{ label: 'abort #1', tag: 'cancelled', tone: 'ok' }], net: [{ label: '#2', tag: 'active', tone: 'info' }], reqs: 1, aborted: 1, diffs: [{ path: 'net', kind: 'removed', ru: '#1 отменён (AbortError)', en: '#1 aborted (AbortError)' }] },
          { dur: 25, actor: 'UI State', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Ответ #2 применён', 'Reply #2 committed'], e: ['В UI попал только актуальный ответ #2 (55 ms итого).', 'Only the latest reply #2 updates the UI (55 ms total).'], ui: [{ label: 'fresh data #2', tag: 'ok', tone: 'ok' }], diffs: [{ path: 'ui', kind: 'updated', ru: 'свежие данные #2', en: 'fresh data #2' }] },
        ]
      : [
          { dur: 50, actor: 'Network', edge: 2, edgeTone: 'warn', lane: 'Network', tone: 'warn', t: ['Оба запроса доходят до конца', 'Both requests finish'], e: ['Без AbortController старый #1 продолжает качать лишние данные.', 'Without AbortController, stale #1 wastes bandwidth until completion.'], net: [{ label: '#1 + #2', tag: 'wasted', tone: 'warn' }], reqs: 2, diffs: [{ path: 'net', kind: 'added', ru: 'лишний трафик #1', en: 'wasted payload #1' }] },
          { dur: 40, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Поздний #1 перезаписал #2', 'Late #1 overwrote #2'], e: ['Без отмены и проверки ID результат в UI устарел (90 ms).', 'Without abort or ID guard, UI ends up stale (90 ms).'], ui: [{ label: 'stale #1', tag: 'BUG', tone: 'error' }], stale: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'перезапись #1 (90 ms)', en: 'overwritten by #1 (90 ms)' }] },
        ],
  },
  {
    id: 'ignore-flag-request-id', level: 1, order: 3, category: 'pattern', scenario: 'ignore_flag',
    title: ['Флаг ignore / requestId', 'ignore flag / requestId'],
    summary: ['Отбрасывает устаревший ответ, если API или кэш не поддерживает отмену.', 'Discards stale responses when an API cannot be aborted.'],
    flagLabel: ['cleanup: ignore = true', 'cleanup: ignore = true'],
    mechanics: [['useEffect объявляет локальный let ignore = false.', 'При смене зависимости cleanup ставит ignore = true.'], ['Effect declares a local let ignore = false.', 'Cleanup sets ignore = true before the next run.']],
    gotcha: ['Запрос на сервере всё равно выполнится: для экономии сети сочетайте с AbortController.', 'Server still finishes the request; pair with AbortController to save work.'],
    takeaway: ['Используйте ignore для защиты состояния в любом async-эффекте.', 'Use ignore guards to keep effect state consistent.'],
    code: 'let ignore = false;\nload(id).then((res) => { if (!ignore) setUser(res); });\nreturn () => { ignore = true; };',
    build: (opt) => opt
      ? [
          { dur: 30, actor: 'Network', edge: 1, edgeTone: 'info', lane: 'Network', tone: 'info', t: ['Ответ v2 (актуальный)', 'Reply v2 (latest)'], e: ['Эффект #2 активен (ignore=false): UI обновлён до v2.', 'Effect #2 active (ignore=false): UI updated to v2.'], ui: [{ label: 'User v2', tag: 'ok', tone: 'ok' }], reqs: 2, diffs: [{ path: 'ui', kind: 'updated', ru: 'применён User v2', en: 'applied User v2' }] },
          { dur: 25, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Ответ v1 проигнорирован', 'Reply v1 ignored'], e: ['В замыкании #1 флаг ignore=true: setState не вызван.', 'Closure #1 sees ignore=true: setState skipped.'], sch: [{ label: 'ignore=true', tag: 'skip', tone: 'ok' }], ui: [{ label: 'User v2', tag: 'safe', tone: 'ok' }], aborted: 1, diffs: [{ path: 'state', kind: 'removed', ru: 'setState(v1) пропущен', en: 'setState(v1) skipped' }] },
        ]
      : [
          { dur: 30, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Ответ v2 показан', 'Reply v2 rendered'], e: ['Актуальный пользователь v2 временно виден на экране.', 'Current user v2 renders briefly.'], ui: [{ label: 'User v2', tag: 'ok', tone: 'ok' }], reqs: 2, diffs: [{ path: 'ui', kind: 'updated', ru: 'User v2', en: 'User v2' }] },
          { dur: 45, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Ответ v1 перезаписал экран', 'Reply v1 overwrote UI'], e: ['Без ignore устаревший промис вызвал setUser(v1).', 'Without ignore flag, stale promise called setUser(v1).'], ui: [{ label: 'User v1', tag: 'STALE', tone: 'error' }], stale: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'откат к User v1', en: 'reverted to User v1' }] },
        ],
  },
  {
    id: 'stale-write-seq-token', level: 1, order: 4, category: 'bug', scenario: 'request_seq_token',
    title: ['Версия записи (seq token)', 'Write version (seq token)'],
    summary: ['Без номера версии поздний PUT v1 перезаписывает свежую настройку v2.', 'Without a version token, a late PUT v1 overwrites newer v2 state.'],
    flagLabel: ['Проверка version / seq', 'Check version / seq'],
    mechanics: [['Клиент отправляет version=1 (медленно), затем version=2 (быстро).', 'Сервер и UI отклоняют устаревший ответ с version < current.'], ['Client sends slow v1 then fast v2.', 'Server and UI reject replies older than current version.']],
    gotcha: ['AbortController отменяет ответ только в браузере, но не гарантирует порядок записи в БД.', 'AbortController alone cannot enforce server-side write ordering.'],
    takeaway: ['Для сохранения форм и ползунков используйте If-Match ETag или номер версии.', 'Guard concurrent mutations with If-Match ETag or version numbers.'],
    code: 'PUT /settings { theme: "dark", version: 2 }\n// сервер отклоняет устаревший version: 1 (409 Conflict)',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Network', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Записана версия v2', 'Committed version v2'], e: ['Быстрый PUT v2 принят и закреплён на сервере.', 'Fast PUT v2 committed and pinned on server.'], ui: [{ label: 'theme: dark (v2)', tag: 'ok', tone: 'ok' }], reqs: 2, diffs: [{ path: 'version', kind: 'updated', ru: 'принята v2', en: 'v2 accepted' }] },
          { dur: 20, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Старый PUT v1 отклонён (409)', 'Stale PUT v1 rejected (409)'], e: ['Сервер увидел v1 < v2 и сохранил актуальное значение.', 'Origin rejected v1 < v2 and preserved fresh state.'], sch: [{ label: '409 skip v1', tag: 'safe', tone: 'ok' }], aborted: 1, diffs: [{ path: 'version', kind: 'removed', ru: 'v1 отклонён без отката', en: 'v1 dropped safely' }] },
        ]
      : [
          { dur: 25, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Записана версия v2', 'Committed version v2'], e: ['Актуальная настройка v2 временно сохранена.', 'Fresh v2 setting committed briefly.'], ui: [{ label: 'theme: dark', tag: 'v2', tone: 'ok' }], reqs: 2, diffs: [{ path: 'version', kind: 'updated', ru: 'сохранено v2', en: 'v2 written' }] },
          { dur: 35, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Баг: поздний PUT v1 перетёр v2', 'Bug: late PUT v1 overwrote v2'], e: ['Без версии БД откатилась к старому значению.', 'Without version check, late v1 rolled back DB state.'], ui: [{ label: 'theme: light', tag: 'STALE', tone: 'error' }], stale: 1, diffs: [{ path: 'version', kind: 'updated', ru: 'откат БД к v1', en: 'DB rolled back to v1' }] },
        ],
  },
  {
    id: 'cleanup-after-unmount', level: 1, order: 5, category: 'bug', scenario: 'unmount_setstate_guard',
    title: ['Async после unmount', 'Async work after unmount'],
    summary: ['Без отмены в cleanup поздний ответ запускает эффект на закрытом экране.', 'Without teardown abort, late replies fire side effects after unmount.'],
    flagLabel: ['Abort / cancelled в cleanup', 'Abort / cancelled cleanup'],
    mechanics: [['Компонент уходит со страницы до ответа API.', 'Cleanup обрывает fetch и не запускает побочные эффекты и тосты на закрытом экране.'], ['Component unmounts before reply lands.', 'Cleanup aborts fetch and skips stale side effects or toasts.']],
    gotcha: ['Лишние редиректы или уведомления всплывают на уже другом экране.', 'Stale async resolutions can trigger rogue redirects or alerts.'],
    takeaway: ['Всегда возвращайте cleanup из эффектов и обработчиков фоновой загрузки.', 'Cancel pending work inside every effect teardown.'],
    code: 'useEffect(() => {\n  const ctrl = new AbortController();\n  load(ctrl.signal);\n  return () => ctrl.abort();\n}, []);',
    build: (opt) => opt
      ? [{ dur: 20, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Unmount отменил задачу', 'Unmount cancelled task'], e: ['Побочные эффекты не выполнились после закрытия экрана.', 'Zero rogue side effects fired after view closed.'], sch: [{ label: 'aborted', tag: 'clean', tone: 'ok' }], reqs: 1, aborted: 1, diffs: [{ path: 'effect', kind: 'removed', ru: 'чистый unmount', en: 'clean unmount' }] }]
      : [{ dur: 45, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Лишний redirect/тост после закрытия', 'Rogue toast after unmount'], e: ['Запоздавший промис показал ошибку от уже закрытого экрана.', 'Late promise fired an alert from a closed page.'], ui: [{ label: 'rogue side-effect', tag: 'BUG', tone: 'error' }], reqs: 1, stale: 1, diffs: [{ path: 'effect', kind: 'added', ru: 'устаревший побочный эффект', en: 'stale side effect' }] }],
  },
  {
    id: 'debounce-leading-trailing', level: 2, order: 6, category: 'pattern', scenario: 'debounce',
    title: ['Debounce (схлопывание ввода)', 'Debounce (input collapse)'],
    summary: ['Схлопывает серию событий ввода в один запрос после паузы.', 'Collapses rapid typing bursts into a single request after pause.'],
    flagLabel: ['Debounce 300 ms', 'Debounce 300 ms'],
    mechanics: [['Каждое нажатие сбрасывает таймер ожидания.', 'Запрос уходит один раз через 300 ms тишины.'], ['Each keystroke resets the wait timer.', 'One request fires after 300 ms of silence.']],
    gotcha: ['Слишком большой debounce (800+ ms) ощущается как тормоза интерфейса.', 'Overlong debounce (>800 ms) makes search feel sluggish.'],
    takeaway: ['Для автодополнения держите 200-350 ms.', 'Use 200-350 ms debounce for search inputs.'],
    code: 'clearTimeout(timer);\ntimer = setTimeout(() => fetchSearch(q), 300);',
    build: (opt) => opt
      ? [
          { dur: 30, actor: 'Input', edge: 0, edgeTone: 'info', lane: 'Scheduler', tone: 'info', t: ['5 клавиш сбросили таймер', '5 keys reset timer'], e: ['Символы "r..e..a..c..t" не дёргали сеть по отдельности.', 'Keystrokes "r-e-a-c-t" waited inside the scheduler window.'], inp: [{ label: '5 keystrokes', tag: 'burst', tone: 'info' }], sch: [{ label: 'timer reset', tag: '300ms', tone: 'warn' }], diffs: [{ path: 'debounce', kind: 'updated', ru: '4 лишних запроса подавлено', en: '4 redundant calls suppressed' }] },
          { dur: 25, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['1 запрос "react"', '1 request "react"'], e: ['После паузы ушёл единственный актуальный запрос.', 'One final request fired after typing stopped.'], net: [{ label: 'GET ?q=react', tag: '1 req', tone: 'ok' }], ui: [{ label: 'results ok', tag: 'fresh', tone: 'ok' }], reqs: 1, diffs: [{ path: 'net', kind: 'added', ru: 'всего 1 запрос', en: '1 request total' }] },
        ]
      : [
          { dur: 50, actor: 'Network', edge: 2, edgeTone: 'warn', lane: 'Network', tone: 'warn', t: ['Запросы на r, re, rea', 'Requests for r, re, rea'], e: ['Без debounce каждый символ шлёт отдельный запрос.', 'Without debounce every keystroke hits the backend.'], net: [{ label: 'r / re / rea', tag: '3 req', tone: 'warn' }], reqs: 3, diffs: [{ path: 'net', kind: 'added', ru: '3 промежуточных GET', en: '3 intermediate GETs' }] },
          { dur: 45, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['Ещё 2 запроса (reac, react)', '2 more (reac, react)'], e: ['5 запросов вместо 1 (и риск гонки ответов).', '5 requests instead of 1 plus race risk.'], net: [{ label: 'reac / react', tag: '5 total', tone: 'error' }], reqs: 2, stale: 1, diffs: [{ path: 'net', kind: 'updated', ru: 'итого 5 запросов', en: '5 requests total' }] },
        ],
  },
  {
    id: 'leading-vs-trailing-edge', level: 2, order: 7, category: 'pattern', scenario: 'leading_vs_trailing',
    title: ['Debounce: leading vs trailing', 'Debounce: leading vs trailing'],
    summary: ['leading срабатывает сразу на первый клик, trailing ждёт паузы после серии событий.', 'leading fires immediately on the first event; trailing waits for quiet pause.'],
    flagLabel: ['leading (мгновенный старт)', 'leading (instant start)'],
    mechanics: [['leading даёт мгновенную реакцию на открытие меню или отправку.', 'trailing лучше подходит для поиска по мере ввода.'], ['leading reacts instantly to clicks and toggles.', 'trailing fits search inputs after typing pauses.']],
    gotcha: ['Включение сразу leading и trailing может дать два вызова на коротком всплеске.', 'Enabling both leading and trailing can double-fire on short bursts.'],
    takeaway: ['Выбирайте leading для действий кнопки и trailing для текстовых фильтров.', 'Use leading for action buttons and trailing for input filters.'],
    code: 'debounce(fn, 300, { leading: true, trailing: false });',
    build: (opt) => opt
      ? [{ dur: 15, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Leading: реакция на 0 ms', 'Leading: reaction at 0 ms'], e: ['Первый клик выполнился сразу, дубли в окне 300 ms отброшены.', 'First click ran right away; follow-up duplicates dropped.'], ui: [{ label: 'executed #1', tag: '0ms', tone: 'ok' }], reqs: 1, aborted: 2, diffs: [{ path: 'edge', kind: 'updated', ru: 'старт на 0 ms', en: 'fired at 0 ms' }] }]
      : [{ dur: 65, actor: 'Scheduler', edge: 1, edgeTone: 'warn', lane: 'UI State', tone: 'warn', t: ['Trailing: пауза 65 ms', 'Trailing: delayed 65 ms'], e: ['Пользователь ждёт окончания таймера даже после одиночного клика.', 'User waits out the cooldown timer after a single click.'], ui: [{ label: 'delayed', tag: '65ms', tone: 'warn' }], reqs: 1, diffs: [{ path: 'edge', kind: 'added', ru: 'задержка на одиночном клике', en: 'delay on single click' }] }],
  },
  {
    id: 'throttle-scroll-resize', level: 2, order: 8, category: 'pattern', scenario: 'throttle',
    title: ['Throttle (scroll / resize)', 'Throttle (scroll / resize)'],
    summary: ['Ограничивает частоту тяжёлых обработчиков до 1 раза в N ms.', 'Caps high-frequency handlers to at most once per N ms.'],
    flagLabel: ['Throttle 100 ms', 'Throttle 100 ms'],
    mechanics: [['В отличие от debounce, вызовы идут регулярно во время движения.', 'Лишние тики внутри окна пропускаются.'], ['Unlike debounce, execution keeps firing at a steady cadence.', 'Extra ticks inside the cooldown window are skipped.']],
    gotcha: ['Не используйте throttle для поиска, иначе потеряете финальное слово.', 'Do not use throttle for search or you can drop the final term.'],
    takeaway: ['Throttle для scroll/resize/mousemove, debounce для текстового ввода.', 'Throttle scroll/resize/mousemove; debounce text input.'],
    code: 'if (now - lastRun >= 100) { lastRun = now; handler(); }',
    build: (opt) => opt
      ? [
          { dur: 35, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Окно #1: 1 вызов вместо 10', 'Window #1: 1 call vs 10'], e: ['Во время скролла обработчик сработал ровно 1 раз в окне 100 ms.', 'During scrolling the handler ran once per 100 ms window.'], sch: [{ label: 'run #1', tag: 'throttled', tone: 'ok' }], reqs: 1, diffs: [{ path: 'throttle', kind: 'updated', ru: '1 вызов (9 пропущено)', en: '1 call (9 skipped)' }] },
          { dur: 35, actor: 'UI State', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Окно #2: плавный апдейт', 'Window #2: steady update'], e: ['Всего 2 обновления вместо 20: главный поток свободен.', '2 updates total instead of 20: main thread stays smooth.'], ui: [{ label: 'scroll pos', tag: 'smooth', tone: 'ok' }], reqs: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'итого 2 вызова', en: '2 calls total' }] },
        ]
      : [
          { dur: 45, actor: 'Input', edge: 0, edgeTone: 'warn', lane: 'Input', tone: 'warn', t: ['Шквал событий scroll (10x)', 'Scroll event burst (10x)'], e: ['События стреляют каждые 5 ms и забивают главный поток.', 'Events fire every 5 ms and saturate the main thread.'], inp: [{ label: '10 events', tag: 'spam', tone: 'warn' }], reqs: 10, diffs: [{ path: 'input', kind: 'added', ru: '10 вызовов подряд', en: '10 rapid calls' }] },
          { dur: 55, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Ещё 10 вызовов (jank)', '10 more calls (jank)'], e: ['20 пересчётов layout за скролл (100 ms тормозов).', '20 heavy callbacks in one scroll (100 ms jank).'], ui: [{ label: 'dropped frames', tag: 'JANK', tone: 'error' }], reqs: 10, diffs: [{ path: 'ui', kind: 'updated', ru: 'итого 20 вызовов', en: '20 calls total' }] },
        ],
  },
  {
    id: 'event-queue-backpressure', level: 2, order: 9, category: 'edge', scenario: 'queue_backpressure', defaultEnabled: false,
    title: ['Backpressure потока событий', 'Event stream backpressure'],
    summary: ['Коалесит устаревшие кадры, когда WebSocket шлёт быстрее, чем успевает рендер.', 'Coalesces intermediate ticks when WebSocket pushes faster than rendering.'],
    flagLabel: ['Буфер latest в rAF', 'Coalesce latest in rAF'],
    mechanics: [['Биржевой поток шлёт 100 тиков в секунду.', 'UI применяет только последнее значение внутри кадра requestAnimationFrame.'], ['Market feed emits 100 ticks/s.', 'UI applies only the latest buffered snapshot per rAF.']],
    gotcha: ['Бесконечная очередь вызовов setState задушит главный поток и память.', 'Unbounded state queues exhaust memory and freeze rendering.'],
    takeaway: ['Коалесите частые потоковые обновления в rAF или bounded buffer.', 'Coalesce high-rate stream updates inside rAF.'],
    code: 'latest = msg;\nif (!rafId) rafId = requestAnimationFrame(flush);',
    build: (opt) => opt
      ? [{ dur: 16, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['1 рендер на кадр (16 ms)', '1 render per frame (16 ms)'], e: ['Пропущены 9 промежуточных тиков: график рисуется плавно 60 FPS.', '9 stale intermediate ticks coalesced for steady 60 FPS.'], ui: [{ label: 'latest tick', tag: '60 FPS', tone: 'ok' }], reqs: 1, aborted: 9, diffs: [{ path: 'queue', kind: 'removed', ru: '9 лишних кадров слито', en: '9 stale ticks coalesced' }] }]
      : [{ dur: 84, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Очередь 10 рендеров (84 ms)', '10 queued renders (84 ms)'], e: ['Интерфейс отстаёт от живого потока и теряет отзывчивость.', 'UI lags behind live feed and drops frames.'], ui: [{ label: 'backlog 10', tag: 'jank', tone: 'error' }], reqs: 10, stale: 1, diffs: [{ path: 'queue', kind: 'added', ru: 'накоплена очередь рендеров', en: 'render backlog piled up' }] }],
  },
  {
    id: 'double-submit-guard', level: 3, order: 10, category: 'bug', scenario: 'double_submit',
    title: ['Идемпотентность (Double Submit)', 'Double submit guard'],
    summary: ['Без isPending и Idempotency-Key двойной клик отправляет два POST /pay.', 'Without isPending and Idempotency-Key, double click sends two POST /pay calls.'],
    flagLabel: ['isPending + Idempotency-Key', 'isPending + Idempotency-Key'],
    mechanics: [['Первый клик ставит флаг isPending и отправляет Idempotency-Key.', 'Повторный клик блокируется на клиенте и дедуплицируется на сервере.'], ['First click sets isPending and sends an Idempotency-Key.', 'Second click is ignored locally and deduped on server.']],
    gotcha: ['Одного disabled в UI недостаточно при обрыве сети: сервер тоже должен знать ключ.', 'UI disabled alone fails on network retries without a server idempotency key.'],
    takeaway: ['Комбинируйте disabled UI + уникальный Idempotency-Key.', 'Pair disabled UI state with a unique Idempotency-Key.'],
    code: 'if (isPending) return;\nfetch("/pay", { method: "POST", headers: { "Idempotency-Key": key } });',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Input', edge: 0, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Клик #1 заблокировал кнопку', 'Click #1 locked button'], e: ['Кнопка перешла в pending; клик #2 отклонён до сети.', 'Button turned pending; click #2 dropped locally.'], inp: [{ label: 'click #2', tag: 'blocked', tone: 'ok' }], sch: [{ label: 'isPending=true', tag: 'guard', tone: 'ok' }], reqs: 1, aborted: 1, diffs: [{ path: 'guard', kind: 'added', ru: 'клик #2 заблокирован', en: 'click #2 blocked' }] },
          { dur: 35, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['1 списание (OK)', '1 charge (OK)'], e: ['Сервер обработал единственный POST с Idempotency-Key.', 'Origin processed a single POST with Idempotency-Key.'], ui: [{ label: 'paid: 1x', tag: 'safe', tone: 'ok' }], diffs: [{ path: 'order', kind: 'updated', ru: 'оплата выполнена 1 раз', en: 'charged once' }] },
        ]
      : [
          { dur: 30, actor: 'Input', edge: 0, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['2 клика = 2 POST /pay', '2 clicks = 2 POST /pay'], e: ['Кнопка не заблокирована: оба запроса ушли в банк.', 'Unprotected button sent two POST /pay calls.'], net: [{ label: 'POST #1 + #2', tag: 'DUP', tone: 'error' }], reqs: 2, diffs: [{ path: 'net', kind: 'added', ru: 'дубль POST /pay', en: 'duplicate POST /pay' }] },
          { dur: 35, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Баг: двойное списание', 'Bug: double charge'], e: ['Пользователь списал деньги дважды без Idempotency-Key.', 'User got charged twice without idempotency.'], ui: [{ label: 'paid: 2x', tag: 'BUG', tone: 'error' }], stale: 1, diffs: [{ path: 'order', kind: 'updated', ru: 'списано 2 раза', en: 'charged twice' }] },
        ],
  },
  {
    id: 'optimistic-rollback-race', level: 3, order: 11, category: 'edge', scenario: 'optimistic_rollback_race', defaultEnabled: false,
    title: ['Гонка откатов (Optimistic)', 'Optimistic rollback race'],
    summary: ['Сбой старой мутации A не должен откатывать более свежую мутацию B.', 'Failing older mutation A must never clobber newer mutation B.'],
    flagLabel: ['Откат только своей мутации', 'Scoped rollback (patch only)'],
    mechanics: [['Пользователь переключил A, затем B.', 'При ошибке A наивный rollback восстанавливает снимок до B и стирает свежую правку.'], ['User toggles A then B.', 'Naive full-snapshot rollback erases B when A fails.']],
    gotcha: ['Хранение одного prevState на две параллельные мутации приводит к потере данных.', 'One shared prevState snapshot loses concurrent edits on rollback.'],
    takeaway: ['При откате применяйте инвертированный патч только к изменённому полю или делайте invalidate.', 'Rollback only the failed mutation slice or re-fetch from server.'],
    code: 'onError: (_err, item) => revertItemById(item.id); // не весь список',
    build: (opt) => opt
      ? [{ dur: 35, actor: 'UI State', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Откатилось только A, B цело', 'Only A reverted; B kept'], e: ['Точечный откат сохранил свежее изменение B.', 'Scoped patch rollback preserved newer edit B.'], ui: [{ label: 'A: old, B: new', tag: 'safe', tone: 'ok' }], reqs: 2, aborted: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'B сохранено', en: 'edit B preserved' }] }]
      : [{ dur: 35, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Баг: откат A стёр B', 'Bug: A rollback wiped B'], e: ['Восстановление старого снимка потеряло свежую правку B.', 'Full-snapshot rollback silently discarded edit B.'], ui: [{ label: 'A: old, B: LOST', tag: 'BUG', tone: 'error' }], reqs: 2, stale: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'потеряна правка B', en: 'edit B lost' }] }],
  },
  {
    id: 'single-flight-token-refresh', level: 3, order: 12, category: 'pattern', scenario: 'single_flight_refresh',
    title: ['Single-flight refresh токена', 'Single-flight token refresh'],
    summary: ['Общий промис обновления токена спасает от 5 параллельных POST /refresh при 401.', 'Sharing one refresh promise stops 5 parallel 401 calls from minting 5 tokens.'],
    flagLabel: ['Общий refreshPromise', 'Shared refreshPromise'],
    mechanics: [['Первый 401 создаёт refreshPromise.', 'Остальные 4 запроса ждут его же и повторяются с новым access token.'], ['First 401 starts refreshPromise.', 'Four siblings await that promise and retry with fresh token.']],
    gotcha: ['При ротации refresh-токенов параллельный вызов #2 инвалидирует сессию и разлогинит пользователя.', 'With token rotation, concurrent refreshes invalidate the session.'],
    takeaway: ['Храните один активный refreshPromise и сбрасывайте его в finally.', 'Deduplicate auth refreshes via a single-flight promise cleared in finally.'],
    code: 'let refreshP: Promise<string> | null = null;\nfunction refresh() {\n  return (refreshP ??= postRefresh().finally(() => (refreshP = null)));\n}',
    build: (opt) => opt
      ? [{ dur: 30, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['1 POST /refresh на 5 запросов', '1 POST /refresh for 5 calls'], e: ['Все 5 запросов получили новый токен и успешно завершились.', 'All 5 calls reused the single refreshed token cleanly.'], net: [{ label: '1 refresh', tag: 'dedup', tone: 'ok' }], reqs: 1, aborted: 4, diffs: [{ path: 'auth', kind: 'updated', ru: 'сессия сохранена (1 refresh)', en: 'session kept (1 refresh)' }] }]
      : [{ dur: 55, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['5 POST /refresh -> logout!', '5 POST /refresh -> logout!'], e: ['Ротация токена отклонила дубликаты и выкинула пользователя из системы.', 'Token rotation rejected duplicate refreshes and forced logout.'], ui: [{ label: '401 LOGOUT', tag: 'BUG', tone: 'error' }], reqs: 5, stale: 1, diffs: [{ path: 'auth', kind: 'added', ru: 'сломана ротация токенов', en: 'token rotation broke' }] }],
  },
  {
    id: 'exponential-backoff-jitter', level: 3, order: 13, category: 'pattern', scenario: 'retry_jitter',
    title: ['Backoff + Jitter (против шторма)', 'Backoff + Jitter vs storm'],
    summary: ['Случайный разброс паузы (jitter) размазывает повторы клиентов после сбоя API.', 'Random jitter spreads client retries after an outage to prevent thundering herd.'],
    flagLabel: ['Случайный jitter включён', 'Random jitter enabled'],
    mechanics: [['После перезапуска сервера 1000 вкладок повторяют запрос.', 'Без jitter все бьют в одну секунду и снова роняют origin.'], ['After recovery, 1000 tabs retry at once.', 'Jitter spreads retries evenly across the window.']],
    gotcha: ['Фиксированный setTimeout(1000) синхронизирует всех клиентов после сбоя.', 'Fixed retry delays lock every client into synchronized spikes.'],
    takeaway: ['Добавляйте случайный jitter в любой экспоненциальный backoff.', 'Always add jitter on top of exponential retry backoff.'],
    code: 'const delay = Math.random() * Math.min(maxMs, baseMs * 2 ** attempt);',
    build: (opt) => opt
      ? [{ dur: 40, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['Повторы распределены (jitter)', 'Retries smoothed (jitter)'], e: ['Трафик пришёл ровным потоком: origin восстановился со 100% успехом.', 'Traffic spread across window; origin recovered cleanly.'], net: [{ label: '200 OK', tag: 'smoothed', tone: 'ok' }], reqs: 3, diffs: [{ path: 'retry', kind: 'updated', ru: 'нет пика нагрузки', en: 'traffic spike avoided' }] }]
      : [{ dur: 40, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['Thundering herd (пик 503)', 'Thundering herd (503 spike)'], e: ['Все клиенты повторили запрос одновременно и заново уронили API.', 'Synchronized retry wave crashed the recovering origin again.'], net: [{ label: '503 storm', tag: 'burst', tone: 'error' }], reqs: 9, diffs: [{ path: 'retry', kind: 'added', ru: 'повторный сбой 503', en: 'repeated 503 collapse' }] }],
  },
  {
    id: 'offline-mutation-queue', level: 3, order: 14, category: 'pattern', scenario: 'offline_mutation_queue',
    title: ['Очередь офлайн-мутаций', 'Offline mutation queue'],
    summary: ['Сохраняет правки без сети и последовательно досылает их при online с Idempotency-Key.', 'Persists edits offline and replays them sequentially with idempotency keys online.'],
    flagLabel: ['FIFO очередь + ключ', 'FIFO queue + key'],
    mechanics: [['Действия без интернета складываются в IndexedDB.', 'После online очередь идёт строго по порядку без потерь и дублей.'], ['Offline writes persist into IndexedDB.', 'Reconnect replays the queue strictly in FIFO order.']],
    gotcha: ['Параллельная отправка накопленной очереди способна перепутать порядок правок.', 'Parallel replay can reorder dependent offline edits.'],
    takeaway: ['Отправляйте отложенную очередь строго последовательно с уникальным ключом операции.', 'Replay queued offline mutations serially with unique keys.'],
    code: 'for (const op of queue) await send(op, op.idempotencyKey);',
    build: (opt) => opt
      ? [{ dur: 35, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['FIFO replay: 2/2 без потерь', 'FIFO replay: 2/2 synced'], e: ['При возврате сети обе правки доставлены по порядку без дублей.', 'Both queued edits synced cleanly in exact FIFO order.'], ui: [{ label: 'synced 2/2', tag: 'safe', tone: 'ok' }], reqs: 2, diffs: [{ path: 'queue', kind: 'updated', ru: 'очередь синхронизирована', en: 'queue synced FIFO' }] }]
      : [{ dur: 35, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Правки потеряны в offline', 'Edits lost while offline'], e: ['Без очереди повторная ошибка сети отбросила ввод пользователя.', 'Without persistence, offline failure dropped user edits.'], ui: [{ label: '0/2 saved', tag: 'LOST', tone: 'error' }], reqs: 2, stale: 1, diffs: [{ path: 'queue', kind: 'removed', ru: 'потеряны данные offline', en: 'offline edits lost' }] }],
  },
  {
    id: 'promise-all-fail-fast', level: 4, order: 15, category: 'basics', scenario: 'promise_all',
    title: ['Promise.all (Fail-fast)', 'Promise.all (Fail-fast)'],
    summary: ['Завершается с ошибкой при падении любого одного промиса из группы.', 'Rejects fast as soon as any single promise fails.'],
    flagLabel: ['Все запросы успешны', 'All promises resolve'],
    mechanics: [['3 запроса стартуют параллельно.', 'Один сбой отклоняет весь Promise.all, не дожидаясь остальных.'], ['3 calls launch concurrently.', 'One rejection rejects the whole Promise.all immediately.']],
    gotcha: ['Остальные запросы продолжают идти в фоне без AbortController.', 'Sibling requests keep running unless aborted manually.'],
    takeaway: ['Берите Promise.all только когда без каждого ответа экран бессмысленен.', 'Use Promise.all when every single reply is required.'],
    code: 'const [user, cart, menu] = await Promise.all([fetchUser(), fetchCart(), fetchMenu()]);',
    build: (opt) => opt
      ? [
          { dur: 45, actor: 'Network', edge: 1, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['3 запроса параллельно', '3 calls in parallel'], e: ['Все 3 промиса успешно вернули данные за 45 ms.', 'All 3 promises fulfilled together in 45 ms.'], net: [{ label: 'A + B + C', tag: '3/3 ok', tone: 'ok' }], ui: [{ label: 'page ready', tag: 'ok', tone: 'ok' }], reqs: 3, diffs: [{ path: 'all', kind: 'added', ru: '3/3 успешно', en: '3/3 fulfilled' }] },
        ]
      : [
          { dur: 20, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['Запрос B упал (fail-fast)', 'Call B rejected (fail-fast)'], e: ['Promise.all отклонён на 20 ms, хотя A и C ещё грузятся.', 'Promise.all rejected at 20 ms while A and C kept flying.'], net: [{ label: 'B: 500', tag: 'reject', tone: 'error' }, { label: 'A, C', tag: 'orphan', tone: 'warn' }], reqs: 3, aborted: 1, diffs: [{ path: 'all', kind: 'removed', ru: 'fail-fast на 20 ms', en: 'fail-fast at 20 ms' }] },
          { dur: 25, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Экран показывает ошибку', 'UI shows error screen'], e: ['Данные из A и C потеряны, хотя они пришли успешно.', 'Data from A and C was discarded after B failed.'], ui: [{ label: 'error state', tag: 'all lost', tone: 'error' }], diffs: [{ path: 'ui', kind: 'updated', ru: 'данные A и C потеряны', en: 'A and C dropped' }] },
        ],
  },
  {
    id: 'promise-all-shared-abort', level: 4, order: 16, category: 'pattern', scenario: 'promise_all_abort',
    title: ['Promise.all + общий Abort', 'Promise.all + shared Abort'],
    summary: ['При падении одного запроса сразу обрывает оставшиеся «сиротские» fetch.', 'Cancels orphaned sibling fetches as soon as one call fails.'],
    flagLabel: ['ctrl.abort() при первом сбое', 'ctrl.abort() on first fail'],
    mechanics: [['Общий AbortController передаётся во все задачи группы.', 'В catch вызывается ctrl.abort(), освобождая сеть и бэкенд.'], ['One AbortController feeds every call in the batch.', 'Catch triggers ctrl.abort() to free sockets and CPU.']],
    gotcha: ['Стандартный Promise.all не отменяет оставшиеся запросы автоматически.', 'Plain Promise.all leaves sibling calls running in background.'],
    takeaway: ['В тяжёлых batch-загрузках связывайте Promise.all с общим сигналом отмены.', 'Wire shared AbortSignal into grouped concurrent fetches.'],
    code: 'try { await Promise.all(urls.map((u) => fetch(u, { signal: ctrl.signal }))); }\ncatch (e) { ctrl.abort(); throw e; }',
    build: (opt) => opt
      ? [{ dur: 18, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Сироты отменены (18 ms)', 'Orphans aborted (18 ms)'], e: ['После сбоя B запросы A и C оборваны сразу.', 'After B rejected, A and C aborted immediately.'], sch: [{ label: 'abort A, C', tag: 'clean', tone: 'ok' }], reqs: 3, aborted: 2, diffs: [{ path: 'net', kind: 'removed', ru: 'трафик A/C сэкономлен', en: 'A/C bandwidth saved' }] }]
      : [{ dur: 75, actor: 'Network', edge: 2, edgeTone: 'warn', lane: 'Network', tone: 'warn', t: ['A и C дошли впустую (75 ms)', 'A and C wasted (75 ms)'], e: ['Экран уже в ошибке, но A и C продолжали качать данные.', 'UI failed early while A and C kept downloading.'], net: [{ label: 'orphan A, C', tag: 'wasted', tone: 'warn' }], reqs: 3, diffs: [{ path: 'net', kind: 'added', ru: 'лишняя нагрузка 57 ms', en: '57 ms wasted wire' }] }],
  },
  {
    id: 'promise-all-settled', level: 4, order: 17, category: 'pattern', scenario: 'promise_all_settled',
    title: ['Promise.allSettled', 'Promise.allSettled'],
    summary: ['Дожидается всех промисов и отдаёт частичный результат при ошибке одного.', 'Waits for every promise and preserves partial success on failure.'],
    flagLabel: ['Promise.allSettled (vs all)', 'Promise.allSettled (vs all)'],
    mechanics: [['Возвращает массив { status: "fulfilled" | "rejected" }.', 'Падение виджета рекомендаций не ломает всю страницу.'], ['Returns { status: "fulfilled" | "rejected" } per item.', 'One failed widget never crashes the whole page.']],
    gotcha: ['Ошибку внутри rejected нужно логировать явно.', 'Always inspect and log rejected entries explicitly.'],
    takeaway: ['Для независимых виджетов и аналитики предпочитайте allSettled.', 'Prefer allSettled for independent widgets and panels.'],
    code: 'const results = await Promise.allSettled([fetchUser(), fetchReco()]);',
    build: (opt) => opt
      ? [
          { dur: 45, actor: 'Network', edge: 1, edgeTone: 'warn', lane: 'Network', tone: 'info', t: ['A и C: ok, B: error', 'A & C: ok, B: error'], e: ['Promise.allSettled дождался все 3 результата без обрыва.', 'Promise.allSettled collected all 3 outcomes safely.'], net: [{ label: 'A, C: ok', tag: '2/3', tone: 'ok' }, { label: 'B: err', tag: '1/3', tone: 'warn' }], reqs: 3, diffs: [{ path: 'settled', kind: 'updated', ru: '2 ok, 1 rejected', en: '2 ok, 1 rejected' }] },
          { dur: 10, actor: 'UI State', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Частичный рендер (2/3)', 'Partial render (2/3)'], e: ['Страница работает, fallback показан только для блока B.', 'Page stays usable; only widget B renders fallback.'], ui: [{ label: 'A+C ok', tag: 'partial', tone: 'ok' }], diffs: [{ path: 'ui', kind: 'updated', ru: 'UI сохранён (2/3)', en: 'UI preserved (2/3)' }] },
        ]
      : [
          { dur: 25, actor: 'UI State', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Promise.all уронил всю страницу', 'Promise.all broke whole page'], e: ['Один сбой B скрыл успешные блоки A и C.', 'Single failure in B wiped out valid A and C widgets.'], ui: [{ label: 'full error', tag: '0/3', tone: 'error' }], reqs: 3, diffs: [{ path: 'ui', kind: 'updated', ru: 'весь экран в ошибке', en: 'full page error' }] },
        ],
  },
  {
    id: 'promise-any-mirrors', level: 4, order: 18, category: 'pattern', scenario: 'promise_any_mirrors',
    title: ['Promise.any (самое быстрое зеркало)', 'Promise.any fastest mirror'],
    summary: ['Возвращает первый успешный ответ и игнорирует отказ одного из зеркал.', 'Resolves with the first fulfilled mirror and ignores partial failures.'],
    flagLabel: ['Promise.any (игнор 1 сбоя)', 'Promise.any (skip 1 fail)'],
    mechanics: [['Запросы уходят сразу на EU и US CDN.', 'Упавшее зеркало игнорируется, если хотя бы одно ответило 200 OK.'], ['Calls race across EU and US mirrors.', 'One failure is ignored if another mirror returns 200 OK.']],
    gotcha: ['Если упадут все промисы, бросается AggregateError.', 'When every promise rejects, Promise.any throws AggregateError.'],
    takeaway: ['Используйте Promise.any для резервных зеркал и CDN.', 'Use Promise.any for redundant mirrors and multi-region fallbacks.'],
    code: 'const data = await Promise.any([fetchEU(), fetchUS()]);',
    build: (opt) => opt
      ? [{ dur: 22, actor: 'Network', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['US ответил 200 (22 ms)', 'US resolved 200 (22 ms)'], e: ['Сбой EU проигнорирован, UI получил данные без задержки.', 'EU failure ignored; UI rendered from US mirror.'], ui: [{ label: 'mirror US ok', tag: '22ms', tone: 'ok' }], reqs: 2, diffs: [{ path: 'any', kind: 'updated', ru: 'победил здоровый US (22 ms)', en: 'healthy US won (22 ms)' }] }]
      : [{ dur: 22, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Promise.all упал от EU 500', 'Promise.all failed on EU 500'], e: ['Хотя US ответил успешно, fail-fast уронил весь запрос.', 'Even with US healthy, fail-fast rejected the call.'], ui: [{ label: 'error', tag: 'fail-fast', tone: 'error' }], reqs: 2, diffs: [{ path: 'any', kind: 'removed', ru: 'потерян ответ US', en: 'US reply dropped' }] }],
  },
  {
    id: 'promise-race-timeout', level: 4, order: 19, category: 'pattern', scenario: 'promise_race_timeout',
    title: ['Promise.race для таймаута', 'Promise.race timeout'],
    summary: ['Ограничивает ожидание медленного API заданным порогом.', 'Bounds slow API waits with a hard timeout limit.'],
    flagLabel: ['Timeout 40 ms + abort', 'Timeout 40 ms + abort'],
    mechanics: [['fetch соревнуется с таймером (AbortSignal.timeout).', 'Если сервер молчит дольше порога, UI выходит из вечного спиннера.'], ['fetch races against a timer (AbortSignal.timeout).', 'Slow responses fail predictably instead of spinning forever.']],
    gotcha: ['Обязательно очищайте setTimeout или берите AbortSignal.timeout(ms).', 'Always clear timeout handles or use AbortSignal.timeout(ms).'],
    takeaway: ['Задавайте таймаут на внешние API с непредсказуемой задержкой.', 'Add timeouts on third-party API calls.'],
    code: 'const res = await fetch(url, { signal: AbortSignal.timeout(3000) });',
    build: (opt) => opt
      ? [
          { dur: 40, actor: 'Scheduler', edge: 1, edgeTone: 'warn', lane: 'Scheduler', tone: 'warn', t: ['Таймаут 40 ms сработал', '40 ms timeout won race'], e: ['Запрос #1 отменён вместо зависания до 180 ms.', 'Request #1 aborted instead of hanging for 180 ms.'], sch: [{ label: 'timeout 40ms', tag: 'won', tone: 'warn' }], ui: [{ label: 'retry button', tag: 'clear', tone: 'ok' }], reqs: 1, aborted: 1, diffs: [{ path: 'timeout', kind: 'added', ru: 'обрыв на 40 ms', en: 'timeout at 40 ms' }] },
        ]
      : [
          { dur: 180, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['Вечный спиннер (180 ms)', 'Hung spinner (180 ms)'], e: ['Без таймаута пользователь ждёт зависший сокет в 4.5 раза дольше.', 'Without a timeout the user stares at a spinner 4.5x longer.'], net: [{ label: 'hanging', tag: '180ms', tone: 'error' }], ui: [{ label: 'spinner...', tag: 'stuck', tone: 'error' }], reqs: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'зависание 180 ms', en: 'stalled 180 ms' }] },
        ],
  },
  {
    id: 'concurrency-pool', level: 4, order: 20, category: 'pattern', scenario: 'concurrency_pool',
    title: ['Concurrency Pool (лимит N)', 'Concurrency pool (limit N)'],
    summary: ['Загружает пачку файлов максимум по 3 одновременно вместо шквала.', 'Uploads a batch with at most 3 concurrent slots.'],
    flagLabel: ['Пул 3 слота (vs 12 сразу)', 'Pool of 3 (vs 12 at once)'],
    mechanics: [['Рабочие слоты берут следующую задачу по мере освобождения.', 'Сервер не падает от 429 Too Many Requests.'], ['Worker slots pull the next item as one finishes.', 'Avoids 429 rate limits and socket saturation.']],
    gotcha: ['Если запускать строго по 1, загрузка займёт в 3 раза больше времени.', 'Serial uploads (limit 1) waste 3x wall time.'],
    takeaway: ['Держите пул 3-6 слотов для массовых загрузок из браузера.', 'Keep concurrency pools around 3-6 slots in browsers.'],
    code: 'async function worker() {\n  while (queue.length) await upload(queue.shift()!);\n}\nawait Promise.all([worker(), worker(), worker()]);',
    build: (opt) => opt
      ? [
          { dur: 35, actor: 'Scheduler', edge: 1, edgeTone: 'info', lane: 'Network', tone: 'info', t: ['Волна 1: файлы 1..3', 'Wave 1: files 1..3'], e: ['Ровно 3 активных слота без перегрузки API.', '3 active slots keep origin healthy.'], net: [{ label: '1, 2, 3', tag: '3/3', tone: 'info' }], reqs: 3, diffs: [{ path: 'pool', kind: 'added', ru: 'слоты 1..3 активны', en: 'slots 1..3 active' }] },
          { dur: 35, actor: 'Network', edge: 2, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Волна 2: файлы 4..6 (OK)', 'Wave 2: files 4..6 (OK)'], e: ['Освободившиеся слоты подхватили хвост: 0 ошибок 429.', 'Freed slots drained the queue with zero 429 errors.'], ui: [{ label: '6/6 uploaded', tag: '0 err', tone: 'ok' }], reqs: 3, diffs: [{ path: 'ui', kind: 'updated', ru: '6/6 без 429', en: '6/6 zero 429' }] },
        ]
      : [
          { dur: 95, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['Шквал 12 запросов -> 429', 'Burst 12 calls -> 429'], e: ['Без пула часть файлов отклонена сервером (HTTP 429 Too Many Requests).', 'Unbounded Promise.all triggered HTTP 429 rate limiting.'], net: [{ label: '429 errors', tag: 'overloaded', tone: 'error' }], ui: [{ label: 'partial fail', tag: '429', tone: 'error' }], reqs: 12, diffs: [{ path: 'net', kind: 'added', ru: 'ошибки HTTP 429', en: 'HTTP 429 failures' }] },
        ],
  },
  {
    id: 'short-polling-visibility', level: 5, order: 21, category: 'edge', scenario: 'short_polling',
    title: ['Polling + скрытая вкладка', 'Polling + hidden tab'],
    summary: ['Останавливает периодический опрос сервера, когда вкладка скрыта.', 'Pauses periodic polling when document.hidden turns true.'],
    flagLabel: ['Пауза при document.hidden', 'Pause on document.hidden'],
    mechanics: [['Пока вкладка видна, опрос идёт каждые N секунд.', 'На visibilitychange: hidden таймер снимается и возобновляется при возврате.'], ['Timer polls while visible.', 'Clears on visibilitychange: hidden and resumes on return.']],
    gotcha: ['Забытый setInterval в фоновых вкладках умножает нагрузку на API в разы.', 'Forgotten background polling multiplies idle backend traffic.'],
    takeaway: ['Всегда привязывайте polling к visibilitychange и AbortController.', 'Always gate polling on visibilitychange and AbortController.'],
    code: 'if (document.hidden) clearInterval(id); else startPolling();',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Network', edge: 1, edgeTone: 'info', lane: 'Network', tone: 'info', t: ['Вкладка видна: GET #1', 'Tab visible: GET #1'], e: ['Активный опрос обновил статус заказа.', 'Active poll refreshed order status.'], net: [{ label: 'GET /status', tag: 'visible', tone: 'info' }], reqs: 1, diffs: [{ path: 'poll', kind: 'added', ru: 'опрос активен', en: 'polling active' }] },
          { dur: 20, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Scheduler', tone: 'ok', t: ['Вкладка скрыта: пауза', 'Tab hidden: paused'], e: ['0 фоновых запросов, экономия батареи и API.', 'Zero background requests: saves battery and API quota.'], sch: [{ label: 'paused', tag: 'hidden', tone: 'ok' }], diffs: [{ path: 'poll', kind: 'removed', ru: 'таймер остановлен', en: 'timer paused' }] },
        ]
      : [
          { dur: 30, actor: 'Network', edge: 2, edgeTone: 'warn', lane: 'Network', tone: 'warn', t: ['Вкладка скрыта: GET #2', 'Tab hidden: GET #2'], e: ['Пользователь ушёл, но клиент всё ещё долбит API.', 'User left the tab while polling keeps hitting origin.'], net: [{ label: 'wasted GET #2', tag: 'hidden', tone: 'warn' }], reqs: 2, diffs: [{ path: 'poll', kind: 'added', ru: 'лишний фоновый GET', en: 'wasted background GET' }] },
          { dur: 45, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['GET #3, #4 впустую', 'GET #3, #4 wasted'], e: ['Тратится сеть и батарея на невидимую вкладку (75 ms).', 'Battery and quota drained on invisible tab (75 ms).'], net: [{ label: 'wasted #3-#4', tag: '4 req', tone: 'error' }], reqs: 2, diffs: [{ path: 'net', kind: 'updated', ru: '4 лишних запроса', en: '4 wasted calls' }] },
        ],
  },
  {
    id: 'long-polling-sse-ws', level: 5, order: 22, category: 'basics', scenario: 'realtime_compare',
    title: ['Long Polling vs SSE / WS', 'Long Polling vs SSE / WS'],
    summary: ['Постоянное соединение SSE/WS доставляет события без повторных HTTP-рукопожатий.', 'Persistent SSE/WS stream delivers events without repeated HTTP handshakes.'],
    flagLabel: ['SSE / WebSocket (vs Polling)', 'SSE / WebSocket (vs Polling)'],
    mechanics: [['SSE/WebSocket держит 1 открытый канал для всех пушей.', 'Long Polling переоткрывает HTTP-запрос после каждого события.'], ['SSE/WebSocket keeps one open channel for pushes.', 'Long Polling reconnects HTTP after every single event.']],
    gotcha: ['WS сложнее проксировать и восстанавливать, если нужен только поток сервер -> клиент (хватит SSE).', 'Use SSE instead of WebSocket when updates flow strictly server-to-client.'],
    takeaway: ['SSE для лент/уведомлений, WebSocket для двустороннего чата.', 'Use SSE for feeds/alerts and WebSocket for bidirectional chat.'],
    code: 'const es = new EventSource("/api/stream");\nes.onmessage = (e) => appendEvent(JSON.parse(e.data));',
    build: (opt) => opt
      ? [
          { dur: 20, actor: 'Network', edge: 1, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['1 открытый поток (SSE/WS)', '1 open stream (SSE/WS)'], e: ['Сервер протолкнул 3 события по одному каналу без лишних заголовков.', 'Server pushed 3 events over a single channel with minimal overhead.'], net: [{ label: '3 push events', tag: '1 conn', tone: 'ok' }], ui: [{ label: 'live feed', tag: '20ms', tone: 'ok' }], reqs: 1, diffs: [{ path: 'stream', kind: 'updated', ru: '1 соединение, 3 события', en: '1 connection, 3 events' }] },
        ]
      : [
          { dur: 40, actor: 'Network', edge: 2, edgeTone: 'warn', lane: 'Network', tone: 'warn', t: ['Long Poll #1 и #2', 'Long Poll #1 and #2'], e: ['Каждое событие закрывает запрос и открывает новый HTTP-цикл.', 'Each event closes and reopens a fresh HTTP request.'], net: [{ label: 'reopen HTTP', tag: '2 req', tone: 'warn' }], reqs: 2, diffs: [{ path: 'net', kind: 'added', ru: 'переоткрытие HTTP #2', en: 'HTTP reopened #2' }] },
          { dur: 40, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Long Poll #3 (80 ms)', 'Long Poll #3 (80 ms)'], e: ['В 3 раза больше заголовков и 4x выше задержка доставки.', '3x header overhead and 4x delivery latency.'], ui: [{ label: 'delayed', tag: '80ms', tone: 'error' }], reqs: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'итого 3 HTTP (80 ms)', en: '3 HTTP calls (80 ms)' }] },
        ],
  },
  {
    id: 'sse-last-event-id', level: 5, order: 23, category: 'pattern', scenario: 'sse_last_event_id',
    title: ['SSE + Last-Event-ID', 'SSE + Last-Event-ID'],
    summary: ['Восстанавливает поток уведомлений ровно с пропущенного события после обрыва сети.', 'Resumes server-sent events from the exact missed ID after reconnect.'],
    flagLabel: ['Заголовок Last-Event-ID', 'Last-Event-ID header'],
    mechanics: [['Браузер автоматически шлёт Last-Event-ID при переподключении EventSource.', 'Сервер досылает только пропущенные события без дублей.'], ['Browser automatically sends Last-Event-ID on SSE reconnect.', 'Server replays strictly missed events with zero duplicates.']],
    gotcha: ['Без поля id: в SSE-ответах клиент пропустит всё, что случилось во время обрыва.', 'Omitting SSE id fields loses events sent during brief disconnects.'],
    takeaway: ['Включайте монотонный id и retry в каждый поток EventSource.', 'Emit monotonic id and retry fields on SSE streams.'],
    code: 'id: 42\nretry: 3000\ndata: {"text":"paid"}',
    build: (opt) => opt
      ? [{ dur: 24, actor: 'Network', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Дослано #43 и #44 (0 потерь)', 'Replayed #43 and #44 (0 lost)'], e: ['После обрыва поток продолжился ровно с id=42.', 'Stream resumed cleanly right after id=42.'], ui: [{ label: 'events 42..44', tag: 'exact', tone: 'ok' }], reqs: 1, diffs: [{ path: 'sse', kind: 'updated', ru: 'поток восстановлен точно', en: 'stream resumed cleanly' }] }]
      : [{ dur: 45, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Пропущены события #43..#44', 'Missed events #43..#44'], e: ['Без Last-Event-ID клиент увидел разрыв в ленте уведомлений.', 'Without Last-Event-ID the user missed events during reconnect.'], ui: [{ label: 'gap #43..44', tag: 'LOST', tone: 'error' }], reqs: 1, stale: 1, diffs: [{ path: 'sse', kind: 'added', ru: 'потеряны 2 события', en: '2 events lost' }] }],
  },
  {
    id: 'ws-heartbeat-reconnect', level: 5, order: 24, category: 'edge', scenario: 'ws_heartbeat_ping', defaultEnabled: false,
    title: ['WebSocket ping/pong (half-open)', 'WebSocket ping/pong heartbeat'],
    summary: ['Обнаруживает «тихий» обрыв сети, когда сокет кажется открытым.', 'Detects silent half-open WebSocket drops where readyState stays OPEN.'],
    flagLabel: ['Heartbeat ping/pong', 'Heartbeat ping/pong'],
    mechanics: [['Клиент шлёт ping каждые 15 s и ждёт pong.', 'При таймауте сокет закрывается принудительно и переподключается.'], ['Client sends periodic ping and expects pong.', 'Missing pong triggers clean reconnect.']],
    gotcha: ['На мобильных сетях переключение Wi-Fi на LTE часто оставляет мёртвый сокет без события close.', 'Mobile handoffs often leave dead sockets with no close event.'],
    takeaway: ['Всегда добавляйте heartbeat и backoff-переподключение на живые WebSocket-каналы.', 'Add heartbeat timers and backoff reconnects to WebSocket clients.'],
    code: 'if (Date.now() - lastPong > 30_000) ws.close();',
    build: (opt) => opt
      ? [{ dur: 25, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'Network', tone: 'ok', t: ['Мёртвый сокет обнаружен (25 ms)', 'Dead socket detected (25 ms)'], e: ['Нет pong: клиент переоткрыл канал и восстановил доставку.', 'Missing pong triggered reconnect and restored live feed.'], net: [{ label: 'reconnected', tag: 'alive', tone: 'ok' }], reqs: 1, diffs: [{ path: 'ws', kind: 'updated', ru: 'канал восстановлен', en: 'socket restored' }] }]
      : [{ dur: 110, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'UI State', tone: 'error', t: ['Тихое зависание (нет close)', 'Silent hang (no close event)'], e: ['Пользователь смотрит на устаревший чат, думая что он online.', 'User views frozen chat believing socket is still online.'], ui: [{ label: 'dead OPEN', tag: 'frozen', tone: 'error' }], stale: 1, diffs: [{ path: 'ws', kind: 'added', ru: 'сокет замер без close', en: 'half-open dead socket' }] }],
  },
  {
    id: 'circuit-breaker-open', level: 5, order: 25, category: 'pattern', scenario: 'circuit_breaker',
    title: ['Circuit Breaker на клиенте', 'Client circuit breaker'],
    summary: ['Временно перестаёт долбить падающий сервис после серии 5xx ошибок.', 'Temporarily short-circuits calls to an unhealthy upstream after repeated 5xx errors.'],
    flagLabel: ['Circuit Breaker (open)', 'Circuit Breaker (open)'],
    mechanics: [['После 3 подряд 500/503 цепь переходит в open на 10 s.', 'Новые вызовы сразу отдают fallback без сетевого ожидания.'], ['After 3 straight 5xx replies, breaker opens for 10 s.', 'New calls fail fast into fallback with zero wait.']],
    gotcha: ['Без полуоткрытого (half-open) состояния сервис не сможет автоматически ожить.', 'Include a half-open probe to recover once upstream heals.'],
    takeaway: ['Защищайте необязательные виджеты (рекомендации, аналитика) предохранителем.', 'Wrap non-critical widgets with simple circuit breakers.'],
    code: 'if (Date.now() < openUntil) return fallback();',
    build: (opt) => opt
      ? [{ dur: 3, actor: 'Scheduler', edge: 1, edgeTone: 'ok', lane: 'UI State', tone: 'ok', t: ['Fast fallback (3 ms, 0 сети)', 'Fast fallback (3 ms, 0 wire)'], e: ['Breaker открыт: UI мгновенно показал резервный блок без ожидания.', 'Breaker open: fallback rendered instantly with zero retries.'], ui: [{ label: 'cached fallback', tag: '3ms', tone: 'ok' }], aborted: 3, diffs: [{ path: 'cb', kind: 'updated', ru: 'защита upstream (0 GET)', en: 'upstream shielded (0 GET)' }] }]
      : [{ dur: 90, actor: 'Network', edge: 2, edgeTone: 'error', lane: 'Network', tone: 'error', t: ['3 запроса в мёртвый API (90 ms)', '3 calls into dead API (90 ms)'], e: ['Каждый переход зря ждёт таймаут падающего сервиса.', 'Every visit wastes time hammering the downed endpoint.'], net: [{ label: '503 x3', tag: '90ms', tone: 'error' }], reqs: 3, diffs: [{ path: 'cb', kind: 'added', ru: 'перегрузка мёртвого API', en: 'dead API hammered' }] }],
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
  cols: [d.inp ?? [], d.sch ?? [], d.net ?? [], d.ui ?? []],
  deltas: [d.reqs ?? 0, d.aborted ?? 0, d.stale ?? 0],
  diffs: d.diffs,
});

const PREVIEW_META: Partial<Record<AsyncRacesScenarioId, PipelinePreviewMeta>> = {
  search_race: { isBugWhenOff: true },
  abort_controller: { isBugWhenOff: true },
  ignore_flag: { isBugWhenOff: true },
  double_submit: { isBugWhenOff: true },
  concurrency_pool: { isBugWhenOff: true },
  promise_all: { isBugWhenOff: true },
  promise_all_settled: { isBugWhenOff: true },
  request_seq_token: {
    isBugWhenOff: true,
    card: {
      bar: 'PUT v1 / v2',
      onBadge: ['409 skip v1', '409 skip v1'],
      offBadge: ['STALE v1', 'STALE v1'],
      onMsg: ['Принята v2: поздний PUT v1 отклонён по версии.', 'v2 committed; late v1 rejected by version token.'],
      offMsg: ['Поздний PUT v1 перезаписал свежую настройку v2.', 'Late PUT v1 overwrote newer v2 state.'],
    },
  },
  unmount_setstate_guard: {
    isBugWhenOff: true,
    card: {
      bar: 'cleanup()',
      onBadge: ['aborted', 'aborted'],
      offBadge: ['BUG', 'BUG'],
      onMsg: ['Cleanup отменил запрос: лишних эффектов нет.', 'Teardown aborted fetch; zero rogue effects.'],
      offMsg: ['Поздний ответ вызвал тост на закрытом экране.', 'Late promise triggered toast after unmount.'],
    },
  },
  leading_vs_trailing: {
    card: {
      bar: 'edge timing',
      onBadge: ['0 ms', '0 ms'],
      offBadge: ['65 ms', '65 ms'],
      onMsg: ['Leading срабатывает сразу, дубли отброшены.', 'Leading fires immediately; duplicates dropped.'],
      offMsg: ['Trailing ждёт 65 ms даже после одного клика.', 'Trailing waits 65 ms even after a single click.'],
    },
  },
  queue_backpressure: {
    isBugWhenOff: true,
    card: {
      bar: 'rAF buffer',
      onBadge: ['60 FPS', '60 FPS'],
      offBadge: ['backlog 10', 'backlog 10'],
      onMsg: ['9 промежуточных тиков слиты в 1 кадр rAF.', '9 stale ticks coalesced into 1 rAF render.'],
      offMsg: ['Очередь из 10 рендеров тормозит живой поток.', '10 queued renders lag behind live stream.'],
    },
  },
  optimistic_rollback_race: {
    isBugWhenOff: true,
    card: {
      bar: 'patch rollback',
      onBadge: ['B kept', 'B kept'],
      offBadge: ['B LOST', 'B LOST'],
      onMsg: ['Откат A затронул только своё поле, B сохранено.', 'Failed mutation A reverted only its field; B kept.'],
      offMsg: ['Откат старого снимка стёр свежую правку B.', 'Old snapshot rollback wiped newer edit B.'],
    },
  },
  single_flight_refresh: {
    card: {
      bar: 'POST /refresh',
      onBadge: ['1 dedup', '1 dedup'],
      offBadge: ['5x logout', '5x logout'],
      onMsg: ['Все 5 запросов дождались одного общего refresh.', 'All 5 calls awaited one shared refresh promise.'],
      offMsg: ['Дубли refresh сломали ротацию и разлогинили.', 'Duplicate refreshes broke rotation and logged out.'],
    },
  },
  retry_jitter: {
    card: {
      bar: 'backoff',
      onBadge: ['smoothed', 'smoothed'],
      offBadge: ['503 storm', '503 storm'],
      onMsg: ['Случайный jitter размазал повторы, API ожил.', 'Random jitter spread retries; API recovered.'],
      offMsg: ['Одновременные повторы снова уронили сервер.', 'Synchronized retries crashed recovering origin.'],
    },
  },
  offline_mutation_queue: {
    card: {
      bar: 'FIFO queue',
      onBadge: ['2/2 synced', '2/2 synced'],
      offBadge: ['0/2 LOST', '0/2 LOST'],
      onMsg: ['Правки из офлайна досланы строго по порядку.', 'Offline edits replayed sequentially with keys.'],
      offMsg: ['Без очереди офлайн-правки были потеряны.', 'Without persistence, offline edits were lost.'],
    },
  },
  promise_all_abort: {
    card: {
      bar: 'shared signal',
      onBadge: ['abort A,C', 'abort A,C'],
      offBadge: ['wasted 75ms', 'wasted 75ms'],
      onMsg: ['Первый сбой сразу оборвал оставшиеся запросы.', 'First failure cancelled orphaned sibling calls.'],
      offMsg: ['Запросы A и C продолжали качать после ошибки.', 'Sibling calls kept downloading after error.'],
    },
  },
  promise_any_mirrors: {
    card: {
      bar: 'EU / US mirrors',
      onBadge: ['US 22ms', 'US 22ms'],
      offBadge: ['fail-fast', 'fail-fast'],
      onMsg: ['Здоровое зеркало US ответило несмотря на сбой EU.', 'Healthy US mirror won despite EU 500.'],
      offMsg: ['Promise.all упал от EU, потеряв ответ US.', 'Promise.all failed on EU even though US succeeded.'],
    },
  },
  sse_last_event_id: {
    card: {
      bar: 'Last-Event-ID',
      onBadge: ['exact', 'exact'],
      offBadge: ['gap #43..44', 'gap #43..44'],
      onMsg: ['Поток дослал пропущенные события #43 и #44.', 'Stream replayed missed events #43 and #44.'],
      offMsg: ['События #43 и #44 потерялись при обрыве.', 'Events #43 and #44 were lost during reconnect.'],
    },
  },
  ws_heartbeat_ping: {
    isBugWhenOff: true,
    card: {
      bar: 'ping / pong',
      onBadge: ['alive', 'alive'],
      offBadge: ['half-open', 'half-open'],
      onMsg: ['Нет pong: канал переоткрыт за 25 ms.', 'Missing pong triggered reconnect in 25 ms.'],
      offMsg: ['Сокет завис открытым без события close.', 'Socket stayed frozen OPEN with no close event.'],
    },
  },
  circuit_breaker: {
    card: {
      bar: 'breaker open',
      onBadge: ['3ms fallback', '3ms fallback'],
      offBadge: ['503 x3', '503 x3'],
      onMsg: ['Breaker мгновенно отдал fallback без запросов.', 'Open breaker returned fallback with zero retries.'],
      offMsg: ['Клиент продолжал бить в упавший API (90 ms).', 'Client kept hammering a downed API (90 ms).'],
    },
  },
};

const api = createPipelineModule<AsyncRacesScenarioId>({
  id: 'async-races',
  moduleTitle: ['Гонки данных', 'Async & Races'],
  lanes: LANES,
  columns: ['User Input', 'Scheduler', 'Network', 'UI State'],
  metricKeys: ['Requests', 'Dropped', 'Stale hits'],
  initActor: 'Input',
  initHint: {
    on: [
      'Флаг «{flag}» включён. Нажмите Пуск или двигайте курсор, чтобы увидеть работу защиты от гонок.',
      'Flag "{flag}" is enabled. Press Play or scrub to observe concurrency control.',
    ],
    off: [
      'Флаг «{flag}» выключен. Сравните лишние запросы, перезаписи и задержку.',
      'Flag "{flag}" is disabled. Compare extra calls, stale overwrites, and latency.',
    ],
  },
  scenarios: SCENARIOS.map((s) => ({
    ...s,
    preview: PREVIEW_META[s.scenario],
    build: (opt) => s.build(opt).map(toStep),
  })),
});

export const ASYNC_RACES_PRESETS = api.presets;
export const validateAsyncRacesInput = api.validateInput;
export const getAsyncRacesFlagLabel = api.getFlagLabel;
export const runAsyncRacesEngine = api.run;
export const translateAsyncRaces = api.translate;
export const getAsyncRacesTheory = api.getTheory;
export const asyncRacesModule = api.module;
