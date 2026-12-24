import { formatTemplate } from './i18n';
import type {
  PipelineItem,
  PipelinePreviewMeta,
  PipelineState,
  PipelineTone,
} from './pipelineTypes';
import type {
  ExecutionTrace,
  LessonLevel,
  SandboxModule,
  ScenarioPreset,
  TheoryEntry,
  TraceStep,
  ValidationResult,
} from './sandboxTypes';
import type { I18nTextRef, Locale } from './types';

export interface PipelineScenarioInput<TScenario extends string = string> {
  presetId?: string;
  scenario: TScenario;
  flags?: Record<string, boolean>;
}

export interface PipelineDiffDef {
  path: string;
  kind: 'added' | 'removed' | 'updated';
  ru: string;
  en: string;
}

export interface PipelineStepDef {
  dur: number;
  actor: string;
  edge?: number;
  edgeTone?: PipelineTone;
  lane: string;
  tone: PipelineTone;
  title: [string, string];
  explanation: [string, string];
  cols: PipelineItem[][];
  deltas?: [number, number, number];
  diffs?: PipelineDiffDef[];
}

export interface PipelineScenarioMeta<TScenario extends string> {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'pattern' | 'bug' | 'edge';
  scenario: TScenario;
  title: [string, string];
  summary: [string, string];
  flagLabel: [string, string];
  defaultEnabled?: boolean;
  preview?: PipelinePreviewMeta;
  theoryTitle?: [string, string];
  theorySummary?: [string, string];
  mechanics: [string[], string[]];
  gotcha: [string, string];
  takeaway: [string, string];
  code: string;
  build: (opt: boolean) => PipelineStepDef[];
}

export interface PipelineModuleConfig<TScenario extends string> {
  id: string;
  moduleTitle: [string, string];
  lanes: string[];
  columns: string[];
  metricKeys: [string, string, string];
  initActor: string;
  initHint: { on: [string, string]; off: [string, string] };
  scenarios: PipelineScenarioMeta<TScenario>[];
}

