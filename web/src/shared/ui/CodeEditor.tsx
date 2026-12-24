import { useEffect, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';

interface Props {
  value: string;
  ariaLabel: string;
  onChange: (next: string) => void;
  onRun?: () => void;
}

/**
 * Lazy-loaded CodeMirror 6 JavaScript editor styled with design tokens.
 * Falls back to a plain textarea until the CodeMirror chunk resolves.
 */
export function CodeEditor({ value, ariaLabel, onChange, onRun }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRun);
  onChangeRef.current = onChange;
  onRunRef.current = onRun;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let instance: EditorView | null = null;

    void Promise.all([
      import('@codemirror/state'),
      import('@codemirror/view'),
      import('@codemirror/commands'),
      import('@codemirror/language'),
      import('@codemirror/lang-javascript'),
    ]).then(([stateMod, viewMod, cmdMod, langMod, jsMod]) => {
      if (cancelled || !hostRef.current) return;

      const theme = viewMod.EditorView.theme({
        '&': {
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          fontFamily: 'var(--mono)',
          fontSize: '12px',
          borderRadius: '6px',
          border: '1px solid var(--border-strong)',
          minHeight: '190px',
          maxHeight: '340px',
        },
        '&.cm-focused': {
          outline: 'none',
          borderColor: 'var(--color-network)',
          boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.15)',
        },
        '.cm-scroller': {
          overflow: 'auto',
          lineHeight: '1.5',
        },
        '.cm-content': {
          padding: '8px 0',
          caretColor: 'var(--text-primary)',
        },
        '.cm-gutters': {
          backgroundColor: 'var(--bg-canvas)',
          color: 'var(--text-muted)',
          borderRight: '1px solid var(--border-default)',
          borderTopLeftRadius: '5px',
          borderBottomLeftRadius: '5px',
        },
        '.cm-activeLine': {
          backgroundColor: 'var(--bg-subtle)',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'var(--bg-subtle)',
          color: 'var(--text-primary)',
        },
      });

      const state = stateMod.EditorState.create({
        doc: value,
        extensions: [
          viewMod.lineNumbers(),
          viewMod.highlightActiveLine(),
          viewMod.highlightActiveLineGutter(),
          cmdMod.history(),
          langMod.bracketMatching(),
          jsMod.javascript(),
          langMod.syntaxHighlighting(langMod.defaultHighlightStyle, { fallback: true }),
          viewMod.keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                onRunRef.current?.();
                return true;
              },
            },
            cmdMod.indentWithTab,
            ...cmdMod.defaultKeymap,
            ...cmdMod.historyKeymap,
          ]),
          viewMod.EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          viewMod.EditorView.contentAttributes.of({ 'aria-label': ariaLabel, spellcheck: 'false' }),
          theme,
        ],
      });

      instance = new viewMod.EditorView({ state, parent: hostRef.current });
      viewRef.current = instance;
      setReady(true);
    });

    return () => {
      cancelled = true;
      viewRef.current = null;
      instance?.destroy();
    };
    // Mount editor once; external doc updates are synced in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return (
    <div className="cm-host-wrap">
      {!ready && (
        <textarea
          className="code-editor mono"
          aria-label={ariaLabel}
          spellCheck={false}
          rows={10}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      <div ref={hostRef} className={ready ? 'cm-host' : 'cm-host is-hidden'} />
    </div>
  );
}
