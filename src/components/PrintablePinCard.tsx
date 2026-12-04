import { Printer, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface PrintablePinCardProps {
  pin: string;
  title: string;
  joinUrl: string;
  onClose: () => void;
}

export function PrintablePinCard({ pin, title, joinUrl, onClose }: PrintablePinCardProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="print-pin-sheet relative w-full max-w-md rounded-3xl border border-slate-700 bg-white p-8 text-center text-slate-900 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่าง"
          className="no-print absolute right-4 top-4 rounded-full bg-slate-100 p-2 text-slate-600 transition hover:bg-slate-200"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-2 inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          GorClass AI • PTN Smart Board
        </div>
        <h2 className="font-display text-2xl font-bold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">สแกน QR หรือกรอกรหัส PIN 4 หลักเพื่อเช็กชื่อเข้าห้อง</p>

        <div className="my-6 flex justify-center">
          <div className="rounded-2xl border-4 border-slate-900 bg-white p-4 shadow-sm">
            <QRCodeSVG value={joinUrl} size={210} level="M" />
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 px-6 py-4 text-white">
          <div className="text-xs uppercase tracking-widest text-cyan-300">CLASSROOM PIN</div>
          <div className="font-mono text-5xl font-extrabold tracking-[0.25em]">{pin}</div>
        </div>

        <p className="mt-4 break-all text-xs text-slate-500">{joinUrl}</p>
        <p className="mt-3 text-xs font-semibold text-slate-700">Dev By Kru.gorthailand</p>

        <div className="no-print mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700"
          >
            <Printer className="h-4 w-4" />
            พิมพ์ใบสำรอง (Print)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
}
