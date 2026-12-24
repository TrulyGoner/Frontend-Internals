import type { Locale, TheoryEntry } from '@shared/lib';
import type { EventLoopInput } from './types';

type LocalizedTheory = Record<Locale, TheoryEntry>;

const PRESET_THEORY: Record<string, LocalizedTheory> = {
  'sync-call-stack': {
    ru: {
      title: 'Синхронный Call Stack',
      summary: 'JavaScript выполняет код в одном потоке по принципу LIFO: последний вызванный фрейм завершается первым.',
      mechanics: [
        'main() попадает на стек и освобождает его после завершения.',
        'parseInput() и updateDOM() проходят строго по очереди.',
        'Браузер не рисует новый кадр, пока стек занят.',
      ],
      gotcha: 'Любой синхронный цикл на сотни миллисекунд блокирует клики и анимации.',
      takeaway: 'Держите синхронные задачи короче бюджета одного кадра (16 ms при 60 Гц).',
      code: `function main() {
  parseInput();
  updateDOM();
}
main();`,
    },
    en: {
      title: 'Synchronous Call Stack',
      summary: 'JavaScript runs on a single thread using a LIFO stack: the last frame pushed finishes first.',
      mechanics: [
        'main() runs on the stack and pops on completion.',
        'parseInput() and updateDOM() run strictly one after another.',
        'The browser waits for an empty stack before painting.',
      ],
      gotcha: 'Any synchronous loop lasting hundreds of milliseconds freezes input and animations.',
      takeaway: 'Keep synchronous tasks below one frame budget (16 ms at 60 Hz).',
      code: `function main() {
  parseInput();
  updateDOM();
}
main();`,
    },
  },
  'set-timeout-zero': {
    ru: {
      title: 'setTimeout(fn, 0)',
      summary: 'Нулевая задержка не запускает коллбэк прямо сейчас: он попадает в очередь макрозадач после текущего стека.',
      mechanics: [
        'console.log("A") выполняется в текущем синхронном проходе.',
        'setTimeout(fn, 0) регистрируется в Web APIs и переносится в macroQueue.',
        'console.log("B") завершается раньше, чем выполнится коллбэк таймера.',
      ],
      gotcha: 'Полагаться на setTimeout(0) для точного времени нельзя: очередь может ждать занятый стек.',
      takeaway: 'Используйте setTimeout(0), когда нужно уступить текущий стек следующему тику.',
      code: `console.log("A");
setTimeout(() => console.log("timeout"), 0);
console.log("B");
// Вывод: A, B, timeout`,
    },
    en: {
      title: 'setTimeout(fn, 0)',
      summary: 'Zero delay still defers the callback into the macrotask queue until the current stack clears.',
      mechanics: [
        'console.log("A") executes in the current script.',
        'setTimeout registers in Web APIs and enters macroQueue.',
        'console.log("B") prints before the timer callback runs.',
      ],
      gotcha: 'A 0 ms delay is only a minimum wait, not a guaranteed execution timestamp.',
      takeaway: 'Use setTimeout(0) to yield the current turn to a future macrotask.',
      code: `console.log("A");
setTimeout(() => console.log("timeout"), 0);
console.log("B");
// Output: A, B, timeout`,
    },
  },
  'micro-vs-macro': {
    ru: {
      title: 'Microtasks vs Macrotasks',
      summary: 'После очистки стека Event Loop сначала полностью опустошает microQueue и лишь потом берёт одну макрозадачу.',
      mechanics: [
        'sync script дорабатывает на стеке до конца.',
        'Promise.then запускается раньше setTimeout(0), даже если таймер был вызван выше.',
        'После каждой макрозадачи очередь микрозадач снова проверяется целиком.',
      ],
      gotcha: 'Тяжёлые цепочки Promise.then задерживают таймеры и события кликов.',
      takeaway: 'Ставьте в микрозадачи только короткие реакции, которые должны сработать до отрисовки.',
      code: `setTimeout(() => console.log("macro"), 0);
Promise.resolve().then(() => console.log("micro"));
console.log("sync");
// Вывод: sync, micro, macro`,
    },
    en: {
      title: 'Microtasks vs Macrotasks',
      summary: 'After the call stack clears, the Event Loop drains microQueue before running one macrotask.',
      mechanics: [
        'sync script runs to completion on the stack.',
        'Promise.then executes before setTimeout(0) regardless of call order.',
        'Microtasks drain again after every single macrotask.',
      ],
      gotcha: 'Long Promise chains starve timers and UI click handlers.',
      takeaway: 'Keep microtasks tiny and reserved for work that must finish before paint.',
      code: `setTimeout(() => console.log("macro"), 0);
Promise.resolve().then(() => console.log("micro"));
console.log("sync");
// Output: sync, micro, macro`,
    },
  },
  'nested-microtasks': {
    ru: {
      title: 'Вложенные микрозадачи',
      summary: 'Если микрозадача ставит новую микрозадачу, Event Loop выполнит и её до перехода к макрозадачам.',
      mechanics: [
        'Promise #1 выполняется и ставит Promise #1 (nested) в конец microQueue.',
        'Цикл микрозадач продолжается, пока очередь не станет пустой.',
        'macrotask стартует последним, после всех вложенных микрозадач.',
      ],
      gotcha: 'Неочевидная рекурсия в промисах способна отодвинуть отрисовку кадра на секунды.',
      takeaway: 'Разрывайте длинные асинхронные циклы через setTimeout или scheduler.yield().',
      code: `setTimeout(() => console.log("macro"), 0);
Promise.resolve().then(() => {
  console.log("micro 1");
  Promise.resolve().then(() => console.log("micro 2"));
});
// Вывод: micro 1, micro 2, macro`,
    },
    en: {
      title: 'Nested microtasks',
      summary: 'Microtasks queued while draining microQueue also run before the next macrotask.',
      mechanics: [
        'Promise #1 runs and pushes Promise #1 (nested) to microQueue.',
        'Draining continues until microQueue is completely empty.',
        'macrotask executes only after every nested microtask completes.',
      ],
      gotcha: 'Unbounded Promise recursion stalls rendering indefinitely.',
      takeaway: 'Break long async loops with setTimeout or scheduler.yield().',
      code: `setTimeout(() => console.log("macro"), 0);
Promise.resolve().then(() => {
  console.log("micro 1");
  Promise.resolve().then(() => console.log("micro 2"));
});
// Output: micro 1, micro 2, macro`,
    },
  },
  'queue-microtask-vs-promise': {
    ru: {
      title: 'queueMicrotask vs Promise.resolve().then',
      summary: 'Оба вызова помещают коллбэк в одну и ту же FIFO-очередь микрозадач без выделения объекта Promise.',
      mechanics: [
        'queueMicrotask ставит задачу напрямую в очередь.',
        'Promise.then и второй queueMicrotask выполняются строго в порядке регистрации.',
        'Разницы по приоритету между ними нет.',
      ],
      gotcha: 'Оборачивать синхронный коллбэк в Promise.resolve().then() создаёт лишний объект промиса.',
      takeaway: 'Используйте queueMicrotask, когда результат промиса и обработка reject не нужны.',
      code: `queueMicrotask(() => console.log("1"));
Promise.resolve().then(() => console.log("2"));
queueMicrotask(() => console.log("3"));
// Вывод: 1, 2, 3`,
    },
    en: {
      title: 'queueMicrotask vs Promise.resolve().then',
      summary: 'Both enqueue callbacks into the same FIFO microtask queue; queueMicrotask skips creating a Promise object.',
      mechanics: [
        'queueMicrotask pushes directly to microQueue.',
        'Promise.then and the second queueMicrotask run strictly in FIFO order.',
        'Neither has higher priority over the other.',
      ],
      gotcha: 'Using Promise.resolve().then() for fire-and-forget scheduling allocates an extra Promise.',
      takeaway: 'Prefer queueMicrotask when you do not need chaining or rejection handling.',
      code: `queueMicrotask(() => console.log("1"));
Promise.resolve().then(() => console.log("2"));
queueMicrotask(() => console.log("3"));
// Output: 1, 2, 3`,
    },
  },
  'raf-frame-sync': {
    ru: {
      title: 'requestAnimationFrame (rAF)',
      summary: 'Коллбэк rAF привязан к началу отрисовки кадра и выполняется до расчёта стилей и Paint.',
      mechanics: [
        'setupAnim() регистрирует коллбэк в rafQueue.',
        'На границе кадра (~16 ms) браузер вызывает rAF.',
        'После rAF сразу выполняется Paint обновлённого экрана.',
      ],
      gotcha: 'Вызов setInterval(fn, 16) не синхронизирован с VSync и вызывает рваные кадры.',
      takeaway: 'Обновляйте координаты JS-анимаций только внутри requestAnimationFrame.',
      code: `requestAnimationFrame((ts) => {
  box.style.transform = \`translateX(\${ts / 10}px)\`;
});`,
    },
    en: {
      title: 'requestAnimationFrame (rAF)',
      summary: 'rAF aligns visual updates with the display refresh cycle right before style, layout, and paint.',
      mechanics: [
        'setupAnim() queues a callback inside rafQueue.',
        'At the frame boundary (~16 ms), the browser invokes rAF.',
        'Paint runs directly after rAF finishes.',
      ],
      gotcha: 'setInterval(fn, 16) drifts out of phase with VSync and drops frames.',
      takeaway: 'Drive frame-based JS animations inside requestAnimationFrame.',
      code: `requestAnimationFrame((ts) => {
  box.style.transform = \`translateX(\${ts / 10}px)\`;
});`,
    },
  },
  'promise-raf-timeout-order': {
    ru: {
      title: 'Порядок: Promise, rAF, setTimeout',
      summary: 'В пределах одного кадра браузер сначала опустошает микрозадачи, затем запускает rAF + Paint, потом следующую макрозадачу.',
      mechanics: [
        'Promise.then закрывается первым в microQueue.',
        'Перед Paint срабатывает requestAnimationFrame.',
        'setTimeout(0) ждёт следующей итерации Event Loop.',
      ],
      gotcha: 'Изменение стилей в setTimeout часто мигает, потому что попадает уже после Paint.',
      takeaway: 'Запомните порядок: sync, microtask, rAF + paint, macrotask.',
      code: `setTimeout(() => console.log("timeout"), 0);
requestAnimationFrame(() => console.log("rAF"));
Promise.resolve().then(() => console.log("promise"));
// Типичный порядок: promise, rAF, timeout`,
    },
    en: {
      title: 'Order: Promise, rAF, setTimeout',
      summary: 'Inside one frame, the loop drains microtasks first, runs rAF before Paint, then picks the next macrotask.',
      mechanics: [
        'Promise.then drains first from microQueue.',
        'requestAnimationFrame executes right before Paint.',
        'setTimeout(0) executes in the next macrotask turn.',
      ],
      gotcha: 'Visual DOM writes inside setTimeout can flicker by missing the paint deadline.',
      takeaway: 'Order of phases: sync, microtask, rAF + paint, macrotask.',
      code: `setTimeout(() => console.log("timeout"), 0);
requestAnimationFrame(() => console.log("rAF"));
Promise.resolve().then(() => console.log("promise"));
// Typical order: promise, rAF, timeout`,
    },
  },
  'microtask-starvation': {
    ru: {
      title: 'Голодание рендера (Microtask Starvation)',
      summary: 'Рекурсивный запуск queueMicrotask не даёт очереди опустеть и полностью замораживает Paint и клики.',
      mechanics: [
        'Каждая микрозадача ставит новую в конец той же очереди.',
        'Event Loop застревает на фазе drain microQueue.',
        'Frame paint и UI click handler ждут бесконечно (в симуляторе ограничено 5 шагами).',
      ],
      gotcha: 'Вкладки с таким багом перестают реагировать даже на прокрутку.',
      takeaway: 'Никогда не пишите безусловную рекурсию через queueMicrotask или Promise.then.',
      code: `function loop() {
  // Баг: UI и таймеры никогда не получат управление
  queueMicrotask(loop);
}
loop();`,
    },
    en: {
      title: 'Microtask starvation',
      summary: 'Recursive queueMicrotask keeps microQueue non-empty and freezes Paint and user input.',
      mechanics: [
        'Each microtask queues another onto microQueue.',
        'The loop stays trapped draining microtasks.',
        'Paint and click handlers never run (capped at 5 iterations here).',
      ],
      gotcha: 'A starving tab stops responding even to scrolling.',
      takeaway: 'Never schedule unbounded recursion with queueMicrotask or Promise.then.',
      code: `function loop() {
  // Bug: blocks rendering and timers forever
  queueMicrotask(loop);
}
loop();`,
    },
  },
  'long-task-jank': {
    ru: {
      title: 'Длинная задача (Long Task > 50 ms)',
      summary: 'Синхронное вычисление на 80 ms съедает несколько 16-миллисекундных кадров подряд и вызывает заметный jank.',
      mechanics: [
        'heavyLoop() удерживает Call Stack 80 ms.',
        'rAF не может запуститься, пока стек не освободится.',
        'Браузер теряет кадры и задерживает реакцию на ввод.',
      ],
      gotcha: 'Порог Web Vitals INP и Long Tasks начинает сигнализировать проблемы уже с 50 ms.',
      takeaway: 'Делите тяжёлые задачи на чанки короче 16 ms или выносите их в Web Worker.',
      code: `// Блокирует главный поток на ~80 ms
function heavyLoop(items) {
  return items.sort().map(transform);
}`,
    },
    en: {
      title: 'Long task jank (> 50 ms)',
      summary: 'An 80 ms synchronous task swallows multiple 16 ms frames and creates visible jank.',
      mechanics: [
        'heavyLoop() holds the Call Stack for 80 ms.',
        'rAF cannot run until the stack clears.',
        'Frames drop and input latency spikes.',
      ],
      gotcha: 'Performance APIs flag tasks over 50 ms as Long Tasks.',
      takeaway: 'Split CPU-heavy work under 16 ms slices or offload to a Web Worker.',
      code: `// Blocks main thread for ~80 ms
function heavyLoop(items) {
  return items.sort().map(transform);
}`,
    },
  },
  'yield-chunking': {
    ru: {
      title: 'Разбиение задачи (yield)',
      summary: 'Большая работа на 48 ms делится на 4 чанка по 12 ms: между ними браузер успевает отрисовать кадр.',
      mechanics: [
        'processRows [1/4] выполняется за 12 ms и уступает макро-очереди.',
        'Браузер проводит Paint и обрабатывает события ввода.',
        'Чанки 2..4 дорабатывают в следующих тиках без потери кадров.',
      ],
      gotcha: 'Слишком мелкие чанки добавляют накладные расходы планировщика.',
      takeaway: 'Подбирайте размер чанка так, чтобы он занимал около 8–12 ms.',
      code: `async function processRows(rows) {
  for (let i = 0; i < rows.length; i += 50) {
    workSlice(rows.slice(i, i + 50));
    await new Promise((r) => setTimeout(r, 0));
  }
}`,
    },
    en: {
      title: 'Task chunking with yield',
      summary: 'Splitting 48 ms of work into four 12 ms slices lets the browser paint between chunks.',
      mechanics: [
        'Slice 1/4 finishes in 12 ms and yields to macroQueue.',
        'The browser paints and handles input between slices.',
        'Slices 2..4 finish smoothly without dropping frames.',
      ],
      gotcha: 'Over-chunking adds scheduler overhead and slows total throughput.',
      takeaway: 'Target 8-12 ms per slice to keep 60 FPS responsive.',
      code: `async function processRows(rows) {
  for (let i = 0; i < rows.length; i += 50) {
    workSlice(rows.slice(i, i + 50));
    await new Promise((r) => setTimeout(r, 0));
  }
}`,
    },
  },
  'set-interval-drift': {
    ru: {
      title: 'Дрейф setInterval',
      summary: 'Если тело setInterval работает дольше периода, тики накапливаются в очереди и запускаются подряд без паузы.',
      mechanics: [
        'Интервал ставится каждые 10 ms, но каждый poll() длится 14 ms.',
        'Второй тик ждёт окончания первого и стартует с задержкой.',
        'Пауза между вызовами исчезает полностью.',
      ],
      gotcha: 'На медленных устройствах сетевой опрос через setInterval превращается в непрерывный шторм.',
      takeaway: 'Для фонового поллинга предпочитайте рекурсивный setTimeout.',
      code: `// Опасно, если poll() работает дольше 10 ms
setInterval(() => {
  heavyPoll();
}, 10);`,
    },
    en: {
      title: 'setInterval drift',
      summary: 'When a callback runs longer than the interval period, ticks queue up back-to-back with zero pause.',
      mechanics: [
        'The timer schedules ticks every 10 ms while poll() takes 14 ms.',
        'Tick 2 waits for tick 1 and starts late.',
        'Idle breathing room between executions vanishes.',
      ],
      gotcha: 'Slow devices turn setInterval polling into a back-to-back request storm.',
      takeaway: 'Use recursive setTimeout when executions must never overlap.',
      code: `// Risky if heavyPoll() takes longer than 10 ms
setInterval(() => {
  heavyPoll();
}, 10);`,
    },
  },
  'recursive-timeout-vs-interval': {
    ru: {
      title: 'Рекурсивный setTimeout',
      summary: 'Следующий таймер планируется только в конце текущего коллбэка, гарантируя паузу delayMs между запусками.',
      mechanics: [
        'tick() #1 выполняется 14 ms и лишь затем планирует #2 через 10 ms.',
        'Тики никогда не накладываются друг на друга.',
        'Длительность паузы остаётся предсказуемой при любой нагрузке.',
      ],
      gotcha: 'Не забудьте сохранять timerId для clearTimeout при размонтировании компонента.',
      takeaway: 'Используйте рекурсивный setTimeout для опросов и повторяющихся асинхронных операций.',
      code: `function tick() {
  doWork();
  timerId = setTimeout(tick, 10);
}
timerId = setTimeout(tick, 10);`,
    },
    en: {
      title: 'Recursive setTimeout',
      summary: 'Scheduling the next timeout at the end of the callback guarantees at least delayMs rest between runs.',
      mechanics: [
        'tick() #1 takes 14 ms, then schedules #2 for 10 ms later.',
        'Executions never overlap or bunch up.',
        'Spacing between runs stays predictable under load.',
      ],
      gotcha: 'Always keep the latest timerId so cleanup can call clearTimeout.',
      takeaway: 'Prefer recursive setTimeout over setInterval for polling.',
      code: `function tick() {
  doWork();
  timerId = setTimeout(tick, 10);
}
timerId = setTimeout(tick, 10);`,
    },
  },
  'background-tab-throttling': {
    ru: {
      title: 'Троттлинг таймеров в фоновой вкладке',
      summary: 'В неактивных вкладках браузеры ограничивают setTimeout и setInterval минимальной задержкой 1000 ms.',
      mechanics: [
        'Вкладка переходит в фоновый режим (backgroundTab = true).',
        'setTimeout(fn, 100) автоматически растягивается до 1000 ms.',
        'После возврата на вкладку нормальный темп восстанавливается.',
      ],
      gotcha: 'Отсчёт обратного таймера через tick++ ломается в фоне и отстаёт от реальных часов.',
      takeaway: 'Считайте прошедшее время через Date.now() или performance.now(), а не числом тиков.',
      code: `const target = Date.now() + 5_000;
const timer = setInterval(() => {
  const left = Math.max(0, target - Date.now());
  if (left === 0) clearInterval(timer);
}, 100);`,
    },
    en: {
      title: 'Background tab throttling',
      summary: 'Inactive tabs clamp setTimeout and setInterval callbacks to at least 1000 ms.',
      mechanics: [
        'The tab switches to background mode (backgroundTab = true).',
        'setTimeout(fn, 100) expands to 1000 ms automatically.',
        'Focusing the tab restores normal timer cadence.',
      ],
      gotcha: 'Countdown timers driven by tick counters drift badly when tabbed away.',
      takeaway: 'Compute remaining time from Date.now() or performance.now() instead of tick counts.',
      code: `const target = Date.now() + 5_000;
const timer = setInterval(() => {
  const left = Math.max(0, target - Date.now());
  if (left === 0) clearInterval(timer);
}, 100);`,
    },
  },
  'async-await-under-hood': {
    ru: {
      title: 'async / await под капотом',
      summary: 'Ключевое слово await разрезает функцию: код до него идёт синхронно, а продолжение ставится в microQueue.',
      mechanics: [
        'loadUser() (sync) отрабатывает на стеке до первого await.',
        'nextLine() выполняется синхронно, пока await ждёт.',
        'loadUser() (after await) запускается позже как микрозадача.',
      ],
      gotcha: 'Исключения до await и после await перехватываются одинаково только внутри try/catch.',
      takeaway: 'Помните, что вызов async-функции стартует её тело синхронно до первого await.',
      code: `async function loadUser() {
  console.log("before await"); // sync
  await Promise.resolve();
  console.log("after await");  // microtask
}
loadUser();
console.log("nextLine");       // sync`,
    },
    en: {
      title: 'async / await under the hood',
      summary: 'await splits a function: statements before await run synchronously, and the rest runs as a microtask.',
      mechanics: [
        'loadUser() (sync) executes on the stack until await.',
        'nextLine() runs synchronously while the await yields.',
        'loadUser() (after await) resumes later from microQueue.',
      ],
      gotcha: 'An async function runs synchronously up to its first await expression.',
      takeaway: 'Read every await as a Promise.then boundary scheduling a microtask.',
      code: `async function loadUser() {
  console.log("before await"); // sync
  await Promise.resolve();
  console.log("after await");  // microtask
}
loadUser();
console.log("nextLine");       // sync`,
    },
  },
  'request-idle-callback': {
    ru: {
      title: 'requestIdleCallback',
      summary: 'Фоновая задача выполняется только в конце кадра, когда стек и все высокоприоритетные очереди пусты.',
      mechanics: [
        'Promise.then и setTimeout(0) отрабатывают раньше sendAnalytics().',
        'idleQueue ждёт полной тишины на главном потоке.',
        'Подходит для аналитики, предзагрузки и некритичного логирования.',
      ],
      gotcha: 'Safari долго не поддерживал API; всегда предусматривайте fallback через setTimeout.',
      takeaway: 'Не кладите критичные обновления UI внутрь requestIdleCallback.',
      code: `requestIdleCallback((deadline) => {
  if (deadline.timeRemaining() > 5) {
    sendAnalytics();
  }
});`,
    },
    en: {
      title: 'requestIdleCallback',
      summary: 'Background callbacks run only once the stack and higher-priority queues are completely idle.',
      mechanics: [
        'Promise.then and setTimeout(0) finish before sendAnalytics().',
        'idleQueue waits until the main thread has spare frame budget.',
        'Fits analytics, prefetching, and low-priority telemetry.',
      ],
      gotcha: 'Do not place critical UI updates inside requestIdleCallback; starvation is possible.',
      takeaway: 'Check deadline.timeRemaining() and keep a setTimeout fallback where needed.',
      code: `requestIdleCallback((deadline) => {
  if (deadline.timeRemaining() > 5) {
    sendAnalytics();
  }
});`,
    },
  },
  'message-channel-fast-macro': {
    ru: {
      title: 'MessageChannel как быстрая макрозадача',
      summary: 'Вложенные setTimeout после 5-го уровня принудительно замедляются до 4 ms; MessageChannel обходит этот лимит.',
      mechanics: [
        'nestedTimeout срабатывает без клампа на уровнях 1..4.',
        'С глубины >= 5 браузер повышает задержку до 4 ms.',
        'port.postMessage ставит макрозадачи подряд без 4ms-задержки (приём планировщика React).',
      ],
      gotcha: 'Частый postMessage в бесконечном цикле сильно нагружает CPU и батарею.',
      takeaway: 'Используйте MessageChannel только в планировщиках задач и полифиллах.',
      code: `const ch = new MessageChannel();
ch.port1.onmessage = () => runWorkSlice();
ch.port2.postMessage(null);`,
    },
    en: {
      title: 'MessageChannel fast macrotask',
      summary: 'Nested setTimeout calls beyond depth 5 clamp to 4 ms; MessageChannel queues macrotasks without that clamp.',
      mechanics: [
        'nestedTimeout runs fast across nesting depths 1..4.',
        'At depth >= 5 the browser enforces a 4 ms minimum delay.',
        'port.postMessage stays unclamped (used by React Scheduler).',
      ],
      gotcha: 'Tight loops over MessageChannel drain CPU and battery quickly.',
      takeaway: 'Reserve MessageChannel for custom schedulers rather than app logic.',
      code: `const ch = new MessageChannel();
ch.port1.onmessage = () => runWorkSlice();
ch.port2.postMessage(null);`,
    },
  },
  'sync-blocks-zero-timeout': {
    ru: {
      title: 'Синхронный блок против setTimeout(0)',
      summary: 'Задержка 0 ms не запускает таймер до полного освобождения call stack.',
      mechanics: [
        'setTimeout(0) сразу передаётся в Web API и ждёт в macroQueue.',
        'Пока работают parseJSON() и buildIndex(), стек занят и Event Loop не забирает таймер.',
        'Функция timeout(0) выполнится только после 22 ms синхронной работы.',
      ],
      gotcha: 'Ожидание точной миллисекундной задержки в setTimeout всегда ошибочно.',
      takeaway: 'Используйте setTimeout только как минимальную отсрочку, не как точный будильник.',
      code: `setTimeout(() => console.log("timer"), 0);
parseJSON(); // 12 ms
buildIndex(); // 10 ms -> timer сработает только после 22 ms`,
    },
    en: {
      title: 'Sync work blocks setTimeout(0)',
      summary: 'A 0 ms timeout waits until the active call stack completely finishes.',
      mechanics: [
        'setTimeout(0) queues in macroQueue after registering with Web APIs.',
        'While parseJSON() and buildIndex() execute, the Event Loop cannot dequeue timers.',
        'timeout(0) only runs once all 22 ms of synchronous work ends.',
      ],
      gotcha: 'Never assume setTimeout(fn, 0) executes immediately.',
      takeaway: 'Treat timer delays strictly as minimum bounds, never exact timestamps.',
      code: `setTimeout(() => console.log("timer"), 0);
parseJSON(); // 12 ms
buildIndex(); // 10 ms -> timer waits past 22 ms`,
    },
  },
  'promise-chain-interleaving': {
    ru: {
      title: 'Чередование двух цепочек Promise',
      summary: 'Параллельные цепочки .then() кладут следующие звенья в конец общей FIFO-очереди микрозадач.',
      mechanics: [
        'Сначала выполняются первые обработчики Chain A и Chain B.',
        'Только после этого запускаются вторые звенья обеих цепочек.',
        'Очередь микрозадач работает строго по принципу FIFO (First-In, First-Out).',
      ],
      gotcha: 'Нельзя полагаться, что вся первая цепочка закончится раньше старта второй.',
      takeaway: 'Для жёсткой последовательности соединяйте промисы в одну цепочку или await.',
      code: `Promise.resolve().then(() => log("A1")).then(() => log("A2"));
Promise.resolve().then(() => log("B1")).then(() => log("B2"));
// Вывод: A1, B1, A2, B2`,
    },
    en: {
      title: 'Interleaved Promise chains',
      summary: 'Two independent .then() chains alternate links in FIFO microtask waves.',
      mechanics: [
        'First wave executes the initial handlers of Chain A and Chain B.',
        'Each resolved handler pushes its follow-up link to the tail of microQueue.',
        'Output alternates strictly FIFO rather than finishing A before B.',
      ],
      gotcha: 'Assuming Chain A fully finishes before Chain B starts causes subtle races.',
      takeaway: 'Chain sequentially or use async/await when strict ordering matters.',
      code: `Promise.resolve().then(() => log("A1")).then(() => log("A2"));
Promise.resolve().then(() => log("B1")).then(() => log("B2"));
// Output: A1, B1, A2, B2`,
    },
  },
  'microtask-from-macrotask': {
    ru: {
      title: 'Микрозадача внутри макрозадачи',
      summary: 'После каждой выполненной макрозадачи браузер заново опустошает очередь микрозадач.',
      mechanics: [
        'Сначала из macroQueue выбирается timer #1.',
        'Созданный внутри Promise.then попадает в microQueue.',
        'Event Loop выполняет эту микрозадачу до перехода к timer #2.',
      ],
      gotcha: 'Цепочка микрозадач внутри клика или таймера задерживает все следующие события.',
      takeaway: 'Помните: микрозадачи дренируются между каждыми двумя макрозадачами.',
      code: `setTimeout(() => {
  log("timer 1");
  Promise.resolve().then(() => log("micro inside 1"));
}, 0);
setTimeout(() => log("timer 2"), 0);`,
    },
    en: {
      title: 'Microtask scheduled in macrotask',
      summary: 'After every single macrotask, the browser fully drains the microtask queue.',
      mechanics: [
        'timer #1 dequeues from macroQueue and executes.',
        'Its Promise.then callback enters microQueue.',
        'The microtask finishes before timer #2 begins.',
      ],
      gotcha: 'Heavy microtask chains inside handlers delay subsequent timers and paints.',
      takeaway: 'Microtask draining happens after every macrotask turn, not just once.',
      code: `setTimeout(() => {
  log("timer 1");
  Promise.resolve().then(() => log("micro inside 1"));
}, 0);
setTimeout(() => log("timer 2"), 0);`,
    },
  },
  'raf-double-frame': {
    ru: {
      title: 'Два кадра requestAnimationFrame',
      summary: 'Синхронная работа между кадрами может сдвинуть второй rAF на следующий цикл vsync.',
      mechanics: [
        'rAF #1 запускается перед отрисовкой первого кадра.',
        'measureLayout() занимает часть бюджета 16 ms.',
        'rAF #2 попадает в следующий доступный кадр экрана.',
      ],
      gotcha: 'Чтение layout внутри rAF после записи стилей съедает весь бюджет 16.6 ms.',
      takeaway: 'Держите коллбэк rAF короче 8–10 ms для стабильных 60 FPS.',
      code: `requestAnimationFrame(() => {
  animateFrame1();
  requestAnimationFrame(() => animateFrame2());
});`,
    },
    en: {
      title: 'Consecutive rAF frames',
      summary: 'Work inside or after a rAF callback consumes the 16 ms frame budget.',
      mechanics: [
        'rAF frame #1 executes just before the first paint commit.',
        'measureLayout() uses part of the remaining budget.',
        'rAF frame #2 synchronizes with the next vsync slot.',
      ],
      gotcha: 'Mixing style writes and layout reads inside rAF drops frames quickly.',
      takeaway: 'Keep each rAF frame callback under 8-10 ms for steady 60 FPS.',
      code: `requestAnimationFrame(() => {
  animateFrame1();
  requestAnimationFrame(() => animateFrame2());
});`,
    },
  },
  'timer-drift-under-long-task': {
    ru: {
      title: 'Дрейф таймера под Long Task',
      summary: 'JavaScript однопоточен: setTimeout(5) не может прервать долгий синхронный цикл.',
      mechanics: [
        'heartbeat(5ms) готов к выполнению уже на 5 ms.',
        'Синхронная задача compressData() занимает главный поток на 60 ms.',
        'Таймер запускается только после окончания long_task с опозданием 55+ ms.',
      ],
      gotcha: 'Отсчёт времени по числу тиков setInterval/setTimeout всегда расходится с реальными часами.',
      takeaway: 'Для прогресс-баров и таймеров сравнивайте Date.now() или performance.now().',
      code: `const expected = performance.now() + 5;
setTimeout(() => console.log("drift", performance.now() - expected), 5);
compressData(); // 60 ms synchronous block`,
    },
    en: {
      title: 'Timer drift under Long Task',
      summary: 'JS runs on one main thread: setTimeout(5) cannot interrupt synchronous work.',
      mechanics: [
        'heartbeat(5ms) becomes ready at t = 5 ms.',
        'compressData() holds the main thread for 60 ms.',
        'The timer fires only after the long task completes, drifting by 55+ ms.',
      ],
      gotcha: 'Counting ticks instead of measuring elapsed time drifts badly under load.',
      takeaway: 'Always compute remaining time from performance.now() or Date.now().',
      code: `const expected = performance.now() + 5;
setTimeout(() => console.log("drift", performance.now() - expected), 5);
compressData(); // 60 ms synchronous block`,
    },
  },
  'chunked-with-raf-animation': {
    ru: {
      title: 'Чанкинг задачи + плавный rAF',
      summary: 'Разделение тяжёлой задачи на 5 коротких чанков оставляет окно для отрисовки анимации.',
      mechanics: [
        'Каждый чанк indexDocs занимает ~10 ms и отдаёт управление Event Loop.',
        'Между чанками браузер успевает выполнить spinner rAF и отрисовать кадр.',
        'Пользователь видит плавный прогресс вместо зависшей вкладки.',
      ],
      gotcha: 'Слишком мелкие чанки добавляют накладные расходы планировщика.',
      takeaway: 'Цельтесь в размер чанка 8–16 ms (или ~50 ms максимум для фоновой работы).',
      code: `for (const chunk of chunks) {
  processChunk(chunk);
  await scheduler.yield();
}`,
    },
    en: {
      title: 'Chunked task with smooth rAF',
      summary: 'Splitting CPU work into 5 slices lets rAF animations keep painting.',
      mechanics: [
        'Each indexDocs slice runs ~10 ms and yields back to the Event Loop.',
        'Between slices, spinner rAF executes and paints a fresh frame.',
        'UI remains responsive instead of freezing until completion.',
      ],
      gotcha: 'Overly tiny chunks add scheduling overhead without UX gain.',
      takeaway: 'Target 8-16 ms work slices when animating during heavy processing.',
      code: `for (const chunk of chunks) {
  processChunk(chunk);
  await scheduler.yield();
}`,
    },
  },
  'nested-timeout-4ms-clamp': {
    ru: {
      title: 'Кламп 4 ms у вложенных setTimeout',
      summary: 'По спецификации HTML вложенные setTimeout с глубиной >= 5 получают задержку минимум 4 ms.',
      mechanics: [
        'Первые 4 уровня вложенности срабатывают почти без задержки.',
        'С 5-го по 8-й уровень браузер принудительно добавляет 4 ms клампа.',
        'При 8 шагах теряется минимум 16 ms на одном ограничении спецификации.',
      ],
      gotcha: 'Рекурсивный setTimeout(fn, 0) заметно медленнее, чем ожидает разработчик.',
      takeaway: 'Для планирования без 4 ms клампа используйте MessageChannel или chunking.',
      code: `function loop(depth = 1) {
  if (depth > 8) return;
  setTimeout(() => loop(depth + 1), 0); // >= 4ms from depth 5
}`,
    },
    en: {
      title: '4 ms clamp on nested setTimeout',
      summary: 'HTML spec enforces a minimum 4 ms delay once setTimeout nesting reaches depth 5.',
      mechanics: [
        'Depths 1..4 run with near-zero delay.',
        'From depth 5 onward browsers clamp delay to at least 4 ms.',
        '8 nested calls accumulate 16+ ms of spec-mandated delay.',
      ],
      gotcha: 'Recursive setTimeout(fn, 0) throttles faster than many engineers expect.',
      takeaway: 'Use MessageChannel when writing low-latency task schedulers.',
      code: `function loop(depth = 1) {
  if (depth > 8) return;
  setTimeout(() => loop(depth + 1), 0); // >= 4ms from depth 5
}`,
    },
  },
  'async-await-with-timer': {
    ru: {
      title: 'Порядок: async/await, Promise и setTimeout',
      summary: 'Тело до await выполняется синхронно, продолжение после await идёт в микрозадачи до таймера.',
      mechanics: [
        'Начало fetchProfile() и afterCall() отрабатывают в синхронном стеке.',
        'Продолжение после await и Promise.then дренируются в очереди микрозадач.',
        'setTimeout(0) запускается самым последним как макрозадача.',
      ],
      gotcha: 'async-функция всегда синхронна до самого первого await.',
      takeaway: 'Мысленно переписывайте await в .then(), чтобы точно предсказывать порядок.',
      code: `setTimeout(() => log("timeout"), 0);
async function fetchProfile() {
  log("async start");
  await Promise.resolve();
  log("after await");
}
fetchProfile();
Promise.resolve().then(() => log("promise"));
log("sync end");`,
    },
    en: {
      title: 'Order: async/await, Promise, timer',
      summary: 'Code before await runs sync; continuations drain in microtasks before timers.',
      mechanics: [
        'fetchProfile() start and afterCall() execute synchronously on the stack.',
        'The await continuation and Promise.then drain in microQueue.',
        'setTimeout(0) runs last in the next macrotask turn.',
      ],
      gotcha: 'An async function runs synchronously up to its first await expression.',
      takeaway: 'Mentally desugar await into .then() to predict execution order reliably.',
      code: `setTimeout(() => log("timeout"), 0);
async function fetchProfile() {
  log("async start");
  await Promise.resolve();
  log("after await");
}
fetchProfile();
Promise.resolve().then(() => log("promise"));
log("sync end");`,
    },
  },
  'interval-hidden-tab': {
    ru: {
      title: 'setInterval в фоновой вкладке',
      summary: 'Когда вкладка скрыта, браузер троттлит интервалы до >= 1000 ms для экономии батареи.',
      mechanics: [
        'После visibilitychange вкладка уходит в фоновый режим (backgroundTab = true).',
        'pollMetrics() с заданным шагом 100 ms растягивается минимум до 1000 ms.',
        'Анимации и точный polling в фоне начинают пропускать тики.',
      ],
      gotcha: 'Игровые циклы и счётчики секунд на setInterval сильно отстают в фоне.',
      takeaway: 'Ставьте polling на паузу при document.hidden и считайте дельту по Date.now().',
      code: `document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearInterval(id);
  else startPolling();
});`,
    },
    en: {
      title: 'setInterval in a hidden tab',
      summary: 'Hidden browser tabs throttle repeating intervals to at least 1000 ms.',
      mechanics: [
        'After visibilitychange the page runs with backgroundTab = true.',
        'pollMetrics() requested at 100 ms gets clamped to >= 1000 ms.',
        'Background animations and precise polling fall behind real time.',
      ],
      gotcha: 'Countdown timers driven by tick counts drift massively when backgrounded.',
      takeaway: 'Pause polling on document.hidden and compute elapsed deltas via Date.now().',
      code: `document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearInterval(id);
  else startPolling();
});`,
    },
  },
};

