import { describe, expect, it } from 'vitest';
import { QUERY_CACHE_PRESETS } from '@entities/query-cache';
import { createPlaybackState, playbackReducer } from '@features/playback';
import {
  decodeShareHash,
  encodeShareHash,
  MAX_RAW_HASH_LENGTH,
} from '@features/share-snapshot';

describe('playbackReducer', () => {
  it('handles full play, step, scrub, end, and replay cycle', () => {
    let s = createPlaybackState(4, 0);
    expect(s.status).toBe('ready');

    s = playbackReducer(s, { type: 'PLAY' });
    expect(s.status).toBe('playing');

    s = playbackReducer(s, { type: 'TICK' });
    expect(s.cursor).toBe(1);
    expect(s.status).toBe('playing');

    s = playbackReducer(s, { type: 'STEP_BACK' });
    expect(s.cursor).toBe(0);
    expect(s.status).toBe('ready');

    s = playbackReducer(s, { type: 'SCRUB', cursor: 99 });
    expect(s.cursor).toBe(3);
    expect(s.status).toBe('ended');

    s = playbackReducer(s, { type: 'PLAY' });
    expect(s.cursor).toBe(0);
    expect(s.status).toBe('playing');
  });

  it('keeps playing state when advancing to last step dwell', () => {
    const s = playbackReducer(createPlaybackState(3, 1), { type: 'ADVANCE_TO', cursor: 2 });
    expect(s.cursor).toBe(2);
    expect(s.status).toBe('playing');
  });
});

describe('shareCodec', () => {
  it('roundtrips all presets faithfully', async () => {
    for (const preset of QUERY_CACHE_PRESETS) {
      const hash = await encodeShareHash({
        v: 1,
        m: 'query-cache',
        mode: 'declarative',
        lang: 'ru',
        s: 1,
        i: preset.input,
      });
      const decoded = await decodeShareHash(hash);
      expect(decoded.ok).toBe(true);
      if (decoded.ok) {
        expect(decoded.envelope.m).toBe('query-cache');
        expect(decoded.envelope.s).toBe(1);
        expect(decoded.envelope.i).toEqual(preset.input);
      }
    }
  });

  it('rejects oversized and corrupt hashes safely', async () => {
    const huge = '#v1=' + 'a'.repeat(MAX_RAW_HASH_LENGTH + 10);
    expect(await decodeShareHash(huge)).toEqual({ ok: false, reason: 'too_large' });
    expect(await decodeShareHash('#v1=%%%bad%%%')).toEqual({ ok: false, reason: 'corrupt' });
    expect(await decodeShareHash('#other=1')).toEqual({ ok: false, reason: 'corrupt' });
  });
});
