import { useEffect, useRef } from 'react';
import { isSafeMediaImageSrc, isValidYouTubeId, parseMediaUrl } from '../lib/mediaParser';
import type { MediaPayload } from '../types';
import { WhiteboardCanvas } from './WhiteboardCanvas';

interface StageMediaViewProps {
  media: MediaPayload;
}

export function StageMediaView({ media }: StageMediaViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastCmdNonceRef = useRef<number>(0);

  useEffect(() => {
    if (media.mediaType !== 'youtube' || !media.ytCommand) return;
    if (media.ytCommand.nonce === lastCmdNonceRef.current) return;
    lastCmdNonceRef.current = media.ytCommand.nonce;

    const win = iframeRef.current?.contentWindow;
    if (!win) return;

    const func =
      media.ytCommand.action === 'play'
        ? 'playVideo'
        : media.ytCommand.action === 'pause'
          ? 'pauseVideo'
          : 'seekTo';
    const args = media.ytCommand.action === 'seek' ? [media.ytCommand.seconds ?? 0, true] : [];

    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com',
    );
  }, [media]);

  if (media.mediaType === 'image' || media.mediaType === 'pdf_slide') {
    const safeSrc = isSafeMediaImageSrc(media.url) ? media.url : null;
    if (!safeSrc) {
      return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-8 text-center text-rose-200">
          ไม่สามารถแสดงสื่อภาพนี้ได้ (URL ไม่ปลอดภัย)
        </div>
      );
    }

    return (
      <div className="relative flex h-full w-full max-w-6xl flex-col items-center justify-center gap-3">
        <div className="flex w-full items-center justify-between px-2 text-xs font-semibold text-slate-300">
          <span className="truncate">{media.title}</span>
          {typeof media.slideIndex === 'number' && typeof media.slideCount === 'number' && (
            <span className="rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 font-mono text-cyan-200">
              สไลด์ {media.slideIndex + 1} / {media.slideCount}
            </span>
          )}
        </div>
        <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-black shadow-2xl">
          <WhiteboardCanvas
            strokes={media.annotations ?? []}
            background="dark"
            interactive={false}
            overlayMode
            backgroundImageUrl={safeSrc}
            className="h-full w-full"
          />
        </div>
      </div>
    );
  }

  if (media.mediaType === 'youtube') {
    if (!isValidYouTubeId(media.videoId)) {
      return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-8 text-center text-rose-200">
          รหัสวิดีโอ YouTube ไม่ถูกต้อง
        </div>
      );
    }
    const ytEmbed = `https://www.youtube-nocookie.com/embed/${media.videoId}?enablejsapi=1&rel=0`;
    return (
      <div className="flex w-full max-w-6xl flex-col gap-3">
        <div className="px-2 text-sm font-bold text-cyan-200">{media.title}</div>
        <div className="aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-black shadow-2xl">
          <iframe
            ref={iframeRef}
            src={ytEmbed}
            title={media.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        </div>
      </div>
    );
  }

  // Defense-in-depth: re-validate embed URL on Stage before rendering iframe
  const parsed = parseMediaUrl(media.url);
  if (!parsed.ok || parsed.mediaType !== 'embed') {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-8 text-center text-rose-200">
        ลิงก์งานนำเสนอไม่ผ่านการตรวจสอบความปลอดภัย
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-6xl flex-col gap-3">
      <div className="px-2 text-sm font-bold text-cyan-200">{media.title}</div>
      <div className="aspect-video w-full overflow-hidden rounded-3xl border border-slate-800 bg-white shadow-2xl">
        <iframe
          src={parsed.embedUrl}
          title={media.title}
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full border-0"
        />
      </div>
    </div>
  );
}
