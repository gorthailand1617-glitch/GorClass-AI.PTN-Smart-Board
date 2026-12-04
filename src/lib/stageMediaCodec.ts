import type { StageState } from '../types';
import { isSafeMediaImageSrc } from './mediaParser';

export const MEDIA_REF_PREFIX = 'mref:';
const INLINE_DEDUP_MIN_LEN = 2048;
const MAX_MEDIA_CACHE_ENTRIES = 60;

export function isMediaRef(val: unknown): val is string {
  return typeof val === 'string' && val.startsWith(MEDIA_REF_PREFIX);
}

/**
 * Fast deterministic dual-32-bit FNV-1a + length fingerprint for deduplicating
 * base64 data-URLs across high-frequency Broadcast frames.
 */
export function hashMediaDataUrl(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < dataUrl.length; i += 1) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${MEDIA_REF_PREFIX}${h1.toString(36)}_${h2.toString(36)}_${dataUrl.length}`;
}

function cacheSetBounded(cache: Map<string, string>, ref: string, dataUrl: string, maxEntries: number): void {
  if (cache.has(ref)) {
    cache.delete(ref);
  }
  cache.set(ref, dataUrl);
  while (cache.size > maxEntries) {
    const oldest = cache.keys().next().value;
    if (!oldest) break;
    cache.delete(oldest);
  }
}

function shouldDeduplicateDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.startsWith('data:image/') &&
    val.length > INLINE_DEDUP_MIN_LEN &&
    isSafeMediaImageSrc(val)
  );
}

/**
 * Extracts and caches large inline `data:image/*` blobs from a `StageState`,
 * returning all referenced content hashes.
 */
export function extractMediaBlobs(
  stage: StageState,
  cache: Map<string, string>,
  maxEntries = MAX_MEDIA_CACHE_ENTRIES,
): Set<string> {
  const refs = new Set<string>();
  const record = (val: unknown) => {
    if (!shouldDeduplicateDataUrl(val)) return;
    const ref = hashMediaDataUrl(val);
    refs.add(ref);
    cacheSetBounded(cache, ref, val, maxEntries);
  };

  if (stage.payload.kind === 'canvas') {
    for (const pg of stage.payload.data.pages) {
      record(pg.backgroundImage);
      for (const item of pg.items) {
        if (item.data.kind === 'image' || item.data.kind === 'pdf_slide') {
          record(item.data.url);
        }
      }
    }
  } else if (stage.payload.kind === 'media') {
    record(stage.payload.data.url);
  } else if (stage.payload.kind === 'whiteboard') {
    record(stage.payload.data.backgroundImage);
  }

  return refs;
}

/**
 * Produces a lightweight `StageState` clone with large `data:image/*` strings
 * replaced by `mref:...` content hashes, plus any blobs not yet in `knownRefs`.
 */
export function dehydrateStageForBroadcast(
  stage: StageState,
  knownRefs: Set<string>,
): { compactStage: StageState; newBlobs: Array<{ ref: string; dataUrl: string }> } {
  const newBlobs: Array<{ ref: string; dataUrl: string }> = [];
  const seenNew = new Set<string>();

  const toRef = (val: string | undefined): string | undefined => {
    if (!shouldDeduplicateDataUrl(val)) return val;
    const ref = hashMediaDataUrl(val);
    if (!knownRefs.has(ref) && !seenNew.has(ref)) {
      seenNew.add(ref);
      newBlobs.push({ ref, dataUrl: val });
    }
    return ref;
  };

  if (stage.payload.kind === 'canvas') {
    const compactPages = stage.payload.data.pages.map((pg) => ({
      ...pg,
      ...(pg.backgroundImage !== undefined ? { backgroundImage: toRef(pg.backgroundImage) } : {}),
      items: pg.items.map((it) => {
        if (it.data.kind === 'image' || it.data.kind === 'pdf_slide') {
          return {
            ...it,
            data: {
              ...it.data,
              url: toRef(it.data.url) ?? '',
            },
          };
        }
        return it;
      }),
    }));

    return {
      compactStage: {
        ...stage,
        payload: {
          kind: 'canvas',
          data: {
            ...stage.payload.data,
            pages: compactPages,
          },
        },
      },
      newBlobs,
    };
  }

  if (stage.payload.kind === 'media') {
    return {
      compactStage: {
        ...stage,
        payload: {
          kind: 'media',
          data: {
            ...stage.payload.data,
            url: toRef(stage.payload.data.url) ?? '',
          },
        },
      },
      newBlobs,
    };
  }

  if (stage.payload.kind === 'whiteboard' && stage.payload.data.backgroundImage !== undefined) {
    return {
      compactStage: {
        ...stage,
        payload: {
          kind: 'whiteboard',
          data: {
            ...stage.payload.data,
            backgroundImage: toRef(stage.payload.data.backgroundImage),
          },
        },
      },
      newBlobs,
    };
  }

  return { compactStage: stage, newBlobs };
}

