import type { ReactNode } from 'react';
import {
  executeInSandboxIframe,
  tShell,
  validateSimpleCodeInput,
  type CodeSnippet,
  type ExecutionTrace,
  type I18nTextRef,
  type LessonLevel,
  type Locale,
  type PipelineScenarioInput,
  type PipelineState,
  type SandboxModule,
  type ScenarioPreset,
  type SimpleCodeInput,
  type TheoryEntry,
  type ValidationResult,
} from '@shared/lib';
import type { PlaybackAction, PlaybackState } from '@features/playback';
import { PIPELINE_SNIPPETS, QUERY_CACHE_SNIPPETS, REACT_RENDER_SNIPPETS } from './codeSnippets';

export type ModuleId =
  | 'query-cache'
  | 'event-loop'
  | 'react-rendering'
  | 'http-cache'
  | 'critical-rendering-path'
  | 'async-races'
  | 'memory-storage-workers';

export interface ModuleMeta {
  id: ModuleId;
  titles: Record<Locale, string>;
  levelLabels: Record<LessonLevel, Record<Locale, string>>;
}

export const MODULE_LIST: readonly ModuleMeta[] = [
  {
    id: 'query-cache',
    titles: { ru: 'Кэш запросов', en: 'Query Cache' },
    levelLabels: {
      1: { ru: 'База', en: 'Basics' },
      2: { ru: 'Практика и инвалидация', en: 'Practice & Invalidation' },
      3: { ru: 'Память и GC', en: 'Memory & GC' },
      4: { ru: 'Ошибки и ретраи', en: 'Errors & Retries' },
      5: { ru: 'Мутации и пагинация', en: 'Mutations & Pagination' },
    },
  },
  {
    id: 'event-loop',
    titles: { ru: 'Event Loop', en: 'Event Loop' },
    levelLabels: {
      1: { ru: 'Стек и микрозадачи', en: 'Stack & Microtasks' },
      2: { ru: 'Цепочки и async/await', en: 'Chains & async/await' },
      3: { ru: 'Кадры и rAF', en: 'Frames & rAF' },
      4: { ru: 'Лаги и голодание', en: 'Jank & Starvation' },
      5: { ru: 'Таймеры и планировщик', en: 'Timers & Scheduling' },
    },
  },
  {
    id: 'react-rendering',
    titles: { ru: 'React Rendering', en: 'React Rendering' },
    levelLabels: {
      1: { ru: 'Основы рендера', en: 'Render Basics' },
      2: { ru: 'Реконсиляция и ключи', en: 'Reconciliation & Keys' },
      3: { ru: 'Эффекты и замыкания', en: 'Effects & Closures' },
      4: { ru: 'Мемоизация и Context', en: 'Memo & Context' },
      5: { ru: 'Concurrent и устойчивость', en: 'Concurrent & Resilience' },
    },
  },
  {
    id: 'http-cache',
    titles: { ru: 'HTTP и кэш', en: 'HTTP & Caching' },
    levelLabels: {
      1: { ru: 'Свежесть и TTL', en: 'Freshness & TTL' },
      2: { ru: 'Валидация и fallback', en: 'Validation & Fallback' },
      3: { ru: 'Заголовки и изоляция', en: 'Headers & Isolation' },
      4: { ru: 'Протоколы и транспорт', en: 'Protocols & Transport' },
      5: { ru: 'Ускорение загрузки', en: 'Loading & Delivery' },
    },
  },
  {
    id: 'critical-rendering-path',
    titles: { ru: 'Рендеринг (CRP)', en: 'Rendering (CRP)' },
    levelLabels: {
      1: { ru: 'Парсинг HTML и JS', en: 'Parsing & Scripts' },
      2: { ru: 'CSSOM и Render Tree', en: 'CSSOM & Render Tree' },
      3: { ru: 'Layout и Paint', en: 'Layout & Paint' },
      4: { ru: 'GPU и композитинг', en: 'GPU & Compositing' },
      5: { ru: 'Шрифты и Web Vitals', en: 'Fonts & Web Vitals' },
    },
  },
  {
    id: 'async-races',
    titles: { ru: 'Гонки данных', en: 'Async & Races' },
    levelLabels: {
      1: { ru: 'Гонки и отмена', en: 'Races & Cancellation' },
      2: { ru: 'Контроль частоты', en: 'Rate Control' },
      3: { ru: 'Мутации и защита', en: 'Mutations & Guards' },
      4: { ru: 'Комбинаторы и пулы', en: 'Combinators & Pools' },
      5: { ru: 'Потоки и устойчивость', en: 'Streams & Resilience' },
    },
  },
  {
    id: 'memory-storage-workers',
    titles: { ru: 'Память и Workers', en: 'Memory & Workers' },
    levelLabels: {
      1: { ru: 'Сборка мусора и ссылки', en: 'GC & References' },
      2: { ru: 'Утечки памяти', en: 'Memory Leaks' },
      3: { ru: 'Воркеры и потоки', en: 'Workers & Threads' },
      4: { ru: 'Браузерные хранилища', en: 'Browser Storage' },
      5: { ru: 'Вкладки и Service Worker', en: 'Tabs & Service Worker' },
    },
  },
];

