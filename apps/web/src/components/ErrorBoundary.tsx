import { Component, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  message: string;
  children: ReactNode;
}

/** Shows a message in place of its children if they fail, so the rest of the page keeps working. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
  override state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  override render() {
    if (!this.state.hasError) return this.props.children;
    return <p role="alert">{this.props.message}</p>;
  }
}
