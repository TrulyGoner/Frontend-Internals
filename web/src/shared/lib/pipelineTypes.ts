export type PipelineTone = 'idle' | 'ok' | 'info' | 'warn' | 'error';

export interface PipelineItem {
  label: string;
  tag?: string;
  tone?: PipelineTone;
}

export interface PipelineColumn {
  title: string;
  badge?: string;
  badgeTone?: PipelineTone;
  items: PipelineItem[];
  emptyText?: string;
}

export interface PipelineSpan {
  lane: string;
  startMs: number;
  endMs: number;
  tone: PipelineTone;
  label: string;
}

export interface PipelinePreviewCardMeta {
  bar?: string;
  onTitle?: [string, string];
  offTitle?: [string, string];
  onBadge: [string, string];
  offBadge: [string, string];
  onMsg: [string, string];
  offMsg: [string, string];
}

export interface PipelinePreviewHeapMeta {
  okLabel: string;
  badPrefix: string;
  badStep?: number;
  badSuffix?: string;
}

export interface PipelinePreviewMeta {
  url?: string;
  isJankWhenOff?: boolean;
  isBugWhenOff?: boolean;
  card?: PipelinePreviewCardMeta;
  heap?: PipelinePreviewHeapMeta;
}

export interface PipelineState {
  columns: PipelineColumn[];
  activeEdge?: number; // 0-based arrow index between columns
  activeEdgeTone?: PipelineTone;
  lanes: string[];
  lastSpan: PipelineSpan | null;
  metrics: { key: string; value: number | string }[];
  preview?: PipelinePreviewMeta;
}