export function createPipelineModule<TScenario extends string>(cfg: PipelineModuleConfig<TScenario>) {
  const byId = new Map(cfg.scenarios.map((s) => [s.id, s]));
  const allowed = new Set<TScenario>(cfg.scenarios.map((s) => s.scenario));

  const presets: ScenarioPreset<PipelineScenarioInput<TScenario>>[] = cfg.scenarios.map((s) => ({
    id: s.id,
    level: s.level,
    order: s.order,
    category: s.category,
    titleKey: `preset.${s.id}.title`,
    summaryKey: `preset.${s.id}.summary`,
    input: {
      presetId: s.id,
      scenario: s.scenario,
      flags: { enabled: s.defaultEnabled ?? s.category !== 'bug' },
    },
  }));

  function findMeta(input: PipelineScenarioInput<TScenario>) {
    return (
      (input.presetId && byId.get(input.presetId)) ||
      cfg.scenarios.find((s) => s.scenario === input.scenario) ||
      cfg.scenarios[0]
    );
  }

  function validateInput(raw: unknown): ValidationResult<PipelineScenarioInput<TScenario>> {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return { ok: false, errorKey: 'err.invalidObject' };
    }
    const o = raw as Record<string, unknown>;
    if (typeof o.scenario !== 'string' || !allowed.has(o.scenario as TScenario)) {
      return { ok: false, errorKey: 'err.invalidScenario' };
    }
    return {
      ok: true,
      value: {
        ...(typeof o.presetId === 'string' ? { presetId: o.presetId } : {}),
        scenario: o.scenario as TScenario,
        ...(typeof o.flags === 'object' && o.flags !== null
          ? { flags: o.flags as Record<string, boolean> }
          : {}),
      },
    };
  }

  function getFlagLabel(locale: Locale, input: PipelineScenarioInput<TScenario>): string {
    return findMeta(input).flagLabel[locale === 'en' ? 1 : 0];
  }

  function run(input: PipelineScenarioInput<TScenario>): ExecutionTrace<PipelineState> {
    const meta = cfg.scenarios.find((s) => s.scenario === input.scenario) ?? cfg.scenarios[0];
    const opt = input.flags?.enabled ?? true;
    const defs = meta.build(opt);
    const counters = [0, 0, 0];
    let t = 0;
    const [flagRu, flagEn] = meta.flagLabel;
    const hint = opt ? cfg.initHint.on : cfg.initHint.off;

    const steps: TraceStep<PipelineState>[] = [
      {
        index: 0,
        atMs: 0,
        trigger: { id: 'init', atMs: 0, actor: cfg.initActor, kind: 'init' },
        title: { key: '__raw__', params: { ru: 'Исходное состояние', en: 'Initial state' } },
        explanation: {
          key: '__raw__',
          params: {
            ru: hint[0].replace('{flag}', flagRu),
            en: hint[1].replace('{flag}', flagEn),
          },
        },
        state: {
          columns: cfg.columns.map((title) => ({ title, items: [], emptyText: '-' })),
          lanes: cfg.lanes,
          lastSpan: null,
          metrics: [
            { key: cfg.metricKeys[0], value: 0 },
            { key: cfg.metricKeys[1], value: 0 },
            { key: cfg.metricKeys[2], value: 0 },
            { key: 'ms', value: 0 },
          ],
          ...(meta.preview ? { preview: meta.preview } : {}),
        },
        changes: [
          {
            path: 'flag',
            kind: 'updated',
            label: {
              key: '__raw__',
              params: {
                ru: opt ? `Вкл: ${flagRu}` : `Выкл: ${flagRu}`,
                en: opt ? `On: ${flagEn}` : `Off: ${flagEn}`,
              },
            },
          },
        ],
      },
    ];

    defs.forEach((d, idx) => {
      if (d.deltas) {
        counters[0] += d.deltas[0];
        counters[1] += d.deltas[1];
        counters[2] += d.deltas[2];
      }
      const endMs = t + d.dur;
      steps.push({
        index: steps.length,
        atMs: endMs,
        trigger: { id: `${cfg.id}-${idx}`, atMs: endMs, actor: d.actor, kind: d.lane.toLowerCase() },
        title: { key: '__raw__', params: { ru: d.title[0], en: d.title[1] } },
        explanation: { key: '__raw__', params: { ru: d.explanation[0], en: d.explanation[1] } },
        state: {
          columns: cfg.columns.map((title, colIdx) => ({
            title,
            items: d.cols[colIdx] ?? [],
            emptyText: '-',
          })),
          activeEdge: d.edge,
          activeEdgeTone: d.edgeTone,
          lanes: cfg.lanes,
          lastSpan: { lane: d.lane, startMs: t, endMs, tone: d.tone, label: d.title[1] },
          metrics: [
            { key: cfg.metricKeys[0], value: counters[0] },
            { key: cfg.metricKeys[1], value: counters[1] },
            { key: cfg.metricKeys[2], value: counters[2] },
            { key: 'ms', value: endMs },
          ],
          ...(meta.preview ? { preview: meta.preview } : {}),
        },
        changes: (d.diffs ?? []).map((diff) => ({
          path: diff.path,
          kind: diff.kind,
          label: { key: '__raw__', params: { ru: diff.ru, en: diff.en } },
        })),
      });
      t = endMs;
    });

    return { schemaVersion: 1, moduleId: cfg.id, steps, truncated: false, warnings: [] };
  }

  function translate(locale: Locale, ref: I18nTextRef): string {
    if (ref.key === '__raw__') return String(ref.params?.[locale] ?? '');
    if (ref.key === 'module.title') return cfg.moduleTitle[locale === 'en' ? 1 : 0];
    const m = /^preset\.([^.]+)\.(title|summary)$/.exec(ref.key);
    if (m) {
      const s = byId.get(m[1]);
      if (s) return (m[2] === 'title' ? s.title : s.summary)[locale === 'en' ? 1 : 0];
    }
    return formatTemplate({}, ref);
  }

  function getTheory(locale: Locale, input: PipelineScenarioInput<TScenario>): TheoryEntry {
    const s = findMeta(input);
    const i = locale === 'en' ? 1 : 0;
    return {
      title: (s.theoryTitle ?? s.title)[i],
      summary: (s.theorySummary ?? s.summary)[i],
      mechanics: s.mechanics[i],
      gotcha: s.gotcha[i],
      takeaway: s.takeaway[i],
      code: s.code,
    };
  }

  const module: SandboxModule<PipelineScenarioInput<TScenario>, PipelineState> = {
    id: cfg.id,
    schemaVersion: 1,
    mode: 'declarative',
    presets,
    validateInput,
    run,
    translate,
  };

  return { presets, validateInput, getFlagLabel, run, translate, getTheory, module };
}
