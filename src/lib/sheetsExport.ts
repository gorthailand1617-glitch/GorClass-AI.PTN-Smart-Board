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

export function formatSheetsTsv(payload: SheetsExportPayload): string {
  const header = ['เลขที่', 'ชื่อเล่น', 'คะแนน', 'เวลาเช็กชื่อ', 'Exit Ticket'].join('\t');
  const lines = payload.rows.map((r) =>
    [
      r.no,
      r.nickname.replace(/\t|\n/g, ' '),
      String(r.score),
      r.checkedInAt,
      r.exitTicketAnswer.replace(/\t|\n/g, ' '),
    ].join('\t'),
  );
  return [header, ...lines].join('\n');
}

export async function sendToAppsScriptWebhook(
  webhookUrl: string,
  payload: SheetsExportPayload,
): Promise<void> {
  const trimmed = webhookUrl.trim();
  if (!/^https:\/\/script\.google\.com\//.test(trimmed)) {
    throw new Error('กรุณาใส่ URL ของ Google Apps Script Web App (ขึ้นต้นด้วย https://script.google.com/)');
  }
  await fetch(trimmed, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
}
