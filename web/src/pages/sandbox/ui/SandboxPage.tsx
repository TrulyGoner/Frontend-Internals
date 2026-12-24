import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  detectInitialLocale,
  persistLocale,
  tShell,
  type ExecutionTrace,
  type InputMode,
  type LessonLevel,
  type Locale,
  type ScenarioPreset,
} from '@shared/lib';
import { CodeModePanel, EventLogList, PresenceCollapse, useDrawerFocus } from '@shared/ui';
import { createSnapshot, extractSnapshotIdFromPath, fetchSnapshot } from '@entities/snapshot';
import { useContinuousPlayback } from '@features/playback';
import { decodeShareHash, encodeShareHash } from '@features/share-snapshot';
import type { Theme } from '@features/switch-theme';
import { SiteHeader } from '@widgets/header';
import { LessonSidebar } from '@widgets/lesson-sidebar';
import {
  getModuleLevelLabel,
  isModuleId,
  loadModule,
  MODULE_LIST,
  type LoadedModule,
  type ModuleId,
} from '../model/moduleRegistry';

const EMPTY_STEP_TIMES: number[] = [];

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem('fis.theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
  }
  return 'light';
}

function groupByLevel<T>(presets: ScenarioPreset<T>[], modId: ModuleId, locale: Locale) {
  const levels: LessonLevel[] = [1, 2, 3, 4, 5];
  return levels
    .map((level) => ({
      level,
      label: getModuleLevelLabel(modId, level, locale),
      items: presets.filter((p) => p.level === level),
    }))
    .filter((g) => g.items.length > 0);
}

