import {
  createPipelineModule,
  type LessonLevel,
  type PipelineDiffDef,
  type PipelineItem,
  type PipelinePreviewMeta,
  type PipelineStepDef,
  type PipelineTone,
} from '@shared/lib';

export type HttpScenarioId =
  | 'max_age'
  | 'etag_304'
  | 'last_modified'
  | 'no_cache_store'
  | 'swr'
  | 'immutable'
  | 'vary'
  | 'tcp_tls'
  | 'http1_hol'
  | 'http2_mux'
  | 'cors_preflight'
  | 'cors_max_age'
  | 'preconnect'
  | 'gzip_brotli'
  | 'private_vs_public'
  | 'must_revalidate'
  | 'stale_if_error'
  | 'cache_busting_hash'
  | 's_maxage_cdn'
  | 'http3_quic'
  | 'keep_alive_reuse'
  | 'range_206'
  | 'link_preload'
  | 'early_hints_103'
  | 'bfcache_restore';

export interface SimpleModuleInput {
  presetId?: string;
  scenario: HttpScenarioId;
  flags?: Record<string, boolean>;
}

const LANES = ['Browser', 'Cache', 'CDN', 'Origin'];

interface StepDef {
  dur: number;
  actor: string;
  edge?: number;
  edgeTone?: PipelineTone;
  lane: string;
  tone: PipelineTone;
  titleRu: string;
  titleEn: string;
  expRu: string;
  expEn: string;
  browser?: { label: string; tag?: string; tone?: PipelineTone }[];
  cache?: { label: string; tag?: string; tone?: PipelineTone }[];
  cdn?: { label: string; tag?: string; tone?: PipelineTone }[];
  origin?: { label: string; tag?: string; tone?: PipelineTone }[];
  hitDelta?: number;
  reqDelta?: number;
  kb?: number;
  diffs?: { path: string; kind: 'added' | 'removed' | 'updated'; ru: string; en: string }[];
}

interface ScenarioMeta {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'pattern' | 'bug' | 'edge';
  scenario: HttpScenarioId;
  title: [string, string];
  summary: [string, string];
  flagLabel: [string, string];
  defaultEnabled?: boolean;
  theoryTitle: [string, string];
  theorySummary: [string, string];
  mechanics: [string[], string[]];
  gotcha: [string, string];
  takeaway: [string, string];
  code: string;
  build: (opt: boolean) => StepDef[];
}

