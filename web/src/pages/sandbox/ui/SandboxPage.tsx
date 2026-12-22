import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectInitialLocale, persistLocale, tShell, type Locale } from '@shared/lib';
import { useSlidingIndicator, PresenceCollapse } from '@shared/ui';
import {
  getScenarioTheory,
  queryCacheModule,
  tQC,
  type QueryCacheInput,
} from '@entities/query-cache';
import { createSnapshot, extractSnapshotIdFromPath, fetchSnapshot } from '@entities/snapshot';
import { InputPanel } from '@features/edit-query-cache';
import { useContinuousPlayback } from '@features/playback';
import { decodeShareHash, encodeShareHash } from '@features/share-snapshot';
import type { Theme } from '@features/switch-theme';
import { SiteHeader } from '@widgets/header';
import { QueryCacheStage } from '@widgets/query-cache-stage';

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem('fis.theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage error.
  }
  return 'light';
}

export function SandboxPage() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const [theme, setTheme] = useState<Theme>(() => readInitialTheme());
  const [stageTab, setStageTab] = useState<'theory' | 'visualizer'>('visualizer');
  const [recordingMode, setRecordingMode] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [draftInput, setDraftInput] = useState<QueryCacheInput>(
    () => queryCacheModule.presets[0].input,
  );
  const [activeInput, setActiveInput] = useState<QueryCacheInput>(
    () => queryCacheModule.presets[0].input,
  );
  const [validationErrorKey, setValidationErrorKey] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  const trace = useMemo(() => queryCacheModule.run(activeInput), [activeInput]);
  const stepTimes = useMemo(() => trace.steps.map((s) => s.atMs), [trace]);
  const player = useContinuousPlayback(stepTimes);

  useEffect(() => {
    document.documentElement.lang = locale;
    persistLocale(locale);
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('fis.theme', theme);
    } catch {
      // Ignore storage error.
    }
  }, [theme]);

  const { loadTrace, dispatch, playback } = player;

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const ctrl = new AbortController();

    async function hydrate() {
      const snapId = extractSnapshotIdFromPath(window.location.pathname);
      if (snapId) {
        try {
          const dto = await fetchSnapshot(snapId, ctrl.signal);
          const validated = queryCacheModule.validateInput(dto.input);
          if (validated.ok && dto.moduleId === queryCacheModule.id) {
            setDraftInput(validated.value);
            setActiveInput(validated.value);
            const loaded = queryCacheModule.run(validated.value);
            loadTrace(loaded.steps.map((s) => s.atMs), dto.stepIndex);
            return;
          }
          setBanner(tShell(locale, 'snapshotLoadFailed'));
        } catch {
          if (!ctrl.signal.aborted) {
            setBanner(tShell(locale, 'snapshotLoadFailed'));
          }
        }
        return;
      }

      if (window.location.hash) {
        const decoded = await decodeShareHash(window.location.hash);
        if (!decoded.ok) {
          if (decoded.reason !== 'empty') setBanner(tShell(locale, 'shareInvalidHash'));
          return;
        }
        if (decoded.envelope.m !== queryCacheModule.id) {
          setBanner(tShell(locale, 'shareInvalidHash'));
          return;
        }
        const validated = queryCacheModule.validateInput(decoded.envelope.i);
        if (!validated.ok) {
          setBanner(tShell(locale, 'shareInvalidHash'));
          return;
        }
        setLocale(decoded.envelope.lang);
        setDraftInput(validated.value);
        setActiveInput(validated.value);
        const loaded = queryCacheModule.run(validated.value);
        loadTrace(loaded.steps.map((s) => s.atMs), decoded.envelope.s);
      }
    }

    void hydrate();
    return () => ctrl.abort();
  }, [locale, loadTrace]);

  const applyInput = useCallback(
    (next: QueryCacheInput, resetCursor = true) => {
      setDraftInput(next);
      const validated = queryCacheModule.validateInput(next);
      if (!validated.ok) {
        setValidationErrorKey(validated.errorKey);
        return;
      }
      setValidationErrorKey(null);
      setActiveInput(validated.value);
      const nextTrace = queryCacheModule.run(validated.value);
      const target = resetCursor ? 0 : Math.min(playback.cursor, nextTrace.steps.length - 1);
      loadTrace(nextTrace.steps.map((s) => s.atMs), target);
    },
    [loadTrace, playback.cursor],
  );

  // Keep discrete URL hash synced without spamming history.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void encodeShareHash({
        v: 1,
        m: queryCacheModule.id,
        mode: 'declarative',
        lang: locale,
        s: player.playback.cursor,
        i: activeInput,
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
  }, [activeInput, locale, player.playback.cursor]);

  async function handleShare(): Promise<'short' | 'hash' | 'failed'> {
    try {
      const resp = await createSnapshot({
        moduleId: queryCacheModule.id,
        schemaVersion: queryCacheModule.schemaVersion,
        mode: 'declarative',
        lang: locale,
        stepIndex: player.playback.cursor,
        input: activeInput,
      });
      await navigator.clipboard.writeText(`${window.location.origin}${resp.shortUrl}`);
      return 'short';
    } catch {
      try {
        const hash = await encodeShareHash({
          v: 1,
          m: queryCacheModule.id,
          mode: 'declarative',
          lang: locale,
          s: player.playback.cursor,
          i: activeInput,
        });
        await navigator.clipboard.writeText(`${window.location.origin}/${locale}/${hash}`);
        return 'hash';
      } catch {
        return 'failed';
      }
    }
  }

  const currentStep = trace.steps[Math.min(player.playback.cursor, trace.steps.length - 1)];
  const activePreset = queryCacheModule.presets.find((p) => p.id === activeInput.presetId);
  const { containerRef: presetBarRef, rect: presetRect } = useSlidingIndicator(
    activeInput.presetId ?? '',
    locale,
  );
  const theoryEntry = useMemo(
    () => getScenarioTheory(locale, activeInput),
    [locale, activeInput],
  );

  return (
    <div className={recordingMode ? 'shell is-recording' : 'shell'}>
      <SiteHeader
        locale={locale}
        moduleTitle={tQC(locale, 'module.title')}
        theme={theme}
        recordingMode={recordingMode}
        onLocaleChange={setLocale}
        onThemeToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggleRecording={() => setRecordingMode((r) => !r)}
        onShare={handleShare}
      />

      {!recordingMode && (
        <nav className="preset-bar" aria-label={tShell(locale, 'presetsLabel')}>
          <div className="preset-bar-inner" ref={presetBarRef}>
            <span
              className={presetRect.ready ? 'preset-thumb is-ready' : 'preset-thumb'}
              style={{
                width: `${presetRect.width}px`,
                transform: `translateX(${presetRect.left}px)`,
              }}
              aria-hidden="true"
            />
            {queryCacheModule.presets.map((preset) => {
              const selected = activeInput.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-active={selected}
                  className={selected ? 'preset-tab is-active' : 'preset-tab'}
                  title={queryCacheModule.translate(locale, { key: preset.summaryKey })}
                  onClick={() => {
                    setBanner(null);
                    applyInput(preset.input, true);
                  }}
                >
                  <span className={`preset-dot dot-${preset.category}`} aria-hidden="true" />
                  <span>{queryCacheModule.translate(locale, { key: preset.titleKey })}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {banner && (
        <div className="notice" role="status">
          <span>{banner}</span>
          <button type="button" className="ev-remove" onClick={() => setBanner(null)} aria-label="Close">
            ×
          </button>
        </div>
      )}

      <main className="main">
        <QueryCacheStage
          locale={locale}
          recordingMode={recordingMode}
          stageTab={stageTab}
          summaryText={
            activePreset ? queryCacheModule.translate(locale, { key: activePreset.summaryKey }) : null
          }
          activeInput={activeInput}
          theoryEntry={theoryEntry}
          trace={trace}
          playback={player.playback}
          playheadMs={player.playheadMs}
          effectActive={player.effectActive}
          isTravelling={player.isTravelling}
          isDwelling={player.isDwelling}
          isFastForward={player.isFastForward}
          pauseProgress={player.pauseProgress}
          translate={queryCacheModule.translate}
          onTabChange={(nextTab) => {
            if (nextTab === 'theory') dispatch({ type: 'PAUSE' });
            setStageTab(nextTab);
          }}
          onDispatch={dispatch}
          onResetPreset={() => applyInput(queryCacheModule.presets[0].input, true)}
        />

        {!recordingMode && (
          <aside className="inspector">
            <InputPanel
              locale={locale}
              value={draftInput}
              errorKey={validationErrorKey}
              onChange={(next) => applyInput(next, true)}
            />

            <PresenceCollapse show={stageTab === 'visualizer'}>
              <div className="surface-card metrics-card">
                <dl className="metrics-grid">
                  <div className="metric-top">
                    <dd key={`nc-${currentStep.state.counters.networkCalls}`} className="num mono metric-num">
                      {currentStep.state.counters.networkCalls}
                    </dd>
                    <dt>{tQC(locale, 'viz.networkCalls')}</dt>
                  </div>
                  <div className="metric-top">
                    <dd key={`dd-${currentStep.state.counters.dedupedSubscribers}`} className="num mono metric-num">
                      {currentStep.state.counters.dedupedSubscribers}
                    </dd>
                    <dt>{tQC(locale, 'viz.deduped')}</dt>
                  </div>
                  <div className="metric-top">
                    <dd key={`ch-${currentStep.state.counters.cacheHits}`} className="num mono metric-num">
                      {currentStep.state.counters.cacheHits}
                    </dd>
                    <dt>{tQC(locale, 'viz.cacheHits')}</dt>
                  </div>
                  <div className="metric-bottom">
                    <dd key={`gc-${currentStep.state.counters.gcCollections}`} className="num mono metric-num">
                      {currentStep.state.counters.gcCollections}
                    </dd>
                    <dt>{tQC(locale, 'viz.gcCollections')}</dt>
                  </div>
                  <div className="metric-bottom">
                    <dd key={`rt-${currentStep.state.counters.retries}`} className="num mono metric-num">
                      {currentStep.state.counters.retries}
                    </dd>
                    <dt>{tQC(locale, 'viz.retries')}</dt>
                  </div>
                </dl>
              </div>
            </PresenceCollapse>
          </aside>
        )}
      </main>
    </div>
  );
}
