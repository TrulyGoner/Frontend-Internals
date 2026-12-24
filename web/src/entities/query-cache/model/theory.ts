import type { Locale, TheoryEntry } from '@shared/lib';
import type { QueryCacheInput } from './types';
import { THEORY_ADVANCED } from './theoryAdvanced';
import { THEORY_BASICS, type LocalizedTheory } from './theoryBasics';

const PRESET_THEORY: Record<string, LocalizedTheory> = {
  ...THEORY_BASICS,
  ...THEORY_ADVANCED,
};

export function getScenarioTheory(locale: Locale, input: QueryCacheInput): TheoryEntry {
  if (input.presetId && PRESET_THEORY[input.presetId]) {
    return PRESET_THEORY[input.presetId][locale];
  }

  const staleLiteral = input.infiniteStale ? 'Infinity' : String(input.staleTimeMs);
  const failStart = input.failFromAttempt ?? 1;

  const code = `useQuery({
  queryKey: ${input.queryKey},
  queryFn: fetchData,
  staleTime: ${staleLiteral},
  gcTime: ${input.gcTimeMs},
  retry: ${input.retryCount},
  refetchOnMount: ${input.refetchOnMount},
  refetchOnWindowFocus: ${input.refetchOnWindowFocus},
});`;

  if (locale === 'ru') {
    return {
      title: 'Пользовательский сценарий',
      summary: `Ключ ${input.queryKey}, событий: ${input.events.length}, задержка сети: ${input.latencyMs} ms.`,
      mechanics: [
        input.infiniteStale
          ? 'staleTime = Infinity отключает авто-переход в stale до явной инвалидации.'
          : `staleTime = ${input.staleTimeMs} ms определяет окно свежести после ответа.`,
        `gcTime = ${input.gcTimeMs} ms задаёт время хранения записи при 0 подписчиков.`,
        `retryCount = ${input.retryCount}, провалов: ${input.failFirstNAttempts} (с попытки ${failStart}).`,
      ],
      gotcha:
        !input.infiniteStale && input.gcTimeMs < input.staleTimeMs
          ? 'gcTime меньше staleTime: неактивная запись удалится раньше истечения свежести.'
          : !input.infiniteStale && input.staleTimeMs === 0
            ? 'staleTime = 0 вызывает рефетч при каждом mount, invalidate и фокусе окна.'
            : 'Измените события во вкладке «События», чтобы проверить поведение на границах таймеров.',
      takeaway: 'Переключитесь на вкладку «Визуализация» и запустите плеер с t = 0 ms.',
      code,
    };
  }

  return {
    title: 'Custom scenario',
    summary: `Key ${input.queryKey}, ${input.events.length} event(s), network latency ${input.latencyMs} ms.`,
    mechanics: [
      input.infiniteStale
        ? 'staleTime = Infinity disables automatic stale transitions until invalidateQueries runs.'
        : `staleTime = ${input.staleTimeMs} ms sets the freshness window after resolve.`,
      `gcTime = ${input.gcTimeMs} ms controls how long inactive entries stay cached.`,
      `retryCount = ${input.retryCount}, failures: ${input.failFirstNAttempts} (from attempt ${failStart}).`,
    ],
    gotcha:
      !input.infiniteStale && input.gcTimeMs < input.staleTimeMs
        ? 'gcTime is shorter than staleTime: inactive entries evaporate before becoming stale.'
        : !input.infiniteStale && input.staleTimeMs === 0
          ? 'staleTime = 0 triggers refetches on every mount, invalidation, and focus event.'
          : 'Adjust events in the Events tab to inspect edge timing boundaries.',
    takeaway: 'Switch to Visualizer and press Play from t = 0 ms to trace every transition.',
    code,
  };
}