const SCENARIOS: ScenarioMeta[] = [
  {
    id: 'cache-control-max-age', level: 1, order: 1, category: 'basics', scenario: 'max_age',
    title: ['Cache-Control: max-age', 'Cache-Control: max-age'],
    summary: ['Локальный хит без обращения к серверу до истечения TTL.', 'Local cache hit with zero server calls until TTL expires.'],
    flagLabel: ['Cache-Control: max-age=3600', 'Cache-Control: max-age=3600'],
    theoryTitle: ['Cache-Control: max-age', 'Cache-Control: max-age'],
    theorySummary: ['Браузер хранит ответ локально и пропускает сеть, пока max-age не истёк.', 'Browser serves the response from local cache until max-age expires.'],
    mechanics: [['Первый запрос скачивает app.js и получает max-age=3600.', 'Повторный запрос читает memory/disk cache за 2 ms.'], ['First request fetches app.js with max-age=3600.', 'Repeat request hits local cache in 2 ms.']],
    gotcha: ['Без хэша в имени файла пользователи застрянут на старой версии JS.', 'Without content hashes, users get stuck on old assets.'],
    takeaway: ['Ставьте долгий max-age только на файлы с хэшем в имени.', 'Pair long max-age strictly with hashed asset filenames.'],
    code: 'Cache-Control: public, max-age=3600',
    build: (opt) => opt
      ? [
          { dur: 80, actor: 'Browser', edge: 0, edgeTone: 'info', lane: 'Browser', tone: 'info', titleRu: 'GET /app.js (miss)', titleEn: 'GET /app.js (miss)', expRu: 'Локальный кэш пуст. Запрос уходит на origin и сохраняет ответ с max-age=3600 (120 KB, 80 ms).', expEn: 'Cache miss. Request fetches origin and stores the reply with max-age=3600 (120 KB, 80 ms).', browser: [{ label: 'GET /app.js', tag: 'miss', tone: 'warn' }], origin: [{ label: '200 OK', tag: 'max-age=3600', tone: 'ok' }], reqDelta: 1, kb: 120, diffs: [{ path: 'req', kind: 'added', ru: 'GET /app.js (120 KB)', en: 'GET /app.js (120 KB)' }, { path: 'cache', kind: 'added', ru: 'TTL max-age=3600', en: 'TTL max-age=3600' }] },
          { dur: 2, actor: 'Cache', edge: 0, edgeTone: 'ok', lane: 'Cache', tone: 'ok', titleRu: 'Повторный GET (hit)', titleEn: 'Repeat GET (hit)', expRu: 'TTL активен: disk cache отдаёт файл за 2 ms без обращения к origin (0 KB сети).', expEn: 'TTL valid: disk cache serves the file in 2 ms with zero origin traffic (0 KB wire).', browser: [{ label: 'app.js', tag: '200 (cache)', tone: 'ok' }], cache: [{ label: 'max-age: 3600', tag: 'hit', tone: 'ok' }], hitDelta: 1, kb: 0, diffs: [{ path: 'cache', kind: 'updated', ru: 'cache hit (2 ms)', en: 'cache hit (2 ms)' }, { path: 'net', kind: 'removed', ru: 'сеть пропущена', en: 'network skipped' }] },
        ]
      : [
          { dur: 80, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'GET /app.js (без кэша)', titleEn: 'GET /app.js (no cache)', expRu: 'Заголовок max-age отсутствует: первый переход скачивает полные 120 KB за 80 ms.', expEn: 'Without max-age, first navigation downloads the full 120 KB in 80 ms.', browser: [{ label: 'GET /app.js', tag: '200', tone: 'warn' }], origin: [{ label: '200 OK', tag: '120 KB', tone: 'warn' }], reqDelta: 1, kb: 120, diffs: [{ path: 'req', kind: 'added', ru: 'GET /app.js (120 KB)', en: 'GET /app.js (120 KB)' }] },
          { dur: 80, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Повторный GET (снова 120 KB)', titleEn: 'Repeat GET (120 KB again)', expRu: 'Кэш пуст: второй переход тратит ещё 80 ms и 120 KB (итого 240 KB вместо 120 KB).', expEn: 'Cache empty: second visit spends another 80 ms and 120 KB (240 KB total vs 120 KB).', browser: [{ label: 'GET /app.js', tag: 'miss', tone: 'error' }], origin: [{ label: '200 OK', tag: '120 KB', tone: 'error' }], reqDelta: 1, kb: 120, diffs: [{ path: 'net', kind: 'updated', ru: 'повтор 120 KB (всего 240 KB)', en: 'redownload 120 KB (240 KB total)' }] },
        ],
  },
  {
    id: 'no-cache-vs-no-store', level: 1, order: 2, category: 'bug', scenario: 'no_cache_store',
    title: ['no-cache vs no-store', 'no-cache vs no-store'],
    summary: ['no-cache требует ревалидации, no-store полностью запрещает хранение.', 'no-cache revalidates before reuse; no-store forbids storing anything.'],
    flagLabel: ['no-cache (вместо no-store)', 'no-cache (vs no-store)'],
    theoryTitle: ['no-cache vs no-store', 'no-cache vs no-store'],
    theorySummary: ['Самая частая путаница в HTTP-заголовках.', 'Most commonly confused Cache-Control directives.'],
    mechanics: [['no-cache сохраняет копию, но проверяет ETag каждый раз.', 'no-store запрещает сохранять ответ на диск и в память.'], ['no-cache stores a copy and revalidates each request.', 'no-store prevents saving any copy at all.']],
    gotcha: ['Ставить no-store на статику убивает производительность.', 'Putting no-store on static assets wastes bandwidth.'],
    takeaway: ['Используйте no-cache для index.html и no-store только для секретных данных.', 'Use no-cache for index.html and reserve no-store for sensitive data.'],
    code: '// HTML\nCache-Control: no-cache\n// Банковские данные\nCache-Control: no-store',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Cache', edge: 0, edgeTone: 'info', lane: 'Cache', tone: 'info', titleRu: 'no-cache: ревалидация ETag', titleEn: 'no-cache: ETag check', expRu: 'Копия хранится локально; браузер проверяет ETag и получает 304 (0 KB тела, 25 ms).', expEn: 'Copy stays stored; browser checks ETag and gets 304 (0 KB body, 25 ms).', cache: [{ label: 'stored copy', tag: 'no-cache', tone: 'warn' }], origin: [{ label: '304 OK', tag: '0 KB', tone: 'ok' }], hitDelta: 1, reqDelta: 1, diffs: [{ path: 'cache', kind: 'updated', ru: 'копия сохранена (no-cache)', en: 'copy kept (no-cache)' }, { path: 'status', kind: 'updated', ru: '304 Not Modified (0 KB)', en: '304 Not Modified (0 KB)' }] },
        ]
      : [
          { dur: 95, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'no-store: кэш запрещён', titleEn: 'no-store: nothing stored', expRu: 'Браузер не сохраняет ответ: каждый запрос тянет полные 64 KB за 95 ms.', expEn: 'Browser stores nothing: every request downloads all 64 KB in 95 ms.', cache: [{ label: 'empty', tag: 'no-store', tone: 'error' }], origin: [{ label: '200 OK', tag: '64 KB', tone: 'warn' }], reqDelta: 1, kb: 64, diffs: [{ path: 'cache', kind: 'removed', ru: 'запись запрещена (no-store)', en: 'storage forbidden (no-store)' }, { path: 'net', kind: 'updated', ru: '200 OK (+64 KB)', en: '200 OK (+64 KB)' }] },
        ],
  },
  {
    id: 'immutable-bundle', level: 1, order: 3, category: 'pattern', scenario: 'immutable',
    title: ['immutable для хэш-бандлов', 'immutable hashed bundles'],
    summary: ['Отказ от лишних проверок ETag даже при нажатии F5.', 'Skips revalidation even on browser reload (F5).'],
    flagLabel: ['immutable', 'immutable'],
    theoryTitle: ['immutable для бандлов с хэшем', 'immutable for hashed bundles'],
    theorySummary: ['Если URL содержит content hash, содержимое никогда не изменится.', 'Content-hashed filenames guarantee bytes never change at that URL.'],
    mechanics: [['app.8f2c1.js кэшируется на 1 год с immutable.', 'Даже reload не шлёт If-None-Match.'], ['app.8f2c1.js caches 1 year with immutable.', 'Reload skips conditional network checks.']],
    gotcha: ['Никогда не ставьте immutable на index.html.', 'Never set immutable on index.html.'],
    takeaway: ['Комбинируйте хэш в имени файла + max-age=31536000, immutable.', 'Combine hashed filenames with max-age=31536000, immutable.'],
    code: 'Cache-Control: public, max-age=31536000, immutable',
    build: (opt) => opt
      ? [
          { dur: 2, actor: 'Cache', edge: 0, edgeTone: 'ok', lane: 'Cache', tone: 'ok', titleRu: 'Reload F5: 0 запросов', titleEn: 'Reload F5: 0 requests', expRu: 'Директива immutable пропустила условную проверку и отдала файл за 2 ms.', expEn: 'immutable skipped conditional revalidation and served the bundle in 2 ms.', cache: [{ label: 'app.8f2c1.js', tag: 'immutable', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'net', kind: 'removed', ru: '0 HTTP-запросов на F5', en: '0 HTTP requests on F5' }, { path: 'cache', kind: 'updated', ru: 'immutable hit (2 ms)', en: 'immutable hit (2 ms)' }] },
        ]
      : [
          { dur: 35, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Reload F5: лишний 304', titleEn: 'Reload F5: wasted 304', expRu: 'Без immutable браузер при F5 отправляет If-None-Match и тратит 35 ms на RTT.', expEn: 'Without immutable, F5 reload sends If-None-Match and wastes a 35 ms RTT.', browser: [{ label: 'reload F5', tag: 'check', tone: 'warn' }], origin: [{ label: '304 Not Modified', tag: '35ms', tone: 'warn' }], reqDelta: 1, hitDelta: 1, diffs: [{ path: 'req', kind: 'added', ru: 'лишний If-None-Match', en: 'extra If-None-Match' }] },
        ],
  },
  {
    id: 'cache-busting-hash', level: 1, order: 4, category: 'pattern', scenario: 'cache_busting_hash',
    title: ['Cache Busting (content hash)', 'Cache busting (content hash)'],
    summary: ['Меняет хэш в имени файла при деплое, чтобы мгновенно обновить кэши.', 'Changes filename content hashes on deploy to roll out updates safely.'],
    flagLabel: ['Имя с хэшем (app.9f2a.js)', 'Content hash (app.9f2a.js)'],
    theoryTitle: ['Cache Busting через content hash', 'Cache busting via content hash'],
    theorySummary: ['Новая сборка генерирует новый URL, поэтому старый долгий TTL не мешает релизу.', 'Every changed asset receives a unique URL so long TTL never blocks releases.'],
    mechanics: [['index.html (no-cache) ссылается на app.9f2a.js.', 'После релиза браузер качает только изменившиеся чанки.'], ['index.html (no-cache) points to app.9f2a.js.', 'Deploy downloads only changed chunks.']],
    gotcha: ['Если index.html закэшировать надолго, браузер никогда не узнает новый хэш.', 'Caching index.html aggressively prevents discovering new chunk hashes.'],
    takeaway: ['Хэшируйте статику, а HTML отдавайте с no-cache.', 'Hash static bundles and serve HTML with no-cache.'],
    code: 'index.html -> /assets/app.9f2a1.js (max-age=31536000, immutable)',
    build: (opt) => opt
      ? [
          { dur: 20, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'Новый хэш app.9f2a.js', titleEn: 'New hash app.9f2a.js', expRu: 'Релиз подхватился сразу; неизменённые vendor-чанки остались в кэше.', expEn: 'Release loaded right away while unchanged vendor chunks stayed cached.', browser: [{ label: 'app.9f2a.js', tag: 'fresh', tone: 'ok' }], reqDelta: 1, kb: 48, diffs: [{ path: 'deploy', kind: 'updated', ru: 'мгновенный релиз (48 KB)', en: 'instant rollout (48 KB)' }] },
        ]
      : [
          { dur: 2, actor: 'Cache', edge: 0, edgeTone: 'error', lane: 'Cache', tone: 'error', titleRu: 'Баг: старый app.js', titleEn: 'Bug: stale app.js', expRu: 'Без хэша браузер держит сломанный старый код до конца max-age.', expEn: 'Without content hash, users run outdated code until TTL expires.', cache: [{ label: 'old app.js', tag: 'stale', tone: 'error' }], hitDelta: 1, diffs: [{ path: 'deploy', kind: 'updated', ru: 'пользователь на старом релизе', en: 'stuck on old release' }] },
        ],
  },
  {
    id: 's-maxage-cdn-ttl', level: 1, order: 5, category: 'pattern', scenario: 's_maxage_cdn',
    title: ['s-maxage для CDN и прокси', 's-maxage for CDNs & proxies'],
    summary: ['Задаёт отдельный TTL на CDN, не запирая данные в браузере.', 'Sets a separate CDN TTL without pinning stale copies in browsers.'],
    flagLabel: ['max-age=0, s-maxage=300', 'max-age=0, s-maxage=300'],
    theoryTitle: ['s-maxage vs max-age', 's-maxage vs max-age'],
    theorySummary: ['Браузеры читают max-age, а общие кэши (CDN, Varnish) подчиняются s-maxage.', 'Browsers follow max-age while shared caches honor s-maxage.'],
    mechanics: [['CDN держит копию 300 секунд и сбрасывается purge-запросом при деплое.', 'Браузер всегда проверяет актуальную версию у ближайшего узла CDN.'], ['CDN caches for 300 s and purges on publish.', 'Browser revalidates quickly against edge CDN.']],
    gotcha: ['CDN нельзя сбрасывать для конкретного пользователя, поэтому не ставьте s-maxage на private-роуты.', 'Never combine s-maxage with personalized endpoints.'],
    takeaway: ['Комбинируйте s-maxage с purge API для мгновенного обновления лендингов и каталогов.', 'Use s-maxage plus CDN purge for fast global updates.'],
    code: 'Cache-Control: public, max-age=0, s-maxage=300',
    build: (opt) => opt
      ? [
          { dur: 6, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Edge hit (s-maxage=300)', titleEn: 'Edge hit (s-maxage=300)', expRu: 'Origin разгружен: CDN отдал ответ за 6 ms и готов к purge.', expEn: 'Origin offloaded: CDN replied in 6 ms and remains purgeable.', cdn: [{ label: 'edge cached', tag: '300s', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'cdn', kind: 'updated', ru: 'edge hit (6 ms)', en: 'edge hit (6 ms)' }] },
        ]
      : [
          { dur: 75, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Каждый визит бьёт в origin', titleEn: 'Every visit hits origin', expRu: 'Без s-maxage CDN пропускает запросы напрямую на сервер (75 ms).', expEn: 'Without s-maxage, CDN forwards every request to origin (75 ms).', origin: [{ label: '200 OK', tag: '75ms', tone: 'warn' }], reqDelta: 1, kb: 60, diffs: [{ path: 'origin', kind: 'added', ru: 'лишняя нагрузка на origin', en: 'extra origin load' }] },
        ],
  },
  {
    id: 'etag-304', level: 2, order: 6, category: 'pattern', scenario: 'etag_304',
    title: ['ETag и 304', 'ETag & 304'],
    summary: ['Валидация кэша без повторной передачи тела ответа.', 'Revalidates cache without transferring the response body.'],
    flagLabel: ['ETag + If-None-Match', 'ETag + If-None-Match'],
    theoryTitle: ['ETag и 304 Not Modified', 'ETag and 304 Not Modified'],
    theorySummary: ['Сервер сравнивает If-None-Match и возвращает пустой 304 при совпадении хэша.', 'Origin compares If-None-Match and returns an empty 304 on match.'],
    mechanics: [['Клиент отправляет If-None-Match: "v1".', 'Сервер подтверждает совпадение ответом 304 (0 KB тела).'], ['Client sends If-None-Match: "v1".', 'Origin replies 304 Not Modified (0 KB body).']],
    gotcha: ['Лишний RTT всё равно тратится, если отсутствует max-age.', 'A network RTT still happens when max-age is zero.'],
    takeaway: ['Используйте ETag для HTML и JSON API, где важна свежесть при экономии трафика.', 'Use ETag on HTML and JSON APIs to stay fresh while saving bandwidth.'],
    code: 'If-None-Match: "a1b2c3"\n-> HTTP/1.1 304 Not Modified',
    build: (opt) => [
      { dur: 45, actor: 'Browser', edge: 0, edgeTone: 'info', lane: 'Browser', tone: 'info', titleRu: opt ? 'If-None-Match: "v1"' : 'GET /data.json (без ETag)', titleEn: opt ? 'If-None-Match: "v1"' : 'GET /data.json (no ETag)', expRu: opt ? 'Браузер отправляет хэш "v1", чтобы проверить актуальность кэша.' : 'Заголовок If-None-Match отсутствует: сервер не знает версию копии клиента.', expEn: opt ? 'Browser sends stored hash "v1" to revalidate the cached copy.' : 'If-None-Match is omitted: origin cannot check client cache version.', browser: [{ label: 'GET /data.json', tag: opt ? 'ETag' : 'no ETag', tone: opt ? 'info' : 'warn' }], cache: [{ label: 'cached "v1"', tag: 'stale', tone: 'warn' }], reqDelta: 1, diffs: [{ path: 'req', kind: 'added', ru: opt ? 'If-None-Match: "v1"' : 'GET без валидатора', en: opt ? 'If-None-Match: "v1"' : 'GET without validator' }] },
      opt
        ? { dur: 15, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: '304 Not Modified', titleEn: '304 Not Modified', expRu: 'Хэши совпали: тело ответа не передаётся (0 KB), браузер берёт копию из кэша.', expEn: 'Hashes match: empty 304 body (0 KB), browser reuses the cached entry.', cache: [{ label: 'reused "v1"', tag: '304', tone: 'ok' }], origin: [{ label: 'ETag match', tag: '304', tone: 'ok' }], hitDelta: 1, kb: 0, diffs: [{ path: 'status', kind: 'updated', ru: '304 Not Modified (0 KB)', en: '304 Not Modified (0 KB)' }, { path: 'cache', kind: 'updated', ru: 'повторно использован "v1"', en: 'reused "v1"' }] }
        : { dur: 90, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: '200 OK (полное тело)', titleEn: '200 OK (full body)', expRu: 'Без ETag сервер заново передал все 80 KB JSON за 90 ms.', expEn: 'Without ETag, origin resent all 80 KB JSON in 90 ms.', origin: [{ label: 'full JSON', tag: '200', tone: 'warn' }], kb: 80, diffs: [{ path: 'net', kind: 'updated', ru: '200 OK (+80 KB тела)', en: '200 OK (+80 KB body)' }] },
    ],
  },
  {
    id: 'last-modified-ims', level: 2, order: 7, category: 'basics', scenario: 'last_modified',
    title: ['Last-Modified / IMS', 'Last-Modified / IMS'],
    summary: ['Условный запрос по дате изменения ресурса.', 'Conditional revalidation by modification timestamp.'],
    flagLabel: ['If-Modified-Since', 'If-Modified-Since'],
    theoryTitle: ['Last-Modified и If-Modified-Since', 'Last-Modified & If-Modified-Since'],
    theorySummary: ['Точность равна 1 секунде, но работает проще без вычисления хэша.', '1-second timestamp precision with simpler server setup than ETag.'],
    mechanics: [['Клиент шлёт If-Modified-Since с датой кэша.', 'Если файл не менялся, сервер отвечает 304.'], ['Client sends If-Modified-Since.', 'Unchanged file yields 304 Not Modified.']],
    gotcha: ['Два изменения в пределах одной секунды не различаются.', 'Two edits inside the same second collide.'],
    takeaway: ['Для частых обновлений предпочитайте ETag.', 'Prefer ETag for sub-second updates.'],
    code: 'If-Modified-Since: Wed, 21 Oct 2026 07:28:00 GMT',
    build: (opt) => opt
      ? [
          { dur: 35, actor: 'Browser', edge: 0, edgeTone: 'info', lane: 'Browser', tone: 'info', titleRu: 'Проверка If-Modified-Since', titleEn: 'Send If-Modified-Since', expRu: 'Браузер отправил дату сохранённой версии для сравнения на origin.', expEn: 'Browser sent cached resource timestamp for origin comparison.', browser: [{ label: 'IMS header', tag: 'check', tone: 'info' }], cache: [{ label: 'cached date', tag: 'stale', tone: 'warn' }], reqDelta: 1, diffs: [{ path: 'req', kind: 'added', ru: 'заголовок If-Modified-Since', en: 'If-Modified-Since header' }] },
          { dur: 15, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'Дата не менялась (304)', titleEn: 'Unchanged (304)', expRu: 'Файл не обновлялся: сервер вернул пустой 304 (0 KB вместо 64 KB).', expEn: 'File unchanged: origin returned empty 304 (0 KB vs 64 KB).', origin: [{ label: '304 Not Modified', tag: '0 KB', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'status', kind: 'updated', ru: '304 Not Modified (0 KB)', en: '304 Not Modified (0 KB)' }] },
        ]
      : [
          { dur: 75, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'GET без If-Modified-Since', titleEn: 'GET without If-Modified-Since', expRu: 'Без даты кэша сервер передал весь файл повторно (64 KB, 75 ms).', expEn: 'Without timestamp validation, origin resent the full 64 KB file in 75 ms.', browser: [{ label: 'GET /feed.json', tag: 'no IMS', tone: 'warn' }], origin: [{ label: '200 OK', tag: '64 KB', tone: 'warn' }], reqDelta: 1, kb: 64, diffs: [{ path: 'net', kind: 'updated', ru: 'повтор 64 KB (нет 304)', en: 'resent 64 KB (no 304)' }] },
        ],
  },
  {
    id: 'http-swr', level: 2, order: 8, category: 'pattern', scenario: 'swr',
    title: ['HTTP stale-while-revalidate', 'HTTP stale-while-revalidate'],
    summary: ['Ответ из кэша без задержки и фоновая ревалидация на CDN/браузере.', 'Serves cached response with zero wait while CDN/browser refreshes asynchronously.'],
    flagLabel: ['stale-while-revalidate', 'stale-while-revalidate'],
    theoryTitle: ['HTTP stale-while-revalidate', 'HTTP stale-while-revalidate'],
    theorySummary: ['Пользователь получает ответ за 3 ms, а свежесть обновляется вне критического пути.', 'Users receive cached content in 3 ms while revalidation runs off the critical path.'],
    mechanics: [['В окне SWR кэш отдаёт старый ответ без паузы.', 'Параллельно уходит фоновый запрос к Origin.'], ['Inside SWR window cache serves stale content.', 'Background fetch refreshes cache asynchronously.']],
    gotcha: ['Не подходит для критичных данных вроде остатка средств.', 'Avoid SWR for strictly consistent balances or auth tokens.'],
    takeaway: ['Отлично работает для каталогов, блогов и публичных API.', 'Ideal for catalogs, blogs, and public read APIs.'],
    code: 'Cache-Control: max-age=60, stale-while-revalidate=300',
    build: (opt) => opt
      ? [
          { dur: 3, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Ответ из SWR (3 ms)', titleEn: 'SWR hit reply (3 ms)', expRu: 'CDN отдал устаревшую копию без ожидания origin.', expEn: 'CDN served the stale copy without waiting for origin.', browser: [{ label: '200 OK', tag: '3ms', tone: 'ok' }], cdn: [{ label: 'SWR hit', tag: 'stale', tone: 'warn' }], hitDelta: 1, diffs: [{ path: 'cdn', kind: 'updated', ru: 'SWR hit (3 ms)', en: 'SWR hit (3 ms)' }] },
          { dur: 55, actor: 'Origin', edge: 2, edgeTone: 'info', lane: 'Origin', tone: 'info', titleRu: 'Фоновая ревалидация', titleEn: 'Background refresh', expRu: 'CDN обновляет запись в фоне (24 KB), следующие пользователи получат v2.', expEn: 'CDN refreshes the entry in background (24 KB) for subsequent visitors.', cdn: [{ label: 'updated v2', tag: 'fresh', tone: 'ok' }], origin: [{ label: '200 OK', tag: 'bg', tone: 'info' }], reqDelta: 1, kb: 24, diffs: [{ path: 'cdn', kind: 'added', ru: 'фоновый GET (v2)', en: 'background GET (v2)' }] },
        ]
      : [
          { dur: 58, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Блокирующий GET (без SWR)', titleEn: 'Blocking GET (no SWR)', expRu: 'Без SWR браузер ждёт origin 58 ms перед показом данных.', expEn: 'Without SWR, browser stalls 58 ms waiting for origin before rendering.', browser: [{ label: 'waiting', tag: '58ms', tone: 'warn' }], origin: [{ label: '200 OK', tag: '24 KB', tone: 'warn' }], reqDelta: 1, kb: 24, diffs: [{ path: 'net', kind: 'updated', ru: 'блокировка UI (58 ms)', en: 'UI blocked (58 ms)' }] },
        ],
  },
  {
    id: 'must-revalidate-offline', level: 2, order: 9, category: 'edge', scenario: 'must_revalidate',
    title: ['must-revalidate', 'must-revalidate'],
    summary: ['Запрещает отдавать устаревший кэш при недоступном origin.', 'Forbids serving stale entries when origin is unreachable.'],
    flagLabel: ['must-revalidate', 'must-revalidate'],
    theoryTitle: ['Cache-Control: must-revalidate', 'Cache-Control: must-revalidate'],
    theorySummary: ['После истечения max-age клиент обязан проверить сервер и вернуть 504 при сбое сети.', 'Once max-age expires, cache must verify with origin instead of serving stale bytes.'],
    mechanics: [['Пока TTL свеж, ответ идёт из кэша.', 'После TTL и при offline must-revalidate блокирует просроченные данные.'], ['Fresh entries serve from cache normally.', 'After expiry, unreachable origin fails instead of returning stale state.']],
    gotcha: ['Не путайте с no-cache: must-revalidate разрешает локальный hit до истечения max-age.', 'Unlike no-cache, must-revalidate still allows hits while fresh.'],
    takeaway: ['Включайте must-revalidate для цен, прав доступа и юридических документов.', 'Add must-revalidate for pricing, permissions, and legal docs.'],
    code: 'Cache-Control: max-age=30, must-revalidate',
    build: (opt) => opt
      ? [
          { dur: 40, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Origin упал: 504 вместо stale', titleEn: 'Origin down: 504 vs stale', expRu: 'Просроченный кэш заблокирован, пользователь не увидит неверную цену.', expEn: 'Stale entry blocked so outdated pricing never renders.', origin: [{ label: '504 Timeout', tag: 'strict', tone: 'warn' }], reqDelta: 1, diffs: [{ path: 'cache', kind: 'removed', ru: 'stale запрещён', en: 'stale blocked' }] },
        ]
      : [
          { dur: 4, actor: 'Cache', edge: 0, edgeTone: 'warn', lane: 'Cache', tone: 'warn', titleRu: 'Отдана старая цена из кэша', titleEn: 'Served outdated cached price', expRu: 'Без must-revalidate прокси вернул устаревший ответ.', expEn: 'Without must-revalidate, proxy served an expired price.', cache: [{ label: 'old price', tag: 'stale', tone: 'error' }], hitDelta: 1, diffs: [{ path: 'cache', kind: 'updated', ru: 'риск устаревших данных', en: 'stale data served' }] },
        ],
  },
  {
    id: 'stale-if-error-fallback', level: 2, order: 10, category: 'pattern', scenario: 'stale_if_error',
    title: ['stale-if-error fallback', 'stale-if-error fallback'],
    summary: ['Отдаёт копию из кэша во время 5xx-сбоев origin вместо страницы ошибки.', 'Serves cached copy during origin 5xx outages instead of an error screen.'],
    flagLabel: ['stale-if-error=600', 'stale-if-error=600'],
    theoryTitle: ['Cache-Control: stale-if-error', 'Cache-Control: stale-if-error'],
    theorySummary: ['Повышает отказоустойчивость публичных страниц при кратких падениях бэкенда.', 'Improves availability of read pages during brief origin incidents.'],
    mechanics: [['TTL истёк, CDN идёт на origin.', 'При ответе 500/503 CDN отдаёт старую копию в окне 600 секунд.'], ['TTL expires and CDN probes origin.', 'On 500/503, CDN serves the cached copy for up to 600 s.']],
    gotcha: ['Не скрывайте ошибки 5xx в метриках: логируйте аварийные fallback-ответы.', 'Keep alerting on origin 5xx spikes even while fallback masks user pain.'],
    takeaway: ['Добавляйте stale-if-error к каталогам и маркетинговым страницам.', 'Pair stale-if-error with catalogs and marketing pages.'],
    code: 'Cache-Control: max-age=60, stale-if-error=600',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Origin вернул 503', titleEn: 'Origin replied 503', expRu: 'Попытка обновления не удалась из-за перегрузки.', expEn: 'Revalidation failed due to origin outage.', origin: [{ label: '503 Error', tag: 'down', tone: 'error' }], reqDelta: 1, diffs: [{ path: 'origin', kind: 'updated', ru: 'сбой 503 на origin', en: 'origin 503 outage' }] },
          { dur: 3, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Fallback из кэша (200)', titleEn: 'Served cached fallback (200)', expRu: 'Пользователь видит рабочую страницу вместо ошибки.', expEn: 'Visitor receives a working page instead of 503.', cdn: [{ label: 'stale copy', tag: 'saved', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'cdn', kind: 'updated', ru: 'сайт остался доступен', en: 'site stayed online' }] },
        ]
      : [
          { dur: 25, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Экран ошибки 503', titleEn: '503 error screen', expRu: 'Без stale-if-error сбой origin сразу ломает страницу пользователю.', expEn: 'Without stale-if-error, users hit a raw 503 error page.', browser: [{ label: '503 Down', tag: 'broken', tone: 'error' }], reqDelta: 1, diffs: [{ path: 'ui', kind: 'updated', ru: 'простой для пользователя', en: 'user-facing downtime' }] },
        ],
  },
  {
    id: 'vary-header', level: 3, order: 11, category: 'edge', scenario: 'vary',
    title: ['Заголовок Vary', 'Vary header'],
    summary: ['Раздельные копии кэша по Accept-Encoding или Accept-Language.', 'Splits cached variants by Accept-Encoding or Accept-Language.'],
    flagLabel: ['Vary: Accept-Encoding (вместо User-Agent)', 'Vary: Accept-Encoding (vs User-Agent)'],
    theoryTitle: ['Заголовок Vary', 'Vary header'],
    theorySummary: ['CDN и браузер ключуют кэш не только по URL, но и по указанным заголовкам.', 'Caches key entries by URL plus every header listed in Vary.'],
    mechanics: [['Запрос с br получает brotli-вариант.', 'Запрос с gzip получает отдельную gzip-копию.'], ['br client gets brotli variant.', 'gzip client gets a distinct cached entry.']],
    gotcha: ['Vary: User-Agent взрывает число вариантов и обрушивает hit-rate CDN.', 'Vary: User-Agent explodes cache keys and kills CDN hit ratio.'],
    takeaway: ['Указывайте в Vary только узкий набор заголовков вроде Accept-Encoding.', 'Keep Vary limited to low-cardinality headers like Accept-Encoding.'],
    code: 'Vary: Accept-Encoding, Accept-Language',
    build: (opt) => opt
      ? [
          { dur: 4, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Вариант br (hit)', titleEn: 'Variant br (hit)', expRu: 'Низкая кардинальность ключа: CDN отдал сжатую brotli-копию за 4 ms.', expEn: 'Low key cardinality: CDN served the brotli entry in 4 ms.', cdn: [{ label: 'key+br', tag: 'hit', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'cdn', kind: 'updated', ru: 'ключ URL+br (hit)', en: 'key URL+br (hit)' }] },
          { dur: 40, actor: 'CDN', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Вариант gzip (miss -> cache)', titleEn: 'Variant gzip (miss -> cache)', expRu: 'Создана вторая и последняя запись по Accept-Encoding; hit-rate остаётся высоким.', expEn: 'Stored the second and final Accept-Encoding entry; hit ratio stays high.', cdn: [{ label: 'key+gzip', tag: 'stored', tone: 'ok' }], reqDelta: 1, kb: 55, diffs: [{ path: 'cdn', kind: 'added', ru: 'ключ URL+gzip', en: 'key URL+gzip' }] },
        ]
      : [
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Chrome 131 (miss)', titleEn: 'Chrome 131 (miss)', expRu: 'Vary: User-Agent создаёт отдельный ключ под каждую версию браузера.', expEn: 'Vary: User-Agent mints a distinct cache key per browser version.', cdn: [{ label: 'UA #1', tag: 'miss', tone: 'error' }], reqDelta: 1, kb: 55, diffs: [{ path: 'cdn', kind: 'added', ru: 'взрыв ключей UA #1', en: 'key explosion UA #1' }] },
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Safari 18 (снова miss)', titleEn: 'Safari 18 (miss again)', expRu: 'Hit-rate падает к нулю: каждый User-Agent бьёт в origin (+55 KB).', expEn: 'Hit ratio collapses: each User-Agent hits origin (+55 KB).', cdn: [{ label: 'UA #2', tag: 'miss', tone: 'error' }], reqDelta: 1, kb: 55, diffs: [{ path: 'cdn', kind: 'updated', ru: 'взрыв ключей UA #2', en: 'key explosion UA #2' }] },
        ],
  },
  {
    id: 'private-vs-public-cache', level: 3, order: 12, category: 'bug', scenario: 'private_vs_public',
    title: ['private vs public в Cache-Control', 'private vs public Cache-Control'],
    summary: ['С public CDN сохраняет личный ответ пользователя A и отдаёт его B.', 'With public, CDN caches user A response and serves it to visitor B.'],
    flagLabel: ['Cache-Control: private', 'Cache-Control: private'],
    theoryTitle: ['Cache-Control: private vs public', 'Cache-Control: private vs public'],
    theorySummary: ['Личные данные можно кэшировать только в браузере, но не на общем прокси или CDN.', 'Personal responses belong only in browser cache, never on shared CDNs.'],
    mechanics: [['С private CDN пропускает запись, а браузер хранит свою копию.', 'С public второй пользователь рискует получить чужой профиль.'], ['With private, CDN skips storing while browser caches locally.', 'With public, another user can receive someone else’s payload.']],
    gotcha: ['Ошибочный public на /api/me приводит к утечке сессионных данных между пользователями.', 'Marking /api/me public leaks personal responses across visitors.'],
    takeaway: ['Ставьте private, max-age=60 или no-store для персонализированных ответов.', 'Use private or no-store for any user-specific endpoint.'],
    code: 'Cache-Control: private, max-age=60',
    build: (opt) => opt
      ? [
          { dur: 35, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Cache', tone: 'ok', titleRu: 'CDN bypass (private)', titleEn: 'CDN bypass (private)', expRu: 'Ответ сохранён только в локальном кэше пользователя A.', expEn: 'Response cached strictly inside user A browser storage.', cache: [{ label: 'user A only', tag: 'private', tone: 'ok' }], cdn: [{ label: 'bypass', tag: 'safe', tone: 'ok' }], reqDelta: 1, kb: 12, diffs: [{ path: 'cdn', kind: 'updated', ru: 'CDN не сохранил данные A', en: 'CDN skipped user A data' }] },
          { dur: 35, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'Пользователь B получил свои данные', titleEn: 'User B gets own payload', expRu: 'Изоляция соблюдена: origin вернул профиль B.', expEn: 'Isolation preserved: origin returned user B profile.', origin: [{ label: 'profile B', tag: 'safe', tone: 'ok' }], reqDelta: 1, kb: 12, diffs: [{ path: 'auth', kind: 'updated', ru: 'профили изолированы', en: 'profiles isolated' }] },
        ]
      : [
          { dur: 35, actor: 'CDN', edge: 1, edgeTone: 'error', lane: 'CDN', tone: 'error', titleRu: 'CDN сохранил профиль A', titleEn: 'CDN cached user A', expRu: 'Директива public разрешила общему кэшу сохранить личный ответ.', expEn: 'public allowed the shared proxy to store personal data.', cdn: [{ label: 'profile A', tag: 'LEAK', tone: 'error' }], reqDelta: 1, kb: 12, diffs: [{ path: 'cdn', kind: 'added', ru: 'утечка в общий CDN', en: 'leaked into shared CDN' }] },
          { dur: 3, actor: 'CDN', edge: 1, edgeTone: 'error', lane: 'Browser', tone: 'error', titleRu: 'Баг: B увидел профиль A', titleEn: 'Bug: B saw user A', expRu: 'Общий CDN отдал чужой JSON следующему посетителю.', expEn: 'Shared CDN served user A JSON to visitor B.', browser: [{ label: 'wrong user!', tag: 'LEAK', tone: 'error' }], hitDelta: 1, diffs: [{ path: 'auth', kind: 'updated', ru: 'утечка данных пользователя A', en: 'user A data leaked' }] },
        ],
  },
  {
    id: 'cors-preflight', level: 3, order: 13, category: 'edge', scenario: 'cors_preflight', defaultEnabled: false,
    title: ['CORS Preflight (OPTIONS)', 'CORS Preflight (OPTIONS)'],
    summary: ['Дополнительный запрос OPTIONS перед POST/PUT с кастомными заголовками.', 'Extra OPTIONS round-trip before non-simple cross-origin requests.'],
    flagLabel: ['Простой запрос (без OPTIONS)', 'Simple request (no OPTIONS)'],
    theoryTitle: ['CORS Preflight (OPTIONS)', 'CORS Preflight (OPTIONS)'],
    theorySummary: ['Заголовок Authorization или JSON Content-Type заставляет браузер сначала спросить разрешение.', 'Custom headers like Authorization trigger a preflight OPTIONS check.'],
    mechanics: [['Браузер отправляет OPTIONS.', 'Только после 204/200 уходит сам POST.'], ['Browser sends OPTIONS first.', 'Only after approval does POST execute.']],
    gotcha: ['Без кэширования preflight каждый запрос удваивает задержку.', 'Uncached preflights double latency on every API call.'],
    takeaway: ['Добавляйте Access-Control-Max-Age на сервере.', 'Send Access-Control-Max-Age from CORS endpoints.'],
    code: 'Access-Control-Allow-Headers: Authorization, Content-Type',
    build: (opt) => opt
      ? [
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'Простой GET (без OPTIONS)', titleEn: 'Simple GET (no OPTIONS)', expRu: 'Без кастомных заголовков браузер шлёт запрос напрямую за 45 ms (1 RTT).', expEn: 'Without custom headers, browser sends the request directly in 45 ms (1 RTT).', browser: [{ label: 'GET /api', tag: 'simple', tone: 'ok' }], origin: [{ label: '200 OK', tag: '45ms', tone: 'ok' }], reqDelta: 1, diffs: [{ path: 'cors', kind: 'removed', ru: 'OPTIONS пропущен (-35 ms)', en: 'OPTIONS skipped (-35 ms)' }] },
        ]
      : [
          { dur: 35, actor: 'Browser', edge: 2, edgeTone: 'warn', lane: 'Browser', tone: 'warn', titleRu: 'OPTIONS preflight', titleEn: 'OPTIONS preflight', expRu: 'Заголовок Authorization вызвал предварительную проверку прав CORS (+35 ms).', expEn: 'Authorization header forced a CORS preflight check (+35 ms).', browser: [{ label: 'OPTIONS /api', tag: 'preflight', tone: 'warn' }], reqDelta: 1, diffs: [{ path: 'cors', kind: 'added', ru: 'OPTIONS /api (+1 RTT)', en: 'OPTIONS /api (+1 RTT)' }] },
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'POST /api (итого 80 ms)', titleEn: 'POST /api (80 ms total)', expRu: 'После ответа 204/200 уходит основной POST.', expEn: 'Main POST executes after preflight approval.', origin: [{ label: '200 OK', tag: 'POST', tone: 'ok' }], reqDelta: 1, diffs: [{ path: 'req', kind: 'added', ru: 'POST /api (80 ms)', en: 'POST /api (80 ms)' }] },
        ],
  },
  {
    id: 'cors-max-age', level: 3, order: 14, category: 'pattern', scenario: 'cors_max_age',
    title: ['Access-Control-Max-Age', 'Access-Control-Max-Age'],
    summary: ['Кэширование результата OPTIONS убирает повторные preflight-запросы.', 'Caches preflight approval to skip repeated OPTIONS calls.'],
    flagLabel: ['Access-Control-Max-Age', 'Access-Control-Max-Age'],
    theoryTitle: ['Access-Control-Max-Age', 'Access-Control-Max-Age'],
    theorySummary: ['Повторные POST идут без ожидания OPTIONS.', 'Subsequent POST calls skip the OPTIONS round-trip.'],
    mechanics: [['Первый OPTIONS возвращает Max-Age: 86400.', 'Второй POST стартует напрямую за 45 ms.'], ['First OPTIONS caches approval.', 'Second POST executes directly in 45 ms.']],
    gotcha: ['Chrome ограничивает верхний предел кэша preflight двумя часами (7200 s).', 'Chrome caps Access-Control-Max-Age at 7200 seconds.'],
    takeaway: ['Ставьте Max-Age на API, куда ходят частые cross-origin запросы.', 'Cache preflights on high-frequency cross-origin APIs.'],
    code: 'Access-Control-Max-Age: 7200',
    build: (opt) => opt
      ? [
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'POST без OPTIONS (hit)', titleEn: 'POST without OPTIONS', expRu: 'Результат preflight взят из локального кэша: сэкономлены 35 ms.', expEn: 'Preflight approval reused from cache: saved 35 ms.', cache: [{ label: 'CORS cache', tag: 'hit', tone: 'ok' }], reqDelta: 1, hitDelta: 1, diffs: [{ path: 'cache', kind: 'updated', ru: 'CORS cache hit', en: 'CORS cache hit' }] },
        ]
      : [
          { dur: 35, actor: 'Browser', edge: 2, edgeTone: 'warn', lane: 'Browser', tone: 'warn', titleRu: 'Повторный OPTIONS', titleEn: 'Repeated OPTIONS', expRu: 'Без Max-Age браузер заново шлёт preflight на каждый запрос.', expEn: 'Without Max-Age, browser repeats OPTIONS on every call.', reqDelta: 1, diffs: [{ path: 'cors', kind: 'added', ru: 'повторный OPTIONS (+35 ms)', en: 'repeated OPTIONS (+35 ms)' }] },
          { dur: 45, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'POST /api (80 ms)', titleEn: 'POST /api (80 ms)', expRu: 'Итого 80 ms вместо 45 ms.', expEn: '80 ms total instead of 45 ms.', reqDelta: 1, diffs: [{ path: 'req', kind: 'added', ru: 'POST /api (итого 80 ms)', en: 'POST /api (80 ms total)' }] },
        ],
  },
  {
    id: 'tcp-tls-handshake', level: 4, order: 15, category: 'basics', scenario: 'tcp_tls',
    title: ['TCP + TLS Handshake', 'TCP + TLS Handshake'],
    summary: ['Накладные расходы на установление защищённого канала до первого байта (TTFB).', 'Connection setup cost before the first HTTP byte (TTFB).'],
    flagLabel: ['TLS 1.3 (вместо 1.2)', 'TLS 1.3 (vs 1.2)'],
    theoryTitle: ['TCP + TLS Handshake', 'TCP + TLS Handshake'],
    theorySummary: ['Перед HTTP-запросом клиент тратит 2-3 RTT на DNS, TCP и TLS.', 'Clients spend 2-3 RTTs across DNS, TCP, and TLS before sending HTTP.'],
    mechanics: [['DNS lookup находит IP.', 'TCP SYN/ACK открывает сокет.', 'TLS 1.3 согласует ключи за 1 RTT.'], ['DNS resolves IP.', 'TCP 3-way handshake opens socket.', 'TLS 1.3 finishes in 1 RTT.']],
    gotcha: ['Каждый новый домен для API или картинок повторяет handshake.', 'Every extra origin domain repeats the handshake penalty.'],
    takeaway: ['Используйте keep-alive, HTTP/2 и preconnect для критичных доменов.', 'Reuse connections via keep-alive, HTTP/2, and preconnect.'],
    code: '// TLS 1.3: DNS (1 RTT) + TCP (1 RTT) + TLS (1 RTT)',
    build: (opt) => [
      { dur: 30, actor: 'Browser', edge: 0, edgeTone: 'info', lane: 'Browser', tone: 'info', titleRu: 'DNS + TCP SYN/ACK', titleEn: 'DNS + TCP SYN/ACK', expRu: 'Клиент узнал IP и открыл TCP-сокет (30 ms).', expEn: 'Client resolved IP and opened a TCP socket (30 ms).', browser: [{ label: 'SYN -> ACK', tag: '30ms', tone: 'info' }], diffs: [{ path: 'tcp', kind: 'added', ru: 'TCP открыт (30 ms)', en: 'TCP open (30 ms)' }] },
      opt
        ? { dur: 25, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'TLS 1.3 (1 RTT)', titleEn: 'TLS 1.3 (1 RTT)', expRu: 'TLS 1.3 согласует ключи за один RTT (25 ms вместо 70 ms в TLS 1.2).', expEn: 'TLS 1.3 negotiates keys in one RTT (25 ms vs 70 ms on TLS 1.2).', origin: [{ label: 'TLS 1.3', tag: '1 RTT', tone: 'ok' }], diffs: [{ path: 'tls', kind: 'updated', ru: 'TLS 1.3: -1 RTT', en: 'TLS 1.3: -1 RTT' }] }
        : { dur: 70, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'TLS 1.2 (2 RTT)', titleEn: 'TLS 1.2 (2 RTT)', expRu: 'TLS 1.2 требует два полных RTT обмена ключами (70 ms).', expEn: 'TLS 1.2 spends two full RTTs exchanging keys (70 ms).', origin: [{ label: 'TLS 1.2', tag: '2 RTT', tone: 'error' }], diffs: [{ path: 'tls', kind: 'updated', ru: 'лишний RTT (TLS 1.2)', en: 'extra RTT (TLS 1.2)' }] },
      { dur: 20, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'HTTP GET -> TTFB', titleEn: 'HTTP GET -> TTFB', expRu: opt ? 'Первый байт ответа пришёл на 75 ms.' : 'Первый байт ответа пришёл на 120 ms (+45 ms задержки).', expEn: opt ? 'First byte arrived at 75 ms.' : 'First byte arrived at 120 ms (+45 ms delay).', browser: [{ label: 'TTFB', tag: opt ? '75ms' : '120ms', tone: opt ? 'ok' : 'warn' }], reqDelta: 1, diffs: [{ path: 'ttfb', kind: 'added', ru: opt ? 'TTFB: 75 ms' : 'TTFB: 120 ms', en: opt ? 'TTFB: 75 ms' : 'TTFB: 120 ms' }] },
    ],
  },
  {
    id: 'keep-alive-connection-reuse', level: 4, order: 16, category: 'basics', scenario: 'keep_alive_reuse',
    title: ['Keep-Alive (повторное TCP)', 'Keep-Alive socket reuse'],
    summary: ['Переиспользует открытый сокет и экономит DNS/TCP/TLS на следующих запросах.', 'Reuses open sockets to skip DNS/TCP/TLS on repeat calls.'],
    flagLabel: ['Connection: keep-alive', 'Connection: keep-alive'],
    theoryTitle: ['HTTP Keep-Alive', 'HTTP Keep-Alive'],
    theorySummary: ['После первого ответа соединение остаётся открытым для пачки последующих запросов.', 'Keeps the TLS socket warm for subsequent API requests.'],
    mechanics: [['Запрос #1 оплачивает handshake.', 'Запросы #2 и #3 идут сразу по готовому каналу.'], ['Request #1 pays handshake.', 'Requests #2 and #3 reuse the warm socket.']],
    gotcha: ['Слишком короткий keepalive_timeout заставляет клиентов часто переподключаться.', 'Overly short keepalive timeouts trigger repeated handshakes.'],
    takeaway: ['Держите keep-alive включённым на прокси и пулах HTTP-клиентов.', 'Keep persistent connections enabled across reverse proxies and pools.'],
    code: 'Connection: keep-alive\nKeep-Alive: timeout=60',
    build: (opt) => opt
      ? [
          { dur: 18, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'GET #2 по готовому TLS (18 ms)', titleEn: 'GET #2 on warm TLS (18 ms)', expRu: 'Handshake пропущен: чистый RTT до сервера.', expEn: 'Handshake skipped: pure origin RTT.', origin: [{ label: 'reused fd', tag: '18ms', tone: 'ok' }], reqDelta: 1, hitDelta: 1, diffs: [{ path: 'conn', kind: 'updated', ru: 'сокет переиспользован', en: 'socket reused' }] },
        ]
      : [
          { dur: 78, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Новый TCP+TLS (78 ms)', titleEn: 'Fresh TCP+TLS (78 ms)', expRu: 'Connection: close заставил заново открыть сокет (+60 ms).', expEn: 'Connection: close forced a brand-new handshake (+60 ms).', origin: [{ label: 'new socket', tag: '78ms', tone: 'warn' }], reqDelta: 1, diffs: [{ path: 'conn', kind: 'added', ru: 'повторный handshake', en: 'repeated handshake' }] },
        ],
  },
  {
    id: 'http1-hol-blocking', level: 4, order: 17, category: 'bug', scenario: 'http1_hol',
    title: ['HTTP/1.1 HoL Blocking', 'HTTP/1.1 HoL Blocking'],
    summary: ['Лимит 6 соединений на домен ставит остальные запросы в очередь.', '6-connection per-origin limit queues additional requests.'],
    flagLabel: ['Бандл 4 запроса (вместо 10)', 'Bundle to 4 requests (vs 10)'],
    theoryTitle: ['HTTP/1.1 Head-of-Line Blocking', 'HTTP/1.1 Head-of-Line Blocking'],
    theorySummary: ['В HTTP/1.1 одно соединение обслуживает только 1 запрос за раз.', 'HTTP/1.1 handles one active request per TCP socket.'],
    mechanics: [['Первые 6 ассетов занимают все слоты.', 'Запросы 7..10 ждут освобождения канала.'], ['First 6 assets saturate all sockets.', 'Requests 7..10 stall waiting in queue.']],
    gotcha: ['Медленный API может задержать загрузку остальных файлов в том же пуле.', 'One slow response stalls queued resources on that socket.'],
    takeaway: ['Переводите продакшн-домены на HTTP/2 или HTTP/3.', 'Serve production origins over HTTP/2 or HTTP/3.'],
    code: '// HTTP/1.1: max 6 parallel sockets per domain',
    build: (opt) => opt
      ? [
          { dur: 60, actor: 'Browser', edge: 0, edgeTone: 'ok', lane: 'Browser', tone: 'ok', titleRu: '4 бандла в 1 волне (60 ms)', titleEn: '4 bundles in 1 wave (60 ms)', expRu: 'Объединение файлов уложилось в лимит 6 сокетов: очереди нет.', expEn: 'Bundled assets fit inside the 6-socket cap with zero queueing.', browser: [{ label: 'bundles 1..4', tag: 'active', tone: 'ok' }], reqDelta: 4, diffs: [{ path: 'queue', kind: 'removed', ru: 'очередь устранена', en: 'queue eliminated' }] },
        ]
      : [
          { dur: 60, actor: 'Browser', edge: 0, edgeTone: 'warn', lane: 'Browser', tone: 'info', titleRu: 'Слоты 1..6 заняты', titleEn: 'Sockets 1..6 busy', expRu: 'Все 6 TCP-соединений передают первые файлы; запросы 7..10 ждут в очереди.', expEn: 'All 6 TCP sockets download early files while requests 7..10 wait.', browser: [{ label: 'req 1..6', tag: 'active', tone: 'info' }, { label: 'req 7..10', tag: 'queued', tone: 'error' }], reqDelta: 6, diffs: [{ path: 'queue', kind: 'added', ru: '4 запроса в очереди', en: '4 requests queued' }] },
          { dur: 60, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Очередь 7..10 ждёт', titleEn: 'Requests 7..10 stalled', expRu: 'Вторая волна завершилась только на 120 ms (вдвое дольше).', expEn: 'Second wave finishes at 120 ms (2x latency).', origin: [{ label: 'req 7..10', tag: '120ms', tone: 'error' }], reqDelta: 4, diffs: [{ path: 'time', kind: 'updated', ru: 'HoL задержка +60 ms', en: 'HoL stall +60 ms' }] },
        ],
  },
  {
    id: 'http2-multiplexing', level: 4, order: 18, category: 'pattern', scenario: 'http2_mux',
    title: ['HTTP/2 Multiplexing', 'HTTP/2 Multiplexing'],
    summary: ['Параллельная передача всех потоков внутри одного TCP-соединения.', 'Multiplexes all streams concurrently inside one TCP connection.'],
    flagLabel: ['HTTP/2 multiplexing', 'HTTP/2 multiplexing'],
    theoryTitle: ['HTTP/2 Multiplexing', 'HTTP/2 Multiplexing'],
    theorySummary: ['Фреймы всех запросов перемешиваются в общем сокете без лимита в 6 слотов.', 'Interleaves frames of every request over one shared socket.'],
    mechanics: [['10 запросов стартуют одновременно.', 'Один TLS-канал обслуживает их за 1 волну (60 ms).'], ['10 streams launch together.', 'One socket finishes them in a single 60 ms wave.']],
    gotcha: ['Потеря TCP-пакета всё ещё тормозит все потоки (решает HTTP/3 QUIC).', 'TCP packet loss stalls all streams (solved by HTTP/3 QUIC).'],
    takeaway: ['Не делайте искусственный domain sharding на HTTP/2.', 'Drop domain sharding once HTTP/2 is enabled.'],
    code: '// HTTP/2: 10 streams over 1 TCP connection (60 ms total)',
    build: (opt) => opt
      ? [
          { dur: 60, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: '10 потоков параллельно', titleEn: '10 streams in parallel', expRu: 'Все запросы завершились за одну волну (60 ms) внутри 1 TCP-соединения.', expEn: 'All 10 streams completed in one 60 ms wave over a single TCP socket.', browser: [{ label: 'streams 1..10', tag: 'mux', tone: 'ok' }], cdn: [{ label: '1 TCP conn', tag: '60ms', tone: 'ok' }], reqDelta: 10, diffs: [{ path: 'conn', kind: 'updated', ru: 'HTTP/2 mux: 10 потоков', en: 'HTTP/2 mux: 10 streams' }] },
        ]
      : [
          { dur: 60, actor: 'Browser', edge: 0, edgeTone: 'warn', lane: 'Browser', tone: 'info', titleRu: 'HTTP/1.1: слоты 1..6', titleEn: 'HTTP/1.1: sockets 1..6', expRu: 'Без HTTP/2 браузер ограничен 6 TCP-сокетами на домен.', expEn: 'Without HTTP/2, browser caps parallel requests at 6 sockets per origin.', browser: [{ label: 'req 1..6', tag: 'active', tone: 'info' }, { label: 'req 7..10', tag: 'queued', tone: 'error' }], reqDelta: 6, diffs: [{ path: 'queue', kind: 'added', ru: 'очередь 7..10', en: 'queued 7..10' }] },
          { dur: 60, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Вторая волна (120 ms)', titleEn: 'Second wave (120 ms)', expRu: 'Оставшиеся 4 запроса ждут освобождения слотов (120 ms вместо 60 ms).', expEn: 'Remaining 4 requests wait for free sockets (120 ms vs 60 ms).', origin: [{ label: 'req 7..10', tag: '120ms', tone: 'error' }], reqDelta: 4, diffs: [{ path: 'time', kind: 'updated', ru: 'итого 120 ms (+60 ms)', en: 'total 120 ms (+60 ms)' }] },
        ],
  },
  {
    id: 'http3-quic-0rtt', level: 4, order: 19, category: 'pattern', scenario: 'http3_quic',
    title: ['HTTP/3 (QUIC) при потере пакета', 'HTTP/3 (QUIC) packet loss'],
    summary: ['Независимые UDP-потоки не блокируют друг друга при потере одного TCP-пакета.', 'Independent QUIC streams avoid cross-stream stalls on packet loss.'],
    flagLabel: ['HTTP/3 (QUIC)', 'HTTP/3 (QUIC)'],
    theoryTitle: ['HTTP/3 и QUIC', 'HTTP/3 and QUIC'],
    theorySummary: ['HTTP/2 решает HoL на уровне HTTP, но TCP всё равно тормозит все потоки при потере пакета.', 'HTTP/2 fixes app-layer HoL, yet TCP loss still stalls every multiplexed stream.'],
    mechanics: [['QUIC изолирует каждый поток внутри UDP.', 'Потеря пакета в stream A не мешает stream B.'], ['QUIC isolates streams over UDP.', 'Packet loss in stream A never stalls stream B.']],
    gotcha: ['Некоторые корпоративные файрволы режут UDP 443, нужен fallback на HTTP/2.', 'Keep HTTP/2 fallback enabled for networks blocking UDP 443.'],
    takeaway: ['Включайте Alt-Svc HTTP/3 на CDN для мобильных сетей с потерями пакетов.', 'Enable HTTP/3 on CDNs to smooth flaky mobile links.'],
    code: 'Alt-Svc: h3=":443"; ma=86400',
    build: (opt) => opt
      ? [
          { dur: 32, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Stream B завершён (32 ms)', titleEn: 'Stream B finished (32 ms)', expRu: 'Потеря в A не остановила B благодаря независимым QUIC-потокам.', expEn: 'Loss in A did not stall B on independent QUIC streams.', cdn: [{ label: 'B: ok', tag: 'QUIC', tone: 'ok' }, { label: 'A: resend', tag: 'isolated', tone: 'warn' }], reqDelta: 2, diffs: [{ path: 'quic', kind: 'updated', ru: 'изолированный повтор A', en: 'isolated retry on A' }] },
        ]
      : [
          { dur: 88, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'TCP HoL заблокировал все потоки', titleEn: 'TCP HoL stalled all streams', expRu: 'Потеря одного пакета заморозила A и B на 88 ms.', expEn: 'One dropped TCP packet stalled both A and B for 88 ms.', origin: [{ label: 'A + B wait', tag: '88ms', tone: 'error' }], reqDelta: 2, diffs: [{ path: 'tcp', kind: 'added', ru: 'задержка +56 ms из-за TCP', en: '+56 ms TCP stall' }] },
        ],
  },
  {
    id: 'dns-preconnect', level: 5, order: 20, category: 'pattern', scenario: 'preconnect',
    title: ['DNS Prefetch & Preconnect', 'DNS Prefetch & Preconnect'],
    summary: ['Заранее прогревает DNS, TCP и TLS до реального запроса ресурса.', 'Warms DNS, TCP, and TLS ahead of the actual asset request.'],
    flagLabel: ['link rel="preconnect"', 'link rel="preconnect"'],
    theoryTitle: ['DNS Prefetch & Preconnect', 'DNS Prefetch & Preconnect'],
    theorySummary: ['Снимает 50-150 ms с критического пути шрифтов и API.', 'Shaves 50-150 ms off critical font or API requests.'],
    mechanics: [['<link rel="preconnect"> открывает сокет заранее.', 'Реальный GET шрифта идёт по готовому TLS.'], ['preconnect opens TLS ahead of time.', 'Font GET skips handshake latency.']],
    gotcha: ['Держите не больше 2-4 preconnect, иначе они конкурируют за канал.', 'Limit preconnect hints to 2-4 critical origins.'],
    takeaway: ['Используйте preconnect для Google Fonts и основного API-домена.', 'Add preconnect for critical font and API origins.'],
    code: '<link rel="preconnect" href="https://api.example.com" crossorigin />',
    build: (opt) => opt
      ? [
          { dur: 25, actor: 'Origin', edge: 2, edgeTone: 'ok', lane: 'Origin', tone: 'ok', titleRu: 'GET по прогретому TLS (25 ms)', titleEn: 'GET on warm TLS (25 ms)', expRu: 'DNS, TCP и TLS выполнены заранее: сэкономлены 65 ms.', expEn: 'DNS, TCP, and TLS completed ahead of time: saved 65 ms.', browser: [{ label: 'preconnected', tag: 'warm', tone: 'ok' }], reqDelta: 1, hitDelta: 1, diffs: [{ path: 'tls', kind: 'updated', ru: 'сокет прогрет (25 ms)', en: 'socket warm (25 ms)' }] },
        ]
      : [
          { dur: 90, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Холодный старт (90 ms)', titleEn: 'Cold start (90 ms)', expRu: 'DNS + TCP + TLS блокируют GET прямо на критическом пути.', expEn: 'DNS + TCP + TLS block the GET request on the critical path.', reqDelta: 1, diffs: [{ path: 'tls', kind: 'added', ru: 'холодный handshake (+65 ms)', en: 'cold handshake (+65 ms)' }] },
        ],
  },
  {
    id: 'preload-critical-asset', level: 5, order: 21, category: 'pattern', scenario: 'link_preload',
    title: ['<link rel="preload">', '<link rel="preload">'],
    summary: ['Стартует загрузку скрытых в CSS шрифтов и hero-картинок сразу из HTML.', 'Fetches late-discovered fonts and hero assets immediately from HTML.'],
    flagLabel: ['link rel="preload"', 'link rel="preload"'],
    theoryTitle: ['Resource Hint: preload', 'Resource Hint: preload'],
    theorySummary: ['Браузер не ждёт парсинга CSS, чтобы узнать URL шрифта или LCP-изображения.', 'Removes CSS discovery delay for critical fonts and LCP images.'],
    mechanics: [['HTML сообщает <link rel="preload" as="font">.', 'Шрифт едет параллельно с CSS.'], ['HTML declares <link rel="preload" as="font">.', 'Font downloads alongside CSS.']],
    gotcha: ['Неиспользованный preload тратит полосу и пишет предупреждение в консоли.', 'Unused preload hints waste bandwidth and trigger console warnings.'],
    takeaway: ['Preload применяйте точечно к 1-2 критическим шрифтам и LCP-баннеру.', 'Restrict preload to 1-2 fonts and the hero LCP asset.'],
    code: '<link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin />',
    build: (opt) => opt
      ? [
          { dur: 28, actor: 'Browser', edge: 0, edgeTone: 'ok', lane: 'Browser', tone: 'ok', titleRu: 'Шрифт загружен параллельно', titleEn: 'Font fetched in parallel', expRu: 'Загрузка стартовала с HTML без ожидания styles.css (28 ms).', expEn: 'Download kicked off with HTML before CSS finished (28 ms).', browser: [{ label: 'preload hit', tag: '28ms', tone: 'ok' }], reqDelta: 1, kb: 32, diffs: [{ path: 'preload', kind: 'updated', ru: 'ранний старт шрифта', en: 'early font fetch' }] },
        ]
      : [
          { dur: 68, actor: 'Browser', edge: 0, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Шрифт найден поздно (68 ms)', titleEn: 'Font discovered late (68 ms)', expRu: 'Загрузка пошла только после парсинга CSS (+40 ms к FCP).', expEn: 'Fetch began only after CSS parsed (+40 ms delay).', origin: [{ label: 'late font', tag: '68ms', tone: 'warn' }], reqDelta: 1, kb: 32, diffs: [{ path: 'preload', kind: 'added', ru: 'позднее обнаружение +40 ms', en: '+40 ms late discovery' }] },
        ],
  },
  {
    id: 'early-hints-103', level: 5, order: 22, category: 'edge', scenario: 'early_hints_103',
    title: ['HTTP 103 Early Hints', 'HTTP 103 Early Hints'],
    summary: ['Шлёт заголовки Link preload ещё во время генерации SSR HTML.', 'Streams Link preload hints while origin is still generating SSR HTML.'],
    flagLabel: ['103 Early Hints', '103 Early Hints'],
    theoryTitle: ['HTTP 103 Early Hints', 'HTTP 103 Early Hints'],
    theorySummary: ['Промежуточный статус 103 занимает время «тишины» сервера (think time) полезной загрузкой CSS/JS.', 'Turns server think time into parallel asset download time.'],
    mechanics: [['CDN сразу шлёт 103 с Link: preload.', 'Пока SSR считает страницу 90 ms, браузер уже скачал стили.'], ['CDN emits 103 Link headers immediately.', 'Browser fetches CSS while SSR computes HTML.']],
    gotcha: ['Старые HTTP/1.0 прокси могут некорректно обрабатывать 1xx статусы.', 'Serve 103 over HTTP/2 or HTTP/3 CDNs to avoid legacy proxy quirks.'],
    takeaway: ['Включайте Early Hints для тяжёлых SSR-приложений с медленным TTFB.', 'Use Early Hints to speed up SSR apps with noticeable TTFB.'],
    code: 'HTTP/2 103 Early Hints\nLink: </app.css>; rel=preload; as=style',
    build: (opt) => opt
      ? [
          { dur: 55, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: '103: CSS уже в пути', titleEn: '103: CSS already downloading', expRu: 'Стили скачаны во время ожидания SSR HTML.', expEn: 'Styles downloaded during SSR generation.', cdn: [{ label: '103 Hints', tag: 'preload', tone: 'ok' }], reqDelta: 1, kb: 20, diffs: [{ path: 'hints', kind: 'added', ru: 'перекрыт think time SSR', en: 'overlapped SSR wait' }] },
        ]
      : [
          { dur: 115, actor: 'Origin', edge: 2, edgeTone: 'warn', lane: 'Origin', tone: 'warn', titleRu: 'Простой до 200 OK (115 ms)', titleEn: 'Idle until 200 OK (115 ms)', expRu: 'Браузер простаивал 90 ms и только потом начал качать CSS.', expEn: 'Browser sat idle 90 ms before discovering CSS.', origin: [{ label: '200 late', tag: '115ms', tone: 'warn' }], reqDelta: 1, kb: 20, diffs: [{ path: 'hints', kind: 'added', ru: 'простой канала 90 ms', en: '90 ms idle wire' }] },
        ],
  },
  {
    id: 'gzip-vs-brotli', level: 5, order: 23, category: 'pattern', scenario: 'gzip_brotli',
    title: ['gzip vs brotli', 'gzip vs brotli'],
    summary: ['Баланс времени сжатия на сервере и размера передачи по сети.', 'Trade-off between compression CPU time and transfer size.'],
    flagLabel: ['Brotli (.br вместо .gz)', 'Brotli (.br vs .gz)'],
    theoryTitle: ['HTTP Compression: gzip vs brotli', 'HTTP Compression: gzip vs brotli'],
    theorySummary: ['Brotli уменьшает JS/CSS ещё на 15-25% по сравнению с gzip.', 'Brotli shrinks JS/CSS by 15-25% over gzip.'],
    mechanics: [['Статика сжимается на сборке в .br и .gz.', 'По сети передаётся 42 KB вместо 55 KB (gzip) или 180 KB (raw).'], ['Assets precompress at build time.', 'Wire size drops to 42 KB (br) vs 55 KB (gz) or 180 KB raw.']],
    gotcha: ['Максимальный уровень brotli (11) на лету сильно грузит CPU сервера.', 'Dynamic Brotli level 11 on the fly spikes server CPU.'],
    takeaway: ['Отдавайте precompressed .br для статики и gzip/br-4 для динамического API.', 'Serve precompressed .br for static assets and gzip/br-4 for dynamic APIs.'],
    code: 'Content-Encoding: br  // 42 KB vs 55 KB gzip vs 180 KB raw',
    build: (opt) => opt
      ? [
          { dur: 22, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: 'Brotli (42 KB)', titleEn: 'Brotli (42 KB)', expRu: 'Сжатый при сборке .br файл экономит 13 KB относительно gzip и 138 KB от raw.', expEn: 'Precompressed .br asset saves 13 KB vs gzip and 138 KB vs raw.', cdn: [{ label: 'bundle.br', tag: '42 KB', tone: 'ok' }], reqDelta: 1, kb: 42, diffs: [{ path: 'size', kind: 'updated', ru: '42 KB (br, -24%)', en: '42 KB (br, -24%)' }] },
        ]
      : [
          { dur: 38, actor: 'CDN', edge: 1, edgeTone: 'warn', lane: 'CDN', tone: 'warn', titleRu: 'gzip (55 KB)', titleEn: 'gzip (55 KB)', expRu: 'На ~30% больше трафика и +16 ms передачи по сравнению с brotli.', expEn: '~30% larger wire payload and +16 ms transfer vs brotli.', cdn: [{ label: 'bundle.gz', tag: '55 KB', tone: 'warn' }], reqDelta: 1, kb: 55, diffs: [{ path: 'size', kind: 'updated', ru: '55 KB (gzip)', en: '55 KB (gzip)' }] },
        ],
  },
  {
    id: 'range-requests-206', level: 5, order: 24, category: 'pattern', scenario: 'range_206',
    title: ['Range-запросы и 206 Partial', 'Range requests & 206 Partial'],
    summary: ['Загружает видео и крупные файлы частями без скачивания всего тела.', 'Streams video and big files in byte chunks without full downloads.'],
    flagLabel: ['Range: bytes=0-65535', 'Range: bytes=0-65535'],
    theoryTitle: ['HTTP Range и 206 Partial Content', 'HTTP Range and 206 Partial Content'],
    theorySummary: ['Плеер запрашивает только нужный диапазон байт для быстрого старта и перемотки.', 'Media players request only needed byte ranges for fast start and seeking.'],
    mechanics: [['Клиент шлёт заголовок Range: bytes=0-65535.', 'Сервер возвращает 206 и Content-Range с первым чанком 64 KB.'], ['Client sends Range: bytes=0-65535.', 'Origin replies 206 Partial Content with 64 KB.']],
    gotcha: ['Если CDN не передаёт Accept-Ranges: bytes, перемотка видео скачает весь файл заново.', 'Missing Accept-Ranges breaks instant seeking in video tags.'],
    takeaway: ['Включайте Range и 206 для медиафайлов, PDF и возобновляемых загрузок.', 'Support 206 Range responses for media, PDFs, and resumable downloads.'],
    code: 'Range: bytes=0-65535\n-> HTTP/1.1 206 Partial Content',
    build: (opt) => opt
      ? [
          { dur: 15, actor: 'CDN', edge: 1, edgeTone: 'ok', lane: 'CDN', tone: 'ok', titleRu: '206 Partial (64 KB)', titleEn: '206 Partial (64 KB)', expRu: 'Старт видео за 15 ms без ожидания 12 MB файла.', expEn: 'Playback starts in 15 ms without fetching all 12 MB.', cdn: [{ label: '206 chunk', tag: '64 KB', tone: 'ok' }], reqDelta: 1, kb: 64, diffs: [{ path: 'status', kind: 'updated', ru: '206 Partial Content', en: '206 Partial Content' }] },
        ]
      : [
          { dur: 220, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: '200 OK: весь файл (12 MB)', titleEn: '200 OK: full file (12 MB)', expRu: 'Без Range пользователь ждёт 220 ms загрузки всего видео.', expEn: 'Without Range support, client downloads all 12 MB.', origin: [{ label: '12 MB body', tag: '220ms', tone: 'error' }], reqDelta: 1, kb: 12000, diffs: [{ path: 'net', kind: 'updated', ru: 'лишние 11.9 MB', en: 'wasted 11.9 MB' }] },
        ],
  },
  {
    id: 'bfcache-instant-back', level: 5, order: 25, category: 'pattern', scenario: 'bfcache_restore',
    title: ['bfcache (мгновенный Назад)', 'bfcache instant back'],
    summary: ['Кнопка Назад мгновенно возвращает замороженный снимок страницы без сети.', 'Back/Forward restores a frozen page snapshot with zero network reload.'],
    flagLabel: ['pagehide (вместо unload)', 'pagehide (vs unload)'],
    theoryTitle: ['Back/Forward Cache (bfcache)', 'Back/Forward Cache (bfcache)'],
    theorySummary: ['Браузер хранит JS-кучу и DOM прошлой вкладки, пока страницу не блокируют unload или no-store.', 'Browser keeps DOM and JS state alive when unload/no-store do not disqualify it.'],
    mechanics: [['С pagehide страница сохраняется в bfcache.', 'Нажатие Назад восстанавливает её за ~5 ms с прежним скроллом.'], ['Using pagehide keeps page bfcache-eligible.', 'Back restores in ~5 ms with intact scroll position.']],
    gotcha: ['Один глобальный обработчик window.onunload полностью отключает bfcache в браузере.', 'A single unload listener disqualifies the page from bfcache.'],
    takeaway: ['Используйте visibilitychange / pagehide и не ставьте no-store на публичный HTML.', 'Use visibilitychange/pagehide and avoid no-store on public HTML.'],
    code: 'window.addEventListener("pagehide", (e) => { if (e.persisted) save(); });',
    build: (opt) => opt
      ? [
          { dur: 5, actor: 'Cache', edge: 0, edgeTone: 'ok', lane: 'Cache', tone: 'ok', titleRu: 'bfcache restore (5 ms)', titleEn: 'bfcache restore (5 ms)', expRu: 'Страница и скролл восстановлены из памяти с 0 HTTP-запросов.', expEn: 'Page and scroll restored from memory with zero HTTP requests.', cache: [{ label: 'bfcache', tag: '5ms', tone: 'ok' }], hitDelta: 1, diffs: [{ path: 'bfcache', kind: 'updated', ru: '0 запросов при Назад', en: '0 requests on Back' }] },
        ]
      : [
          { dur: 95, actor: 'Origin', edge: 2, edgeTone: 'error', lane: 'Origin', tone: 'error', titleRu: 'Полная перезагрузка (95 ms)', titleEn: 'Full reload (95 ms)', expRu: 'Обработчик unload отключил bfcache и вызвал повторную загрузку HTML.', expEn: 'unload listener blocked bfcache and forced full reload.', origin: [{ label: 'blocked', tag: '95ms', tone: 'error' }], reqDelta: 1, kb: 40, diffs: [{ path: 'bfcache', kind: 'removed', ru: 'bfcache отключён unload', en: 'bfcache disabled by unload' }] },
        ],
  },
];

const toStep = (d: StepDef): PipelineStepDef => ({
  dur: d.dur,
  actor: d.actor,
  edge: d.edge,
  edgeTone: d.edgeTone,
  lane: d.lane,
  tone: d.tone,
  title: [d.titleRu, d.titleEn],
  explanation: [d.expRu, d.expEn],
  cols: [d.browser ?? [], d.cache ?? [], d.cdn ?? [], d.origin ?? []],
  deltas: [d.reqDelta ?? 0, d.hitDelta ?? 0, d.kb ?? 0],
  diffs: d.diffs as PipelineDiffDef[] | undefined,
});

const PREVIEW_META: Record<HttpScenarioId, PipelinePreviewMeta> = {
  max_age: { url: 'https://cdn.example.com/app.js' },
  etag_304: { url: 'https://api.example.com/data.json' },
  last_modified: { url: 'https://api.example.com/feed.json' },
  no_cache_store: { url: 'https://app.example.com/index.html' },
  swr: { url: 'https://cdn.example.com/catalog.json' },
  immutable: { url: 'https://cdn.example.com/app.8f2c1.js' },
  vary: { url: 'https://cdn.example.com/bundle.js' },
  private_vs_public: { url: 'https://api.example.com/me' },
  must_revalidate: { url: 'https://api.example.com/prices' },
  stale_if_error: { url: 'https://cdn.example.com/catalog' },
  cache_busting_hash: { url: 'https://cdn.example.com/assets/app.9f2a.js' },
  s_maxage_cdn: { url: 'https://edge.example.com/landing' },
  tcp_tls: { url: 'https://api.example.com/v1/user' },
  http1_hol: { url: 'https://static.example.com/assets' },
  http2_mux: { url: 'https://static.example.com/h2/assets' },
  http3_quic: { url: 'https://edge.example.com/h3/stream' },
  keep_alive_reuse: { url: 'https://api.example.com/v1/session' },
  range_206: { url: 'https://media.example.com/video.mp4' },
  link_preload: { url: 'https://fonts.example.com/inter.woff2' },
  early_hints_103: { url: 'https://app.example.com/ssr' },
  bfcache_restore: { url: 'https://app.example.com/article' },
  cors_preflight: { url: 'https://api.example.com/orders' },
  cors_max_age: { url: 'https://api.example.com/orders' },
  preconnect: { url: 'https://fonts.example.com/inter.woff2' },
  gzip_brotli: { url: 'https://cdn.example.com/bundle.br' },
};

const api = createPipelineModule<HttpScenarioId>({
  id: 'http-cache',
  moduleTitle: ['HTTP и кэш', 'HTTP & Caching'],
  lanes: LANES,
  columns: ['Browser', 'Disk / Mem', 'CDN', 'Origin Server'],
  metricKeys: ['Requests', 'Hits', 'KB'],
  initActor: 'Browser',
  initHint: {
    on: [
      'Флаг «{flag}» включён. Нажмите Пуск или двигайте курсор, чтобы проследить запрос через браузер, кэш, CDN и origin.',
      'Flag "{flag}" is enabled. Press Play or scrub the timeline to trace the request across browser, cache, CDN, and origin.',
    ],
    off: [
      'Флаг «{flag}» выключен. Сравните число запросов, трафик и задержку без оптимизации.',
      'Flag "{flag}" is disabled. Compare request count, wire size, and latency without optimization.',
    ],
  },
  scenarios: SCENARIOS.map((s) => ({
    ...s,
    preview: PREVIEW_META[s.scenario],
    build: (opt) => s.build(opt).map((d) => toStep(d as StepDef & { browser?: PipelineItem[] })),
  })),
});

export const HTTP_CACHE_PRESETS = api.presets;
export const validateHttpCacheInput = api.validateInput;
export const getHttpCacheFlagLabel = api.getFlagLabel;
export const runHttpCacheEngine = api.run;
export const translateHttpCache = api.translate;
export const getHttpCacheTheory = api.getTheory;
export const httpCacheModule = api.module;
