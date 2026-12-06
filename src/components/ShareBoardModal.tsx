import { Check, Copy, Download, FileText, Share2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';

interface ShareBoardModalProps {
  open: boolean;
  pin: string;
  joinUrl: string;
  stageUrl: string;
  allowStudentTakeaway: boolean;
  onClose: () => void;
  onToggleTakeaway: () => void;
  onExportPng: () => void;
  onExportPdf: () => void;
}

export function ShareBoardModal({
  open,
  pin,
  joinUrl,
  stageUrl,
  allowStudentTakeaway,
  onClose,
  onToggleTakeaway,
  onExportPng,
  onExportPdf,
}: ShareBoardModalProps) {
  const [copied, setCopied] = useState<'student' | 'stage' | null>(null);

  if (!open) return null;

  const copyText = async (text: string, which: 'student' | 'stage') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-cyan-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
            <Share2 className="h-4 w-4" />
            <span>แชร์กระดาน & ส่งออกบทเรียน (PIN {pin})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <div className="rounded-2xl bg-white p-2.5">
            <QRCodeSVG value={joinUrl} size={136} />
          </div>
          <div className="w-full space-y-2 text-xs">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={joinUrl}
                className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300"
              />
              <button
                type="button"
                onClick={() => void copyText(joinUrl, 'student')}
                className="inline-flex items-center gap-1 rounded-xl bg-cyan-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950"
              >
                {copied === 'student' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'student' ? 'คัดลอกแล้ว' : 'ลิงก์เด็ก'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={stageUrl}
                className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300"
              />
              <button
                type="button"
                onClick={() => void copyText(stageUrl, 'stage')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200"
              >
                {copied === 'stage' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === 'stage' ? 'คัดลอกแล้ว' : 'จอ Stage'}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          <button
            type="button"
            onClick={onToggleTakeaway}
            className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
              allowStudentTakeaway
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <span>อนุญาตให้นักเรียนโหลดภาพสรุปกระดาน (Takeaway)</span>
            <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px]">
              {allowStudentTakeaway ? 'เปิดอยู่' : 'ปิดอยู่'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onExportPng();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5 text-cyan-300" />
              บันทึกภาพ PNG
            </button>
            <button
              type="button"
              onClick={() => {
                onExportPdf();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5 text-indigo-300" />
              สรุปรายงาน PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
