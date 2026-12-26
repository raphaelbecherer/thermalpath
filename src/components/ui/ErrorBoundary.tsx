import { Component, type ReactNode } from 'react';

interface Props {
  /** Shown instead of the children once one of them failed or its code could not be loaded. */
  fallback: (error: Error) => ReactNode;
  children: ReactNode;
}

/** Keeps a failure inside one part of the app; without it React would remove the whole page. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override render() {
    return this.state.error ? this.props.fallback(this.state.error) : this.props.children;
  }
}
