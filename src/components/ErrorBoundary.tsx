import { Component, ReactNode } from 'react';
import { defaultLabels } from '../config/schema';

interface Props { children: ReactNode; resetKey?: unknown; label?: string }
interface State { error: Error | null }

/** Keeps one broken view from taking the whole app down. Resets itself when resetKey changes (page, open line). */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidUpdate(prev: Props) { if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null }); }
  componentDidCatch(error: Error) { console.error('View crashed:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="errbox" role="alert">
        <h2>{defaultLabels['state.errorTitle']}</h2>
        <p className="muted">{defaultLabels['state.errorBody']}</p>
        <pre className="mono small">{this.state.error.message}</pre>
        <div className="form-f">
          <button className="tbx" onClick={() => this.setState({ error: null })}>{defaultLabels['state.tryAgain']}</button>
          <button className="topcreate" onClick={() => location.reload()}>{defaultLabels['state.reload']}</button>
        </div>
      </div>
    );
  }
}
