import { Component, type ErrorInfo, type ReactNode } from 'react';
import { tShell, type Locale } from '@shared/lib';

interface Props {
  locale: Locale;
  onReset: () => void;
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep error handling self-contained without leaking internals to UI.
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="error-box" role="alert">
        <p>{tShell(this.props.locale, 'errorTitle')}</p>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            this.setState({ hasError: false });
            this.props.onReset();
          }}
        >
          {tShell(this.props.locale, 'errorRetry')}
        </button>
      </div>
    );
  }
}