const MODULE_BY_ID = new Map<ModuleId, ModuleMeta>(MODULE_LIST.map((m) => [m.id, m]));

export function getModuleLevelLabel(id: ModuleId, level: LessonLevel, locale: Locale): string {
  return MODULE_BY_ID.get(id)?.levelLabels[level]?.[locale] ?? tShell(locale, `level_${level}`);
}

const MODULE_IDS = new Set<string>(MODULE_LIST.map((m) => m.id));

export function isModuleId(value: string): value is ModuleId {
  return MODULE_IDS.has(value);
}

export interface MetricItem {
  key: string;
  label: string;
  value: string | number;
  variant: 'top' | 'bottom';
}

export interface StageRenderContext {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer' | 'preview';
  summaryText: string | null;
  activeInput: unknown;
  theoryEntry: TheoryEntry;
  trace: ExecutionTrace<unknown>;
  ghostTrace?: ExecutionTrace<unknown>;
  playback: PlaybackState;
  playheadMs: number;
  effectActive: boolean;
  isTravelling: boolean;
  isDwelling: boolean;
  isFastForward: boolean;
  pauseProgress: number;
  onTabChange: (tab: 'theory' | 'visualizer' | 'preview') => void;
  onDispatch: (action: PlaybackAction) => void;
  onScrubMs: (ms: number) => void;
  onResetPreset: () => void;
  onOpenSections: () => void;
  onOpenInspector: () => void;
}

export interface InspectorRenderContext {
  locale: Locale;
  draft: unknown;
  errorKey: string | null;
  onApply: (next: unknown, resetCursor?: boolean) => void;
}

export type CodeExecutionResult =
  | {
      ok: true;
      trace: ExecutionTrace<unknown>;
      ghostTrace?: ExecutionTrace<unknown>;
      resolvedInput?: unknown;
      truncated: boolean;
    }
  | {
      ok: false;
      error: string;
      trace?: ExecutionTrace<unknown>;
      truncated: boolean;
    };

export interface LoadedCodeMode {
  snippets: ReadonlyArray<CodeSnippet>;
  defaultInput: unknown;
  validateInput: (raw: unknown) => ValidationResult<unknown>;
  getCodeText: (input: unknown) => string;
  withCodeText: (input: unknown, code: string) => unknown;
  execute: (input: unknown) => Promise<CodeExecutionResult>;
}

export interface LoadedModule {
  id: ModuleId;
  presets: ScenarioPreset<unknown>[];
  validateInput: (raw: unknown) => ValidationResult<unknown>;
  run: (input: unknown) => ExecutionTrace<unknown>;
  buildGhostTrace?: (input: unknown) => ExecutionTrace<unknown>;
  translate: (locale: Locale, ref: I18nTextRef) => string;
  getTheory: (locale: Locale, input: unknown) => TheoryEntry;
  getPresetId: (input: unknown) => string | undefined;
  getMetrics: (locale: Locale, state: unknown) => MetricItem[];
  renderStage: (ctx: StageRenderContext) => ReactNode;
  renderForm: (ctx: InspectorRenderContext) => ReactNode;
  codeMode: LoadedCodeMode;
}

