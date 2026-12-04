import { useState, type ChangeEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Link2,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  SkipForward,
  Upload,
  Youtube,
} from 'lucide-react';
import { compressImageFileToDataUrl, parseMediaUrl } from '../lib/mediaParser';
import { renderPdfToSlides } from '../lib/pdfSlides';
import type { MediaPayload, WhiteboardStroke } from '../types';
import { WhiteboardCanvas } from './WhiteboardCanvas';

interface MediaPresenterPanelProps {
  activeMedia: MediaPayload | null;
  onPublishMedia: (payload: MediaPayload) => void;
}

export function MediaPresenterPanel({ activeMedia, onPublishMedia }: MediaPresenterPanelProps) {
  const [subTab, setSubTab] = useState<'slides' | 'youtube' | 'embed'>('slides');
  const [slides, setSlides] = useState<Array<{ title: string; dataUrl: string }>>([]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [annotateOnSlide, setAnnotateOnSlide] = useState(false);

  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [embedUrl, setEmbedUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setIsProcessing(true);

    try {
      const firstFile = files[0];
      if (firstFile.type === 'application/pdf' || firstFile.name.toLowerCase().endsWith('.pdf')) {
        setProgressLabel('กำลังแปลงหน้าสไลด์ PDF...');
        const rendered = await renderPdfToSlides(firstFile, 30, (cur, total) => {
          setProgressLabel(`กำลังแปลงหน้าสไลด์ PDF ${cur}/${total}...`);
        });
        if (rendered.length === 0) {
          throw new Error('ไม่พบหน้าสไลด์ในไฟล์ PDF นี้');
        }
        const deck = rendered.map((r) => ({
          title: `${firstFile.name} (หน้า ${r.index + 1}/${rendered.length})`,
          dataUrl: r.dataUrl,
        }));
        setSlides(deck);
        setSlideIndex(0);
        onPublishMedia({
          mediaType: 'pdf_slide',
          title: firstFile.name,
          url: deck[0].dataUrl,
          slideIndex: 0,
          slideCount: deck.length,
          annotations: [],
        });
      } else {
        setProgressLabel('กำลังย่อขนาดภาพให้โหลดเร็วบนทีวี...');
        const items: Array<{ title: string; dataUrl: string }> = [];
        const fileList = Array.from(files).slice(0, 20);
        for (const file of fileList) {
          const dataUrl = await compressImageFileToDataUrl(file);
          items.push({ title: file.name, dataUrl });
        }
        setSlides(items);
        setSlideIndex(0);
        onPublishMedia({
          mediaType: 'image',
          title: items[0].title,
          url: items[0].dataUrl,
          slideIndex: 0,
          slideCount: items.length,
          annotations: [],
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถเปิดไฟล์นี้ได้');
    } finally {
      setIsProcessing(false);
      setProgressLabel(null);
      e.target.value = '';
    }
  };

  const handleSelectSlide = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= slides.length) return;
    setSlideIndex(nextIdx);
    const slide = slides[nextIdx];
    onPublishMedia({
      mediaType: slides.length > 1 ? 'pdf_slide' : 'image',
      title: slide.title,
      url: slide.dataUrl,
      slideIndex: nextIdx,
      slideCount: slides.length,
      annotations: [],
    });
  };

  const handleSendYouTube = () => {
    setErrorMsg(null);
    const parsed = parseMediaUrl(youtubeUrl);
    if (!parsed.ok || parsed.mediaType !== 'youtube') {
      setErrorMsg(parsed.ok ? 'กรุณาวางลิงก์ YouTube ที่ถูกต้อง' : parsed.error);
      return;
    }
    onPublishMedia({
      mediaType: 'youtube',
      title: customTitle.trim() || parsed.title,
      url: parsed.embedUrl,
      videoId: parsed.videoId,
      annotations: [],
    });
  };

  const handleYouTubeRemote = (action: 'play' | 'pause' | 'seek', seconds?: number) => {
    if (!activeMedia || activeMedia.mediaType !== 'youtube') return;
    const prevNonce = activeMedia.ytCommand?.nonce ?? 0;
    onPublishMedia({
      ...activeMedia,
      ytCommand: {
        action,
        seconds,
        nonce: prevNonce + 1,
      },
    });
  };

  const handleSendEmbed = () => {
    setErrorMsg(null);
    const parsed = parseMediaUrl(embedUrl);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }
    onPublishMedia({
      mediaType: parsed.mediaType,
      title: customTitle.trim() || parsed.title,
      url: parsed.embedUrl,
      videoId: parsed.videoId,
      annotations: [],
    });
  };

  const handleSlideAnnotationsChange = (nextStrokes: WhiteboardStroke[]) => {
    if (!activeMedia || (activeMedia.mediaType !== 'image' && activeMedia.mediaType !== 'pdf_slide')) {
      return;
    }
    onPublishMedia({
      ...activeMedia,
      annotations: nextStrokes,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-white">
            ฉายภาพ คลิป และสไลด์พรีเซนต์ขึ้นจอทีวี
          </h2>
          <p className="text-xs text-slate-400">
            PowerPoint แนะนำ Export เป็น PDF เพื่อเลื่อนสไลด์และเขียนปากกาทับได้ทันทีจากแท็บเล็ต
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'slides', label: 'ภาพ / สไลด์ PDF', icon: FileText },
            { id: 'youtube', label: 'คลิป YouTube', icon: Youtube },
            { id: 'embed', label: 'Canva / Slides / PPT', icon: Link2 },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setSubTab(id);
              setErrorMsg(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              subTab === id
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-medium text-rose-200">
          {errorMsg}
        </div>
      )}

      {subTab === 'slides' && (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950/70 p-5 text-center transition hover:border-cyan-400/60 hover:bg-slate-900">
            <Upload className="h-6 w-6 text-cyan-300" />
            <div className="text-sm font-bold text-white">
              {isProcessing ? progressLabel ?? 'กำลังประมวลผล...' : 'เลือกไฟล์รูปภาพ หรือ สไลด์ PDF'}
            </div>
            <div className="text-[11px] text-slate-400">
              รองรับ JPG, PNG, WebP (เลือกหลายรูปได้) และไฟล์ PDF สูงสุด 30 หน้า
            </div>
            <input
              type="file"
              accept="image/*,application/pdf,.pdf"
              multiple
              disabled={isProcessing}
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>

          {slides.length > 0 && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                  <ImageIcon className="h-4 w-4" />
                  สไลด์ {slideIndex + 1} / {slides.length}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnnotateOnSlide((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
                      annotateOnSlide
                        ? 'bg-amber-400 text-slate-950'
                        : 'border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    {annotateOnSlide ? 'กำลังเขียนทับสไลด์' : 'เขียนทับสไลด์'}
                  </button>
                  <button
                    type="button"
                    disabled={slideIndex <= 0}
                    onClick={() => handleSelectSlide(slideIndex - 1)}
                    className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-white hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={slideIndex >= slides.length - 1}
                    onClick={() => handleSelectSlide(slideIndex + 1)}
                    className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-white hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {annotateOnSlide &&
              activeMedia &&
              (activeMedia.mediaType === 'image' || activeMedia.mediaType === 'pdf_slide') ? (
                <WhiteboardCanvas
                  strokes={activeMedia.annotations ?? []}
                  background="dark"
                  interactive
                  backgroundImageUrl={activeMedia.url}
                  onStrokesChange={handleSlideAnnotationsChange}
                />
              ) : (
                <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-800 bg-black">
                  <img
                    src={slides[slideIndex]?.dataUrl}
                    alt={slides[slideIndex]?.title}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}

              {slides.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {slides.map((s, idx) => (
                    <button
                      key={`${s.title}-${idx}`}
                      type="button"
                      onClick={() => handleSelectSlide(idx)}
                      className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                        idx === slideIndex ? 'border-cyan-400' : 'border-slate-800 opacity-65 hover:opacity-100'
                      }`}
                    >
                      <img src={s.dataUrl} alt={s.title} className="h-full w-full object-cover" />
                      <span className="absolute bottom-0.5 right-1 rounded bg-black/75 px-1 font-mono text-[10px] text-white">
                        {idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'youtube' && (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="ชื่อคลิป (ไม่บังคับ)"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="วางลิงก์ https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
              className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleSendYouTube}
              className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-500"
            >
              ฉายคลิปขึ้นจอทีวี
            </button>
          </div>

          {activeMedia?.mediaType === 'youtube' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
              <span className="text-xs font-semibold text-slate-300">รีโมตควบคุมบนจอทีวี:</span>
              <button
                type="button"
                onClick={() => handleYouTubeRemote('play')}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <Play className="h-3.5 w-3.5" /> เล่น
              </button>
              <button
                type="button"
                onClick={() => handleYouTubeRemote('pause')}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-500"
              >
                <Pause className="h-3.5 w-3.5" /> หยุด
              </button>
              <button
                type="button"
                onClick={() => handleYouTubeRemote('seek', 0)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" /> เริ่มใหม่
              </button>
              <button
                type="button"
                onClick={() => handleYouTubeRemote('seek', 30)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <SkipForward className="h-3.5 w-3.5" /> ไป 0:30
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'embed' && (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <p className="text-xs text-slate-400">
            วางลิงก์แชร์/Embed จาก <strong>Canva</strong>, <strong>Google Slides</strong>, หรือ{' '}
            <strong>PowerPoint Online (OneDrive / SharePoint)</strong>
          </p>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="หัวข้อสไลด์ (ไม่บังคับ)"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={embedUrl}
              onChange={(e) => setEmbedUrl(e.target.value)}
              placeholder="https://docs.google.com/presentation/d/... หรือ https://www.canva.com/design/..."
              className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleSendEmbed}
              className="rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              แสดงงานนำเสนอบนทีวี
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
