import { Crown, Heart } from 'lucide-react';
import { STICKY_NOTE_COLORS } from '../lib/canvasHelpers';
import type { StickyNoteColor, StickyNoteData } from '../types';

interface StickyNoteWidgetProps {
  data: StickyNoteData;
  interactive: boolean;
  isTopVoted?: boolean;
  votingOpen?: boolean;
  onChange?: (next: StickyNoteData) => void;
}

const STICKY_PAPER_STYLES: Record<
  StickyNoteColor,
  {
    surfaceCls: string;
    tapeCls: string;
    swatchHex: string;
    swatchLabel: string;
  }
> = {
  yellow: {
    surfaceCls:
      'bg-gradient-to-br from-amber-100 via-yellow-200 to-amber-200 border-amber-300/90 text-slate-900',
    tapeCls: 'bg-amber-400/45',
    swatchHex: '#fde047',
    swatchLabel: 'เหลือง',
  },
  pink: {
    surfaceCls:
      'bg-gradient-to-br from-rose-100 via-pink-200 to-pink-200 border-pink-300/90 text-slate-900',
    tapeCls: 'bg-rose-400/40',
    swatchHex: '#f9a8d4',
    swatchLabel: 'ชมพู',
  },
  mint: {
    surfaceCls:
      'bg-gradient-to-br from-emerald-100 via-green-200 to-emerald-200 border-emerald-300/90 text-slate-900',
    tapeCls: 'bg-emerald-500/35',
    swatchHex: '#86efac',
    swatchLabel: 'เขียวมิ้นต์',
  },
  sky: {
    surfaceCls:
      'bg-gradient-to-br from-sky-100 via-sky-200 to-cyan-200 border-sky-300/90 text-slate-900',
    tapeCls: 'bg-sky-500/35',
    swatchHex: '#7dd3fc',
    swatchLabel: 'ฟ้า',
  },
  lavender: {
    surfaceCls:
      'bg-gradient-to-br from-violet-100 via-purple-200 to-violet-200 border-violet-300/90 text-slate-900',
    tapeCls: 'bg-violet-500/35',
    swatchHex: '#c4b5fd',
    swatchLabel: 'ม่วงลาเวนเดอร์',
  },
};

export function StickyNoteWidget({
  data,
  interactive,
  isTopVoted = false,
  votingOpen = false,
  onChange,
}: StickyNoteWidgetProps) {
  const theme = STICKY_PAPER_STYLES[data.color] ?? STICKY_PAPER_STYLES.yellow;
  const teacherVotes = data.teacherVotes ?? 0;
  const baseStudentVotes = Math.max(0, data.votes - teacherVotes);

  const adjustTeacherVote = (delta: 1 | -1) => {
    if (!interactive || !onChange) return;
    const nextTeacherVotes = Math.max(0, Math.min(999, teacherVotes + delta));
    onChange({
      ...data,
      teacherVotes: nextTeacherVotes > 0 ? nextTeacherVotes : undefined,
      votes: Math.min(9999, baseStudentVotes + nextTeacherVotes),
    });
  };

  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between rounded-xl border p-3 shadow-lg transition-shadow ${theme.surfaceCls} ${
        isTopVoted && data.votes > 0
          ? 'ring-2 ring-amber-500 shadow-[0_8px_24px_rgba(245,158,11,0.4)]'
          : ''
      }`}
    >
      {/* Top translucent paper tape + Top-Voted Badge */}
      <div
        className={`pointer-events-none absolute -top-1.5 left-1/2 h-3 w-12 -translate-x-1/2 rounded-sm ${theme.tapeCls}`}
      />
      {isTopVoted && data.votes > 0 && (
        <span
          title="ไอเดียยอดนิยมสูงสุด"
          className="pointer-events-none absolute -top-2 right-2 inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow"
        >
          <Crown className="h-2.5 w-2.5" />
          Top
        </span>
      )}

      {interactive ? (
        <textarea
          data-no-pan="true"
          value={data.text}
          maxLength={300}
          onChange={(e) => onChange?.({ ...data, text: e.target.value })}
          placeholder="พิมพ์ไอเดียหรือโน้ต..."
          className="mt-0.5 w-full flex-1 resize-none bg-transparent text-sm font-semibold leading-snug text-slate-900 placeholder-slate-700/45 outline-none"
        />
      ) : (
        <div className="mt-0.5 flex flex-1 items-center overflow-hidden">
          <p className="w-full whitespace-pre-wrap break-words text-sm font-bold leading-snug text-slate-900 md:text-base">
            {data.text || ' '}
          </p>
        </div>
      )}

      {/* Footer: Colors (controller only) + Author + Votes */}
      <div
        data-no-pan="true"
        className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-slate-900/10 pt-1.5"
      >
        {interactive ? (
          <div className="flex items-center gap-1">
            {STICKY_NOTE_COLORS.map((colorKey) => {
              const sw = STICKY_PAPER_STYLES[colorKey];
              const active = data.color === colorKey;
              return (
                <button
                  key={colorKey}
                  type="button"
                  title={`สี${sw.swatchLabel}`}
                  onClick={() => onChange?.({ ...data, color: colorKey })}
                  style={{ backgroundColor: sw.swatchHex }}
                  className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                    active
                      ? 'scale-110 border-slate-900 ring-1 ring-slate-900/40'
                      : 'border-slate-900/25 hover:scale-110'
                  }`}
                />
              );
            })}
          </div>
        ) : (
          <span className="truncate text-[11px] font-semibold text-slate-700/80">
            {data.authorLabel ?? ''}
          </span>
        )}

        <div className="flex min-w-0 items-center gap-1">
          {interactive && data.authorLabel && (
            <span className="max-w-[78px] truncate text-[10px] font-semibold text-slate-700/85">
              {data.authorLabel}
            </span>
          )}

          {interactive ? (
            <div className="inline-flex items-center gap-0.5 rounded-full bg-slate-900/10 px-1.5 py-0.5">
              <button
                type="button"
                onClick={(e) => adjustTeacherVote(e.shiftKey ? -1 : 1)}
                title={
                  votingOpen
                    ? 'คลิกเพิ่มโหวตครู (+1) • Shift+คลิก เพื่อลด'
                    : 'กดให้ดาว/โหวต (+1) • Shift+คลิก เพื่อลด'
                }
                className={`inline-flex items-center gap-1 text-[11px] font-extrabold transition ${
                  data.votes > 0 ? 'text-rose-600' : 'text-slate-700/70 hover:text-rose-600'
                }`}
              >
                <Heart className={`h-3 w-3 ${data.votes > 0 ? 'fill-rose-500 text-rose-600' : ''}`} />
                <span>{data.votes}</span>
              </button>
              {teacherVotes > 0 && (
                <button
                  type="button"
                  onClick={() => adjustTeacherVote(-1)}
                  title="ลดโหวตครู (-1)"
                  className="ml-0.5 rounded px-0.5 text-[10px] font-bold text-slate-700/75 hover:bg-slate-900/10 hover:text-slate-950"
                >
                  -
                </button>
              )}
            </div>
          ) : (
            (data.votes > 0 || votingOpen) && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  data.votes > 0
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-slate-900/10 text-slate-700/70'
                }`}
              >
                <Heart className={`h-3 w-3 ${data.votes > 0 ? 'fill-white' : ''}`} />
                <span>{data.votes}</span>
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );
}