export function SandboxPage() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const [theme, setTheme] = useState<Theme>(() => readInitialTheme());
  const [moduleId, setModuleId] = useState<ModuleId>('query-cache');
  const [stageTab, setStageTab] = useState<'theory' | 'visualizer' | 'preview'>('visualizer');
  const [inspectorTab, setInspectorTab] = useState<'setup' | 'events'>('setup');
  const [recordingMode, setRecordingMode] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const [modules, setModules] = useState<Partial<Record<ModuleId, LoadedModule>>>({});
  const [drafts, setDrafts] = useState<Partial<Record<ModuleId, unknown>>>({});
  const [actives, setActives] = useState<Partial<Record<ModuleId, unknown>>>({});
  const [errorKeys, setErrorKeys] = useState<Partial<Record<ModuleId, string | null>>>({});

  const [modes, setModes] = useState<Partial<Record<ModuleId, InputMode>>>({});
  const [codeDrafts, setCodeDrafts] = useState<Partial<Record<ModuleId, unknown>>>({});
  const [codeActives, setCodeActives] = useState<Partial<Record<ModuleId, unknown>>>({});
  const [codeTraces, setCodeTraces] = useState<Partial<Record<ModuleId, ExecutionTrace<unknown>>>>({});
  const [codeGhostTraces, setCodeGhostTraces] = useState<Partial<Record<ModuleId, ExecutionTrace<unknown>>>>({});
  const [codeResolvedInputs, setCodeResolvedInputs] = useState<Partial<Record<ModuleId, unknown>>>({});
  const [codeBusy, setCodeBusy] = useState<Partial<Record<ModuleId, boolean>>>({});
  const [codeErrors, setCodeErrors] = useState<Partial<Record<ModuleId, string | null>>>({});
  const [codeStatuses, setCodeStatuses] = useState<Partial<Record<ModuleId, string | null>>>({});
  const [codeTruncated, setCodeTruncated] = useState<Partial<Record<ModuleId, boolean>>>({});

  const hydratedRef = useRef(false);
  const activeModuleIdRef = useRef<ModuleId>(moduleId);
  activeModuleIdRef.current = moduleId;

  const activeModule = modules[moduleId];
  const activeMode: InputMode =
    activeModule?.codeMode && modes[moduleId] === 'code' ? 'code' : 'declarative';
  const activeInput = actives[moduleId] ?? activeModule?.presets[0]?.input;
  const activeDraft = drafts[moduleId] ?? activeInput;
  const activeErrorKey = errorKeys[moduleId] ?? null;
  const activeCodeDraft = codeDrafts[moduleId] ?? activeModule?.codeMode?.defaultInput;
  const activeCodePayload = codeActives[moduleId] ?? activeCodeDraft;

  const activeTrace: ExecutionTrace<unknown> | null = useMemo(() => {
    if (activeMode === 'code' && codeTraces[moduleId]) return codeTraces[moduleId]!;
    return activeModule && activeInput !== undefined ? activeModule.run(activeInput) : null;
  }, [activeMode, codeTraces, moduleId, activeModule, activeInput]);

  const ghostTrace: ExecutionTrace<unknown> | undefined = useMemo(() => {
    if (activeMode === 'code') return codeGhostTraces[moduleId];
    return activeModule?.buildGhostTrace && activeInput !== undefined
      ? activeModule.buildGhostTrace(activeInput)
      : undefined;
  }, [activeMode, codeGhostTraces, moduleId, activeModule, activeInput]);

  const stageInput = activeMode === 'code' ? (codeResolvedInputs[moduleId] ?? activeInput) : activeInput;

  const activeStepTimes = useMemo(
    () => (activeTrace ? activeTrace.steps.map((s) => s.atMs) : EMPTY_STEP_TIMES),
    [activeTrace],
  );

  const player = useContinuousPlayback(activeStepTimes);
  const { loadTrace, dispatch, playback } = player;

  const ensureModuleLoaded = useCallback(async (id: ModuleId): Promise<LoadedModule> => {
    const mod = await loadModule(id);
    setModules((prev) => (prev[id] ? prev : { ...prev, [id]: mod }));
    setDrafts((prev) => (prev[id] !== undefined ? prev : { ...prev, [id]: mod.presets[0].input }));
    setActives((prev) => (prev[id] !== undefined ? prev : { ...prev, [id]: mod.presets[0].input }));
    return mod;
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    persistLocale(locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('fis.theme', theme);
    } catch {
    }
  }, [theme]);

  const closeInspector = useCallback(() => setInspectorOpen(false), []);
  const inspectorRef = useDrawerFocus(inspectorOpen, closeInspector);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const ctrl = new AbortController();

    async function applyHydrated(
      targetMod: string,
      rawInput: unknown,
      stepIndex: number,
      lang?: Locale,
      rawMode: InputMode = 'declarative',
    ): Promise<boolean> {
      if (!isModuleId(targetMod)) return false;
      if (lang) setLocale(lang);
      const mod = await ensureModuleLoaded(targetMod);
      if (ctrl.signal.aborted) return false;
      if (rawMode === 'code' && mod.codeMode) {
        const checked = mod.codeMode.validateInput(rawInput);
        if (!checked.ok) return false;
        setModuleId(targetMod);
        setModes((prev) => ({ ...prev, [targetMod]: 'code' }));
        setCodeDrafts((prev) => ({ ...prev, [targetMod]: checked.value }));
        setCodeActives((prev) => ({ ...prev, [targetMod]: checked.value }));
        setCodeBusy((prev) => ({ ...prev, [targetMod]: true }));
        const res = await mod.codeMode.execute(checked.value);
        if (ctrl.signal.aborted) return true;
        setCodeBusy((prev) => ({ ...prev, [targetMod]: false }));
        setCodeTruncated((prev) => ({ ...prev, [targetMod]: res.truncated }));
        if (res.trace) {
          setCodeTraces((prev) => ({ ...prev, [targetMod]: res.trace! }));
          if (res.ok) {
            setCodeGhostTraces((prev) => ({ ...prev, [targetMod]: res.ghostTrace }));
            if (res.resolvedInput !== undefined) {
              setCodeResolvedInputs((prev) => ({ ...prev, [targetMod]: res.resolvedInput }));
            }
          }
          loadTrace(res.trace.steps.map((s) => s.atMs), stepIndex);
        }
        setCodeErrors((prev) => ({ ...prev, [targetMod]: res.ok ? null : res.error }));
        return true;
      }
      const validated = mod.validateInput(rawInput);
      if (!validated.ok) return false;
      setModuleId(targetMod);
      setModes((prev) => ({ ...prev, [targetMod]: 'declarative' }));
      setDrafts((prev) => ({ ...prev, [targetMod]: validated.value }));
      setActives((prev) => ({ ...prev, [targetMod]: validated.value }));
      setErrorKeys((prev) => ({ ...prev, [targetMod]: null }));
      loadTrace(mod.run(validated.value).steps.map((s) => s.atMs), stepIndex);
      return true;
    }

    async function hydrate() {
      const snapId = extractSnapshotIdFromPath(window.location.pathname);
      if (snapId) {
        try {
          const dto = await fetchSnapshot(snapId, ctrl.signal);
          const mode: InputMode = dto.mode === 'code' ? 'code' : 'declarative';
          if (await applyHydrated(dto.moduleId, dto.input, dto.stepIndex, undefined, mode)) return;
          if (!ctrl.signal.aborted) setBanner(tShell(locale, 'snapshotLoadFailed'));
        } catch {
          if (!ctrl.signal.aborted) setBanner(tShell(locale, 'snapshotLoadFailed'));
        }
      } else if (window.location.hash) {
        const decoded = await decodeShareHash(window.location.hash);
        if (decoded.ok) {
          if (
            await applyHydrated(
              decoded.envelope.m,
              decoded.envelope.i,
              decoded.envelope.s,
              decoded.envelope.lang,
              decoded.envelope.mode,
            )
          ) {
            return;
          }
          if (!ctrl.signal.aborted) setBanner(tShell(locale, 'shareInvalidHash'));
        } else if (decoded.reason !== 'empty') {
          setBanner(tShell(locale, 'shareInvalidHash'));
        }
      }

      const mod = await ensureModuleLoaded('query-cache');
      if (!ctrl.signal.aborted) {
        loadTrace(mod.run(mod.presets[0].input).steps.map((s) => s.atMs), 0);
      }
    }

    void hydrate();
    return () => ctrl.abort();
  }, [ensureModuleLoaded, loadTrace, locale]);

  const applyActiveInput = useCallback(
    (next: unknown, resetCursor = true) => {
      if (!activeModule) return;
      const id = activeModule.id;
      setDrafts((prev) => ({ ...prev, [id]: next }));
      const validated = activeModule.validateInput(next);
      if (!validated.ok) {
        setErrorKeys((prev) => ({ ...prev, [id]: validated.errorKey }));
        return;
      }
      setErrorKeys((prev) => ({ ...prev, [id]: null }));
      setActives((prev) => ({ ...prev, [id]: validated.value }));
      const nextTrace = activeModule.run(validated.value);
      const target = resetCursor ? 0 : Math.min(playback.cursor, nextTrace.steps.length - 1);
      loadTrace(nextTrace.steps.map((s) => s.atMs), target);
    },
    [activeModule, loadTrace, playback.cursor],
  );

  const runActiveCode = useCallback(
    (override?: unknown, autoPlay = true) => {
      if (!activeModule?.codeMode) return;
      const id = activeModule.id;
      const target = override ?? codeDrafts[id] ?? activeModule.codeMode.defaultInput;
      setCodeBusy((prev) => ({ ...prev, [id]: true }));
      setCodeErrors((prev) => ({ ...prev, [id]: null }));
      setCodeStatuses((prev) => ({ ...prev, [id]: null }));
      if (autoPlay && stageTab === 'theory') {
        setStageTab('visualizer');
      }
      void activeModule.codeMode.execute(target).then((res) => {
        if (activeModuleIdRef.current !== id) return;
        setCodeBusy((prev) => ({ ...prev, [id]: false }));
        setCodeTruncated((prev) => ({ ...prev, [id]: res.truncated }));
        if (res.ok) {
          setCodeActives((prev) => ({ ...prev, [id]: target }));
          setCodeTraces((prev) => ({ ...prev, [id]: res.trace }));
          setCodeGhostTraces((prev) => ({ ...prev, [id]: res.ghostTrace }));
          if (res.resolvedInput !== undefined) {
            setCodeResolvedInputs((prev) => ({ ...prev, [id]: res.resolvedInput }));
          }
          const count = Math.max(0, res.trace.steps.length - 1);
          setCodeStatuses((prev) => ({
            ...prev,
            [id]:
              locale === 'en'
                ? `Done: ${count} events recorded.`
                : `Готово: ${count} событий.`,
          }));
          loadTrace(res.trace.steps.map((s) => s.atMs), 0, autoPlay);
        } else {
          setCodeErrors((prev) => ({ ...prev, [id]: res.error }));
          if (res.trace) {
            setCodeTraces((prev) => ({ ...prev, [id]: res.trace! }));
            loadTrace(res.trace.steps.map((s) => s.atMs), 0, false);
          }
        }
      });
    },
    [activeModule, codeDrafts, loadTrace, locale, stageTab],
  );

  const handleModeChange = useCallback(
    (nextMode: InputMode) => {
      if (!activeModule?.codeMode) return;
      const id = activeModule.id;
      dispatch({ type: 'PAUSE' });
      setModes((prev) => ({ ...prev, [id]: nextMode }));
      if (nextMode === 'code') {
        const existing = codeTraces[id];
        if (existing) {
          loadTrace(existing.steps.map((s) => s.atMs), 0, false);
        } else {
          runActiveCode(codeDrafts[id] ?? activeModule.codeMode.defaultInput, false);
        }
      } else if (activeInput !== undefined) {
        loadTrace(activeModule.run(activeInput).steps.map((s) => s.atMs), 0, false);
      }
    },
    [activeModule, activeInput, codeDrafts, codeTraces, dispatch, loadTrace, runActiveCode],
  );

  const sharePayload = activeMode === 'code' ? activeCodePayload : activeInput;

  useEffect(() => {
    if (sharePayload === undefined) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void encodeShareHash({
        v: 1,
        m: moduleId,
        mode: activeMode,
        lang: locale,
        s: player.playback.cursor,
        i: sharePayload,
      })
        .then((hash) => {
          if (!active) return;
          const nextUrl = `${window.location.pathname}${window.location.search}${hash}`;
          window.history.replaceState(null, '', nextUrl);
        })
        .catch(() => {
          // Non-fatal: app works without URL sync.
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeMode, locale, moduleId, player.playback.cursor, sharePayload]);

  async function handleShare(): Promise<'short' | 'hash' | 'failed'> {
    if (sharePayload === undefined) return 'failed';
    try {
      const resp = await createSnapshot({
        moduleId,
        schemaVersion: 1,
        mode: activeMode,
        lang: locale,
        stepIndex: player.playback.cursor,
        input: sharePayload,
      });
      await navigator.clipboard.writeText(`${window.location.origin}${resp.shortUrl}`);
      return 'short';
    } catch {
      try {
        const hash = await encodeShareHash({
          v: 1,
          m: moduleId,
          mode: activeMode,
          lang: locale,
          s: player.playback.cursor,
          i: sharePayload,
        });
        await navigator.clipboard.writeText(`${window.location.origin}/${locale}/${hash}`);
        return 'hash';
      } catch {
        return 'failed';
      }
    }
  }

  function handleModuleChange(nextId: string) {
    if (!isModuleId(nextId) || nextId === moduleId) return;
    dispatch({ type: 'PAUSE' });
    setBanner(null);
    setModuleId(nextId);

    const cached = modules[nextId];
    if (cached) {
      const nextInput = actives[nextId] ?? cached.presets[0].input;
      loadTrace(cached.run(nextInput).steps.map((s) => s.atMs), 0);
      return;
    }

    void ensureModuleLoaded(nextId)
      .then((mod) => {
        if (activeModuleIdRef.current !== nextId) return;
        loadTrace(mod.run(mod.presets[0].input).steps.map((s) => s.atMs), 0);
      })
      .catch(() => {
        if (activeModuleIdRef.current === nextId) {
          setBanner(locale === 'en' ? 'Failed to load module.' : 'Не удалось загрузить модуль.');
        }
      });
  }

  const moduleOptions = useMemo(
    () => MODULE_LIST.map((m) => ({ id: m.id, title: m.titles[locale] })),
    [locale],
  );

  const activePresets = activeModule?.presets ?? [];
  const activePresetId =
    activeModule && activeInput !== undefined ? activeModule.getPresetId(activeInput) : undefined;
  const activePresetIdx = activePresets.findIndex((p) => p.id === activePresetId);
  const activePreset = activePresetIdx >= 0 ? activePresets[activePresetIdx] : undefined;
  const prevPreset = activePresetIdx > 0 ? activePresets[activePresetIdx - 1] : undefined;
  const nextPreset =
    activePresetIdx >= 0 && activePresetIdx < activePresets.length - 1
      ? activePresets[activePresetIdx + 1]
      : undefined;

  const sidebarGroups = useMemo(
    () => (activeModule ? groupByLevel(activeModule.presets, moduleId, locale) : []),
    [activeModule, moduleId, locale],
  );

  const activeTheory = useMemo(
    () =>
      activeModule && activeInput !== undefined
        ? activeModule.getTheory(locale, activeInput)
        : null,
    [activeModule, activeInput, locale],
  );

  const currentStep = activeTrace
    ? activeTrace.steps[Math.min(player.playback.cursor, activeTrace.steps.length - 1)]
    : null;

  const selectLesson = useCallback(
    (presetId: string) => {
      if (!activeModule) return;
      setBanner(null);
      setModes((prev) => ({ ...prev, [activeModule.id]: 'declarative' }));
      const target = activeModule.presets.find((p) => p.id === presetId);
      if (target) applyActiveInput(target.input, true);
    },
    [activeModule, applyActiveInput],
  );

  const handleStageTabChange = useCallback(
    (nextTab: 'theory' | 'visualizer' | 'preview') => {
      if (nextTab === 'theory') dispatch({ type: 'PAUSE' });
      setStageTab(nextTab);
    },
    [dispatch],
  );

  const metrics =
    activeModule && currentStep ? activeModule.getMetrics(locale, currentStep.state) : [];

  return (
    <div className={recordingMode ? 'shell is-recording' : 'shell'}>
      <SiteHeader
        locale={locale}
        moduleId={moduleId}
        moduleOptions={moduleOptions}
        theme={theme}
        recordingMode={recordingMode}
        onModuleChange={handleModuleChange}
        onLocaleChange={setLocale}
        onThemeToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggleRecording={() => {
          setSectionsOpen(false);
          setInspectorOpen(false);
          setRecordingMode((r) => !r);
        }}
        onShare={handleShare}
      />

      {banner && (
        <div className="notice" role="status">
          <span>{banner}</span>
          <button type="button" className="ev-remove" onClick={() => setBanner(null)} aria-label="Close">
            ×
          </button>
        </div>
      )}

      <main className="main">
        {!recordingMode && activeModule && (
          <LessonSidebar<unknown>
            locale={locale}
            groups={sidebarGroups}
            activePresetId={activePresetId}
            drawerOpen={sectionsOpen}
            translate={activeModule.translate}
            onSelect={selectLesson}
            onCloseDrawer={() => setSectionsOpen(false)}
          />
        )}

        <div className="stage-column">
          {activeModule && activeTrace && activeTheory ? (
            activeModule.renderStage({
              locale,
              recordingMode,
              stageTab,
              summaryText: activePreset
                ? activeModule.translate(locale, { key: activePreset.summaryKey })
                : null,
              activeInput: stageInput,
              theoryEntry: activeTheory,
              trace: activeTrace,
              ghostTrace,
              playback: player.playback,
              playheadMs: player.playheadMs,
              effectActive: player.effectActive,
              isTravelling: player.isTravelling,
              isDwelling: player.isDwelling,
              isFastForward: player.isFastForward,
              pauseProgress: player.pauseProgress,
              onTabChange: handleStageTabChange,
              onDispatch: dispatch,
              onScrubMs: player.scrubMs,
              onResetPreset: () => applyActiveInput(activeModule.presets[0].input, true),
              onOpenSections: () => {
                setInspectorOpen(false);
                setSectionsOpen(true);
              },
              onOpenInspector: () => {
                setSectionsOpen(false);
                setInspectorOpen(true);
              },
            })
          ) : (
            <div className="surface-card stage-loading" role="status">
              {locale === 'en' ? 'Loading module...' : 'Загрузка модуля...'}
            </div>
          )}
        </div>

        {!recordingMode && activeModule && activeTrace && (
          <>
            {inspectorOpen && (
              <div
                className="drawer-backdrop inspector-backdrop"
                aria-hidden="true"
                onClick={() => setInspectorOpen(false)}
              />
            )}
            <aside
              ref={inspectorRef}
              className={inspectorOpen ? 'inspector is-open' : 'inspector'}
              role={inspectorOpen ? 'dialog' : undefined}
              aria-modal={inspectorOpen ? true : undefined}
              aria-label={tShell(locale, 'inspectorToggle')}
            >
              <div className="inspector-head">
                <span className="lesson-rail-title">{tShell(locale, 'inspectorToggle')}</span>
                <button
                  type="button"
                  className="drawer-close-btn"
                  aria-label={tShell(locale, 'closePanel')}
                  onClick={() => setInspectorOpen(false)}
                >
                  ×
                </button>
              </div>

              {stageTab !== 'theory' && (
                <div className="inspector-tabs-card">
                  <div className="tabs" role="tablist" data-tab={inspectorTab === 'events' ? 'events' : 'config'}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inspectorTab === 'setup'}
                      className={inspectorTab === 'setup' ? 'tab is-active' : 'tab'}
                      onClick={() => setInspectorTab('setup')}
                    >
                      {tShell(locale, 'tabSetup')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inspectorTab === 'events'}
                      className={inspectorTab === 'events' ? 'tab is-active' : 'tab'}
                      onClick={() => setInspectorTab('events')}
                    >
                      {tShell(locale, 'tabEvents')}
                      <span className="tab-count mono num">{activeTrace.steps.length}</span>
                    </button>
                  </div>
                  {inspectorTab === 'events' && (
                    <EventLogList
                      locale={locale}
                      steps={activeTrace.steps}
                      cursor={player.playback.cursor}
                      translate={activeModule.translate}
                      onSelect={(idx) => dispatch({ type: 'SCRUB', cursor: idx })}
                    />
                  )}
                </div>
              )}

              {(stageTab === 'theory' || inspectorTab === 'setup') && (
                <div className="inspector-body">
                  {activeModule.codeMode && (
                    <div className="surface-card code-mode-switch">
                      <div className="code-mode-bar" role="group" aria-label={tShell(locale, 'tabConfig')}>
                        <button
                          type="button"
                          className={activeMode === 'declarative' ? 'seg-btn is-active' : 'seg-btn'}
                          aria-pressed={activeMode === 'declarative'}
                          onClick={() => handleModeChange('declarative')}
                        >
                          {locale === 'en' ? 'Params' : 'Параметры'}
                        </button>
                        <button
                          type="button"
                          className={activeMode === 'code' ? 'seg-btn is-active' : 'seg-btn'}
                          aria-pressed={activeMode === 'code'}
                          onClick={() => handleModeChange('code')}
                        >
                          {locale === 'en' ? 'Code' : 'Код'}
                        </button>
                      </div>
                      {activeMode === 'code' && (
                        <CodeModePanel
                          locale={locale}
                          code={activeModule.codeMode.getCodeText(activeCodeDraft)}
                          snippets={activeModule.codeMode.snippets}
                          busy={Boolean(codeBusy[moduleId])}
                          error={codeErrors[moduleId] ?? null}
                          status={codeStatuses[moduleId] ?? null}
                          truncated={Boolean(codeTruncated[moduleId])}
                          onChange={(nextCode) => {
                            const updated = activeModule.codeMode!.withCodeText(activeCodeDraft, nextCode);
                            setCodeDrafts((prev) => ({ ...prev, [moduleId]: updated }));
                          }}
                          onRun={(overrideCode) => {
                            const nextInput =
                              overrideCode !== undefined
                                ? activeModule.codeMode!.withCodeText(activeCodeDraft, overrideCode)
                                : undefined;
                            runActiveCode(nextInput, true);
                          }}
                        />
                      )}
                    </div>
                  )}
                  {activeMode !== 'code' &&
                    activeModule.renderForm({
                      locale,
                      draft: activeDraft,
                      errorKey: activeErrorKey,
                      onApply: applyActiveInput,
                    })}
                  <PresenceCollapse show={stageTab !== 'theory'}>
                    <div className="surface-card metrics-card">
                      <dl className="metrics-grid">
                        {metrics.map((m) => (
                          <div key={m.key} className={m.variant === 'top' ? 'metric-top' : 'metric-bottom'}>
                            <dd key={`${m.key}-${m.value}`} className="num mono metric-num">
                              {m.value}
                            </dd>
                            <dt>{m.label}</dt>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </PresenceCollapse>
                </div>
              )}
            </aside>
          </>
        )}

        {!recordingMode && activeModule && activePreset && (
          <nav className="lesson-footer" aria-label={tShell(locale, 'presetsLabel')}>
            <button
              type="button"
              className="btn-ghost lesson-nav-btn"
              disabled={!prevPreset}
              onClick={() => prevPreset && selectLesson(prevPreset.id)}
            >
              <span aria-hidden="true">←</span>
              <span>
                {prevPreset
                  ? `#${prevPreset.order} ${activeModule.translate(locale, { key: prevPreset.titleKey })}`
                  : tShell(locale, 'prevLesson')}
              </span>
            </button>

            <div className="lesson-progress">
              <span className="lesson-level-chip mono">
                {activePreset.level}. {getModuleLevelLabel(moduleId, activePreset.level, locale)}
              </span>
              <span className="mono num muted-line">
                {tShell(locale, 'lessonCounter', {
                  current: activePreset.order,
                  total: activePresets.length,
                })}
              </span>
            </div>

            <button
              type="button"
              className="btn-ghost lesson-nav-btn"
              disabled={!nextPreset}
              onClick={() => nextPreset && selectLesson(nextPreset.id)}
            >
              <span>
                {nextPreset
                  ? `#${nextPreset.order} ${activeModule.translate(locale, { key: nextPreset.titleKey })}`
                  : tShell(locale, 'nextLesson')}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          </nav>
        )}
      </main>
    </div>
  );
}
