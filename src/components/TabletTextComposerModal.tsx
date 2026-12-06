import { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  Type,
  Underline,
  X,
} from 'lucide-react';
import { getTextFontStack } from '../lib/canvasHelpers';
import type { TextAlign, TextBgStyle, TextBoxData, TextFontFamily } from '../types';

interface TabletTextComposerModalProps {
  open: boolean;
  value: TextBoxData | null;
  onChange: (next: TextBoxData) => void;
  onClose: () => void;
}

const FONT_OPTIONS: Array<{ id: TextFontFamily; label: string }> = [
  { id: 'sans', label: 'Prompt' },
  { id: 'display', label: 'Kanit' },
  { id: 'serif', label: 'Sarabun' },
  { id: 'mali', label: 'Mali ลายมือ' },
  { id: 'charm', label: 'Charm อ่อนช้อย' },
  { id: 'chakra', label: 'Chakra วิทย์' },
  { id: 'caveat', label: 'Caveat EN' },
  { id: 'mono', label: 'Mono' },
];

const COLORS = ['#ffffff', '#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c4b5fd', '#0f172a'];

const BG_STYLES: Array<{ id: TextBgStyle; label: string }> = [
  { id: 'none', label: 'โปร่งใส' },
  { id: 'dark', label: 'พื้นเข้ม' },
  { id: 'light', label: 'พื้นขาว' },
  { id: 'tinted', label: 'พื้นฟ้า' },
];

export function TabletTextComposerModal({
  open,
  value,
  onChange,
  onClose,
}: TabletTextComposerModalProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(id);
  }, [open]);

  if (!open || !value) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 px-3 pt-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl border border-cyan-400/40 bg-slate-900/95 p-3 shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-200">
            <Type className="h-4 w-4 text-cyan-300" />
            <span>พิมพ์ข้อความลงกระดาน (โหมดแท็บเล็ตไม่บังจอ)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
            >
              <Check className="h-3.5 w-3.5" />
              เสร็จสิ้น
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="ปิด"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <textarea
          ref={inputRef}
          rows={3}
          value={value.text}
          onChange={(e) => onChange({ ...value, text: e.target.value.slice(0, 2000) })}
          placeholder="พิมพ์ข้อความที่ต้องการวางบนกระดาน..."
          style={{
            fontFamily: getTextFontStack(value.fontFamily),
            color: value.color === '#0f172a' && value.bgStyle !== 'light' ? '#ffffff' : value.color,
            fontWeight: value.bold ? 700 : 400,
            fontStyle: value.italic ? 'italic' : 'normal',
            textDecoration: value.underline ? 'underline' : 'none',
            textAlign: value.align,
          }}
          className={`w-full resize-none rounded-xl border border-slate-700 p-2.5 text-base outline-none focus:border-cyan-400 ${
            value.bgStyle === 'light' ? 'bg-white/95' : 'bg-slate-950'
          }`}
        />

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <select
            value={value.fontFamily}
            onChange={(e) => onChange({ ...value, fontFamily: e.target.value as TextFontFamily })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-200 outline-none"
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 px-1 py-0.5 text-[11px] text-slate-200">
            <button
              type="button"
              onClick={() => onChange({ ...value, fontSize: Math.max(16, value.fontSize - 2) })}
              className="rounded px-1.5 hover:bg-slate-800"
            >
              -
            </button>
            <span className="min-w-[26px] text-center font-mono text-cyan-300">{value.fontSize}</span>
            <button
              type="button"
              onClick={() => onChange({ ...value, fontSize: Math.min(96, value.fontSize + 2) })}
              className="rounded px-1.5 hover:bg-slate-800"
            >
              +
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => onChange({ ...value, bold: !value.bold })}
              className={`rounded p-1 ${value.bold ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, italic: !value.italic })}
              className={`rounded p-1 ${value.italic ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, underline: !value.underline })}
              className={`rounded p-1 ${value.underline ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            {(
              [
                { id: 'left', icon: AlignLeft },
                { id: 'center', icon: AlignCenter },
                { id: 'right', icon: AlignRight },
              ] as Array<{ id: TextAlign; icon: typeof AlignLeft }>
            ).map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onChange({ ...value, align: id })}
                className={`rounded p-1 ${value.align === id ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChange({ ...value, color: c })}
                style={{ backgroundColor: c }}
                className={`h-5 w-5 rounded-full border ${
                  value.color === c
                    ? 'ring-2 ring-cyan-300 ring-offset-1 ring-offset-slate-900'
                    : 'border-slate-600'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            {BG_STYLES.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => onChange({ ...value, bgStyle: bg.id })}
                className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
                  value.bgStyle === bg.id
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