function readPresetId(input: unknown): string | undefined {
  if (typeof input === 'object' && input !== null && 'presetId' in input) {
    const val = (input as { presetId?: unknown }).presetId;
    return typeof val === 'string' ? val : undefined;
  }
  return undefined;
}

function readSimpleCode(input: unknown): string {
  return typeof input === 'object' && input !== null && 'code' in input
    ? String((input as { code?: unknown }).code ?? '')
    : '';
}

function withSimpleCode(input: unknown, code: string): unknown {
  return typeof input === 'object' && input !== null
    ? { ...(input as Record<string, unknown>), code }
    : { code };
}

function makeSimpleCodeMode(
  dsl: 'query-cache' | 'react-rendering' | 'pipeline',
  snippets: ReadonlyArray<CodeSnippet>,
  onPayload: (payload: unknown, truncated: boolean) => CodeExecutionResult,
): LoadedCodeMode {
  const defaultInput: SimpleCodeInput = { code: snippets[0].code };
  return {
    snippets,
    defaultInput,
    validateInput: (raw) => validateSimpleCodeInput(raw) as ValidationResult<unknown>,
    getCodeText: readSimpleCode,
    withCodeText: withSimpleCode,
    execute: async (raw) => {
      const checked = validateSimpleCodeInput(raw);
      if (!checked.ok) return { ok: false, error: checked.errorKey, truncated: false };
      const res = await executeInSandboxIframe(dsl, checked.value.code);
      if (!res.ok) return { ok: false, error: res.error, truncated: res.truncated };
      return onPayload(res.payload, res.truncated);
    },
  };
}

function makePipelineAdapter<TScenario extends string>(
  id: ModuleId,
  previewKind: 'http-cache' | 'crp' | 'async-races' | 'memory-workers',
  mod: SandboxModule<PipelineScenarioInput<TScenario>, PipelineState>,
  getTheory: (locale: Locale, input: PipelineScenarioInput<TScenario>) => TheoryEntry,
  getFlagLabel: (locale: Locale, input: PipelineScenarioInput<TScenario>) => string,
  PipelineStage: typeof import('@widgets/pipeline-stage').PipelineStage,
): LoadedModule {
  return {
    id,
    presets: mod.presets as ScenarioPreset<unknown>[],
    validateInput: (raw) => mod.validateInput(raw) as ValidationResult<unknown>,
    run: (input) => mod.run(input as PipelineScenarioInput<TScenario>) as ExecutionTrace<unknown>,
    buildGhostTrace: (input) => {
      const typed = input as PipelineScenarioInput<TScenario>;
      const enabled = typed.flags?.enabled ?? true;
      return mod.run({ ...typed, flags: { enabled: !enabled } }) as ExecutionTrace<unknown>;
    },
    translate: mod.translate,
    getTheory: (locale, input) => getTheory(locale, input as PipelineScenarioInput<TScenario>),
    getPresetId: readPresetId,
    getMetrics: (_locale, state) =>
      (state as PipelineState).metrics.map((m) => ({
        key: m.key,
        label: m.key,
        value: m.value,
        variant: 'bottom',
      })),
    codeMode: makeSimpleCodeMode('pipeline', PIPELINE_SNIPPETS[previewKind], (payload, truncated) => {
      const p = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      const candidate = {
        scenario: typeof p.scenario === 'string' ? p.scenario : mod.presets[0].input.scenario,
        flags:
          typeof p.flags === 'object' && p.flags !== null
            ? p.flags
            : { enabled: true },
      };
      const valid = mod.validateInput(candidate);
      if (!valid.ok) {
        return { ok: false, error: `Invalid scenario (${String(candidate.scenario)})`, truncated };
      }
      const enabled = valid.value.flags?.enabled ?? true;
      return {
        ok: true,
        trace: mod.run(valid.value) as ExecutionTrace<unknown>,
        ghostTrace: mod.run({ ...valid.value, flags: { enabled: !enabled } }) as ExecutionTrace<unknown>,
        resolvedInput: valid.value,
        truncated,
      };
    }),
    renderStage: (ctx) => {
      const typed = ctx.activeInput as PipelineScenarioInput<TScenario>;
      const enabled = typed.flags?.enabled ?? true;
      return (
        <PipelineStage
          locale={ctx.locale}
          recordingMode={ctx.recordingMode}
          stageTab={ctx.stageTab}
          summaryText={ctx.summaryText}
          theoryKey={typed.presetId ?? typed.scenario}
          theoryEntry={ctx.theoryEntry}
          trace={ctx.trace as ExecutionTrace<PipelineState>}
          ghostTrace={ctx.ghostTrace as ExecutionTrace<PipelineState> | undefined}
          ghostLabel={
            enabled
              ? ctx.locale === 'en'
                ? 'vs off'
                : 'без флага'
              : ctx.locale === 'en'
                ? 'vs on'
                : 'с флагом'
          }
          previewKind={previewKind}
          previewScenario={typed.scenario}
          previewEnabled={enabled}
          playback={ctx.playback}
          playheadMs={ctx.playheadMs}
          effectActive={ctx.effectActive}
          isTravelling={ctx.isTravelling}
          isDwelling={ctx.isDwelling}
          isFastForward={ctx.isFastForward}
          pauseProgress={ctx.pauseProgress}
          translate={mod.translate}
          onTabChange={ctx.onTabChange}
          onDispatch={ctx.onDispatch}
          onScrubMs={ctx.onScrubMs}
          onResetPreset={ctx.onResetPreset}
          onOpenSections={ctx.onOpenSections}
          onOpenInspector={ctx.onOpenInspector}
        />
      );
    },
    renderForm: (ctx) => {
      const typed = ctx.draft as PipelineScenarioInput<TScenario>;
      const enabled = typed.flags?.enabled ?? true;
      return (
        <div className="inspector-form">
          <div className="lesson-rail-head">
            <span className="lesson-rail-title">{tShell(ctx.locale, 'tabConfig')}</span>
          </div>
          <div className="tab-panel">
            <label className="check-row">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => ctx.onApply({ ...typed, flags: { enabled: e.target.checked } }, true)}
              />
              <span className="label-prose">{getFlagLabel(ctx.locale, typed)}</span>
            </label>
          </div>
        </div>
      );
    },
  };
}

