import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseBoardProject } from '../lib/boardStorage';
import {
  isPrivateOrLocalHost,
  isSafeExternalResourceUrl,
  parseBrowserUrl,
} from '../lib/mediaParser';
import {
  formatSheetsTsv,
  sanitizeTsvCell,
  sendToAppsScriptWebhook,
  type SheetsExportPayload,
} from '../lib/sheetsExport';

describe('Phase 1A: boardStorage stroke sanitization', () => {
  it('sanitizes drawing item strokes without spreading unknown props and validates id/color/points', () => {
    const rawProject = {
      schemaVersion: 3,
      savedAt: 1700000000000,
      title: 'Test Board',
      board: {
        activePageIndex: 0,
        sharedResource: null,
        pages: [
          {
            id: 'p1',
            title: 'Page 1',
            background: 'dark',
            shade: { enabled: false, heightRatio: 0.5 },
            strokes: [
              {
                id: '   ',
                tool: 'pen',
                color: '#abc',
                width: 6,
                points: [
                  [-10, 10],
                  [0.5, 0.5],
                ],
              },
              {
                id: 'bad-color',
                tool: 'brush',
                color: 'javascript:alert(1)',
                width: 4,
                points: [[0.2, 0.3]],
              },
            ],
            items: [
              {
                id: 'draw-1',
                type: 'drawing',
                x: 0.1,
                y: 0.1,
                w: 0.5,
                h: 0.4,
                zIndex: 1,
                data: {
                  kind: 'drawing',
                  data: {
                    strokes: [
                      {
                        id: '  s1  ',
                        tool: 'pen',
                        color: '#FF00AA',
                        width: 99,
                        extraDangerProp: 'should-be-stripped',
                        points: [
                          null,
                          ['bad', 0.5],
                          [NaN, 0.2],
                          [Infinity, -Infinity],
                          [-5, 5],
                          [0.25, 0.75],
                        ],
                      },
                      {
                        id: '   ',
                        tool: 'highlighter',
                        color: '#0f8',
                        width: 4,
                        points: [[0.1, 0.2]],
                      },
                      {
                        id: 'invalid-tool',
                        tool: 'hacked_tool',
                        color: '#ffffff',
                        width: 4,
                        points: [[0.1, 0.2]],
                      },
                      {
                        id: 'only-bad-points',
                        tool: 'pen',
                        color: '#ffffff',
                        width: 4,
                        points: [null, ['x', 'y'], [NaN, 1]],
                      },
                    ],
                  },
                },
              },
            ],
          },
        ],
      },
    };

    const parsed = parseBoardProject(JSON.stringify(rawProject));
    const page = parsed.board.pages[0];

    // Page strokes use default bounds [-4, 5], trim/fallback id, and validate #RGB/#RRGGBB
    expect(page.strokes).toHaveLength(2);
    expect(page.strokes[0].id).toBe('st-0');
    expect(page.strokes[0].color).toBe('#abc');
    expect(page.strokes[0].points[0]).toEqual([-4, 5]);
    expect(page.strokes[1].color).toBe('#22d3ee');

    // Drawing item strokes delegate to sanitizeStrokes with [-0.2, 1.2] bounds
    const drawingItem = page.items[0];
    expect(drawingItem?.data.kind).toBe('drawing');
    if (drawingItem?.data.kind === 'drawing') {
      const strokes = drawingItem.data.data.strokes;
      expect(strokes).toHaveLength(2);
      expect(strokes[0]).toEqual({
        id: 's1',
        tool: 'pen',
        color: '#FF00AA',
        width: 40,
        points: [
          [-0.2, 1.2],
          [0.25, 0.75],
        ],
      });
      expect('extraDangerProp' in strokes[0]).toBe(false);
      expect(strokes[1].id).toBe('st-1');
      expect(strokes[1].color).toBe('#0f8');
    }
  });

  it('caps drawing item strokes at 50 and points per stroke at 600', () => {
    const manyPoints = Array.from({ length: 650 }, (_, i) => [i * 0.001, 0.5]);
    const manyStrokes = Array.from({ length: 60 }, (_, i) => ({
      id: `stroke-${i}`,
      tool: 'pen',
      color: '#112233',
      width: 3,
      points: i === 0 ? manyPoints : [[0.1, 0.1]],
    }));

    const parsed = parseBoardProject(
      JSON.stringify({
        schemaVersion: 3,
        savedAt: 1,
        title: 'Cap Test',
        board: {
          activePageIndex: 0,
          sharedResource: null,
          pages: [
            {
              id: 'p1',
              title: 'P1',
              background: 'dark',
              shade: { enabled: false, heightRatio: 0.5 },
              strokes: [],
              items: [
                {
                  id: 'draw-cap',
                  type: 'drawing',
                  x: 0.1,
                  y: 0.1,
                  w: 0.5,
                  h: 0.5,
                  zIndex: 1,
                  data: {
                    kind: 'drawing',
                    data: { strokes: manyStrokes },
                  },
                },
              ],
            },
          ],
        },
      }),
    );

    const drawingItem = parsed.board.pages[0].items[0];
    expect(drawingItem?.data.kind).toBe('drawing');
    if (drawingItem?.data.kind === 'drawing') {
      expect(drawingItem.data.data.strokes).toHaveLength(50);
      expect(drawingItem.data.data.strokes[0].points).toHaveLength(600);
    }
  });
});

