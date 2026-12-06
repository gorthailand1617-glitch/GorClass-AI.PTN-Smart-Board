import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ImagePlus, Layers, Palette, Trash2, X } from 'lucide-react';
import { sanitizeHexColor } from '../lib/canvasHelpers';
import { isSafeMediaImageSrc } from '../lib/mediaParser';
import type { BoardBgFit, WhiteboardBackground } from '../types';

export interface BoardBackgroundPatch {
  background?: WhiteboardBackground;
  backgroundColor?: string | undefined;
  backgroundImage?: string | undefined;
  backgroundFit?: BoardBgFit;
}

interface BoardBackgroundPopoverProps {
  background: WhiteboardBackground;
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundFit?: BoardBgFit;
  pageCount: number;
  onChangeBackground: (patch: BoardBackgroundPatch) => void;
  onUploadImageFile: (file: File) => Promise<void>;
  onApplyToAllPages: () => void;
}

const BASIC_TEMPLATE_OPTIONS: Array<{ id: WhiteboardBackground; label: string }> = [
  { id: 'dark', label: 'กระดานดำ' },
  { id: 'light', label: 'กระดานขาว' },
  { id: 'grid', label: 'ตารางกราฟ' },
  { id: 'lined', label: 'เส้นบรรทัด' },
  { id: 'dots', label: 'จุด Dot' },
  { id: 'venn', label: 'Venn Diagram' },
  { id: 'tchart', label: 'T-Chart' },
  { id: 'kwl', label: 'K-W-L Chart' },
];

const BRAINSTORM_TEMPLATE_OPTIONS: Array<{ id: WhiteboardBackground; label: string }> = [
  { id: 'swot', label: 'SWOT 4 ช่อง' },
  { id: 'fishbone', label: 'ผังก้างปลา' },
  { id: 'empathy', label: 'Empathy Map' },
  { id: 'exit_ticket', label: 'Exit Ticket' },
];

const THINKING_SCHOOL_TEMPLATE_OPTIONS: Array<{ id: WhiteboardBackground; label: string }> = [
  { id: 'circle_map', label: 'Circle Map' },
  { id: 'bubble_map', label: 'Bubble Map' },
  { id: 'double_bubble', label: 'Double Bubble' },
  { id: 'tree_map', label: 'Tree Map' },
  { id: 'brace_map', label: 'Brace Map' },
  { id: 'flow_map', label: 'Flow Map' },
  { id: 'multi_flow', label: 'Multi-Flow' },
  { id: 'bridge_map', label: 'Bridge Map' },
  { id: 'six_hats', label: 'หมวก 6 ใบ' },
  { id: 'pmi', label: 'PMI Chart' },
  { id: 'frayer', label: 'Frayer Model' },
  { id: 'story_map', label: 'Story Map' },
];

const TEMPLATE_OPTIONS = [
  ...BASIC_TEMPLATE_OPTIONS,
  ...BRAINSTORM_TEMPLATE_OPTIONS,
  ...THINKING_SCHOOL_TEMPLATE_OPTIONS,
];

const BOARD_COLOR_PRESETS: Array<{ color: string; label: string }> = [
  { color: '#090D16', label: 'ดำสนิท' },
  { color: '#14532d', label: 'เขียวกระดานดำ' },
  { color: '#0f172a', label: 'กรมท่า' },
  { color: '#f8fafc', label: 'ขาวสว่าง' },
  { color: '#fefce8', label: 'ครีมถนอมสายตา' },
  { color: '#e0f2fe', label: 'ฟ้าพาสเทล' },
  { color: '#dcfce7', label: 'มิ้นต์อ่อน' },
  { color: '#e2e8f0', label: 'เทาอ่อน' },
];

