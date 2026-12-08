import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const ControllerPage = lazy(() =>
  import('./pages/ControllerPage').then((m) => ({ default: m.ControllerPage })),
);
const StagePage = lazy(() =>
  import('./pages/StagePage').then((m) => ({ default: m.StagePage })),
);
const StudentPage = lazy(() =>
  import('./pages/StudentPage').then((m) => ({ default: m.StudentPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div
          aria-hidden="true"
          className="h-9 w-9 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400"
        />
        <p className="text-sm text-slate-300">กำลังโหลดหน้าจอ...</p>
      </div>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/controller" element={<ControllerPage />} />
            <Route path="/stage" element={<StagePage />} />
            <Route path="/stage/:pin" element={<StagePage />} />
            <Route path="/join" element={<StudentPage />} />
            <Route path="/join/:pin" element={<StudentPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
