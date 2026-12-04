import { useEffect, useRef } from 'react';
import { getTextFontStack } from '../lib/canvasHelpers';
import type { TextBoxData } from '../types';

interface TextBoxWidgetProps {
  data: TextBoxData;
  interactive: boolean;
  autoFocus?: boolean;
  onChange: (next: TextBoxData) => void;
}

const BG_CLASSES: Record<TextBoxData['bgStyle'], string> = {
  none: 'bg-transparent',
  dark: 'rounded-xl border border-slate-700/60 bg-slate-950/82',
  light: 'rounded-xl border border-slate-300/70 bg-white/92',
  tinted: 'rounded-xl border border-cyan-400/45 bg-cyan-500/20',
};

export function TextBoxWidget({
  data,
  interactive,
  autoFocus = false,
  onChange,
}: TextBoxWidgetProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (interactive && autoFocus) {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }
  }, [interactive, autoFocus]);

  const textStyle: React.CSSProperties = {
    fontSize: `${data.fontSize}px`,
    fontFamily: getTextFontStack(data.fontFamily),
    color: data.color,
    fontWeight: data.bold ? 700 : 400,
    fontStyle: data.italic ? 'italic' : 'normal',
    textDecoration: data.underline ? 'underline' : 'none',
    textAlign: data.align,
    lineHeight: 1.25,
  };

  const containerCls = `h-full w-full overflow-hidden ${BG_CLASSES[data.bgStyle]}`;

  if (interactive) {
    return (
      <div className={containerCls}>
        <textarea
          ref={textareaRef}
          data-no-pan="true"
          value={data.text}
          onChange={(e) => onChange({ ...data, text: e.target.value.slice(0, 2000) })}
          placeholder="พิมพ์ข้อความ..."
          style={textStyle}
          className="h-full w-full resize-none overflow-hidden bg-transparent p-2 outline-none placeholder:text-slate-400/50"
        />
      </div>
    );
  }

  return (
    <div className={`${containerCls} p-2 whitespace-pre-wrap break-words`} style={textStyle}>
      {data.text}
    </div>
  );
}
