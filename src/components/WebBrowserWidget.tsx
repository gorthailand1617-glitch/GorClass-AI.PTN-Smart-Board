import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  ExternalLink,
  Globe,
  Plus,
  RotateCw,
  Search,
} from 'lucide-react';
import {
  BROWSER_QUICK_BOOKMARKS,
  DEFAULT_BROWSER_URL,
  isInteractiveAppBrowserUrl,
  isLikelyFrameBlockedHost,
  parseBrowserUrl,
} from '../lib/mediaParser';
import type { WebBrowserData, WebBrowserViewMode } from '../types';

interface WebBrowserWidgetProps {
  data: WebBrowserData;
  interactive: boolean;
  onUpdate?: (next: WebBrowserData) => void;
}

function getDisplayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function WebBrowserWidget({ data, interactive, onUpdate }: WebBrowserWidgetProps) {
  const validated = parseBrowserUrl(data.url);
  let safeUrl = validated.ok ? validated.url : DEFAULT_BROWSER_URL;
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin !== 'null'
  ) {
    try {
      if (new URL(safeUrl).origin === window.location.origin) {
        safeUrl = DEFAULT_BROWSER_URL;
      }
    } catch {
      safeUrl = DEFAULT_BROWSER_URL;
    }
  }
  const safeTitle = (data.title || (validated.ok ? validated.title : 'Wikipedia ไทย')).slice(0, 120);
  const history =
    Array.isArray(data.history) && data.history.length > 0 ? data.history : [safeUrl];
  const historyIndex = Math.max(0, Math.min(history.length - 1, data.historyIndex ?? 0));
  const viewMode: WebBrowserViewMode =
    data.viewMode === 'interactive_app' || data.viewMode === 'scroll_sync'
      ? data.viewMode
      : isInteractiveAppBrowserUrl(safeUrl)
        ? 'interactive_app'
        : 'scroll_sync';
  const pageHeight =
    typeof data.pageHeight === 'number' && Number.isFinite(data.pageHeight)
      ? Math.max(900, Math.min(25_000, Math.round(data.pageHeight)))
      : 3200;
  const scrollY =
    typeof data.scrollY === 'number' && Number.isFinite(data.scrollY)
      ? Math.max(0, Math.min(pageHeight, Math.round(data.scrollY)))
      : 0;

  const [inputValue, setInputValue] = useState<string>(safeUrl);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBookmarks, setShowBookmarks] = useState<boolean>(false);

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const throttleTimerRef = useRef<number | null>(null);
  const trailingTimerRef = useRef<number | null>(null);
  const pendingScrollYRef = useRef<number>(scrollY);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const latestStateRef = useRef<WebBrowserData>({
    url: safeUrl,
    title: safeTitle,
    history,
    historyIndex,
    reloadNonce: data.reloadNonce ?? 0,
    viewMode,
    scrollY,
    pageHeight,
  });
  latestStateRef.current = {
    url: safeUrl,
    title: safeTitle,
    history,
    historyIndex,
    reloadNonce: data.reloadNonce ?? 0,
    viewMode,
    scrollY,
    pageHeight,
  };

  useEffect(() => {
    setInputValue(safeUrl);
    setErrorMsg(null);
  }, [safeUrl]);

  useEffect(() => {
    if (!interactive || viewMode !== 'scroll_sync') return;
    const el = scrollBoxRef.current;
    if (!el) return;
    if (throttleTimerRef.current !== null || trailingTimerRef.current !== null) return;
    if (Math.abs(el.scrollTop - scrollY) > 4) {
      el.scrollTop = scrollY;
    }
  }, [interactive, viewMode, scrollY, safeUrl]);

  const clearPendingScrollTimers = () => {
    if (throttleTimerRef.current !== null) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    if (trailingTimerRef.current !== null) {
      window.clearTimeout(trailingTimerRef.current);
      trailingTimerRef.current = null;
    }
    pendingScrollYRef.current = 0;
  };

  useEffect(() => {
    return () => {
      clearPendingScrollTimers();
    };
  }, []);

  const commitScrollSync = (nextScrollTop: number) => {
    const updater = onUpdateRef.current;
    const cur = latestStateRef.current;
    if (!updater || cur.viewMode !== 'scroll_sync') return;
    const clamped = Math.max(0, Math.min(cur.pageHeight ?? 3200, Math.round(nextScrollTop)));
    if (clamped === (cur.scrollY ?? 0)) return;
    updater({ ...cur, scrollY: clamped });
  };

  const handleContainerScroll = () => {
    if (!interactive || viewMode !== 'scroll_sync' || !scrollBoxRef.current) return;
    pendingScrollYRef.current = Math.round(scrollBoxRef.current.scrollTop);
    if (throttleTimerRef.current === null) {
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        commitScrollSync(pendingScrollYRef.current);
      }, 45);
    }
    if (trailingTimerRef.current !== null) {
      window.clearTimeout(trailingTimerRef.current);
    }
    trailingTimerRef.current = window.setTimeout(() => {
      trailingTimerRef.current = null;
      commitScrollSync(pendingScrollYRef.current);
    }, 120);
  };

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const frameBlocked = isLikelyFrameBlockedHost(safeUrl);

  const navigateTo = (rawInput: string, closeBookmarks = true) => {
    if (!interactive || !onUpdate) return;
    const parsed = parseBrowserUrl(rawInput);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }

    clearPendingScrollTimers();
    setErrorMsg(null);
    const trimmedBase = history.slice(0, historyIndex + 1);
    let nextHistory: string[];
    if (trimmedBase[trimmedBase.length - 1] === parsed.url) {
      nextHistory = trimmedBase.slice(-20);
    } else {
      nextHistory = [...trimmedBase, parsed.url].slice(-20);
    }
    const nextViewMode: WebBrowserViewMode = isInteractiveAppBrowserUrl(parsed.url)
      ? 'interactive_app'
      : 'scroll_sync';

    onUpdate({
      url: parsed.url,
      title: parsed.title,
      history: nextHistory,
      historyIndex: nextHistory.length - 1,
      reloadNonce: ((data.reloadNonce ?? 0) + 1) % 1_000_000,
      viewMode: nextViewMode,
      scrollY: 0,
      pageHeight: 3200,
    });
    if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
    setInputValue(parsed.url);
    if (closeBookmarks) setShowBookmarks(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigateTo(inputValue);
  };

  const handleStepHistory = (delta: -1 | 1) => {
    if (!interactive || !onUpdate) return;
    const nextIdx = historyIndex + delta;
    if (nextIdx < 0 || nextIdx >= history.length) return;
    const candidate = history[nextIdx];
    const parsed = parseBrowserUrl(candidate);
    if (!parsed.ok) return;
    clearPendingScrollTimers();
    setErrorMsg(null);
    const nextViewMode: WebBrowserViewMode = isInteractiveAppBrowserUrl(parsed.url)
      ? 'interactive_app'
      : 'scroll_sync';
    onUpdate({
      url: parsed.url,
      title: parsed.title,
      history,
      historyIndex: nextIdx,
      reloadNonce: data.reloadNonce ?? 0,
      viewMode: nextViewMode,
      scrollY: 0,
      pageHeight: 3200,
    });
    if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
  };

  const handleReload = () => {
    if (!interactive || !onUpdate) return;
    clearPendingScrollTimers();
    onUpdate({
      url: safeUrl,
      title: safeTitle,
      history,
      historyIndex,
      reloadNonce: ((data.reloadNonce ?? 0) + 1) % 1_000_000,
      viewMode,
      scrollY: 0,
      pageHeight,
    });
    if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
  };

  const handleToggleViewMode = () => {
    if (!interactive || !onUpdate) return;
    clearPendingScrollTimers();
    const nextMode: WebBrowserViewMode =
      viewMode === 'scroll_sync' ? 'interactive_app' : 'scroll_sync';
    onUpdate({
      url: safeUrl,
      title: safeTitle,
      history,
      historyIndex,
      reloadNonce: data.reloadNonce ?? 0,
      viewMode: nextMode,
      scrollY: 0,
      pageHeight,
    });
    if (scrollBoxRef.current) scrollBoxRef.current.scrollTop = 0;
  };

  const handleExtendPageHeight = () => {
    if (!interactive || !onUpdate) return;
    const nextHeight = Math.min(24_000, pageHeight + 1600);
    onUpdate({
      url: safeUrl,
      title: safeTitle,
      history,
      historyIndex,
      reloadNonce: data.reloadNonce ?? 0,
      viewMode: 'scroll_sync',
      scrollY,
      pageHeight: nextHeight,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-white/20 bg-transparent">
      {interactive ? (
        <div
          data-no-pan="true"
          className="flex flex-col gap-1.5 border-b border-white/15 bg-slate-950/75 px-2 pt-7 pb-1.5 backdrop-blur-md"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleStepHistory(-1)}
              disabled={!canGoBack}
              title="ย้อนกลับ"
              aria-label="ย้อนกลับ"
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleStepHistory(1)}
              disabled={!canGoForward}
              title="ไปต่อ"
              aria-label="ไปต่อ"
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              title="โหลดหน้านี้ใหม่"
              aria-label="โหลดหน้านี้ใหม่"
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>

            <form onSubmit={handleSubmit} className="flex min-w-0 flex-1 items-center gap-1">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 focus-within:border-cyan-400">
                <Globe className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="พิมพ์ URL (https://...) หรือคำค้นหา..."
                  aria-label="ที่อยู่เว็บไซต์หรือคำค้นหา"
                  className="w-full min-w-0 bg-transparent text-[11px] text-slate-100 placeholder-slate-500 outline-none"
                />
              </div>
              <button
                type="submit"
                title="เปิดเว็บไซต์ / ค้นหา"
                aria-label="ไป"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-sky-400"
              >
                <Search className="h-3 w-3" />
                <span className="hidden sm:inline">ไป</span>
              </button>
            </form>

            <button
              type="button"
              onClick={handleToggleViewMode}
              title={
                viewMode === 'scroll_sync'
                  ? 'กำลังซิงก์การเลื่อนเพจไปยังจอใหญ่ (คลิกเพื่อสลับเป็นโหมดแอปโต้ตอบเต็มกรอบ)'
                  : 'โหมดแอปโต้ตอบเต็มกรอบ (คลิกเพื่อเปิดซิงก์เลื่อนเพจไปยังจอใหญ่)'
              }
              aria-label="สลับโหมดซิงก์เลื่อนหน้าจอ"
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                viewMode === 'scroll_sync'
                  ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <ArrowUpDown className="h-3 w-3" />
              <span className="hidden md:inline">
                {viewMode === 'scroll_sync' ? 'ซิงก์เลื่อน' : 'โหมดแอป'}
              </span>
            </button>

            {viewMode === 'scroll_sync' && (
              <button
                type="button"
                onClick={handleExtendPageHeight}
                disabled={pageHeight >= 24_000}
                title={`ขยายความยาวพื้นที่เลื่อนเพจ (ปัจจุบัน ${pageHeight}px)`}
                aria-label="ขยายความยาวเพจ"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-white/15 bg-slate-900/60 px-1.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                <span>ยาว</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowBookmarks((v) => !v)}
              title="เว็บแนะนำสำหรับการสอน"
              aria-label="เว็บแนะนำสำหรับการสอน"
              className={`rounded-lg p-1.5 transition ${
                showBookmarks
                  ? 'bg-cyan-500/25 text-cyan-300'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
            </button>

            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="เปิดในแท็บใหม่"
              aria-label="เปิดในแท็บใหม่"
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-cyan-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          {showBookmarks && (
            <div className="flex flex-wrap items-center gap-1 border-t border-slate-800/90 pt-1.5">
              {BROWSER_QUICK_BOOKMARKS.map((bm) => (
                <button
                  key={bm.url}
                  type="button"
                  title={bm.hint}
                  onClick={() => navigateTo(bm.url, true)}
                  className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                    safeUrl === bm.url
                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                  }`}
                >
                  {bm.label}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/50 px-2 py-1 text-[11px] font-medium text-rose-200"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {frameBlocked && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[11px] text-amber-100">
              <span>
                เว็บไซต์นี้อาจไม่อนุญาตให้ฝังแสดงผลในกรอบกระดาน (X-Frame-Options) สามารถกดเปิดในแท็บใหม่ได้
              </span>
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-amber-300"
              >
                <ExternalLink className="h-3 w-3" />
                เปิดแท็บใหม่
              </a>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b border-white/15 bg-slate-950/65 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-1.5 font-semibold text-sky-300">
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{safeTitle}</span>
          </div>
          <span className="shrink-0 truncate font-mono text-[10px] text-slate-300">
            {getDisplayHost(safeUrl)}
          </span>
        </div>
      )}

      {viewMode === 'scroll_sync' ? (
        interactive ? (
          <div
            ref={scrollBoxRef}
            onScroll={handleContainerScroll}
            data-no-pan="true"
            className="relative flex-1 overflow-y-auto overflow-x-hidden bg-white"
          >
            <iframe
              key={`${safeUrl}::${data.reloadNonce ?? 0}::sync`}
              src={safeUrl}
              title={safeTitle}
              scrolling="no"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              referrerPolicy="no-referrer"
              allowFullScreen
              style={{ height: `${pageHeight}px` }}
              className="block w-full border-0 bg-white"
            />
          </div>
        ) : (
          <div className="relative flex-1 overflow-hidden bg-white">
            <iframe
              key={`${safeUrl}::${data.reloadNonce ?? 0}::sync`}
              src={safeUrl}
              title={safeTitle}
              scrolling="no"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              referrerPolicy="no-referrer"
              allowFullScreen
              style={{
                height: `${pageHeight}px`,
                transform: `translateY(-${scrollY}px)`,
              }}
              className="pointer-events-none block w-full border-0 bg-white will-change-transform"
            />
          </div>
        )
      ) : (
        <div className="relative flex-1 overflow-hidden bg-white">
          <iframe
            key={`${safeUrl}::${data.reloadNonce ?? 0}::app`}
            src={safeUrl}
            title={safeTitle}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
            referrerPolicy="no-referrer"
            allowFullScreen
            className={`h-full w-full border-0 bg-white ${interactive ? '' : 'pointer-events-none'}`}
          />
        </div>
      )}
    </div>
  );
}
