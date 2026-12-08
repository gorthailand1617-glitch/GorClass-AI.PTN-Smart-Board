import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_LOAD_ERROR_PATTERN =
  /chunkloaderror|loading chunk|failed to fetch dynamically imported module|importing a module script failed/i;

/**
 * Returns true when an error indicates a failed dynamic route/chunk import
 * (e.g. after a new deployment or transient network drop).
 */
export function isChunkLoadError(err: unknown): boolean {
  return err instanceof Error && CHUNK_LOAD_ERROR_PATTERN.test(err.message);
}

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onReset?: () => void;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Route-level React ErrorBoundary with Thai dark-slate recovery UI.
 * Uses a plain anchor `<a href="/">` instead of react-router-dom `<Link>`
 * so it remains safe even if the router context itself fails.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, errorInfo);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const chunkError = isChunkLoadError(this.state.error);

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <span aria-hidden="true" className="text-lg font-bold">
                !
              </span>
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-100">
                เกิดข้อผิดพลาดในการโหลดหน้าจอ
              </h1>
              <p className="text-sm text-slate-400">
                {chunkError
                  ? 'ตรวจพบการอัปเดตเวอร์ชันใหม่หรือการเชื่อมต่อสะดุดระหว่างโหลดหน้าจอ กรุณากด "โหลดหน้าใหม่" เพื่อดึงไฟล์ล่าสุด'
                  : 'ระบบไม่สามารถแสดงผลหน้านี้ได้ชั่วคราว คุณสามารถลองใหม่อีกครั้งหรือกลับไปหน้าหลัก'}
              </p>
            </div>
          </div>

          {this.state.error?.message && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-400 break-words font-mono">
              {this.state.error.message}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center rounded-xl bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              ลองใหม่
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              โหลดหน้าใหม่
            </button>
            <a
              href="/"
              className="inline-flex items-center justify-center rounded-xl border border-slate-800 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 transition-colors"
            >
              กลับหน้าหลัก
            </a>
          </div>
        </div>
      </div>
    );
  }
}
