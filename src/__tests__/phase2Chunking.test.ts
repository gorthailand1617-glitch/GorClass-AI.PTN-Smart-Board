import { describe, expect, it } from 'vitest';

const viteConfigUrl = new URL('../../vite.config.ts', import.meta.url).href;
const { resolveManualChunk } = (await import(/* @vite-ignore */ viteConfigUrl)) as {
  resolveManualChunk: (id: string) => string | undefined;
};

describe('resolveManualChunk (Phase 2.2)', () => {
  it('routes pdfjs-dist modules to the pdfjs chunk for POSIX and Windows paths', () => {
    expect(resolveManualChunk('/repo/node_modules/pdfjs-dist/build/pdf.mjs')).toBe('pdfjs');
    expect(resolveManualChunk('E:\\repo\\node_modules\\pdfjs-dist\\build\\pdf.worker.mjs')).toBe(
      'pdfjs',
    );
  });

  it('routes firebase and @firebase modules to the firebase chunk for POSIX and Windows paths', () => {
    expect(resolveManualChunk('/repo/node_modules/firebase/app/dist/index.mjs')).toBe('firebase');
    expect(resolveManualChunk('/repo/node_modules/@firebase/firestore/dist/index.esm2017.js')).toBe(
      'firebase',
    );
    expect(
      resolveManualChunk('E:\\repo\\node_modules\\@firebase\\firestore\\dist\\index.js'),
    ).toBe('firebase');
  });

  it('routes @supabase modules to the supabase chunk for POSIX and Windows paths', () => {
    expect(resolveManualChunk('/repo/node_modules/@supabase/realtime-js/dist/main/index.js')).toBe(
      'supabase',
    );
    expect(
      resolveManualChunk('E:\\repo\\node_modules\\@supabase\\supabase-js\\dist\\module\\index.js'),
    ).toBe('supabase');
  });

  it('routes core react ecosystem packages to the react-vendor chunk', () => {
    expect(resolveManualChunk('/repo/node_modules/react/index.js')).toBe('react-vendor');
    expect(resolveManualChunk('E:\\repo\\node_modules\\react-dom\\client.js')).toBe('react-vendor');
    expect(resolveManualChunk('/repo/node_modules/react-router/dist/index.js')).toBe(
      'react-vendor',
    );
    expect(resolveManualChunk('E:\\repo\\node_modules\\react-router-dom\\dist\\index.js')).toBe(
      'react-vendor',
    );
    expect(resolveManualChunk('/repo/node_modules/scheduler/cjs/scheduler.production.js')).toBe(
      'react-vendor',
    );
  });

  it('returns undefined for src app files and unrelated packages', () => {
    expect(resolveManualChunk('/repo/src/App.tsx')).toBeUndefined();
    expect(resolveManualChunk('E:\\repo\\src\\components\\Board.tsx')).toBeUndefined();
    expect(resolveManualChunk('/repo/node_modules/lucide-react/dist/esm/icons/pen.js')).toBeUndefined();
    expect(resolveManualChunk('E:\\repo\\node_modules\\qrcode.react\\lib\\esm\\index.js')).toBeUndefined();
    expect(resolveManualChunk('/repo/node_modules/react-is/index.js')).toBeUndefined();
  });
});
