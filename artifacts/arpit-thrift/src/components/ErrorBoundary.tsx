import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    console.error("[ErrorBoundary] caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-white px-4 text-center">
          <h1 className="text-5xl font-black tracking-tighter uppercase mb-4">
            Something went wrong
          </h1>
          <p className="text-gray-500 mb-8 max-w-md">
            An unexpected error occurred. Please refresh the page or go back to the homepage.
          </p>
          <div className="flex gap-4">
            <button
              onClick={() => window.location.reload()}
              className="h-12 px-8 bg-black text-white font-bold uppercase tracking-wider text-sm hover:bg-gray-900"
            >
              Refresh Page
            </button>
            <a
              href="/"
              className="h-12 px-8 border border-black text-black font-bold uppercase tracking-wider text-sm flex items-center hover:bg-gray-50"
            >
              Go Home
            </a>
          </div>
          {import.meta.env.DEV && this.state.error && (
            <pre className="mt-8 text-left text-xs text-red-600 bg-red-50 border border-red-200 p-4 max-w-2xl overflow-auto rounded">
              {this.state.error.toString()}
            </pre>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
