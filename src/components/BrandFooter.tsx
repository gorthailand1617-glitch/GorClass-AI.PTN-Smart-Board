import { Sparkles } from 'lucide-react';

interface BrandFooterProps {
  compact?: boolean;
}

export function BrandFooter({ compact = false }: BrandFooterProps) {
  return (
    <footer
      className={`no-print flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 ${
        compact ? 'px-4 py-2' : 'border-t border-slate-800/80 px-6 py-4'
      }`}
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
        <span className="font-medium text-slate-300">GorClass AI • PTN Smart Board</span>
        <span className="hidden text-slate-600 sm:inline">|</span>
        <span className="hidden text-slate-500 sm:inline">Smart Classroom Command Center (MVP)</span>
      </div>
      <div className="font-display font-semibold tracking-wide text-cyan-300">
        Dev By Kru.gorthailand
      </div>
    </footer>
  );
}
