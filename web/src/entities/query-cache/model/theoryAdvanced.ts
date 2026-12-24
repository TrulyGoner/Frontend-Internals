import type { LocalizedTheory } from './theoryBasics';

export const THEORY_ADVANCED: Record<string, LocalizedTheory> = {
  'gc-zero-no-cache': {
    ru: {
      title: 'Баг: gcTime = 0 удаляет кэш при unmount',
      summary: 'Нулевой gcTime уничтожает запись на том же тике после ухода последнего подписчика.',
      mechanics: [
        'Wizard загружает данные v1 в t = 500 ms при staleTime = 5000 ms.',
        'В t = 1000 ms Wizard размонтируется: GC удаляет запись в t = 1000 ms несмотря на свежий staleTime.',
        'Возврат в t = 2000 ms попадает в пустой кэш и запускает новый запрос.',
      ],
      gotcha: 'Высокий staleTime не спасает от удаления, когда gcTime равен 0.',
      takeaway: 'Ставьте gcTime: 0 только для одноразовых форм или чувствительных данных, которые нельзя хранить в памяти.',
      code: `useQuery({
  queryKey: ["wizard", 1],
  queryFn: fetchWizardStep,
  staleTime: 5_000,
  gcTime: 0, // Запись удалится при unmount последнего observer
});`,
    },
    en: {
      title: 'Bug: gcTime = 0 evicts on unmount',
      summary: 'Zero gcTime removes the cache entry on the same tick after the last observer unmounts.',
      mechanics: [
        'Wizard loads v1 at 500 ms with staleTime = 5000 ms.',
        'Wizard unmounts at 1000 ms and GC drops the entry at 1000 ms despite fresh status.',
        'Remounting at 2000 ms hits an empty cache and starts a new fetch.',
      ],
      gotcha: 'A long staleTime cannot keep an inactive entry alive when gcTime is 0.',
      takeaway: 'Reserve gcTime: 0 for one-shot wizards or sensitive data that must leave memory on unmount.',
      code: `useQuery({
  queryKey: ["wizard", 1],
  queryFn: fetchWizardStep,
  staleTime: 5_000,
  gcTime: 0, // Evicts when the last observer unmounts
});`,
    },
  },
  'unmount-while-fetching': {
    ru: {
      title: 'Unmount во время активного запроса',
      summary: 'Размонтирование компонента не отменяет запрос без AbortSignal: ответ сохраняется в кэше и ждёт таймер GC.',
      mechanics: [
        'SearchBox запускает запрос #1 с задержкой 1200 ms.',
        'В t = 400 ms SearchBox размонтируется; GC ставится на 2400 ms, но не удалит запись, пока fetchStatus === fetching.',
        'В t = 1200 ms запрос завершается, сохраняет v1 и перезапускает GC на t = 3200 ms (1200 + 2000).',
      ],
      gotcha: 'Если не передать signal в fetch, быстрая навигация оставляет лишние запросы до полного ответа сервера.',
      takeaway: 'Пробрасывайте ({ signal }) => fetch(url, { signal }) в queryFn для отмены ненужных загрузок.',
      code: `useQuery({
  queryKey: ["search", term],
  queryFn: ({ signal }) => fetchSearch(term, { signal }),
  staleTime: 5_000,
  gcTime: 2_000,
});`,
    },
    en: {
      title: 'Unmount during an in-flight request',
      summary: 'Unmounting does not abort the request unless queryFn uses AbortSignal; the response populates cache until GC fires.',
      mechanics: [
        'SearchBox starts request #1 with 1200 ms latency.',
        'SearchBox unmounts at 400 ms; GC schedules for 2400 ms but skips eviction while fetchStatus is fetching.',
        'At 1200 ms the response stores v1 and reschedules GC for 3200 ms (1200 + 2000).',
      ],
      gotcha: 'Without signal propagation, rapid navigation wastes bandwidth finishing abandoned requests.',
      takeaway: 'Forward ({ signal }) => fetch(url, { signal }) in queryFn so cancelled queries abort cleanly.',
      code: `useQuery({
  queryKey: ["search", term],
  queryFn: ({ signal }) => fetchSearch(term, { signal }),
  staleTime: 5_000,
  gcTime: 2_000,
});`,
    },
  },
  'error-no-data-remount': {
    ru: {
      title: 'Ошибка без данных и повторный mount',
      summary: 'Запись в статусе error без сохранённых данных повторяет запрос при следующем монтировании observer.',
      mechanics: [
        'Первый mount InvoicePage падает в t = 400 ms при retryCount = 0; кэш получает статус error и hasData = false.',
        'В t = 800 ms InvoicePage размонтируется, запись остаётся в кэше до истечения gcTime.',
        'В t = 1800 ms новый mount видит error без данных и запускает запрос #2.',
      ],
      gotcha: 'Если API стабильно отвечает 404, каждый возврат на страницу снова отправляет тот же запрос.',
      takeaway: 'Проверяйте retryOnMount и отключайте повторы для предсказуемых ошибок 4xx.',
      code: `useQuery({
  queryKey: ["invoice", 42],
  queryFn: () => fetchInvoice(42),
  retry: 0,
  // false запрещает автоповтор при следующем mount
  retryOnMount: true,
});`,
    },
    en: {
      title: 'Error without data on remount',
      summary: 'An error entry with no cached data triggers a fresh request when an observer mounts again.',
      mechanics: [
        'InvoicePage fails at 400 ms with retryCount = 0; cache stores status error and hasData = false.',
        'At 800 ms InvoicePage unmounts while the entry waits for gcTime.',
        'At 1800 ms remounting sees error without data and fires request #2.',
      ],
      gotcha: 'A permanent 404 triggers another request each time the user returns to the route.',
      takeaway: 'Tune retryOnMount and skip automatic retries for deterministic 4xx failures.',
      code: `useQuery({
  queryKey: ["invoice", 42],
  queryFn: () => fetchInvoice(42),
  retry: 0,
  // Set false to stop retrying on remount
  retryOnMount: true,
});`,
    },
  },
  'bg-refetch-error-keeps-data': {
    ru: {
      title: 'Ошибка фонового рефетча сохраняет кэш',
      summary: 'При наличии старых данных сбой рефетча оставляет v1 в кэше и не заменяет экран на пустую ошибку.',
      mechanics: [
        'Первый запрос успешно сохраняет профиль v1 со статусом fresh.',
        'В t = 1500 ms invalidateQueries помечает запись stale и запускает фоновый запрос #2.',
        'В t = 2000 ms запрос #2 падает: v1 и status stale остаются в памяти, а lastError становится true.',
      ],
      gotcha: 'Рендер блока ошибки по одному условию if (isError) скроет рабочие закэшированные данные.',
      takeaway: 'Показывайте тост или баннер поверх data, когда isError && data; полноэкранную ошибку оставляйте для пустого кэша.',
      code: `const { data, isError, isFetching } = useQuery({
  queryKey: ["profile"],
  queryFn: fetchProfile,
  staleTime: 2_000,
  retry: 0,
});

if (isError && !data) return <ErrorScreen />;
// При isError && data показываем v1 и уведомление об ошибке`,
    },
    en: {
      title: 'Background refetch error keeps cached data',
      summary: 'When prior data exists, a failed refetch keeps v1 intact instead of wiping the screen with an error.',
      mechanics: [
        'Request #1 resolves profile v1 as fresh.',
        'At 1500 ms invalidateQueries marks the entry stale and starts background request #2.',
        'At 2000 ms request #2 fails: v1 stays in cache with status stale and lastError = true.',
      ],
      gotcha: 'Checking if (isError) before checking data hides valid cached content on transient errors.',
      takeaway: 'Show a non-blocking banner when isError && data; render the full error state only when !data.',
      code: `const { data, isError, isFetching } = useQuery({
  queryKey: ["profile"],
  queryFn: fetchProfile,
  staleTime: 2_000,
  retry: 0,
});

if (isError && !data) return <ErrorScreen />;
// When isError && data, keep showing v1 plus an inline warning`,
    },
  },
  'refetch-on-reconnect': {
    ru: {
      title: 'Восстановление сети (refetchOnReconnect)',
      summary: 'В режиме offline запросы переходят в fetchStatus: paused и запускаются при возврате соединения.',
      mechanics: [
        'Inbox загружает v1 и в t = 1500 ms теряет соединение (offline).',
        'В t = 2500 ms invalidateQueries помечает запись stale, но сеть недоступна: fetchStatus становится paused.',
        'В t = 4000 ms соединение возвращается (online) и отложенный запрос #2 стартует автоматически.',
      ],
      gotcha: 'При networkMode: "always" библиотека пытается отправлять запросы даже без сети.',
      takeaway: 'Оставляйте режим online по умолчанию и показывайте индикатор паузы при fetchStatus === "paused".',
      code: `const { data, fetchStatus } = useQuery({
  queryKey: ["messages"],
  queryFn: fetchMessages,
  staleTime: 2_000,
  refetchOnReconnect: true,
});
// fetchStatus === "paused" означает ожидание сети`,
    },
    en: {
      title: 'Network reconnect refetch',
      summary: 'While offline, queries enter fetchStatus: paused and resume automatically once the browser reconnects.',
      mechanics: [
        'Inbox loads v1 and drops offline at 1500 ms.',
        'At 2500 ms invalidateQueries marks the entry stale, setting fetchStatus to paused.',
        'At 4000 ms connectivity returns and paused request #2 starts automatically.',
      ],
      gotcha: 'Setting networkMode to "always" bypasses pause checks and fails requests offline.',
      takeaway: 'Keep default online networkMode and surface a subtle banner when fetchStatus === "paused".',
      code: `const { data, fetchStatus } = useQuery({
  queryKey: ["messages"],
  queryFn: fetchMessages,
  staleTime: 2_000,
  refetchOnReconnect: true,
});`,
    },
  },
  'key-prefix-invalidation': {
    ru: {
      title: 'Иерархия ключей (prefix matching)',
      summary: 'По умолчанию invalidateQueries сравнивает ключи по префиксу массива.',
      mechanics: [
        'В кэше лежат две записи со статусом fresh: ["users", 1] и ["users", 2].',
        'В t = 2000 ms вызывается invalidateQueries({ queryKey: ["users"] }) без флага exact.',
        'Обе записи совпадают с префиксом ["users"] и переходят в stale; активный UsersList стартует рефетч.',
      ],
      gotcha: 'Строковое сравнение не работает: ключи должны начинаться с общего ресурса в виде массива.',
      takeaway: 'Стройте ключи от общего к частному: ["users", "list", filters] и ["users", "detail", id].',
      code: `// Инвалидирует ["users", 1], ["users", 2] и все дочерние ключи
queryClient.invalidateQueries({
  queryKey: ["users"],
});`,
    },
    en: {
      title: 'Key hierarchy prefix invalidation',
      summary: 'By default, invalidateQueries matches query keys by array prefix.',
      mechanics: [
        'Both ["users", 1] and ["users", 2] sit fresh in cache.',
        'At 2000 ms invalidateQueries({ queryKey: ["users"] }) runs without exact.',
        'Both entries match the prefix and become stale; active UsersList refetches.',
      ],
      gotcha: 'Flat string keys break prefix invalidation; group resource segments in arrays.',
      takeaway: 'Structure keys from broad to specific: ["users", "list", filters] and ["users", "detail", id].',
      code: `// Invalidates ["users", 1], ["users", 2], and every nested key
queryClient.invalidateQueries({
  queryKey: ["users"],
});`,
    },
  },
  'exact-invalidation': {
    ru: {
      title: 'Точная инвалидация (exact: true)',
      summary: 'Флаг exact: true ограничивает invalidateQueries одним точным ключом без соседних записей.',
      mechanics: [
        'В кэше свежие ["users", 1] и ["users", 2].',
        'В t = 2000 ms вызывается invalidateQueries({ queryKey: ["users", 1], exact: true }).',
        'Только ["users", 1] становится stale и обновляется; ["users", 2] остаётся fresh.',
      ],
      gotcha: 'Если потерять exact: true в карточке одной записи, мутация обновит весь список пользователей.',
      takeaway: 'Добавляйте exact: true при точечных правках карточки, когда соседние элементы не изменились.',
      code: `// Обновляет только карточку пользователя 1
queryClient.invalidateQueries({
  queryKey: ["users", 1],
  exact: true,
});`,
    },
    en: {
      title: 'Exact key invalidation',
      summary: 'Passing exact: true restricts invalidation to one exact key and leaves siblings fresh.',
      mechanics: [
        'Both ["users", 1] and ["users", 2] sit fresh in cache.',
        'At 2000 ms invalidateQueries({ queryKey: ["users", 1], exact: true }) runs.',
        'Only ["users", 1] turns stale and refetches; ["users", 2] stays fresh.',
      ],
      gotcha: 'Omitting exact: true when editing one item can trigger redundant refetches across sibling keys.',
      takeaway: 'Use exact: true for isolated detail mutations that leave sibling records unchanged.',
      code: `// Refetches only user 1
queryClient.invalidateQueries({
  queryKey: ["users", 1],
  exact: true,
});`,
    },
  },
  'abort-signal-unmount': {
    ru: {
      title: 'Отмена запроса через AbortSignal',
      summary: 'Если передать signal в fetch, unmount последнего подписчика прерывает запрос и не кладёт ответ в кэш.',
      mechanics: [
        'SearchBox запускает запрос #1 с задержкой 1200 ms и поддержкой AbortSignal.',
        'В t = 400 ms SearchBox размонтируется: запрос #1 обрывается со статусом aborted.',
        'Пустая запись остаётся без данных и удаляется сборщиком GC в t = 2400 ms.',
      ],
      gotcha: 'Если игнорировать аргумент signal в queryFn, браузер продолжит ждать ответ до конца.',
      takeaway: 'Всегда передавайте ({ signal }) => fetch(url, { signal }) для поиска и экранов с быстрой навигацией.',
      code: `useQuery({
  queryKey: ["search", term],
  queryFn: ({ signal }) => fetchSearch(term, { signal }),
  staleTime: 5_000,
  gcTime: 2_000,
});`,
    },
    en: {
      title: 'Request cancel via AbortSignal',
      summary: 'Forwarding signal to fetch aborts the network request when the last observer unmounts.',
      mechanics: [
        'SearchBox starts request #1 with 1200 ms latency and an AbortSignal.',
        'At 400 ms SearchBox unmounts, aborting request #1 before it resolves.',
        'No response populates cache; GC evicts the empty entry at 2400 ms.',
      ],
      gotcha: 'Ignoring signal inside queryFn lets abandoned requests finish and consume bandwidth.',
      takeaway: 'Always pass ({ signal }) => fetch(url, { signal }) for search boxes and volatile routes.',
      code: `useQuery({
  queryKey: ["search", term],
  queryFn: ({ signal }) => fetchSearch(term, { signal }),
  staleTime: 5_000,
  gcTime: 2_000,
});`,
    },
  },
  'skip-retry-4xx': {
    ru: {
      title: 'Отмена ретраев для 4xx ошибок',
      summary: 'Кастомный retry проверяет HTTP-статус и пропускает backoff для постоянных ошибок 400–499.',
      mechanics: [
        'Запрос #1 для ["user", 999] возвращает HTTP 404 в t = 400 ms.',
        'Функция retry видит статус 404 и возвращает false несмотря на retryCount = 2.',
        'Кэш переходит в error без задержек на 1000 ms и 2000 ms.',
      ],
      gotcha: 'Стандартный retry: 3 тратит 7 секунд, пытаясь повторить отсутствующий ресурс 404 или ошибку доступа 403.',
      takeaway: 'Повторяйте только сбои сети и ответы 5xx; ошибки клиента 4xx отдавайте пользователю сразу.',
      code: `useQuery({
  queryKey: ["user", 999],
  queryFn: () => fetchUser(999),
  retry: (failureCount, error) => {
    if (error.status >= 400 && error.status < 500) return false;
    return failureCount < 2;
  },
});`,
    },
    en: {
      title: 'Skip retries on 4xx errors',
      summary: 'A custom retry callback checks the HTTP status and stops backoff for deterministic 400-499 errors.',
      mechanics: [
        'Request #1 for ["user", 999] returns HTTP 404 at 400 ms.',
        'The retry callback sees 404 and returns false even though retryCount is 2.',
        'The entry enters error state without wasting 1000 ms and 2000 ms delays.',
      ],
      gotcha: 'The default retry: 3 stalls error UI for 7 seconds on 404 or 403 responses.',
      takeaway: 'Retry transient network failures and 5xx errors; fail fast on 4xx client errors.',
      code: `useQuery({
  queryKey: ["user", 999],
  queryFn: () => fetchUser(999),
  retry: (failureCount, error) => {
    if (error.status >= 400 && error.status < 500) return false;
    return failureCount < 2;
  },
});`,
    },
  },
  'optimistic-update-rollback': {
    ru: {
      title: 'Оптимистичное обновление и Rollback',
      summary: 'Мутация записывает ожидаемый результат v2 в кэш до ответа сервера и откатывается к v1 при ошибке.',
      mechanics: [
        'TodoItem уже хранит v1 в кэше.',
        'В t = 1500 ms onMutate сохраняет снимок v1, ставит оптимистичную v2 и отправляет запрос мутации #2.',
        'В t = 2000 ms сервер отвечает ошибкой: onError возвращает снимок v1 и поднимает lastError.',
      ],
      gotcha: 'Если не сохранить копию предыдущих данных в контексте onMutate, откатить кэш при сбое невозможно.',
      takeaway: 'Возвращайте снимок { previous } из onMutate и восстанавливайте его в onError.',
      code: `useMutation({
  mutationFn: toggleTodo,
  onMutate: async (nextTodo) => {
    await queryClient.cancelQueries({ queryKey: ["todo", 1] });
    const prev = queryClient.getQueryData(["todo", 1]);
    queryClient.setQueryData(["todo", 1], nextTodo);
    return { prev };
  },
  onError: (_err, _vars, ctx) => {
    if (ctx?.prev) queryClient.setQueryData(["todo", 1], ctx.prev);
  },
});`,
    },
    en: {
      title: 'Optimistic update and rollback',
      summary: 'A mutation writes predicted v2 into cache before the server replies and rolls back to v1 on failure.',
      mechanics: [
        'TodoItem starts with v1 cached.',
        'At 1500 ms onMutate saves v1, writes optimistic v2, and dispatches mutation #2.',
        'At 2000 ms the server fails; onError restores v1 and flags lastError.',
      ],
      gotcha: 'Skipping the previous snapshot inside onMutate leaves stale optimistic state after server errors.',
      takeaway: 'Return { prev } from onMutate and restore it inside onError.',
      code: `useMutation({
  mutationFn: toggleTodo,
  onMutate: async (nextTodo) => {
    await queryClient.cancelQueries({ queryKey: ["todo", 1] });
    const prev = queryClient.getQueryData(["todo", 1]);
    queryClient.setQueryData(["todo", 1], nextTodo);
    return { prev };
  },
  onError: (_err, _vars, ctx) => {
    if (ctx?.prev) queryClient.setQueryData(["todo", 1], ctx.prev);
  },
});`,
    },
  },
  'mutation-cancel-race': {
    ru: {
      title: 'Гонка мутации и фонового рефетча',
      summary: 'Вызов cancelQueries внутри onMutate отменяет летящий устаревший рефетч, чтобы он не перезаписал оптимистичные данные.',
      mechanics: [
        'В t = 1200 ms стартует фоновый рефетч #2 со старым состоянием сервера.',
        'В t = 1500 ms мутация вызывает cancelQueries(), обрывает #2, пишет v2 и отправляет запрос #3.',
        'В t = 2200 ms мутация #3 подтверждает v2; устаревший ответ #2 не портит кэш.',
      ],
      gotcha: 'Без cancelQueries поздний GET-ответ может затереть изменение пользователя через секунду после клика.',
      takeaway: 'Всегда вызывайте await queryClient.cancelQueries перед оптимистичной записью в кэш.',
      code: `onMutate: async (patch) => {
  await queryClient.cancelQueries({ queryKey: ["profile"] });
  const prev = queryClient.getQueryData(["profile"]);
  queryClient.setQueryData(["profile"], (old) => ({ ...old, ...patch }));
  return { prev };
}`,
    },
    en: {
      title: 'Mutation cancelQueries race guard',
      summary: 'Calling cancelQueries in onMutate cancels an outdated refetch so it cannot overwrite optimistic data.',
      mechanics: [
        'At 1200 ms background refetch #2 starts fetching outdated state.',
        'At 1500 ms the mutation calls cancelQueries(), aborts #2, writes v2, and sends #3.',
        'At 2200 ms mutation #3 confirms v2 without interference from the old GET.',
      ],
      gotcha: 'Without cancelQueries, a slow GET can overwrite a user edit moments after clicking save.',
      takeaway: 'Always await queryClient.cancelQueries before optimistic cache writes.',
      code: `onMutate: async (patch) => {
  await queryClient.cancelQueries({ queryKey: ["profile"] });
  const prev = queryClient.getQueryData(["profile"]);
  queryClient.setQueryData(["profile"], (old) => ({ ...old, ...patch }));
  return { prev };
}`,
    },
  },
  'keep-previous-data': {
    ru: {
      title: 'Пагинация с keepPreviousData',
      summary: 'placeholderData: keepPreviousData сохраняет предыдущую страницу v1 на экране, пока грузится новый ключ.',
      mechanics: [
        'ItemsTable загружает страницу ["items", 1] со статусом fresh.',
        'В t = 1500 ms ключ переключается на ["items", 2]: кэш показывает v1 с флагом placeholder без экрана loading.',
        'В t = 2000 ms ответ заменяет placeholder на настоящую v2 со статусом fresh.',
      ],
      gotcha: 'Не путайте placeholderData с initialData: placeholder не сохраняется в кэше нового ключа.',
      takeaway: 'Используйте keepPreviousData для таблиц, фильтров и пагинации, чтобы убрать скачки верстки.',
      code: `import { keepPreviousData, useQuery } from "@tanstack/react-query";

const { data, isPlaceholderData } = useQuery({
  queryKey: ["items", page],
  queryFn: () => fetchItems(page),
  placeholderData: keepPreviousData,
});`,
    },
    en: {
      title: 'Pagination with keepPreviousData',
      summary: 'placeholderData: keepPreviousData keeps the prior page v1 visible while the next query key loads.',
      mechanics: [
        'ItemsTable loads page ["items", 1] as fresh.',
        'At 1500 ms the key switches to ["items", 2]; v1 stays rendered as placeholder without a loading flash.',
        'At 2000 ms the response swaps placeholder data for real v2 as fresh.',
      ],
      gotcha: 'placeholderData is display-only and never persists into the cache entry of the new key.',
      takeaway: 'Apply keepPreviousData on paginated tables and filters to prevent layout flicker.',
      code: `import { keepPreviousData, useQuery } from "@tanstack/react-query";

const { data, isPlaceholderData } = useQuery({
  queryKey: ["items", page],
  queryFn: () => fetchItems(page),
  placeholderData: keepPreviousData,
});`,
    },
  },
  'switch-key-loading-flash': {
    ru: {
      title: 'Смена ключа без placeholderData',
      summary: 'При переходе на новый queryKey без keepPreviousData UI сбрасывается в пустой loading и дёргает высоту списка.',
      mechanics: [
        'ItemsTable загружает страницу ["items", 1] и получает v1.',
        'В t = 1500 ms ключ меняется на ["items", 2]; кэш для него пуст.',
        'До ответа в t = 2100 ms пользователь видит пустое состояние загрузки вместо прошлой таблицы.',
      ],
      gotcha: 'Даже быстрый ответ 300-600 ms вызывает заметное мигание и скачок прокрутки при пагинации.',
      takeaway: 'Для пагинации и фильтров включайте keepPreviousData или прогревайте следующую страницу заранее.',
      code: `// Без placeholderData каждая страница мигает спиннером
const { data, isPending } = useQuery({
  queryKey: ["items", page],
  queryFn: () => fetchItems(page),
});`,
    },
    en: {
      title: 'Key switch without placeholderData',
      summary: 'Switching to an uncached queryKey without keepPreviousData drops the UI to an empty loading state and shifts layout.',
      mechanics: [
        'ItemsTable fetches page ["items", 1] and caches v1.',
        'At 1500 ms the key switches to ["items", 2], which has no cache entry yet.',
        'Until the response arrives at 2100 ms, the table collapses into a loading flash.',
      ],
      gotcha: 'Even 300-600 ms responses produce visible flicker and scroll jumps during pagination.',
      takeaway: 'Enable keepPreviousData or prefetch adjacent pages for pagination and filter views.',
      code: `// Without placeholderData every page switch flashes a spinner
const { data, isPending } = useQuery({
  queryKey: ["items", page],
  queryFn: () => fetchItems(page),
});`,
    },
  },
};
