import type { InputMode, Locale } from '@shared/lib';

export interface CreateSnapshotRequest<TInput> {
  moduleId: string;
  schemaVersion: number;
  mode: InputMode;
  lang: Locale;
  stepIndex: number;
  input: TInput;
}

export interface CreateSnapshotResponse {
  id: string;
  shortUrl: string;
  ogImageUrl: string;
  deduplicated: boolean;
}

export interface SnapshotDTO<TInput = unknown> {
  id: string;
  moduleId: string;
  schemaVersion: number;
  mode: InputMode;
  lang: Locale;
  stepIndex: number;
  input: TInput;
  createdAt: string;
  viewCount: number;
}

export async function createSnapshot<TInput>(
  req: CreateSnapshotRequest<TInput>,
  signal?: AbortSignal,
): Promise<CreateSnapshotResponse> {
  const res = await fetch('/api/v1/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as CreateSnapshotResponse;
}

export async function fetchSnapshot(id: string, signal?: AbortSignal): Promise<SnapshotDTO> {
  const res = await fetch(`/api/v1/snapshots/${encodeURIComponent(id)}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as SnapshotDTO;
}

export function extractSnapshotIdFromPath(pathname: string): string | null {
  const match = /^\/s\/([A-Za-z0-9]{6,16})\/?$/.exec(pathname);
  return match ? match[1] : null;
}
