import type { ValidationResult } from './sandboxTypes';

export type SandboxDslKind = 'event-loop' | 'query-cache' | 'react-rendering' | 'pipeline';

export interface SimpleCodeInput {
  presetId?: string;
  code: string;
}

export interface CodeSnippet {
  id: string;
  label: { ru: string; en: string };
  code: string;
}

export const SHARED_MAX_CODE_BYTES = 8192;
export const SHARED_SANDBOX_TIMEOUT_MS = 600;
const SAFE_ID_RE = /^[A-Za-z0-9._:-]+$/;

export function validateSimpleCodeInput(raw: unknown): ValidationResult<SimpleCodeInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errorKey: 'err.invalidObject' };
  }
  const obj = raw as Record<string, unknown>;
  const { presetId, code } = obj;
  if (presetId !== undefined && (typeof presetId !== 'string' || presetId.length > 64 || !SAFE_ID_RE.test(presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (typeof code !== 'string') {
    return { ok: false, errorKey: 'err.invalidCode' };
  }
  const byteLen = new TextEncoder().encode(code).byteLength;
  if (code.trim().length === 0 || byteLen > SHARED_MAX_CODE_BYTES) {
    return { ok: false, errorKey: 'err.invalidCode' };
  }
  return {
    ok: true,
    value: { ...(presetId !== undefined ? { presetId } : {}), code },
  };
}

export type RawSandboxReply =
  | { ok: true; kind: 'RESULT' | 'DSL_RESULT'; events?: unknown; payload?: unknown; truncated: boolean }
  | { ok: false; error: string; events?: unknown; truncated: boolean };

/**
 * Runs JS inside an isolated opaque-origin iframe (/sandbox.html)
 * with strict source/runId verification and hard kill timeout.
 */
export function executeInSandboxIframe(
  dsl: SandboxDslKind,
  code: string,
  timeoutMs = SHARED_SANDBOX_TIMEOUT_MS,
): Promise<RawSandboxReply> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.display = 'none';
    iframe.src = '/sandbox.html';

    const runId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    let settled = false;
    let timer = 0;

    function finish(result: RawSandboxReply) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      iframe.remove();
      resolve(result);
    }

    function onMessage(ev: MessageEvent) {
      if (ev.source !== iframe.contentWindow) return;
      const data = ev.data as Record<string, unknown> | null;
      if (!data || data.runId !== runId) return;
      if (data.type !== 'RESULT' && data.type !== 'DSL_RESULT' && data.type !== 'ERROR') return;
      const truncated = Boolean(data.truncated);
      if (data.type === 'ERROR') {
        finish({
          ok: false,
          error: typeof data.error === 'string' ? data.error.slice(0, 180) : 'Runtime error',
          events: data.events,
          truncated,
        });
        return;
      }
      finish({
        ok: true,
        kind: data.type,
        events: data.events,
        payload: data.payload,
        truncated,
      });
    }

    window.addEventListener('message', onMessage);
    iframe.addEventListener('load', () => {
      if (settled) return;
      iframe.contentWindow?.postMessage({ type: 'RUN', dsl, runId, code }, '*');
    });

    timer = window.setTimeout(() => {
      finish({
        ok: false,
        error: `Timeout (> ${timeoutMs} ms). Check for infinite loops.`,
        truncated: false,
      });
    }, timeoutMs);

    document.body.appendChild(iframe);
  });
}