function findMatchingFallbackUrl(
  ref: string,
  fallbackStage: StageState | null | undefined,
): string | undefined {
  if (!fallbackStage) return undefined;
  if (fallbackStage.payload.kind === 'canvas') {
    for (const pg of fallbackStage.payload.data.pages) {
      if (
        shouldDeduplicateDataUrl(pg.backgroundImage) &&
        hashMediaDataUrl(pg.backgroundImage) === ref
      ) {
        return pg.backgroundImage;
      }
      for (const it of pg.items) {
        if (
          (it.data.kind === 'image' || it.data.kind === 'pdf_slide') &&
          shouldDeduplicateDataUrl(it.data.url) &&
          hashMediaDataUrl(it.data.url) === ref
        ) {
          return it.data.url;
        }
      }
    }
  } else if (fallbackStage.payload.kind === 'media') {
    const url = fallbackStage.payload.data.url;
    if (shouldDeduplicateDataUrl(url) && hashMediaDataUrl(url) === ref) {
      return url;
    }
  } else if (fallbackStage.payload.kind === 'whiteboard') {
    const bg = fallbackStage.payload.data.backgroundImage;
    if (shouldDeduplicateDataUrl(bg) && hashMediaDataUrl(bg) === ref) {
      return bg;
    }
  }
  return undefined;
}

/**
 * Re-hydrates any `mref:...` strings inside a Broadcast `StageState` using `cache`
 * (or matching blobs in `fallbackStage`). Never leaves raw `mref:` strings in image URLs.
 */
export function hydrateStageFromCache(
  stage: StageState,
  cache: Map<string, string>,
  fallbackStage?: StageState | null,
): { hydratedStage: StageState; missingRefs: string[] } {
  const missingSet = new Set<string>();

  const resolveUrl = (val: string | undefined): string | undefined => {
    if (!isMediaRef(val)) return val;
    const cached = cache.get(val);
    if (cached && isSafeMediaImageSrc(cached)) {
      return cached;
    }
    const fallback = findMatchingFallbackUrl(val, fallbackStage);
    if (fallback && isSafeMediaImageSrc(fallback)) {
      cacheSetBounded(cache, val, fallback, MAX_MEDIA_CACHE_ENTRIES);
      return fallback;
    }
    missingSet.add(val);
    return '';
  };

  if (stage.payload.kind === 'canvas') {
    const hydratedPages = stage.payload.data.pages.map((pg) => ({
      ...pg,
      ...(pg.backgroundImage !== undefined
        ? { backgroundImage: resolveUrl(pg.backgroundImage) }
        : {}),
      items: pg.items.map((it) => {
        if (it.data.kind === 'image' || it.data.kind === 'pdf_slide') {
          return {
            ...it,
            data: {
              ...it.data,
              url: resolveUrl(it.data.url) ?? '',
            },
          };
        }
        return it;
      }),
    }));

    return {
      hydratedStage: {
        ...stage,
        payload: {
          kind: 'canvas',
          data: {
            ...stage.payload.data,
            pages: hydratedPages,
          },
        },
      },
      missingRefs: Array.from(missingSet),
    };
  }

  if (stage.payload.kind === 'media') {
    return {
      hydratedStage: {
        ...stage,
        payload: {
          kind: 'media',
          data: {
            ...stage.payload.data,
            url: resolveUrl(stage.payload.data.url) ?? '',
          },
        },
      },
      missingRefs: Array.from(missingSet),
    };
  }

  if (stage.payload.kind === 'whiteboard' && stage.payload.data.backgroundImage !== undefined) {
    return {
      hydratedStage: {
        ...stage,
        payload: {
          kind: 'whiteboard',
          data: {
            ...stage.payload.data,
            backgroundImage: resolveUrl(stage.payload.data.backgroundImage),
          },
        },
      },
      missingRefs: Array.from(missingSet),
    };
  }

  return { hydratedStage: stage, missingRefs: [] };
}
