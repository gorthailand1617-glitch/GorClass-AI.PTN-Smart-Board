import type { AttendanceDoc, CanvasBoardPayload, ResponseDoc } from '../types';

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ParticipationSummaryResult {
  totalResponses: number;
  bonusBySid: Record<string, number>;
  stickyCount: number;
  pollCount: number;
  commentCount: number;
  buzzerCount: number;
}

/**
 * Summarizes participation activity per student (`sid`) so teachers can update ปถ.05 scores in one click.
 */
export function computeParticipationSummary(
  board: CanvasBoardPayload,
  attendance: AttendanceDoc[],
  activityResponses: ResponseDoc[],
): ParticipationSummaryResult {
  const bonusBySid: Record<string, number> = {};
  for (const stu of attendance) {
    bonusBySid[stu.sid] = 0;
  }

  let validResponses = 0;
  for (const r of activityResponses) {
    if (r.actId === 'presenter_cmd' || r.actId === 'hand_raise') continue;
    validResponses += 1;
    bonusBySid[r.sid] = (bonusBySid[r.sid] ?? 0) + 1;
  }

  let stickyCount = 0;
  let pollCount = 0;
  let commentCount = 0;
  let buzzerCount = 0;

  for (const page of board.pages) {
    for (const item of page.items) {
      if (item.data.kind === 'sticky') stickyCount += 1;
      else if (item.data.kind === 'poll') pollCount += 1;
      else if (item.data.kind === 'comment_wall') commentCount += 1;
      else if (item.data.kind === 'buzzer') buzzerCount += 1;
    }
  }

  return {
    totalResponses: validResponses,
    bonusBySid,
    stickyCount,
    pollCount,
    commentCount,
    buzzerCount,
  };
}

