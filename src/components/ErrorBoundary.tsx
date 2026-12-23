import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error && parsed.operationType) {
        readable = `Database access error during ${parsed.operationType} on ${parsed.path ?? 'resource'}: ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('LEQIR ALBUM ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F4EF] text-[#292826] flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full bg-white border border-[#E8E0D6] p-10">
            <p className="text-xs tracking-[0.18em] text-[#66615A] mb-3">LEQIR ALBUM</p>
            <h1 className="font-serif text-3xl font-normal mb-4">
              Something interrupted your studio session
            </h1>
            <p className="text-sm text-[#66615A] leading-relaxed mb-8">{this.state.message}</p>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.href = '/';
                }}
                className="px-6 py-2.5 bg-[#292826] text-white text-sm hover:bg-[#3d3b38] transition-colors cursor-pointer"
              >
                Return Home
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-6 py-2.5 border border-[#292826]/20 text-[#292826] text-sm hover:border-[#292826] transition-colors cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
