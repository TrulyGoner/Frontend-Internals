import { tShell, type I18nTextRef, type LessonLevel, type Locale, type ScenarioPreset } from '@shared/lib';
import { useDrawerFocus } from '@shared/ui';

interface LessonGroup<TInput> {
  level: LessonLevel;
  label?: string;
  items: ScenarioPreset<TInput>[];
}

interface Props<TInput> {
  locale: Locale;
  groups: LessonGroup<TInput>[];
  activePresetId?: string;
  drawerOpen: boolean;
  translate: (locale: Locale, ref: I18nTextRef) => string;
  onSelect: (presetId: string) => void;
  onCloseDrawer: () => void;
}

export function LessonSidebar<TInput>({
  locale,
  groups,
  activePresetId,
  drawerOpen,
  translate,
  onSelect,
  onCloseDrawer,
}: Props<TInput>) {
  const drawerRef = useDrawerFocus(drawerOpen, onCloseDrawer);

  const totalCount = groups.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <>
      {drawerOpen && (
        <div
          className="drawer-backdrop lesson-backdrop"
          aria-hidden="true"
          onClick={onCloseDrawer}
        />
      )}
      <aside
        ref={drawerRef}
        className={drawerOpen ? 'lesson-rail is-open' : 'lesson-rail'}
        role={drawerOpen ? 'dialog' : undefined}
        aria-modal={drawerOpen ? true : undefined}
        aria-label={tShell(locale, 'presetsLabel')}
      >
        <div className="lesson-rail-head">
          <span className="lesson-rail-title">{tShell(locale, 'presetsLabel')}</span>
          <span className="tab-count num mono">{totalCount}</span>
          <button
            type="button"
            className="drawer-close-btn"
            aria-label={tShell(locale, 'closePanel')}
            onClick={onCloseDrawer}
          >
            ×
          </button>
        </div>

        <nav className="lesson-rail-body">
          {groups.map((group) => (
            <section key={group.level} className="rail-group">
              <div className="rail-group-head">
                <span className="rail-level-label mono">
                  {group.level}. {group.label ?? tShell(locale, `level_${group.level}`)}
                </span>
                <span className="rail-level-count num mono">{group.items.length}</span>
              </div>
              <ul className="rail-list">
                {group.items.map((preset) => {
                  const selected = activePresetId === preset.id;
                  return (
                    <li key={preset.id}>
                      <button
                        type="button"
                        data-preset-id={preset.id}
                        aria-current={selected ? 'true' : undefined}
                        className={selected ? 'rail-item is-active' : 'rail-item'}
                        title={translate(locale, { key: preset.summaryKey })}
                        onClick={() => {
                          onSelect(preset.id);
                          onCloseDrawer();
                        }}
                      >
                        <span className="rail-num mono num">#{preset.order}</span>
                        <span className={`preset-dot dot-${preset.category}`} aria-hidden="true" />
                        <span className="rail-label">
                          {translate(locale, { key: preset.titleKey })}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
    </>
  );
}
