import type { ValidationResult } from '@shared/lib';
import type { ReactRenderingInput, ReactScenarioKind } from './types';

const ALLOWED = new Set<ReactScenarioKind>([
  'cascade',
  'batching',
  'bailout',
  'composition',
  'key_change',
  'index_key',
  'effect',
  'layout_effect',
  'cleanup',
  'strict_mode',
  'stale_closure',
  'memo_unstable',
  'memo_callback',
  'context_all',
  'context_split',
  'transition',
  'deferred',
  'suspense_water',
  'prop_drilling',
  'conditional_mount',
  'effect_abort',
  'insertion_effect',
  'error_boundary',
  'flush_sync',
  'external_store',
]);

const SAFE_ID_RE = /^[A-Za-z0-9._:-]+$/;

export function validateReactRenderingInput(raw: unknown): ValidationResult<ReactRenderingInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errorKey: 'err.invalidObject' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.presetId !== undefined && (typeof obj.presetId !== 'string' || obj.presetId.length > 64 || !SAFE_ID_RE.test(obj.presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (typeof obj.scenario !== 'string' || !ALLOWED.has(obj.scenario as ReactScenarioKind)) {
    return { ok: false, errorKey: 'err.invalidScenario' };
  }
  if (obj.useMemo !== undefined && typeof obj.useMemo !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (obj.stableProps !== undefined && typeof obj.stableProps !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (obj.strictMode !== undefined && typeof obj.strictMode !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (obj.splitContext !== undefined && typeof obj.splitContext !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (obj.parallelFetch !== undefined && typeof obj.parallelFetch !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (
    obj.updatesInBatch !== undefined &&
    (typeof obj.updatesInBatch !== 'number' || !Number.isInteger(obj.updatesInBatch) || obj.updatesInBatch < 0 || obj.updatesInBatch > 10)
  ) {
    return { ok: false, errorKey: 'err.invalidBatch' };
  }

  return {
    ok: true,
    value: {
      ...(obj.presetId !== undefined ? { presetId: obj.presetId } : {}),
      scenario: obj.scenario as ReactScenarioKind,
      ...(obj.useMemo !== undefined ? { useMemo: obj.useMemo } : {}),
      ...(obj.stableProps !== undefined ? { stableProps: obj.stableProps } : {}),
      ...(obj.strictMode !== undefined ? { strictMode: obj.strictMode } : {}),
      ...(obj.splitContext !== undefined ? { splitContext: obj.splitContext } : {}),
      ...(obj.parallelFetch !== undefined ? { parallelFetch: obj.parallelFetch } : {}),
      ...(obj.updatesInBatch !== undefined ? { updatesInBatch: obj.updatesInBatch } : {}),
    },
  };
}
