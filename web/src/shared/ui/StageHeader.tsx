import { tShell, type Locale } from '@shared/lib';
import { useSlidingIndicator } from './useSlidingIndicator';

export type StageTabId = 'theory' | 'visualizer' | 'preview';

interface StageHeaderProps {
  locale: Locale;
  stageTab: StageTabId;
  summaryText: string | null;
  onTabChange: (tab: StageTabId) => void;
  onOpenSections?: () => void;
  onOpenInspector?: () => void;
}

const TABS: {
  id: StageTabId;
  labelKey: 'tabTheory' | 'tabVisualizer' | 'tabPreview';
  shortKey?: 'tabTheoryShort' | 'tabPreviewShort';
}[] = [
  { id: 'theory', labelKey: 'tabTheory', shortKey: 'tabTheoryShort' },
  { id: 'visualizer', labelKey: 'tabVisualizer' },
  { id: 'preview', labelKey: 'tabPreview', shortKey: 'tabPreviewShort' },
];

export function StageHeader({
  locale,
  stageTab,
  summaryText,
  onTabChange,
  onOpenSections,
  onOpenInspector,
}: StageHeaderProps) {
  const { containerRef: tabsRef, rect: tabRect } = useSlidingIndicator(stageTab, locale);

  return (
    <div className="stage-header-row">
      <div className="stage-controls-left">
        {onOpenSections && (
          <button
            type="button"
            className="btn-ghost panel-toggle-btn toggle-sections"
            onClick={onOpenSections}
          >
            {tShell(locale, 'sectionsToggle')}
          </button>
        )}
        <div className="stage-tabs" role="tablist" ref={tabsRef}>
          <span
            className={tabRect.ready ? 'stage-tab-thumb is-ready' : 'stage-tab-thumb'}
            style={{ width: `${tabRect.width}px`, transform: `translateX(${tabRect.left}px)` }}
            aria-hidden="true"
          />
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={stageTab === t.id}
              data-active={stageTab === t.id}
              className={stageTab === t.id ? 'stage-tab is-active' : 'stage-tab'}
              onClick={() => onTabChange(t.id)}
            >
              {t.shortKey ? (
                <>
                  <span className="tab-label-full">{tShell(locale, t.labelKey)}</span>
                  <span className="tab-label-short">{tShell(locale, t.shortKey)}</span>
                </>
              ) : (
                tShell(locale, t.labelKey)
              )}
            </button>
          ))}
        </div>
      </div>
      {summaryText && <p className="stage-summary">{summaryText}</p>}
      {onOpenInspector && (
        <button
          type="button"
          className="btn-ghost panel-toggle-btn toggle-inspector"
          onClick={onOpenInspector}
        >
          {tShell(locale, 'inspectorToggle')}
        </button>
      )}
    </div>
  );
}
