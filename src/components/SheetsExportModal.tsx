import { useState } from 'react';
import { Check, Copy, FileSpreadsheet, Send, X } from 'lucide-react';
import {
  buildSheetsExportPayload,
  formatSheetsTsv,
  sendToAppsScriptWebhook,
} from '../lib/sheetsExport';
import type { AttendanceDoc, ResponseDoc } from '../types';

const WEBHOOK_STORAGE_KEY = 'gorclass_sheets_webhook_v1';

interface SheetsExportModalProps {
  open: boolean;
  pin: string;
  sessionTitle: string;
  attendance: AttendanceDoc[];
  scores: Record<string, number>;
  responses: ResponseDoc[];
  exitTicketNonce?: number;
  onClose: () => void;
}

export function SheetsExportModal({
  open,
  pin,
  sessionTitle,
  attendance,
  scores,
  responses,
  exitTicketNonce,
  onClose,
}: SheetsExportModalProps) {
  const [webhookUrl, setWebhookUrl] = useState(() => {
    try {
      return window.localStorage.getItem(WEBHOOK_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const payload = buildSheetsExportPayload(
    pin,
    sessionTitle,
    attendance,
    scores,
    responses,
    exitTicketNonce,
  );
  const tsv = formatSheetsTsv(payload);

  const handleCopyTsv = async () => {
    try {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMsg('คัดลอกไม่สำเร็จ โปรดเลือกข้อความจากกล่องด้านล่าง');
    }
  };

  const handleSendWebhook = async () => {
    setSending(true);
    setStatusMsg(null);
    try {
      window.localStorage.setItem(WEBHOOK_STORAGE_KEY, webhookUrl.trim());
    } catch {
      // ignore storage errors
    }
    try {
      await sendToAppsScriptWebhook(webhookUrl, payload);
      setStatusMsg('ส่งข้อมูลไปยัง Google Apps Script แล้ว (ตรวจสอบใน Google Sheet ได้เลย)');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'ส่งข้อมูลไม่สำเร็จ');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl border border-line bg-paper p-5 text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-mint" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-ink">
                ส่งออกคะแนน & เช็กชื่อไป Google Sheets
              </h3>
              <p className="text-xs text-muted">
                คัดลอกวางใน Google Sheets ได้ทันที หรือส่งผ่าน Apps Script Web App
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างส่งออก"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-line/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-2xl border border-line bg-white p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-ink">
              ข้อมูลพร้อมวางใน Sheets ({payload.rows.length} คน)
            </span>
            <button
              type="button"
              onClick={() => void handleCopyTsv()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-ink px-3 text-xs font-bold text-paper hover:bg-ink/90"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-mint" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'คัดลอกแล้ว! กด Ctrl+V ใน Sheets' : 'คัดลอกสำหรับ Google Sheets'}
            </button>
          </div>
          <textarea
            readOnly
            rows={5}
            value={tsv}
            className="w-full rounded-xl border border-line bg-paper p-2.5 font-mono text-[11px] text-ink outline-none"
          />
        </div>

        <div className="mt-3 rounded-2xl border border-line bg-white p-3.5">
          <label className="mb-1 block text-xs font-bold text-ink">
            ส่งตรงเข้า Google Apps Script Web App URL (ไม่บังคับ)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 text-xs text-ink outline-none focus:border-ink"
            />
            <button
              type="button"
              disabled={sending || !webhookUrl.trim()}
              onClick={() => void handleSendWebhook()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-mint px-4 text-xs font-extrabold text-ink hover:bg-mint/90 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'กำลังส่ง...' : 'ส่งเข้า Sheet'}
            </button>
          </div>
          {statusMsg && <p className="mt-2 text-xs font-semibold text-ink">{statusMsg}</p>}
        </div>
      </div>
    </div>
  );
}