export function getEventLoopTheory(locale: Locale, input: EventLoopInput): TheoryEntry {
  if (input.presetId && PRESET_THEORY[input.presetId]) {
    return PRESET_THEORY[input.presetId][locale];
  }
  const code = `// frameBudgetMs = ${input.frameBudgetMs}, backgroundTab = ${Boolean(input.backgroundTab)}
${input.tasks.map((t) => `// ${t.atMs}ms ${t.kind}: ${t.label} (${t.durationMs}ms)`).join('\n')}`;
  if (locale === 'ru') {
    return {
      title: 'Пользовательский сценарий Event Loop',
      summary: `Задач: ${input.tasks.length}, бюджет кадра: ${input.frameBudgetMs} ms.`,
      mechanics: [
        'Синхронный код выполняется в стеке до конца.',
        'Микрозадачи опустошаются полностью до Render и следующей макрозадачи.',
        'При backgroundTab = true таймеры растягиваются минимум до 1000 ms.',
      ],
      gotcha: 'Длинные задачи свыше 50 ms заметно ломают плавность анимаций.',
      takeaway: 'Добавьте rAF или long_task во вкладке «События» для проверки просадки кадров.',
      code,
    };
  }
  return {
    title: 'Custom Event Loop scenario',
    summary: `${input.tasks.length} task(s), frame budget ${input.frameBudgetMs} ms.`,
    mechanics: [
      'Synchronous script runs to completion on the stack.',
      'Microtasks drain completely before Render and the next macrotask.',
      'With backgroundTab enabled, timers clamp to at least 1000 ms.',
    ],
    gotcha: 'Synchronous tasks over 50 ms cause visible frame drops.',
    takeaway: 'Add rAF or long_task entries in Events to inspect frame drops.',
    code,
  };
}