export function BoardBackgroundPopover({
  background,
  backgroundColor,
  backgroundImage,
  backgroundFit = 'cover',
  pageCount,
  onChangeBackground,
  onUploadImageFile,
  onApplyToAllPages,
}: BoardBackgroundPopoverProps) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{
    left: number;
    bottom: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const updatePopoverPos = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(384, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    const maxHeight = Math.max(220, rect.top - 24);
    setPopoverPos({ left, bottom, width, maxHeight });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePopoverPos();
    const handlePointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return;
      const inTrigger = containerRef.current?.contains(e.target) ?? false;
      const inPopover = popoverRef.current?.contains(e.target) ?? false;
      if (!inTrigger && !inPopover) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePopoverPos);
    window.addEventListener('scroll', updatePopoverPos, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePopoverPos);
      window.removeEventListener('scroll', updatePopoverPos, true);
    };
  }, [open, updatePopoverPos]);

  const safeBgImg =
    backgroundImage && isSafeMediaImageSrc(backgroundImage) ? backgroundImage : undefined;
  const safeHex = sanitizeHexColor(backgroundColor);
  const expandedHex =
    safeHex && safeHex.length === 4
      ? `#${safeHex[1]}${safeHex[1]}${safeHex[2]}${safeHex[2]}${safeHex[3]}${safeHex[3]}`
      : safeHex;
  const effectiveSwatchColor = expandedHex ?? (background === 'dark' ? '#090D16' : '#f8fafc');
  const activeTemplateLabel =
    TEMPLATE_OPTIONS.find((opt) => opt.id === background)?.label ?? 'พื้นหลัง';

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await onUploadImageFile(file);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="ปรับแต่งพื้นหลังกระดาน"
        title={`พื้นหลังกระดาน (${safeBgImg ? 'รูปภาพ' : activeTemplateLabel})`}
        className={`inline-flex items-center gap-1 rounded-xl border p-1.5 text-xs font-bold transition ${
          open
            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
            : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
        }`}
      >
        <span
          className="h-3.5 w-3.5 shrink-0 overflow-hidden rounded border border-white/40"
          style={safeBgImg ? undefined : { backgroundColor: effectiveSwatchColor }}
        >
          {safeBgImg && (
            <img src={safeBgImg} alt="" aria-hidden="true" className="h-full w-full object-cover" />
          )}
        </span>
        <Palette className="h-3.5 w-3.5 text-cyan-300" />
      </button>

      {open &&
        popoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              left: popoverPos.left,
              bottom: popoverPos.bottom,
              width: popoverPos.width,
              maxHeight: popoverPos.maxHeight,
            }}
            className="fixed z-50 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/95 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-xl"
          >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 font-bold text-cyan-200">
              <Palette className="h-4 w-4 text-cyan-400" />
              ปรับแต่งพื้นหลังกระดาน
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="ปิดหน้าต่างพื้นหลัง"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 space-y-3.5">
            {/* 1. Custom Board Color */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">สีพื้นหลังกระดาน</span>
                {backgroundColor && (
                  <button
                    type="button"
                    onClick={() => onChangeBackground({ backgroundColor: undefined })}
                    className="text-[10px] font-semibold text-cyan-300 hover:underline"
                  >
                    สีเริ่มต้น
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {BOARD_COLOR_PRESETS.map(({ color, label }) => {
                  const selected =
                    backgroundColor?.toLowerCase() === color.toLowerCase();
                  return (
                    <button
                      key={color}
                      type="button"
                      title={label}
                      onClick={() => onChangeBackground({ backgroundColor: color })}
                      className={`flex h-6 w-6 items-center justify-center rounded-lg border transition ${
                        selected
                          ? 'scale-110 border-cyan-300 ring-2 ring-cyan-400/50'
                          : 'border-slate-600 hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                    >
                      {selected && (
                        <Check
                          className={`h-3.5 w-3.5 ${
                            color === '#f8fafc' ||
                            color === '#fefce8' ||
                            color === '#e0f2fe' ||
                            color === '#dcfce7' ||
                            color === '#e2e8f0'
                              ? 'text-slate-900'
                              : 'text-white'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
                <label
                  title="เลือกสีพื้นหลังอิสระ"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-slate-600"
                >
                  <input
                    type="color"
                    value={effectiveSwatchColor}
                    onChange={(e) => onChangeBackground({ backgroundColor: e.target.value })}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span>กำหนดเอง</span>
                </label>
              </div>
            </div>

            {/* 2. Teaching Templates */}
            <div>
              <div className="mb-1.5 text-[11px] font-bold text-slate-300">
                ลายเส้นและเทมเพลตการสอน
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {BASIC_TEMPLATE_OPTIONS.map((opt) => {
                  const active = background === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'dark' || opt.id === 'light') {
                          onChangeBackground({ background: opt.id, backgroundColor: undefined });
                        } else {
                          onChangeBackground({ background: opt.id });
                        }
                      }}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 mb-1.5 text-[11px] font-bold text-amber-300">
                เทมเพลต Brainstorm พร้อมคำแนะนำ
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {BRAINSTORM_TEMPLATE_OPTIONS.map((opt) => {
                  const active = background === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeBackground({ background: opt.id })}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-amber-400/40 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 mb-1.5 text-[11px] font-bold text-emerald-300">
                ผังสอนคิด Thinking School & 8 กลุ่มสาระ
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {THINKING_SCHOOL_TEMPLATE_OPTIONS.map((opt) => {
                  const active = background === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeBackground({ background: opt.id })}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-emerald-400/40 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Custom Background Image */}
            <div className="border-t border-slate-800 pt-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">
                  รูปภาพพื้นหลัง (Wallpaper)
                </span>
                {safeBgImg && (
                  <button
                    type="button"
                    onClick={() => onChangeBackground({ backgroundImage: undefined })}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300 hover:text-rose-200"
                  >
                    <Trash2 className="h-3 w-3" />
                    ลบรูป
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-bold text-indigo-100 hover:bg-indigo-500/25 disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-indigo-300" />
                  {uploading
                    ? 'กำลังปรับขนาดรูป...'
                    : safeBgImg
                      ? 'เปลี่ยนรูปพื้นหลัง'
                      : 'อัปโหลดรูปพื้นหลัง'}
                </button>

                {safeBgImg && (
                  <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-0.5">
                    {(
                      [
                        { id: 'cover', label: 'เต็มจอ' },
                        { id: 'contain', label: 'พอดีจอ' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeBackground({ backgroundFit: opt.id })}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          backgroundFit === opt.id
                            ? 'bg-cyan-500 text-slate-950'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {safeBgImg && (
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-1.5">
                  <img
                    src={safeBgImg}
                    alt="ตัวอย่างภาพพื้นหลัง"
                    className="h-10 w-16 rounded-lg border border-slate-700 object-cover"
                  />
                  <span className="text-[10px] text-slate-400">
                    ซิงก์รูปพื้นหลังไปแสดงบนจอ Stage อัตโนมัติ
                  </span>
                </div>
              )}
            </div>

            {/* 4. Apply to All Pages */}
            {pageCount > 1 && (
              <div className="border-t border-slate-800 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onApplyToAllPages();
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 py-2 text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/25"
                >
                  <Layers className="h-3.5 w-3.5" />
                  ใช้พื้นหลังนี้กับทุกหน้า ({pageCount} หน้า)
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
