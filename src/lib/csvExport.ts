import type { AttendanceDoc } from '../types';

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV Injection defense)
 * and escapes quotes/commas per RFC 4180.
 */
export function sanitizeCsvCell(raw: string): string {
  const str = String(raw ?? '');
  const trimmedLeading = str.replace(/^[\s\u00A0]+/, '');
  const dangerousStart = /^[=+\-@\t\r]/;
  const safe = dangerousStart.test(trimmedLeading) || dangerousStart.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildAttendanceCsv(
  attendance: AttendanceDoc[],
  meta: { pin: string; title?: string; scores?: Record<string, number> },
): string {
  const header = ['เลขที่', 'ชื่อเล่น', 'สถานะ', 'เวลาเข้าเรียน', 'คะแนนสะสม', 'รหัสห้อง', 'กิจกรรม']
    .map(sanitizeCsvCell)
    .join(',');

  const sorted = [...attendance].sort((a, b) => {
    const numA = Number.parseInt(a.no, 10);
    const numB = Number.parseInt(b.no, 10);
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numA - numB;
    return a.no.localeCompare(b.no, 'th');
  });

  const rows = sorted.map((item) => {
    const timeLabel = new Date(item.joinedAt).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const statusLabel = item.status === 'present' ? 'มาเรียน' : 'มาสาย';
    const score = meta.scores?.[item.sid] ?? 0;
    return [
      item.no,
      item.nickname,
      statusLabel,
      timeLabel,
      String(score),
      meta.pin,
      meta.title ?? 'GorClass AI',
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  // UTF-8 BOM ensures Excel opens Thai characters cleanly without mojibake
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function downloadAttendanceCsv(
  attendance: AttendanceDoc[],
  meta: { pin: string; title?: string; scores?: Record<string, number> },
): void {
  const csv = buildAttendanceCsv(attendance, meta);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `attendance-ptn-${meta.pin}-${dateStr}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
