import React, { Component, Suspense } from 'react';
import { Html } from '@react-three/drei';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { AvatarMartialArtist } from './AvatarMartialArtist';

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('MartialArtist ErrorBoundary caught error:', error, errorInfo);
  }
  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };
  render() {
    if (this.state.hasError) {
      return (
        <Html center position={[0, 1.2, 0]}>
          <div className="bg-slate-900/95 border border-rose-600/60 rounded-2xl p-5 text-center shadow-2xl backdrop-blur-md w-72 flex flex-col items-center gap-3 select-none">
            <div className="w-10 h-10 rounded-full bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Model Load Failed</h3>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                {this.state.error?.message || 'Unable to load instructor 3D asset.'}
              </p>
            </div>
            <button
              onClick={this.handleRetry}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition-all active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Load</span>
            </button>
          </div>
        </Html>
      );
    }
    return this.props.children;
  }
}

export const MartialArtist = () => {
  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <Html center position={[0, 1, 0]}>
            <div className="flex items-center gap-2 bg-slate-900/80 px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-slate-300 backdrop-blur-sm animate-pulse">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping" />
              <span>Loading Instructor...</span>
            </div>
          </Html>
        }
      >
        <AvatarMartialArtist />
      </Suspense>
    </ErrorBoundary>
  );
};


