import type { AttendanceDoc, ResponseDoc } from '../types';

export interface SheetsExportPayload {
  pin: string;
  sessionTitle: string;
  exportedAtIso: string;
  rows: Array<{
    no: string;
    nickname: string;
    score: number;
    checkedInAt: string;
    exitTicketAnswer: string;
  }>;
}

export function buildSheetsExportPayload(
  pin: string,
  sessionTitle: string,
  attendance: AttendanceDoc[],
  scores: Record<string, number>,
  responses: ResponseDoc[],
  exitTicketNonce?: number,
): SheetsExportPayload {
  const etBySid = new Map<string, string>();
  for (const r of responses) {
    if (r.actId === 'exit_ticket' && (exitTicketNonce === undefined || (r.resetNonce ?? 0) === exitTicketNonce)) {
      etBySid.set(r.sid, String(r.answer));
    }
  }

  return {
    pin,
    sessionTitle,
    exportedAtIso: new Date().toISOString(),
    rows: attendance.map((st) => ({
      no: st.no,
      nickname: st.nickname,
      score: scores[st.sid] ?? 0,
      checkedInAt: new Date(st.joinedAt).toLocaleTimeString('th-TH'),
      exitTicketAnswer: etBySid.get(st.sid) ?? '',
    })),
  };
}

export function sanitizeTsvCell(raw: string): string {
  const cleaned = String(raw ?? '').replace(/[\t\r\n]+/g, ' ');
  const trimmedLeading = cleaned.replace(/^[\s\u00A0]+/, '');
  if (/^[=+\-@]/.test(cleaned) || /^[=+\-@]/.test(trimmedLeading)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export function formatSheetsTsv(payload: SheetsExportPayload): string {
  const header = ['เลขที่', 'ชื่อเล่น', 'คะแนน', 'เวลาเช็กชื่อ', 'Exit Ticket'].join('\t');
  const lines = payload.rows.map((r) =>
    [
      sanitizeTsvCell(r.no),
      sanitizeTsvCell(r.nickname),
      String(Number.isFinite(r.score) ? r.score : 0),
      sanitizeTsvCell(r.checkedInAt),
      sanitizeTsvCell(r.exitTicketAnswer),
    ].join('\t'),
  );
  return [header, ...lines].join('\n');
}

export async function sendToAppsScriptWebhook(
  webhookUrl: string,
  payload: SheetsExportPayload,
): Promise<void> {
  const trimmed = webhookUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('กรุณาใส่ URL ของ Google Apps Script Web App (ขึ้นต้นด้วย https://script.google.com/macros/)');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'script.google.com' ||
    Boolean(parsed.username) ||
    Boolean(parsed.password) ||
    !parsed.pathname.startsWith('/macros/')
  ) {
    throw new Error('กรุณาใส่ URL ของ Google Apps Script Web App (ขึ้นต้นด้วย https://script.google.com/macros/)');
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);
  try {
    await fetch(parsed.toString(), {
      method: 'POST',
      mode: 'no-cors',
      credentials: 'omit',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
