import { Component, type ReactNode } from 'react';
import { Btn, ErrorNote } from './portal/ui';

/** Without this, an error while drawing a page removes everything and leaves only the background colour. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="dark mx-auto max-w-md p-6 space-y-4">
        <ErrorNote>This page could not be opened. Check your internet connection, then reload.</ErrorNote>
        <Btn kind="gold" onClick={() => window.location.reload()}>Reload page</Btn>
      </div>
    );
  }
}
