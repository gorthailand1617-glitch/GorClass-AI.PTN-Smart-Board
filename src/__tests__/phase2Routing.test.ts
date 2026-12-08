import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, isChunkLoadError } from '../components/ErrorBoundary';

const ROOT_DIR = resolve(__dirname, '../..');
const APP_SOURCE = readFileSync(resolve(ROOT_DIR, 'src/App.tsx'), 'utf8');
const ERROR_BOUNDARY_SOURCE = readFileSync(
  resolve(ROOT_DIR, 'src/components/ErrorBoundary.tsx'),
  'utf8',
);

describe('Phase 2 Step 2.1: isChunkLoadError', () => {
  it('returns true for dynamic import and chunk load Error messages (case-insensitive)', () => {
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk app-vendor failed'))).toBe(true);
    expect(
      isChunkLoadError(
        new Error('Failed to fetch dynamically imported module: https://app.test/assets/StagePage.js'),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(
      isChunkLoadError(new Error('FAILED TO FETCH DYNAMICALLY IMPORTED MODULE')),
    ).toBe(true);
  });

  it('returns false for non-chunk Error messages and non-Error values', () => {
    expect(isChunkLoadError(new Error('Unexpected runtime failure'))).toBe(false);
    expect(isChunkLoadError(new Error(''))).toBe(false);
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false);
    expect(isChunkLoadError({ message: 'Loading chunk 0 failed' })).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError(500)).toBe(false);
  });
});

describe('Phase 2 Step 2.1: ErrorBoundary', () => {
  it('returns error state from static getDerivedStateFromError', () => {
    const boom = new Error('Failed to fetch dynamically imported module: /assets/ControllerPage.js');
    const derived = ErrorBoundary.getDerivedStateFromError(boom);

    expect(derived).toEqual({
      hasError: true,
      error: boom,
    });
    expect(isChunkLoadError(derived.error)).toBe(true);
  });

  it('initializes with clean state and resets via onReset without DOM', () => {
    const onReset = vi.fn();
    const boundary = new ErrorBoundary({ children: null, onReset });

    expect(boundary.state).toEqual({ hasError: false, error: null });

    const setStateSpy = vi.fn();
    boundary.setState = setStateSpy;

    // Trigger private reset handler in a pure Node environment
    (boundary as unknown as { handleReset: () => void }).handleReset();

    expect(setStateSpy).toHaveBeenCalledWith({ hasError: false, error: null });
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('keeps ErrorBoundary decoupled from react-router-dom and renders Thai fallback copy', () => {
    expect(ERROR_BOUNDARY_SOURCE).not.toMatch(/from\s+['"]react-router-dom['"]/);
    expect(ERROR_BOUNDARY_SOURCE).toContain('<a');
    expect(ERROR_BOUNDARY_SOURCE).toContain('href="/"');
    expect(ERROR_BOUNDARY_SOURCE).toContain('เกิดข้อผิดพลาดในการโหลดหน้าจอ');
    expect(ERROR_BOUNDARY_SOURCE).toContain('ลองใหม่');
    expect(ERROR_BOUNDARY_SOURCE).toContain('โหลดหน้าใหม่');
    expect(ERROR_BOUNDARY_SOURCE).toContain('กลับหน้าหลัก');
  });
});

describe('Phase 2 Step 2.1: App route-level lazy loading wiring', () => {
  it('lazy-loads all four route pages and wraps Routes in ErrorBoundary + Suspense', () => {
    expect(APP_SOURCE).not.toMatch(/^import\s+\{[^}]*\}\s+from\s+['"]\.\/pages\//m);
    expect(APP_SOURCE).toContain("import('./pages/LandingPage')");
    expect(APP_SOURCE).toContain("import('./pages/ControllerPage')");
    expect(APP_SOURCE).toContain("import('./pages/StagePage')");
    expect(APP_SOURCE).toContain("import('./pages/StudentPage')");
    expect(APP_SOURCE).toContain('RouteLoadingFallback');
    expect(APP_SOURCE).toContain('กำลังโหลดหน้าจอ...');
    expect(APP_SOURCE).toContain('<ErrorBoundary>');
    expect(APP_SOURCE).toContain('<Suspense fallback={<RouteLoadingFallback />}>');
    expect(APP_SOURCE).toContain('export function App()');
    expect(APP_SOURCE).toContain('export default App;');
  });
});
