import { Check } from 'lucide-react';

export interface TeacherToastItem {
  id: string;
  kind: 'traffic' | 'hand' | 'attendance' | 'comment' | 'buzzer';
  title: string;
  subtitle: string;
  badgeCls: string;
  approveAction?: () => void;
}

interface TeacherNotificationToastsProps {
  toasts: TeacherToastItem[];
}

const KIND_ACCENT: Record<TeacherToastItem['kind'], string> = {
  hand: 'border-l-4 border-l-sun border-ink/80',
  buzzer: 'border-l-4 border-l-coral border-ink/80',
  attendance: 'border-l-4 border-l-mint border-ink/80',
  traffic: 'border-l-4 border-l-sun border-ink/80',
  comment: 'border-l-4 border-l-mint border-ink/80',
};

/**
 * Teacher Screen ONLY floating popups (top-right, auto-dismiss 3.5s, max 3 stacked).
 * Never rendered on Stage or Student screens.
 */
export function TeacherNotificationToasts({ toasts }: TeacherNotificationToastsProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-16 top-16 z-50 flex w-80 max-w-[calc(100vw-5rem)] flex-col gap-2"
    >
      {toasts.slice(0, 3).map((toast) => (
        <div
          key={toast.id}
          className={`animate-spotlight pointer-events-auto rounded-2xl border bg-ink px-3.5 py-2.5 text-xs text-paper shadow-2xl ${KIND_ACCENT[toast.kind]}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold text-paper">{toast.title}</div>
              <div className="mt-0.5 truncate text-[11px] text-paper/85">{toast.subtitle}</div>
            </div>
            {toast.approveAction && (
              <button
                type="button"
                onClick={toast.approveAction}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-mint px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-mint/90"
              >
                <Check className="h-3 w-3" /> อนุมัติ
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