export function buildBrainstormReportHtml(input: {
  pin: string;
  title: string;
  board: CanvasBoardPayload;
  attendance: AttendanceDoc[];
  scores: Record<string, number>;
  participationBonus?: Record<string, number>;
}): string {
  const safeTitle = escapeHtml(input.title || 'สรุปกิจกรรมการสอน GorClass AI');
  const safePin = escapeHtml(input.pin);
  const dateLabel = escapeHtml(
    new Date().toLocaleString('th-TH', {
      dateStyle: 'long',
      timeStyle: 'short',
    }),
  );

  const stickies = input.board.pages
    .flatMap((p) =>
      p.items.flatMap((it) =>
        it.data.kind === 'sticky' ? [{ pageTitle: p.title, sticky: it.data.data }] : [],
      ),
    )
    .sort((a, b) => b.sticky.votes - a.sticky.votes);

  const polls = input.board.pages
    .flatMap((p) => p.items)
    .filter((it) => it.data.kind === 'poll');

  const comments = input.board.pages
    .flatMap((p) => p.items)
    .filter((it) => it.data.kind === 'comment_wall')
    .flatMap((it) => (it.data.kind === 'comment_wall' ? it.data.data.comments : []));

  const sortedAttendance = [...input.attendance].sort((a, b) => {
    const na = Number.parseInt(a.no, 10);
    const nb = Number.parseInt(b.no, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.no.localeCompare(b.no, 'th');
  });

  const stickyRowsHtml =
    stickies.length === 0
      ? '<p style="color:#64748b">ไม่มีการ์ด Brainstorm</p>'
      : `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${stickies
          .map(
            (s) =>
              `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#fefce8">
                <div style="font-size:11px;color:#475569;display:flex;justify-content:space-between">
                  <span>${escapeHtml(s.pageTitle)}${s.sticky.authorLabel ? ` • ${escapeHtml(s.sticky.authorLabel)}` : ''}</span>
                  <strong>♥ ${s.sticky.votes}</strong>
                </div>
                <div style="margin-top:4px;font-size:13px;font-weight:600;color:#0f172a">${escapeHtml(s.sticky.text || '(ว่าง)')}</div>
              </div>`,
          )
          .join('')}</div>`;

  const pollHtml = polls
    .map((p) => {
      if (p.data.kind !== 'poll') return '';
      const d = p.data.data;
      return `<div style="margin-bottom:10px;border:1px solid #cbd5e1;border-radius:8px;padding:8px">
        <div style="font-weight:700;margin-bottom:4px">${escapeHtml(d.question)} (รวม ${d.total} คน)</div>
        <ul style="margin:0;padding-left:18px;font-size:12px">
          ${d.options
            .map((o) => `<li>${escapeHtml(o.id)}. ${escapeHtml(o.label)} — ${d.counts[o.id] ?? 0} เสียง</li>`)
            .join('')}
        </ul>
      </div>`;
    })
    .join('');

  const commentHtml =
    comments.length === 0
      ? '<p style="color:#64748b">ไม่มีข้อความถาม-ตอบ</p>'
      : `<ul style="margin:0;padding-left:18px;font-size:12px">
          ${comments
            .slice(0, 60)
            .map(
              (c) =>
                `<li><strong>#${escapeHtml(c.no)} ${escapeHtml(c.nickname)}</strong>: ${escapeHtml(c.text)}</li>`,
            )
            .join('')}
        </ul>`;

  const scoreRowsHtml =
    sortedAttendance.length === 0
      ? '<tr><td colspan="6" style="text-align:center;color:#64748b">ไม่มีรายชื่อผู้เข้าเรียน</td></tr>'
      : sortedAttendance
          .map((stu) => {
            const base = input.scores[stu.sid] ?? 0;
            const bonus = input.participationBonus?.[stu.sid] ?? 0;
            return `<tr>
              <td>${escapeHtml(stu.no)}</td>
              <td>${escapeHtml(stu.nickname)}</td>
              <td>${stu.status === 'present' ? 'มาเรียน' : 'มาสาย'}</td>
              <td style="text-align:right">${base}</td>
              <td style="text-align:right">${bonus}</td>
              <td style="text-align:right"><strong>${base + bonus}</strong></td>
            </tr>`;
          })
          .join('');

  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>${safeTitle} (PIN ${safePin})</title>
<style>
  body { font-family: "Sarabun", "Noto Sans Thai", sans-serif; color:#0f172a; margin:24px; line-height:1.45; }
  h1 { font-size:20px; margin:0 0 4px; }
  h2 { font-size:15px; margin:18px 0 8px; border-bottom:1px solid #cbd5e1; padding-bottom:4px; }
  table { width:100%; border-collapse:collapse; font-size:12px; }
  th, td { border:1px solid #cbd5e1; padding:6px 8px; text-align:left; }
  th { background:#f1f5f9; }
  @media print { body { margin:12mm; } }
</style>
</head>
<body>
  <h1>${safeTitle}</h1>
  <div style="font-size:12px;color:#475569">รหัสห้องเรียน: PIN ${safePin} • วันที่พิมพ์: ${dateLabel} • ผู้เข้าเรียน: ${sortedAttendance.length} คน</div>

  <h2>1. สรุปการ์ด Brainstorm &amp; ผลโหวต (${stickies.length} ใบ)</h2>
  ${stickyRowsHtml}

  ${polls.length > 0 ? `<h2>2. ผลโหวตสด (${polls.length} รายการ)</h2>${pollHtml}` : ''}

  <h2>${polls.length > 0 ? '3' : '2'}. คำถาม-ตอบและความคิดเห็น</h2>
  ${commentHtml}

  <h2>${polls.length > 0 ? '4' : '3'}. สรุปคะแนนมีส่วนร่วม (ปถ.05)</h2>
  <table>
    <thead>
      <tr>
        <th>เลขที่</th>
        <th>ชื่อเล่น</th>
        <th>สถานะ</th>
        <th style="text-align:right">คะแนนสะสม</th>
        <th style="text-align:right">คะแนนมีส่วนร่วม</th>
        <th style="text-align:right">รวม</th>
      </tr>
    </thead>
    <tbody>
      ${scoreRowsHtml}
    </tbody>
  </table>
</body>
</html>`;
}

export function printBrainstormReportPdf(input: Parameters<typeof buildBrainstormReportHtml>[0]): void {
  const html = buildBrainstormReportHtml(input);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  }, 150);
}
