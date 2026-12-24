import type { SandboxModule } from '@shared/lib';
import { translateReactRendering } from './lib/i18n';
import { runReactRenderingEngine } from './model/engine';
import { REACT_RENDERING_PRESETS } from './model/presets';
import { validateReactRenderingInput } from './model/schema';
import type { ReactRenderingInput, ReactRenderingState } from './model/types';

export const reactRenderingModule: SandboxModule<ReactRenderingInput, ReactRenderingState> = {
  id: 'react-rendering',
  schemaVersion: 1,
  mode: 'declarative',
  presets: REACT_RENDERING_PRESETS,
  validateInput: validateReactRenderingInput,
  run: runReactRenderingEngine,
  translate: translateReactRendering,
};

export { tRR, translateReactRendering, type ReactRenderingDictKey } from './lib/i18n';
export { runReactRenderingEngine } from './model/engine';
export { REACT_RENDERING_PRESETS } from './model/presets';
export { validateReactRenderingInput } from './model/schema';
export { getReactRenderingTheory } from './model/theory';
export type {
  NodeStatus,
  ReactRenderingInput,
  ReactRenderingState,
  ReactScenarioKind,
  RRLaneSpan,
} from './model/types';