const LOADERS: Record<ModuleId, () => Promise<LoadedModule>> = {
  'query-cache': async () => {
    const [entity, stageMod, panelMod] = await Promise.all([
      import('@entities/query-cache'),
      import('@widgets/query-cache-stage'),
      import('@features/edit-query-cache'),
    ]);
    const { queryCacheModule, getScenarioTheory, tQC } = entity;
    type QCIn = import('@entities/query-cache').QueryCacheInput;
    type QCState = import('@entities/query-cache').QueryCacheState;
    const base = queryCacheModule.presets[0].input;
    return {
      id: 'query-cache',
      presets: queryCacheModule.presets as ScenarioPreset<unknown>[],
      validateInput: (raw) => queryCacheModule.validateInput(raw) as ValidationResult<unknown>,
      run: (input) => queryCacheModule.run(input as QCIn) as ExecutionTrace<unknown>,
      translate: queryCacheModule.translate,
      getTheory: (locale, input) => getScenarioTheory(locale, input as QCIn),
      getPresetId: readPresetId,
      codeMode: makeSimpleCodeMode('query-cache', QUERY_CACHE_SNIPPETS, (payload, truncated) => {
        const p = (typeof payload === 'object' && payload !== null ? payload : {}) as {
          config?: Record<string, unknown>;
          events?: unknown[];
        };
        const merged = {
          ...base,
          ...(typeof p.config === 'object' && p.config !== null ? p.config : {}),
          presetId: undefined,
          events: Array.isArray(p.events) && p.events.length > 0 ? p.events : base.events,
        };
        delete merged.presetId;
        const valid = queryCacheModule.validateInput(merged);
        if (!valid.ok) return { ok: false, error: tQC('ru', valid.errorKey as Parameters<typeof tQC>[1]), truncated };
        return {
          ok: true,
          trace: queryCacheModule.run(valid.value) as ExecutionTrace<unknown>,
          resolvedInput: valid.value,
          truncated,
        };
      }),
      getMetrics: (locale, state) => {
        const c = (state as QCState).counters;
        return [
          { key: 'nc', label: tQC(locale, 'viz.networkCalls'), value: c.networkCalls, variant: 'top' },
          { key: 'dd', label: tQC(locale, 'viz.deduped'), value: c.dedupedSubscribers, variant: 'top' },
          { key: 'ch', label: tQC(locale, 'viz.cacheHits'), value: c.cacheHits, variant: 'top' },
          { key: 'gc', label: tQC(locale, 'viz.gcCollections'), value: c.gcCollections, variant: 'bottom' },
          { key: 'rt', label: tQC(locale, 'viz.retries'), value: c.retries, variant: 'bottom' },
        ];
      },
      renderStage: (ctx) => (
        <stageMod.QueryCacheStage
          locale={ctx.locale}
          recordingMode={ctx.recordingMode}
          stageTab={ctx.stageTab}
          summaryText={ctx.summaryText}
          activeInput={ctx.activeInput as QCIn}
          theoryEntry={ctx.theoryEntry}
          trace={ctx.trace as ExecutionTrace<QCState>}
          playback={ctx.playback}
          playheadMs={ctx.playheadMs}
          effectActive={ctx.effectActive}
          isTravelling={ctx.isTravelling}
          isDwelling={ctx.isDwelling}
          isFastForward={ctx.isFastForward}
          pauseProgress={ctx.pauseProgress}
          translate={queryCacheModule.translate}
          onTabChange={ctx.onTabChange}
          onDispatch={ctx.onDispatch}
          onScrubMs={ctx.onScrubMs}
          onResetPreset={ctx.onResetPreset}
          onOpenSections={ctx.onOpenSections}
          onOpenInspector={ctx.onOpenInspector}
        />
      ),
      renderForm: (ctx) => (
        <panelMod.InputPanel
          locale={ctx.locale}
          value={ctx.draft as QCIn}
          errorKey={ctx.errorKey}
          onChange={(next) => ctx.onApply(next, true)}
        />
      ),
    };
  },

  'event-loop': async () => {
    const [entity, stageMod, panelMod] = await Promise.all([
      import('@entities/event-loop'),
      import('@widgets/event-loop-stage'),
      import('@features/edit-event-loop'),
    ]);
    const {
      eventLoopModule,
      getEventLoopTheory,
      tEL,
      DEFAULT_CODE_SNIPPETS,
      validateEventLoopCodeInput,
      runCodeInSandbox,
      buildTraceFromCodeEvents,
    } = entity;
    type ELIn = import('@entities/event-loop').EventLoopInput;
    type ELCodeIn = import('@entities/event-loop').EventLoopCodeInput;
    type ELState = import('@entities/event-loop').EventLoopState;
    const defaultCodeInput: ELCodeIn = {
      code: DEFAULT_CODE_SNIPPETS[0].code,
      frameBudgetMs: 16,
      backgroundTab: false,
    };
    return {
      id: 'event-loop',
      presets: eventLoopModule.presets as ScenarioPreset<unknown>[],
      validateInput: (raw) => eventLoopModule.validateInput(raw) as ValidationResult<unknown>,
      run: (input) => eventLoopModule.run(input as ELIn) as ExecutionTrace<unknown>,
      translate: eventLoopModule.translate,
      getTheory: (locale, input) => getEventLoopTheory(locale, input as ELIn),
      getPresetId: readPresetId,
      codeMode: {
        snippets: DEFAULT_CODE_SNIPPETS,
        defaultInput: defaultCodeInput,
        validateInput: (raw) => validateEventLoopCodeInput(raw) as ValidationResult<unknown>,
        getCodeText: readSimpleCode,
        withCodeText: withSimpleCode,
        execute: async (raw) => {
          const checked = validateEventLoopCodeInput(raw);
          if (!checked.ok) return { ok: false, error: checked.errorKey, truncated: false };
          const res = await runCodeInSandbox(checked.value.code);
          const trace =
            res.events.length > 0
              ? (buildTraceFromCodeEvents(res.events, {
                  frameBudgetMs: checked.value.frameBudgetMs,
                  backgroundTab: checked.value.backgroundTab,
                  truncated: res.truncated,
                }) as ExecutionTrace<unknown>)
              : undefined;
          if (!res.ok) return { ok: false, error: res.error, trace, truncated: res.truncated };
          return {
            ok: true,
            trace:
              trace ??
              (buildTraceFromCodeEvents([], {
                frameBudgetMs: checked.value.frameBudgetMs,
                backgroundTab: checked.value.backgroundTab,
                truncated: res.truncated,
              }) as ExecutionTrace<unknown>),
            truncated: res.truncated,
          };
        },
      },
      getMetrics: (locale, state) => {
        const c = (state as ELState).counters;
        return [
          { key: 'sy', label: tEL(locale, 'viz.syncRuns'), value: c.syncRuns, variant: 'top' },
          { key: 'mi', label: tEL(locale, 'viz.microRuns'), value: c.microRuns, variant: 'top' },
          { key: 'ma', label: tEL(locale, 'viz.macroRuns'), value: c.macroRuns, variant: 'top' },
          { key: 'rn', label: tEL(locale, 'viz.renders'), value: c.renders, variant: 'top' },
          { key: 'dr', label: tEL(locale, 'viz.dropped'), value: c.droppedFrames, variant: 'top' },
          { key: 'th', label: tEL(locale, 'viz.throttled'), value: c.timersThrottled, variant: 'top' },
        ];
      },
      renderStage: (ctx) => (
        <stageMod.EventLoopStage
          locale={ctx.locale}
          recordingMode={ctx.recordingMode}
          stageTab={ctx.stageTab}
          summaryText={ctx.summaryText}
          activeInput={ctx.activeInput as ELIn}
          theoryEntry={ctx.theoryEntry}
          trace={ctx.trace as ExecutionTrace<ELState>}
          playback={ctx.playback}
          playheadMs={ctx.playheadMs}
          effectActive={ctx.effectActive}
          isTravelling={ctx.isTravelling}
          isDwelling={ctx.isDwelling}
          isFastForward={ctx.isFastForward}
          pauseProgress={ctx.pauseProgress}
          translate={eventLoopModule.translate}
          onTabChange={ctx.onTabChange}
          onDispatch={ctx.onDispatch}
          onScrubMs={ctx.onScrubMs}
          onResetPreset={ctx.onResetPreset}
          onOpenSections={ctx.onOpenSections}
          onOpenInspector={ctx.onOpenInspector}
        />
      ),
      renderForm: (ctx) => (
        <panelMod.EventLoopInputPanel
          locale={ctx.locale}
          value={ctx.draft as ELIn}
          errorKey={ctx.errorKey}
          onChange={(next) => ctx.onApply(next, true)}
        />
      ),
    };
  },

  'react-rendering': async () => {
    const [entity, stageMod, panelMod] = await Promise.all([
      import('@entities/react-rendering'),
      import('@widgets/react-rendering-stage'),
      import('@features/edit-react-rendering'),
    ]);
    const { reactRenderingModule, getReactRenderingTheory, tRR } = entity;
    type RRIn = import('@entities/react-rendering').ReactRenderingInput;
    type RRState = import('@entities/react-rendering').ReactRenderingState;
    const base = reactRenderingModule.presets[0].input;
    return {
      id: 'react-rendering',
      presets: reactRenderingModule.presets as ScenarioPreset<unknown>[],
      validateInput: (raw) => reactRenderingModule.validateInput(raw) as ValidationResult<unknown>,
      run: (input) => reactRenderingModule.run(input as RRIn) as ExecutionTrace<unknown>,
      translate: reactRenderingModule.translate,
      getTheory: (locale, input) => getReactRenderingTheory(locale, input as RRIn),
      getPresetId: readPresetId,
      codeMode: makeSimpleCodeMode('react-rendering', REACT_RENDER_SNIPPETS, (payload, truncated) => {
        const p = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
        const merged = { ...base, ...p };
        const valid = reactRenderingModule.validateInput(merged);
        if (!valid.ok) return { ok: false, error: tRR('ru', valid.errorKey as Parameters<typeof tRR>[1]), truncated };
        return {
          ok: true,
          trace: reactRenderingModule.run(valid.value) as ExecutionTrace<unknown>,
          resolvedInput: valid.value,
          truncated,
        };
      }),
      getMetrics: (locale, state) => {
        const c = (state as RRState).counters;
        return [
          { key: 'rr-r', label: tRR(locale, 'viz.renders'), value: c.renders, variant: 'top' },
          { key: 'rr-s', label: tRR(locale, 'viz.skipped'), value: c.skipped, variant: 'top' },
          { key: 'rr-c', label: tRR(locale, 'viz.commits'), value: c.commits, variant: 'top' },
          { key: 'rr-e', label: tRR(locale, 'viz.effects'), value: c.effects, variant: 'top' },
          { key: 'rr-rm', label: tRR(locale, 'viz.remounts'), value: c.remounts, variant: 'top' },
          { key: 'rr-ms', label: tRR(locale, 'viz.totalMs'), value: c.totalMs, variant: 'top' },
        ];
      },
      renderStage: (ctx) => (
        <stageMod.ReactRenderingStage
          locale={ctx.locale}
          recordingMode={ctx.recordingMode}
          stageTab={ctx.stageTab}
          summaryText={ctx.summaryText}
          activeInput={ctx.activeInput as RRIn}
          theoryEntry={ctx.theoryEntry}
          trace={ctx.trace as ExecutionTrace<RRState>}
          playback={ctx.playback}
          playheadMs={ctx.playheadMs}
          effectActive={ctx.effectActive}
          isTravelling={ctx.isTravelling}
          isDwelling={ctx.isDwelling}
          isFastForward={ctx.isFastForward}
          pauseProgress={ctx.pauseProgress}
          translate={reactRenderingModule.translate}
          onTabChange={ctx.onTabChange}
          onDispatch={ctx.onDispatch}
          onScrubMs={ctx.onScrubMs}
          onResetPreset={ctx.onResetPreset}
          onOpenSections={ctx.onOpenSections}
          onOpenInspector={ctx.onOpenInspector}
        />
      ),
      renderForm: (ctx) => (
        <panelMod.ReactRenderingInputPanel
          locale={ctx.locale}
          value={ctx.draft as RRIn}
          errorKey={ctx.errorKey}
          onChange={(next) => ctx.onApply(next, true)}
        />
      ),
    };
  },

  'http-cache': async () => {
    const [entity, stageMod] = await Promise.all([
      import('@entities/http-cache'),
      import('@widgets/pipeline-stage'),
    ]);
    return makePipelineAdapter(
      'http-cache',
      'http-cache',
      entity.httpCacheModule,
      entity.getHttpCacheTheory,
      entity.getHttpCacheFlagLabel,
      stageMod.PipelineStage,
    );
  },

  'critical-rendering-path': async () => {
    const [entity, stageMod] = await Promise.all([
      import('@entities/critical-rendering-path'),
      import('@widgets/pipeline-stage'),
    ]);
    return makePipelineAdapter(
      'critical-rendering-path',
      'crp',
      entity.crpModule,
      entity.getCrpTheory,
      entity.getCrpFlagLabel,
      stageMod.PipelineStage,
    );
  },

  'async-races': async () => {
    const [entity, stageMod] = await Promise.all([
      import('@entities/async-races'),
      import('@widgets/pipeline-stage'),
    ]);
    return makePipelineAdapter(
      'async-races',
      'async-races',
      entity.asyncRacesModule,
      entity.getAsyncRacesTheory,
      entity.getAsyncRacesFlagLabel,
      stageMod.PipelineStage,
    );
  },

  'memory-storage-workers': async () => {
    const [entity, stageMod] = await Promise.all([
      import('@entities/memory-storage-workers'),
      import('@widgets/pipeline-stage'),
    ]);
    return makePipelineAdapter(
      'memory-storage-workers',
      'memory-workers',
      entity.memoryWorkersModule,
      entity.getMemoryWorkersTheory,
      entity.getMemoryWorkersFlagLabel,
      stageMod.PipelineStage,
    );
  },
};

const moduleCache = new Map<ModuleId, Promise<LoadedModule>>();

export function loadModule(id: ModuleId): Promise<LoadedModule> {
  const cached = moduleCache.get(id);
  if (cached) return cached;
  const pending = LOADERS[id]().catch((err) => {
    moduleCache.delete(id);
    throw err;
  });
  moduleCache.set(id, pending);
  return pending;
}
