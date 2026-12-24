import type { Locale, TheoryEntry } from '@shared/lib';

export type LocalizedTheory = Record<Locale, TheoryEntry>;

export const THEORY_BASICS: Record<string, LocalizedTheory> = {
  'fresh-cache-hit': {
    ru: {
      title: 'Попадание в свежий кэш',
      summary: 'Данные остаются актуальными до истечения staleTime. Повторные подписчики читают их из памяти без сетевых запросов.',
      mechanics: [
        'Первый observer (Header) видит пустую запись и запускает сетевой запрос.',
        'После ответа QueryClient сохраняет данные со статусом fresh и запускает таймер staleTime (5000 ms).',
        'Второй observer (Profile) монтируется в t = 2000 ms, пока запись fresh, и читает её из кэша без запроса.',
      ],
      gotcha: 'Не ставьте большой staleTime на часто меняющиеся балансы, корзины и статусы оплаты.',
      takeaway: 'Задавайте staleTime по реальной частоте обновления данных на сервере.',
      code: `useQuery({
  queryKey: ["user", 1],
  queryFn: () => fetchUser(1),
  staleTime: 5_000,
  gcTime: 10_000,
});`,
    },
    en: {
      title: 'Fresh cache hit',
      summary: 'Cached data stays fresh until staleTime expires. New observers read from memory with zero network calls.',
      mechanics: [
        'Header mounts with no cache entry and starts the first fetch.',
        'On resolve, QueryClient stores the result as fresh and arms the 5000 ms staleTime timer.',
        'Profile mounts at 2000 ms while the entry is fresh and reads cached data directly.',
      ],
      gotcha: 'Avoid large staleTime values for fast-changing balances, carts, or payment statuses.',
      takeaway: 'Match staleTime to how often the backend actually changes this resource.',
      code: `useQuery({
  queryKey: ["user", 1],
  queryFn: () => fetchUser(1),
  staleTime: 5_000,
  gcTime: 10_000,
});`,
    },
  },
  'stale-bg-refetch': {
    ru: {
      title: 'Фоновый рефетч устаревших данных',
      summary: 'Паттерн stale-while-revalidate: UI отдаёт старую запись и параллельно обновляет её по сети.',
      mechanics: [
        'Через staleTime (2000 ms) после ответа запись переходит из fresh в stale.',
        'При монтировании Sidebar (t = 3500 ms) компонент получает существующие данные без экрана загрузки.',
        'Параллельно стартует фоновый запрос (fetchStatus: fetching), который заменяет версию записи после ответа.',
      ],
      gotcha: 'Ошибки фонового рефетча не стирают старые данные: кэш остаётся в stale, а флаг isError поднимается отдельно.',
      takeaway: 'Для списков и лент используйте короткий staleTime: пользователь не видит пустые спиннеры, но получает свежие данные.',
      code: `const { data, isFetching, isStale } = useQuery({
  queryKey: ["feed"],
  queryFn: fetchFeed,
  staleTime: 2_000,
  refetchOnMount: true,
});
// Покажите тонкий индикатор, если isFetching && data`,
    },
    en: {
      title: 'Stale background refetch',
      summary: 'Stale-while-revalidate serves the existing entry while refreshing it in the background.',
      mechanics: [
        'After staleTime (2000 ms), the entry transitions from fresh to stale.',
        'When Sidebar mounts at 3500 ms, it renders cached data with no loading flash.',
        'A background fetch runs (fetchStatus: fetching) and bumps the version on resolve.',
      ],
      gotcha: 'Background refetch errors keep prior cached data intact while setting the error flag.',
      takeaway: 'Short staleTime fits feeds and lists: fast paint plus automatic freshness.',
      code: `const { data, isFetching, isStale } = useQuery({
  queryKey: ["feed"],
  queryFn: fetchFeed,
  staleTime: 2_000,
  refetchOnMount: true,
});
// Show a subtle indicator when isFetching && data`,
    },
  },
  'dedup-parallel': {
    ru: {
      title: 'Дедупликация параллельных запросов',
      summary: 'Несколько компонентов с одинаковым queryKey подписываются на один промис, пока запрос выполняется.',
      mechanics: [
        'Navbar стартует запрос #1 для ключа ["me"] в t = 0 ms.',
        'Avatar (150 ms) и Settings (300 ms) видят активный in-flight запрос и подключаются к нему.',
        'После одного ответа все три компонента получают идентичные данные.',
      ],
      gotcha: 'Разные форматы ключей (["me"] против ["me", undefined]) считаются разными записями и ломают дедупликацию.',
      takeaway: 'Держите фабрику queryKey в одном файле, чтобы компоненты делили общий ключ.',
      code: `// Все три компонента вызывают один queryKey
export const meQuery = {
  queryKey: ["me"] as const,
  queryFn: fetchMe,
  staleTime: 5_000,
};

function Navbar()   { return useQuery(meQuery); }
function Avatar()   { return useQuery(meQuery); }
function Settings() { return useQuery(meQuery); }`,
    },
    en: {
      title: 'Parallel request deduplication',
      summary: 'Multiple components sharing a queryKey subscribe to one in-flight promise.',
      mechanics: [
        'Navbar initiates request #1 for ["me"] at 0 ms.',
        'Avatar (150 ms) and Settings (300 ms) attach to the running promise.',
        'One network response resolves all three observers together.',
      ],
      gotcha: 'Inconsistent keys like ["me"] vs ["me", undefined] split cache entries and defeat deduplication.',
      takeaway: 'Centralize queryKey factories so components share exact keys.',
      code: `export const meQuery = {
  queryKey: ["me"] as const,
  queryFn: fetchMe,
  staleTime: 5_000,
};

function Navbar()   { return useQuery(meQuery); }
function Avatar()   { return useQuery(meQuery); }
function Settings() { return useQuery(meQuery); }`,
    },
  },
  'double-fetch-bug': {
    ru: {
      title: 'Баг: шторм запросов при staleTime = 0',
      summary: 'По умолчанию в TanStack Query staleTime равен 0 ms: любой ответ устаревает в момент получения.',
      mechanics: [
        'Catalog получает данные в t = 500 ms, но запись уже имеет статус stale.',
        'CartBadge (1200 ms) и Summary (2200 ms) при каждом mount запускают лишний запрос.',
        'Вместо 1 сетевого вызова уходит 3 при неизменных данных.',
      ],
      gotcha: 'React StrictMode в разработке усиливает этот эффект из-за двойного монтирования компонентов.',
      takeaway: 'Задайте базовый staleTime (например, 30–60 секунд) в QueryClient, а 0 оставляйте только критичным запросам.',
      code: `// Проблема: staleTime: 0 по умолчанию
const bad = new QueryClient();

// Фикс: разумный глобальный defaultOptions
const fixed = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000 },
  },
});`,
    },
    en: {
      title: 'Bug: refetch storm at staleTime = 0',
      summary: 'TanStack Query defaults staleTime to 0 ms, marking every response stale on arrival.',
      mechanics: [
        'Catalog resolves at 500 ms, yet the entry enters stale status right away.',
        'CartBadge (1200 ms) and Summary (2200 ms) each trigger a new network request on mount.',
        'Identical data costs 3 requests instead of 1.',
      ],
      gotcha: 'React StrictMode amplifies this during development via double mounts.',
      takeaway: 'Set a non-zero default staleTime on QueryClient and opt into 0 only when required.',
      code: `// Default causes refetch on every mount
const bad = new QueryClient();

// Fix: configure a sane global default
const fixed = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000 },
  },
});`,
    },
  },
  'gc-eviction-bug': {
    ru: {
      title: 'Баг: раннее удаление записи сборщиком GC',
      summary: 'gcTime считает время жизни неактивной записи после размонтирования последнего подписчика.',
      mechanics: [
        'ReportPage размонтируется в t = 1000 ms. Активных observer становится 0.',
        'Таймер gcTime (1500 ms) истекает в t = 2500 ms, и GC удаляет запись из кэша даже при staleTime = 5000 ms.',
        'Возврат пользователя в t = 3200 ms попадает в пустой кэш и снова показывает loading.',
      ],
      gotcha: 'staleTime не защищает от удаления: когда подписчиков нет, судьбу записи решает только gcTime.',
      takeaway: 'Держите gcTime больше или равным типичному времени ухода пользователя со страницы (по умолчанию 5 минут).',
      code: `// Ошибка: gcTime меньше staleTime и паузы возврата
useQuery({
  queryKey: ["report", 2026],
  queryFn: fetchReport,
  staleTime: 5_000,
  gcTime: 1_500, // Слишком мало: кэш сотрётся раньше!
});`,
    },
    en: {
      title: 'Bug: early GC eviction',
      summary: 'gcTime measures how long an inactive entry survives after the last observer unmounts.',
      mechanics: [
        'ReportPage unmounts at 1000 ms, dropping active observers to 0.',
        'gcTime (1500 ms) expires at 2500 ms and removes the entry even with staleTime = 5000 ms.',
        'Remounting at 3200 ms hits an empty cache and flashes loading again.',
      ],
      gotcha: 'staleTime does not prevent garbage collection once zero observers are mounted.',
      takeaway: 'Keep gcTime >= staleTime and longer than typical navigation round-trips (default: 5 min).',
      code: `// Pitfall: gcTime shorter than return navigation
useQuery({
  queryKey: ["report", 2026],
  queryFn: fetchReport,
  staleTime: 5_000,
  gcTime: 1_500, // Too short: entry gets evicted!
});`,
    },
  },
  'invalidate-active': {
    ru: {
      title: 'Инвалидация активного запроса',
      summary: 'invalidateQueries обходит большой staleTime: помечает запись stale и запускает рефетч для активных observer.',
      mechanics: [
        'Запись ["todos"] свежа с запасом (staleTime = 10 000 ms).',
        'После мутации вызывается invalidateQueries в t = 2000 ms.',
        'QueryClient сбрасывает таймер свежести, ставит stale и стартует новый запрос, так как TodoList смонтирован.',
      ],
      gotcha: 'Инвалидация неактивного запроса не вызывает сеть: данные лишь помечаются stale до следующего mount.',
      takeaway: 'Сочетайте длинный staleTime с точечной инвалидацией после успешных мутаций.',
      code: `const queryClient = useQueryClient();

const addTodo = useMutation({
  mutationFn: createTodo,
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["todos"] });
  },
});`,
    },
    en: {
      title: 'Active query invalidation',
      summary: 'invalidateQueries overrides a long staleTime by marking data stale and refetching active observers.',
      mechanics: [
        '["todos"] is fresh with a 10 000 ms staleTime.',
        'A mutation triggers invalidateQueries at 2000 ms.',
        'QueryClient clears the stale timer, marks the entry stale, and refetches because TodoList is active.',
      ],
      gotcha: 'Invalidating an inactive query skips the network until a component mounts again.',
      takeaway: 'Pair long staleTime values with targeted invalidation inside mutation onSuccess handlers.',
      code: `const queryClient = useQueryClient();

const addTodo = useMutation({
  mutationFn: createTodo,
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ["todos"] });
  },
});`,
    },
  },
  'retry-backoff': {
    ru: {
      title: 'Ошибка сети и экспоненциальный backoff',
      summary: 'При сбое запроса библиотека повторяет попытку с растущей паузой: 1s, 2s, 4s (лимит 30s).',
      mechanics: [
        'Попытка 1 падает в t = 400 ms; retry 1 ждёт 1000 ms.',
        'Попытка 2 падает в t = 1800 ms; retry 2 ждёт 2000 ms.',
        'Попытка 3 проходит в t = 4200 ms. Всё это время fetchStatus остаётся fetching.',
      ],
      gotcha: 'По умолчанию retry = 3 повторяет даже ответы 401/403/404, замедляя отображение ошибки.',
      takeaway: 'Отключайте retry для клиентских ошибок 4xx и оставляйте его для временных сбоев сети и 5xx.',
      code: `useQuery({
  queryKey: ["billing"],
  queryFn: fetchBilling,
  retry: (failureCount, err) => {
    if (err.status >= 400 && err.status < 500) return false;
    return failureCount < 2;
  },
});`,
    },
    en: {
      title: 'Network error and retry backoff',
      summary: 'Failed requests retry with exponential backoff (1s, 2s, 4s up to 30s).',
      mechanics: [
        'Attempt 1 fails at 400 ms and waits 1000 ms.',
        'Attempt 2 fails at 1800 ms and waits 2000 ms.',
        'Attempt 3 succeeds at 4200 ms while fetchStatus stays fetching throughout.',
      ],
      gotcha: 'The default retry: 3 also retries HTTP 401/403/404 responses, delaying error feedback.',
      takeaway: 'Skip retries for 4xx client errors and reserve backoff for network drops and 5xx errors.',
      code: `useQuery({
  queryKey: ["billing"],
  queryFn: fetchBilling,
  retry: (failureCount, err) => {
    if (err.status >= 400 && err.status < 500) return false;
    return failureCount < 2;
  },
});`,
    },
  },
  'window-focus-refetch': {
    ru: {
      title: 'Рефетч при возврате фокуса окна',
      summary: 'Возврат на вкладку обновляет только устаревшие (stale) данные при активных подписчиках.',
      mechanics: [
        'Первый фокус в t = 1500 ms попадает в окно staleTime (2000 ms) и пропускается.',
        'После t = 2450 ms запись становится stale.',
        'Второй фокус в t = 4000 ms запускает фоновое обновление данных.',
      ],
      gotcha: 'При staleTime = 0 любое переключение между вкладкой и DevTools вызывает лавину запросов.',
      takeaway: 'Оставляйте refetchOnWindowFocus включённым, но обязательно задавайте адекватный staleTime.',
      code: `useQuery({
  queryKey: ["notifications"],
  queryFn: fetchNotifications,
  staleTime: 2_000,
  refetchOnWindowFocus: true,
});`,
    },
    en: {
      title: 'Window focus refetch',
      summary: 'Returning to the tab refetches only stale entries with active observers.',
      mechanics: [
        'Focus at 1500 ms falls inside staleTime (2000 ms), so no fetch runs.',
        'After 2450 ms, the entry moves to stale.',
        'Focus at 4000 ms starts a background refresh.',
      ],
      gotcha: 'With staleTime = 0, switching between the app and DevTools fires requests on every click back.',
      takeaway: 'Keep refetchOnWindowFocus enabled alongside a realistic staleTime.',
      code: `useQuery({
  queryKey: ["notifications"],
  queryFn: fetchNotifications,
  staleTime: 2_000,
  refetchOnWindowFocus: true,
});`,
    },
  },
  'remount-cancels-gc': {
    ru: {
      title: 'Remount отменяет запланированный GC',
      summary: 'Появление нового подписчика до истечения gcTime отменяет таймер удаления записи.',
      mechanics: [
        'Details размонтируется в t = 1000 ms; GC планируется на t = 4000 ms (gcTime = 3000 ms).',
        'В t = 2500 ms Details монтируется обратно: таймер GC сбрасывается.',
        'Запись остаётся в памяти и отдаётся без сетевого вызова.',
      ],
      gotcha: 'Если запрос всё ещё шёл при unmount, таймер GC начнётся только после полного освобождения записи.',
      takeaway: 'Для навигации список, детали и назад подбирайте gcTime с запасом на чтение.',
      code: `useQuery({
  queryKey: ["project", 7],
  queryFn: () => fetchProject(7),
  staleTime: 5_000,
  gcTime: 3_000,
});`,
    },
    en: {
      title: 'Remount cancels GC timer',
      summary: 'Mounting an observer before gcTime expires cancels scheduled eviction.',
      mechanics: [
        'Details unmounts at 1000 ms, arming GC for 4000 ms (gcTime = 3000 ms).',
        'Details remounts at 2500 ms and clears the GC timer.',
        'The cached entry stays intact with zero extra network calls.',
      ],
      gotcha: 'If a request finishes while inactive, gcTime keeps counting down with no observers.',
      takeaway: 'Size gcTime above typical back-and-forth navigation times.',
      code: `useQuery({
  queryKey: ["project", 7],
  queryFn: () => fetchProject(7),
  staleTime: 5_000,
  gcTime: 3_000,
});`,
    },
  },
  'stale-no-refetch-on-mount': {
    ru: {
      title: 'Stale-данные без рефетча на mount',
      summary: 'При refetchOnMount: false новый компонент читает устаревшую запись из кэша и не запускает запрос.',
      mechanics: [
        'SettingsPage загружает данные и после t = 2500 ms запись переходит в stale.',
        'В t = 3500 ms монтируется Sidebar при выключенном refetchOnMount.',
        'Sidebar получает v1 из памяти; запрос не уходит до фокуса окна или ручной инвалидации.',
      ],
      gotcha: 'Если данные ещё не загружались (empty), refetchOnMount: false не отменяет самый первый запрос.',
      takeaway: 'Отключайте refetchOnMount для редко меняющихся экранов, где обновление запускает фокус окна или кнопка.',
      code: `useQuery({
  queryKey: ["settings"],
  queryFn: fetchSettings,
  staleTime: 2_000,
  refetchOnMount: false,
});`,
    },
    en: {
      title: 'Stale entry without refetchOnMount',
      summary: 'With refetchOnMount set to false, a mounting observer reads stale cached data without calling the network.',
      mechanics: [
        'SettingsPage loads v1, and after 2500 ms the entry turns stale.',
        'Sidebar mounts at 3500 ms while refetchOnMount is false.',
        'Sidebar reads v1 from memory; no fetch runs until window focus or invalidation.',
      ],
      gotcha: 'When the cache entry is empty, refetchOnMount: false still triggers the initial load.',
      takeaway: 'Disable refetchOnMount on screens updated explicitly or on window focus.',
      code: `useQuery({
  queryKey: ["settings"],
  queryFn: fetchSettings,
  staleTime: 2_000,
  refetchOnMount: false,
});`,
    },
  },
  'stale-infinity': {
    ru: {
      title: 'staleTime: Infinity и ручная инвалидация',
      summary: 'Запись остаётся fresh бессрочно: фокус окна и повторные mount не запускают сеть до вызова invalidateQueries.',
      mechanics: [
        'AddressForm загружает справочник ["countries"] и ставит статус fresh без таймера устаревания.',
        'Фокус окна в t = 2000 ms пропускается, потому что данные не становятся stale.',
        'В t = 4000 ms QueryClient.invalidateQueries сбрасывает статус в stale и запускает запрос #2.',
      ],
      gotcha: 'Опечатка в ключе при invalidateQueries оставит устаревшие данные в кэше навсегда.',
      takeaway: 'Используйте staleTime: Infinity для справочников и конфигов, которые меняет конкретная мутация.',
      code: `useQuery({
  queryKey: ["countries"],
  queryFn: fetchCountries,
  staleTime: Infinity,
});

// Обновление только по явному событию
queryClient.invalidateQueries({ queryKey: ["countries"] });`,
    },
    en: {
      title: 'staleTime: Infinity with manual invalidation',
      summary: 'Entries stay fresh indefinitely: focus and remount skip the network until invalidateQueries runs.',
      mechanics: [
        'AddressForm loads ["countries"] and stores it as fresh with no stale timer.',
        'Window focus at 2000 ms skips refetch because the entry stays fresh.',
        'At 4000 ms invalidateQueries marks the entry stale and triggers request #2.',
      ],
      gotcha: 'A typo in the invalidation queryKey keeps outdated data frozen in cache.',
      takeaway: 'Use staleTime: Infinity for reference dictionaries updated by explicit mutations.',
      code: `useQuery({
  queryKey: ["countries"],
  queryFn: fetchCountries,
  staleTime: Infinity,
});

// Refresh only on an explicit event
queryClient.invalidateQueries({ queryKey: ["countries"] });`,
    },
  },
  'invalidate-inactive': {
    ru: {
      title: 'Инвалидация неактивного запроса',
      summary: 'Вызов invalidateQueries без активных observer помечает запись stale, но не тратит трафик до следующего mount.',
      mechanics: [
        'OrdersPage размонтируется в t = 1000 ms: активных подписчиков становится 0.',
        'В t = 2000 ms вызывается invalidateQueries; запись получает статус stale без сетевого вызова.',
        'При возврате OrdersPage в t = 3500 ms компонент показывает v1 и запускает фоновый рефетч.',
      ],
      gotcha: 'Опция refetchType: "all" заставляет invalidateQueries качать даже неактивные экраны.',
      takeaway: 'Поведение по умолчанию (refetchType: "active") экономит запросы после мутаций в фоне.',
      code: `// По умолчанию: refetchType = "active"
await queryClient.invalidateQueries({
  queryKey: ["orders"],
});
// Неактивные ключи помечаются stale и обновятся при mount`,
    },
    en: {
      title: 'Inactive query invalidation',
      summary: 'Calling invalidateQueries with zero active observers marks the entry stale and defers fetching until mount.',
      mechanics: [
        'OrdersPage unmounts at 1000 ms, leaving zero active observers.',
        'At 2000 ms invalidateQueries marks the entry stale with no network request.',
        'When OrdersPage mounts at 3500 ms, it serves v1 and starts a background refetch.',
      ],
      gotcha: 'Setting refetchType: "all" forces refetches for every inactive screen in cache.',
      takeaway: 'Keep the default refetchType: "active" to avoid wasted background traffic.',
      code: `// Default behavior: refetchType = "active"
await queryClient.invalidateQueries({
  queryKey: ["orders"],
});
// Inactive entries turn stale and refetch on next mount`,
    },
  },
};
