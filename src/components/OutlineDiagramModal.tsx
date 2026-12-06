import { useState } from 'react';
import { GitBranch, Sparkles, X } from 'lucide-react';
import { parseOutlineToNodes, type OutlineDiagramKind } from '../lib/diagramGenerator';

interface OutlineDiagramModalProps {
  open: boolean;
  onClose: () => void;
  onGenerate: (text: string, kind: OutlineDiagramKind) => void;
}

const SAMPLE_OUTLINE = `กระบวนการสังเคราะห์ด้วยแสง
  - รับแสงแดดและคาร์บอนไดออกไซด์
  - คลอโรฟิลล์เปลี่ยนพลังงานแสง
  - ได้น้ำตาลกลูโคสและออกซิเจน`;

export function OutlineDiagramModal({ open, onClose, onGenerate }: OutlineDiagramModalProps) {
  const [text, setText] = useState(SAMPLE_OUTLINE);
  const [kind, setKind] = useState<OutlineDiagramKind>('flowchart');

  if (!open) return null;

  const parsedCount = parseOutlineToNodes(text).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-cyan-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
            <Sparkles className="h-4 w-4" />
            <span>สร้างผังอัตโนมัติจากหัวข้อ (Outline-to-Diagram)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex gap-1.5">
          {(
            [
              { id: 'flowchart', label: 'Flowchart ลำดับขั้น' },
              { id: 'tree', label: 'Tree Map / Mind Map' },
              { id: 'brace', label: 'Brace Map แยกส่วน' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className={`flex-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                kind === opt.id
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="mb-1 block text-xs font-semibold text-slate-300">
          พิมพ์หัวข้อหรือขั้นตอน (เว้นวรรคย่อหน้าเพื่อแตกแขนง, ลงท้ายด้วย ? เพื่อเป็นเงื่อนไข)
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="w-full rounded-2xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100 outline-none focus:border-cyan-400"
          placeholder="พิมพ์หัวข้อหลักและหัวข้อย่อย..."
        />

        <div className="mt-4 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            ตรวจพบหัวข้อหลัก {parsedCount} กลุ่ม (ทำงานได้แม้ออฟไลน์)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={parsedCount === 0}
              onClick={() => {
                onGenerate(text, kind);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
            >
              <GitBranch className="h-3.5 w-3.5" />
              สร้างผังลงกระดาน
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
