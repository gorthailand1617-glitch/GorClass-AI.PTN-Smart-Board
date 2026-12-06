import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Maximize2, Plus, Type, Underline } from 'lucide-react';
import type { TextAlign, TextBgStyle, TextBoxData, TextFontFamily } from '../types';

export interface TextFormatFloatingBarProps {
  visible: boolean;
  placementMode: boolean;
  anchorBox?: { x: number; y: number; w: number; h: number } | null;
  boardContainerRef: React.RefObject<HTMLDivElement | null>;
  style: Omit<TextBoxData, 'text'>;
  presetColors: string[];
  onUpdateStyle: (patch: Partial<Omit<TextBoxData, 'text'>>) => void;
  onPlaceCenter: () => void;
  onOpenComposer?: () => void;
  onDuplicate?: () => void;
  onDone: () => void;
}

const FONT_SIZE_PRESETS = [16, 20, 24, 28, 32, 40, 48, 64, 80, 96];

function normalizeHex6(raw: string): string {
  const m3 = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(raw.trim());
  if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`;
  return /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : '#22d3ee';
}

export function TextFormatFloatingBar({
  visible,
  placementMode,
  anchorBox,
  boardContainerRef,
  style,
  presetColors,
  onUpdateStyle,
  onPlaceCenter,
  onOpenComposer,
  onDuplicate,
  onDone,
}: TextFormatFloatingBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: 16,
    top: 16,
    ready: false,
  });

  const updatePosition = () => {
    if (!visible) return;
    const barEl = barRef.current;
    const barW = barEl?.offsetWidth || 560;
    const barH = barEl?.offsetHeight || 48;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    const boardRect = boardContainerRef.current?.getBoundingClientRect();
    if (!boardRect || boardRect.width <= 0 || boardRect.height <= 0) {
      setPos({
        left: Math.max(margin, Math.round((vw - barW) / 2)),
        top: Math.max(margin, vh - barH - 96),
        ready: true,
      });
      return;
    }

    let left: number;
    let top: number;

    if (placementMode || !anchorBox) {
      left = boardRect.left + boardRect.width / 2 - barW / 2;
      top = boardRect.top + 14;
    } else {
      const boxLeft = boardRect.left + anchorBox.x * boardRect.width;
      const boxRight = boxLeft + anchorBox.w * boardRect.width;
      const boxTop = boardRect.top + anchorBox.y * boardRect.height;
      const boxBottom = boxTop + anchorBox.h * boardRect.height;
      const boxCenterX = (boxLeft + boxRight) / 2;

      left = boxCenterX - barW / 2;

      // Account for CanvasItemFrame's floating drag bar (-top-6 when y >= 0.05, else -bottom-6)
      const dragHeaderGap = 34;
      const aboveTop = boxTop - barH - dragHeaderGap;
      if (anchorBox.y >= 0.05 && aboveTop >= margin) {
        top = aboveTop;
      } else {
        const belowGap = anchorBox.y < 0.05 ? dragHeaderGap : 10;
        top = boxBottom + belowGap;
      }
    }

    const maxLeft = Math.max(margin, vw - barW - margin);
    const maxTop = Math.max(margin, vh - barH - margin);
    setPos({
      left: Math.round(Math.max(margin, Math.min(maxLeft, left))),
      top: Math.round(Math.max(margin, Math.min(maxTop, top))),
      ready: true,
    });
  };

  useLayoutEffect(() => {
    if (!visible) return;
    updatePosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, placementMode, anchorBox?.x, anchorBox?.y, anchorBox?.w, anchorBox?.h]);

  useEffect(() => {
    if (!visible) return;
    const onViewportChange = () => updatePosition();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updatePosition()) : null;
    if (observer && boardContainerRef.current) observer.observe(boardContainerRef.current);
    if (observer && barRef.current) observer.observe(barRef.current);

    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, placementMode, anchorBox?.x, anchorBox?.y, anchorBox?.w, anchorBox?.h]);

  if (!visible || typeof document === 'undefined') return null;

  const fontSizeOptions = Array.from(new Set([...FONT_SIZE_PRESETS, style.fontSize])).sort(
    (a, b) => a - b
  );

  const keepTextareaFocus = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
  };

  return createPortal(
    <div
      ref={barRef}
      role="toolbar"
      aria-label="แถบเครื่องมือจัดรูปแบบตัวอักษร"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        zIndex: 75,
        opacity: pos.ready ? 1 : 0,
      }}
      className="flex max-w-[calc(100vw-24px)] flex-wrap items-center gap-1.5 rounded-2xl border border-cyan-500/45 bg-slate-900/95 px-2.5 py-1.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md transition-opacity duration-100"
    >
      <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2 py-1 text-[11px] font-bold text-cyan-200">
        <Type className="h-3.5 w-3.5" />
        ตัวอักษร
      </span>

      {/* Font Size (- / select / +) */}
      <div className="flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5">
        <button
          type="button"
          onMouseDown={keepTextareaFocus}
          onClick={() => onUpdateStyle({ fontSize: Math.max(16, style.fontSize - 4) })}
          title="ลดขนาดตัวอักษร"
          className="rounded px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          -
        </button>
        <select
          value={style.fontSize}
          onChange={(e) => onUpdateStyle({ fontSize: Number(e.target.value) || 32 })}
          aria-label="ขนาดตัวอักษร"
          className="bg-transparent px-1 py-0.5 font-mono text-[11px] font-bold text-cyan-200 outline-none"
        >
          {fontSizeOptions.map((sz) => (
            <option key={sz} value={sz} className="bg-slate-900 text-slate-100">
              {sz}px
            </option>
          ))}
        </select>
        <button
          type="button"
          onMouseDown={keepTextareaFocus}
          onClick={() => onUpdateStyle({ fontSize: Math.min(96, style.fontSize + 4) })}
          title="เพิ่มขนาดตัวอักษร"
          className="rounded px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          +
        </button>
      </div>

      {/* Font Family */}
      <select
        value={style.fontFamily}
        onChange={(e) => onUpdateStyle({ fontFamily: e.target.value as TextFontFamily })}
        aria-label="รูปแบบตัวอักษร"
        className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-200 outline-none"
      >
        <option value="sans">ปกติ (Prompt)</option>
        <option value="display">หัวข้อ (Kanit)</option>
        <option value="serif">สารบรรณ (Sarabun)</option>
        <option value="mali">ลายมือน่ารัก (Mali)</option>
        <option value="charm">ลายมืออ่อนช้อย (Charm)</option>
        <option value="chakra">วิทย์/เทค (Chakra Petch)</option>
        <option value="caveat">ลายมืออังกฤษ (Caveat)</option>
        <option value="mono">โค้ด (Mono)</option>
      </select>

      {/* Style: Bold / Italic / Underline */}
      <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
        <button
          type="button"
          onMouseDown={keepTextareaFocus}
          onClick={() => onUpdateStyle({ bold: !style.bold })}
          title="ตัวหนา"
          className={`rounded p-1 ${
            style.bold ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={keepTextareaFocus}
          onClick={() => onUpdateStyle({ italic: !style.italic })}
          title="ตัวเอียง"
          className={`rounded p-1 ${
            style.italic ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={keepTextareaFocus}
          onClick={() => onUpdateStyle({ underline: !style.underline })}
          title="ขีดเส้นใต้"
          className={`rounded p-1 ${
            style.underline ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Alignment */}
      <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
        {(
          [
            { value: 'left', label: 'ชิดซ้าย', icon: AlignLeft },
            { value: 'center', label: 'กึ่งกลาง', icon: AlignCenter },
            { value: 'right', label: 'ชิดขวา', icon: AlignRight },
          ] as const
        ).map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            onMouseDown={keepTextareaFocus}
            onClick={() => onUpdateStyle({ align: value as TextAlign })}
            title={label}
            className={`rounded p-1 ${
              style.align === value
                ? 'bg-indigo-500 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        ))}
      </div>

      {/* Background Style */}
      <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
        {(
          [
            { value: 'none', label: 'โปร่งใส' },
            { value: 'dark', label: 'ทึบมืด' },
            { value: 'light', label: 'ทึบสว่าง' },
            { value: 'tinted', label: 'ไฮไลต์' },
          ] as const
        ).map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onMouseDown={keepTextareaFocus}
            onClick={() => onUpdateStyle({ bgStyle: value as TextBgStyle })}
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              style.bgStyle === value
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Color Swatches + Picker */}
      <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1">
        {presetColors.map((c) => (
          <button
            key={c}
            type="button"
            onMouseDown={keepTextareaFocus}
            onClick={() => onUpdateStyle({ color: c })}
            title={`สี ${c}`}
            style={{ backgroundColor: c }}
            className={`h-4 w-4 rounded-full border transition-transform ${
              style.color.toLowerCase() === c.toLowerCase()
                ? 'scale-110 border-white ring-2 ring-cyan-400/70'
                : 'border-slate-500/70 hover:scale-105'
            }`}
          />
        ))}
        <input
          type="color"
          value={normalizeHex6(style.color)}
          onChange={(e) => onUpdateStyle({ color: e.target.value })}
          title="เลือกสีตัวอักษรเอง"
          aria-label="เลือกสีตัวอักษร"
          className="ml-0.5 h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
        />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5">
        {placementMode ? (
          <>
            <span className="text-[11px] text-cyan-200">คลิกบนกระดานเพื่อวาง</span>
            <button
              type="button"
              onClick={onPlaceCenter}
              className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-400"
            >
              วางกลางจอ
            </button>
          </>
        ) : (
          <>
            {onOpenComposer && (
              <button
                type="button"
                onMouseDown={keepTextareaFocus}
                onClick={onOpenComposer}
                title="พิมพ์ในหน้าต่างใหญ่ด้านบน (เหมาะกับแท็บเล็ต ไม่บังกระดาน)"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/35"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                พิมพ์เต็มตา
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onMouseDown={keepTextareaFocus}
                onClick={onDuplicate}
                title="คัดลอกกล่องข้อความเพิ่ม (+)"
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/30"
              >
                <Plus className="h-3.5 w-3.5" />
                คัดลอก
              </button>
            )}
            <button
              type="button"
              onClick={onDone}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800"
            >
              เสร็จสิ้น
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
