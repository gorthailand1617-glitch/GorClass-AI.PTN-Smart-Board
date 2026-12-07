import { Sparkles } from 'lucide-react';

interface BrandFooterProps {
  compact?: boolean;
}

export function BrandFooter({ compact = false }: BrandFooterProps) {
  return (
    <footer
      className={`no-print flex flex-wrap items-center justify-between gap-2 text-xs ${
        compact ? 'px-2 py-1' : 'px-4 py-2.5'
      }`}
    >
      <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-3.5 py-1 text-white shadow-sm">
        <span className="font-display font-bold">Dev By Kru.gorthailand</span>
        <span className="opacity-60">|</span>
        <span className="font-medium opacity-95">GorClass AI • PTN Smart Board</span>
      </div>
      <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3.5 py-1 font-bold text-slate-800 shadow-xs">
        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
        <span>เรียนดี มีความสุข ไปด้วยกัน</span>
      </div>
    </footer>
  );
}