describe('Phase 1A: sheetsExport TSV sanitization & webhook validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('neutralizes formula injection and control/tab/newline characters in TSV cells', () => {
    expect(sanitizeTsvCell('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeTsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeTsvCell('-10')).toBe("'-10");
    expect(sanitizeTsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeTsvCell('  \u00A0=IMPORTXML()')).toBe("'  \u00A0=IMPORTXML()");
    expect(sanitizeTsvCell('\t=1+1')).toBe("' =1+1");
    expect(sanitizeTsvCell('A\tB\r\nC')).toBe('A B C');
    expect(sanitizeTsvCell('ปกติ 100')).toBe('ปกติ 100');

    const payload: SheetsExportPayload = {
      pin: '1234',
      sessionTitle: 'Math',
      exportedAtIso: '2026-01-01T00:00:00.000Z',
      rows: [
        {
          no: '=1',
          nickname: ' \u00A0+Evil\nName',
          score: Number.NaN,
          checkedInAt: '@time',
          exitTicketAnswer: '-cmd\tcol',
        },
      ],
    };
    const tsv = formatSheetsTsv(payload);
    const lines = tsv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("'=1\t' \u00A0+Evil Name\t0\t'@time\t'-cmd col");
  });

  it('validates Apps Script webhook URL strictly and sends with credentials omit and AbortSignal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const payload: SheetsExportPayload = {
      pin: '1234',
      sessionTitle: 'Science',
      exportedAtIso: '2026-01-01T00:00:00.000Z',
      rows: [],
    };

    await expect(sendToAppsScriptWebhook('http://script.google.com/macros/s/1/exec', payload)).rejects.toThrow();
    await expect(sendToAppsScriptWebhook('https://evil.com/macros/s/1/exec', payload)).rejects.toThrow();
    await expect(sendToAppsScriptWebhook('https://user:pass@script.google.com/macros/s/1/exec', payload)).rejects.toThrow();
    await expect(sendToAppsScriptWebhook('https://script.google.com/other/path', payload)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();

    const validUrl = 'https://script.google.com/macros/s/AKfycbTest123/exec';
    await sendToAppsScriptWebhook(`  ${validUrl}  `, payload);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(validUrl);
    expect(calledInit.method).toBe('POST');
    expect(calledInit.mode).toBe('no-cors');
    expect(calledInit.credentials).toBe('omit');
    expect(calledInit.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('Phase 1A: mediaParser SSRF & URL control char protection', () => {
  it('blocks private/local IPv6 variants including expanded forms, zone IDs, and embedded IPv4', () => {
    const blockedHosts = [
      '::',
      '::1',
      '[::1]',
      '0:0:0:0:0:0:0:1',
      'fe80::1%eth0',
      '[fe80::1%25eth0]',
      'fc00::1',
      'fd12:3456:789a::1',
      'ff02::1',
      '100::1',
      '2001:db8::1',
      '64:ff9b::1',
      '64:ff9b:1::1',
      '2002:7f00:0001::1',
      '::ffff:127.0.0.1',
      '0:0:0:0:0:ffff:7f00:1',
      '::127.0.0.1',
      '::ffff:0:10.0.0.1',
      'printer.localdomain',
      'localhost.',
    ];
    for (const host of blockedHosts) {
      expect(isPrivateOrLocalHost(host), `expected ${host} to be blocked`).toBe(true);
    }

    expect(isPrivateOrLocalHost('2606:4700:4700::1111')).toBe(false);
    expect(isPrivateOrLocalHost('::ffff:8.8.8.8')).toBe(false);
  });

  it('blocks octal, hex, shortened, and reserved IPv4 ranges while allowing public IPv4', () => {
    const blockedIpv4 = [
      '0.0.0.0',
      '0177.0.0.1',
      '0x7f.0.0.1',
      '127.1',
      '10.1',
      '100.64.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '192.0.0.1',
      '192.0.2.1',
      '192.168.1.1',
      '198.18.0.1',
      '198.51.100.1',
      '203.0.113.1',
      '224.0.0.1',
      '240.0.0.1',
    ];
    for (const ip of blockedIpv4) {
      expect(isPrivateOrLocalHost(ip), `expected ${ip} to be blocked`).toBe(true);
    }

    expect(isPrivateOrLocalHost('8.8.8.8')).toBe(false);
    expect(isPrivateOrLocalHost('172.32.0.1')).toBe(false);
    expect(isPrivateOrLocalHost('docs.google.com')).toBe(false);
  });

  it('rejects ASCII control chars and private/local hosts in isSafeExternalResourceUrl and parseBrowserUrl', () => {
    expect(isSafeExternalResourceUrl('https://example.com/sheet\n')).toBe(false);
    expect(isSafeExternalResourceUrl('https://example.com/\x00test')).toBe(false);
    expect(isSafeExternalResourceUrl('https://127.0.0.1/admin')).toBe(false);
    expect(isSafeExternalResourceUrl('https://[::1]/admin')).toBe(false);
    expect(isSafeExternalResourceUrl('https://service.localdomain/docs')).toBe(false);
    expect(isSafeExternalResourceUrl('https://forms.gle/abc123')).toBe(true);

    expect(parseBrowserUrl('https://example.com/\r\n').ok).toBe(false);
    expect(parseBrowserUrl('https://example.com/\x7f').ok).toBe(false);
    expect(parseBrowserUrl('https://0177.0.0.1/').ok).toBe(false);
    expect(parseBrowserUrl('https://[fe80::1%25eth0]/').ok).toBe(false);
  });
});

describe('Phase 1A: vercel.json security headers & StudentPage contrast', () => {
  it('defines required security headers in vercel.json', () => {
    const raw = readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const rootRule = parsed.headers.find((h) => h.source === '/(.*)');
    expect(rootRule).toBeDefined();

    const headerMap = new Map(rootRule!.headers.map((h) => [h.key, h.value]));
    expect(headerMap.get('Permissions-Policy')).toBe(
      'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
    );
    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headerMap.get('X-Frame-Options')).toBe('DENY');
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains',
    );
    const csp = headerMap.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('uses high-contrast ink/paper/muted tokens in StudentPage welcome and companion cards', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/pages/StudentPage.tsx'), 'utf8');

    expect(src).toContain(
      "session?.stage.payload.kind === 'welcome'",
    );
    const welcomeStart = src.indexOf("session?.stage.payload.kind === 'welcome'");
    const welcomeBlock = src.slice(welcomeStart, welcomeStart + 320);
    expect(welcomeBlock).toContain('text-ink');
    expect(welcomeBlock).toContain('text-muted');
    expect(welcomeBlock).not.toContain('text-white');
    expect(welcomeBlock).not.toContain('text-slate-400');

    expect(src).toContain('border-mint/60 bg-mint-soft px-4 py-3 text-sm font-bold text-ink');
    expect(src).toContain('border-sky-300 bg-sky-50 px-4 py-3.5 text-sm font-bold text-ink');
    expect(src).toContain('border-mint bg-mint-soft p-4 text-ink');
  });
});
