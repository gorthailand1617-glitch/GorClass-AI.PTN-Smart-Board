import { STEM_ELEMENT_CATALOG } from '../lib/connectorEngine';
import type { StemElementData } from '../types';

interface StemElementWidgetProps {
  data: StemElementData;
  interactive: boolean;
  isLightBoard?: boolean;
  onChange?: (next: StemElementData) => void;
}

export function StemElementWidget({
  data,
  interactive,
  isLightBoard = false,
  onChange,
}: StemElementWidgetProps) {
  const meta = STEM_ELEMENT_CATALOG.find((m) => m.id === data.elementId);
  const accent = data.accentColor || meta?.defaultAccent || '#22d3ee';
  const strokeCol = isLightBoard ? '#0f172a' : '#e2e8f0';
  const mutedStroke = isLightBoard ? 'rgba(15, 23, 42, 0.35)' : 'rgba(226, 232, 240, 0.35)';
  const labelText = data.label ?? '';
  const isFlowchartNode =
    data.elementId === 'flowchart_decision' ||
    data.elementId === 'flowchart_process' ||
    data.elementId === 'flowchart_start_end' ||
    data.elementId === 'flowchart_io' ||
    data.elementId === 'flowchart_loop';

  const renderGraphic = () => {
    switch (data.elementId) {
      case 'coord_xy':
        return (
          <svg viewBox="0 0 220 200" className="h-full w-full">
            <g stroke={mutedStroke} strokeWidth="1" strokeDasharray="3 3">
              {[40, 75, 145, 180].map((x) => (
                <line key={`vx-${x}`} x1={x} y1="15" x2={x} y2="185" />
              ))}
              {[30, 65, 135, 170].map((y) => (
                <line key={`hy-${y}`} x1="20" y1={y} x2="200" y2={y} />
              ))}
            </g>
            <line x1="20" y1="100" x2="200" y2="100" stroke={strokeCol} strokeWidth="2.4" />
            <line x1="110" y1="15" x2="110" y2="185" stroke={strokeCol} strokeWidth="2.4" />
            <polygon points="202,100 193,95 193,105" fill={strokeCol} />
            <polygon points="110,12 105,21 115,21" fill={strokeCol} />
            <text x="192" y="90" fill={accent} fontSize="13" fontWeight="bold">
              X
            </text>
            <text x="118" y="24" fill={accent} fontSize="13" fontWeight="bold">
              Y
            </text>
            <text x="97" y="114" fill={strokeCol} fontSize="11">
              0
            </text>
            <path d="M 45 160 Q 110 100 175 35" fill="none" stroke={accent} strokeWidth="2.6" />
          </svg>
        );
      case 'number_line':
        return (
          <svg viewBox="0 0 320 90" className="h-full w-full">
            <line x1="18" y1="45" x2="302" y2="45" stroke={strokeCol} strokeWidth="2.5" />
            <polygon points="14,45 24,39 24,51" fill={strokeCol} />
            <polygon points="306,45 296,39 296,51" fill={strokeCol} />
            {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((num, idx) => {
              const cx = 40 + idx * 30;
              const isZero = num === 0;
              return (
                <g key={num}>
                  <line
                    x1={cx}
                    y1={isZero ? 31 : 37}
                    x2={cx}
                    y2={isZero ? 59 : 53}
                    stroke={isZero ? accent : strokeCol}
                    strokeWidth={isZero ? 2.8 : 1.8}
                  />
                  <text
                    x={cx}
                    y="75"
                    textAnchor="middle"
                    fill={isZero ? accent : strokeCol}
                    fontSize="12"
                    fontWeight={isZero ? 'bold' : 'normal'}
                  >
                    {num}
                  </text>
                </g>
              );
            })}
          </svg>
        );
      case 'triangle_right':
        return (
          <svg viewBox="0 0 200 190" className="h-full w-full">
            <polygon
              points="40,155 40,32 168,155"
              fill={accent}
              fillOpacity="0.14"
              stroke={accent}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polyline points="40,137 58,137 58,155" fill="none" stroke={strokeCol} strokeWidth="2" />
            <text x="24" y="96" fill={strokeCol} fontSize="14" fontWeight="bold">
              a
            </text>
            <text x="102" y="175" fill={strokeCol} fontSize="14" fontWeight="bold">
              b
            </text>
            <text x="114" y="86" fill={accent} fontSize="15" fontWeight="bold">
              c
            </text>
          </svg>
        );
      case 'circle_geometry':
        return (
          <svg viewBox="0 0 200 200" className="h-full w-full">
            <circle
              cx="100"
              cy="100"
              r="72"
              fill={accent}
              fillOpacity="0.12"
              stroke={accent}
              strokeWidth="3"
            />
            <line x1="28" y1="100" x2="172" y2="100" stroke={mutedStroke} strokeDasharray="5 4" strokeWidth="1.8" />
            <line x1="100" y1="100" x2="152" y2="48" stroke={strokeCol} strokeWidth="2.5" />
            <circle cx="100" cy="100" r="4.5" fill={strokeCol} />
            <text x="132" y="84" fill={accent} fontSize="15" fontWeight="bold">
              r
            </text>
            <text x="88" y="118" fill={strokeCol} fontSize="12">
              d = 2r
            </text>
          </svg>
        );
      case 'beaker_lab':
        return (
          <svg viewBox="0 0 180 210" className="h-full w-full">
            <path
              d="M 54 24 L 46 32 L 56 32 L 56 172 Q 56 184 68 184 L 116 184 Q 128 184 128 172 L 128 32 L 136 32 L 128 24"
              fill="none"
              stroke={strokeCol}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M 59 110 Q 92 100 125 110 L 125 170 Q 125 180 115 180 L 69 180 Q 59 180 59 170 Z"
              fill={accent}
              fillOpacity="0.45"
            />
            {[60, 88, 116, 144].map((y, idx) => (
              <g key={y}>
                <line x1="60" y1={y} x2="74" y2={y} stroke={strokeCol} strokeWidth="1.8" />
                <text x="78" y={y + 4} fill={strokeCol} fontSize="10">
                  {(4 - idx) * 50}ml
                </text>
              </g>
            ))}
            <circle cx="84" cy="142" r="4" fill={strokeCol} fillOpacity="0.45" />
            <circle cx="104" cy="128" r="5" fill={strokeCol} fillOpacity="0.45" />
          </svg>
        );
      case 'microscope':
        return (
          <svg viewBox="0 0 190 210" className="h-full w-full">
            <rect x="44" y="172" width="102" height="16" rx="6" fill={accent} fillOpacity="0.35" stroke={strokeCol} strokeWidth="2.5" />
            <path d="M 118 172 C 148 140 148 76 112 52" fill="none" stroke={strokeCol} strokeWidth="8" strokeLinecap="round" />
            <rect x="76" y="34" width="24" height="72" rx="4" transform="rotate(-18 88 70)" fill={accent} fillOpacity="0.25" stroke={strokeCol} strokeWidth="2.5" />
            <line x1="54" y1="132" x2="114" y2="132" stroke={accent} strokeWidth="4" strokeLinecap="round" />
            <circle cx="122" cy="108" r="9" fill={accent} stroke={strokeCol} strokeWidth="2" />
          </svg>
        );
      case 'periodic_mini':
        return (
          <svg viewBox="0 0 180 190" className="h-full w-full">
            <rect
              x="18"
              y="18"
              width="144"
              height="154"
              rx="16"
              fill={accent}
              fillOpacity="0.16"
              stroke={accent}
              strokeWidth="3"
            />
            <text x="32" y="48" fill={accent} fontSize="22" fontWeight="bold">
              6
            </text>
            <text x="90" y="108" textAnchor="middle" fill={strokeCol} fontSize="56" fontWeight="bold">
              C
            </text>
            <text x="90" y="138" textAnchor="middle" fill={strokeCol} fontSize="15" fontWeight="bold">
              Carbon
            </text>
            <text x="90" y="158" textAnchor="middle" fill={accent} fontSize="12">
              12.011 u
            </text>
          </svg>
        );
      case 'flowchart_decision':
        return (
          <div className="relative flex h-full w-full items-center justify-center">
            <svg viewBox="0 0 240 180" className="h-full w-full">
              <polygon
                points="120,14 218,90 120,166 22,90"
                fill={accent}
                fillOpacity="0.18"
                stroke={accent}
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center px-[22%] py-[20%]">
              {interactive && onChange ? (
                <textarea
                  value={labelText}
                  onChange={(e) => onChange({ ...data, label: e.target.value })}
                  placeholder="เงื่อนไข เช่น x > 50?"
                  rows={2}
                  className={`w-full resize-none bg-transparent text-center text-xs font-bold leading-tight outline-none focus:ring-1 focus:ring-cyan-400 rounded ${
                    isLightBoard
                      ? 'text-slate-900 placeholder-slate-500'
                      : 'text-white placeholder-slate-400'
                  }`}
                />
              ) : (
                <span
                  className={`line-clamp-3 text-center text-xs font-bold leading-tight ${
                    isLightBoard ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {labelText || 'เงื่อนไข?'}
                </span>
              )}
            </div>
            {/* Yes / No branch badges */}
            {interactive && onChange ? (
              <>
                <input
                  type="text"
                  value={data.yesLabel ?? 'จริง'}
                  onChange={(e) => onChange({ ...data, yesLabel: e.target.value })}
                  title="ป้ายกิ่งทางออกด้านล่าง (True / Yes)"
                  className="absolute bottom-0.5 left-1/2 w-16 -translate-x-1/2 rounded-full border border-emerald-400/50 bg-emerald-950/90 px-1.5 py-0.5 text-center text-[10px] font-bold text-emerald-200 outline-none focus:border-emerald-300"
                />
                <input
                  type="text"
                  value={data.noLabel ?? 'เท็จ'}
                  onChange={(e) => onChange({ ...data, noLabel: e.target.value })}
                  title="ป้ายกิ่งทางออกด้านขวา (False / No)"
                  className="absolute right-0.5 top-1/2 w-14 -translate-y-1/2 rounded-full border border-rose-400/50 bg-rose-950/90 px-1.5 py-0.5 text-center text-[10px] font-bold text-rose-200 outline-none focus:border-rose-300"
                />
              </>
            ) : (
              <>
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 rounded-full border border-emerald-400/50 bg-emerald-950/90 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  {data.yesLabel || 'จริง'}
                </span>
                <span className="absolute right-0.5 top-1/2 -translate-y-1/2 rounded-full border border-rose-400/50 bg-rose-950/90 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                  {data.noLabel || 'เท็จ'}
                </span>
              </>
            )}
          </div>
        );
      case 'stamp_excellent':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <circle
              cx="90"
              cy="90"
              r="74"
              fill={accent}
              fillOpacity="0.2"
              stroke={accent}
              strokeWidth="5"
              strokeDasharray="10 5"
            />
            <circle cx="90" cy="90" r="60" fill="none" stroke={accent} strokeWidth="2.5" />
            <text x="90" y="78" textAnchor="middle" fill={accent} fontSize="26" fontWeight="bold">
              ★ ดีมาก
            </text>
            <text x="90" y="108" textAnchor="middle" fill={strokeCol} fontSize="14" fontWeight="bold">
              EXCELLENT!
            </text>
          </svg>
        );
      case 'stamp_checked':
        return (
          <svg viewBox="0 0 200 130" className="h-full w-full">
            <rect
              x="14"
              y="18"
              width="172"
              height="94"
              rx="18"
              fill={accent}
              fillOpacity="0.18"
              stroke={accent}
              strokeWidth="4.5"
              transform="rotate(-6 100 65)"
            />
            <text
              x="100"
              y="72"
              textAnchor="middle"
              fill={accent}
              fontSize="26"
              fontWeight="bold"
              transform="rotate(-6 100 65)"
            >
              ✓ ตรวจแล้ว
            </text>
          </svg>
        );
      case 'stamp_star':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <polygon
              points="90,14 113,62 166,68 126,105 137,158 90,132 43,158 54,105 14,68 67,62"
              fill={accent}
              fillOpacity="0.22"
              stroke={accent}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <text x="90" y="102" textAnchor="middle" fill={strokeCol} fontSize="18" fontWeight="bold">
              ดาวเด่น
            </text>
          </svg>
        );
      case 'stamp_try_again':
        return (
          <svg viewBox="0 0 210 130" className="h-full w-full">
            <rect
              x="12"
              y="18"
              width="186"
              height="94"
              rx="18"
              fill={accent}
              fillOpacity="0.16"
              stroke={accent}
              strokeWidth="4"
              strokeDasharray="8 4"
            />
            <text x="105" y="64" textAnchor="middle" fill={accent} fontSize="22" fontWeight="bold">
              พยายามอีกนิด!
            </text>
            <text x="105" y="92" textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
              YOU CAN DO IT
            </text>
          </svg>
        );
      case 'fraction_bar':
        return (
          <svg viewBox="0 0 280 150" className="h-full w-full">
            {[
              { y: 12, parts: 1, fill: 1, label: '1' },
              { y: 46, parts: 2, fill: 1, label: '1/2' },
              { y: 80, parts: 3, fill: 2, label: '2/3' },
              { y: 114, parts: 4, fill: 3, label: '3/4' },
            ].map((row) => (
              <g key={row.label}>
                {Array.from({ length: row.parts }).map((_, idx) => {
                  const pw = 210 / row.parts;
                  return (
                    <rect
                      key={idx}
                      x={12 + idx * pw}
                      y={row.y}
                      width={pw}
                      height="24"
                      fill={idx < row.fill ? accent : 'none'}
                      fillOpacity={idx < row.fill ? 0.3 : 0}
                      stroke={strokeCol}
                      strokeWidth="1.8"
                    />
                  );
                })}
                <text x="234" y={row.y + 17} fill={accent} fontSize="13" fontWeight="bold">
                  {row.label}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'protractor_angle':
        return (
          <svg viewBox="0 0 240 140" className="h-full w-full">
            <path
              d="M 20 118 A 100 100 0 0 1 220 118 Z"
              fill={accent}
              fillOpacity="0.14"
              stroke={accent}
              strokeWidth="2.8"
            />
            {[0, 30, 60, 90, 120, 150, 180].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x1 = 120 - Math.cos(rad) * 100;
              const y1 = 118 - Math.sin(rad) * 100;
              const x2 = 120 - Math.cos(rad) * 84;
              const y2 = 118 - Math.sin(rad) * 84;
              return (
                <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={strokeCol} strokeWidth="1.8" />
              );
            })}
            <circle cx="120" cy="118" r="4" fill={accent} />
            <text x="120" y="96" textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
              0° — 180°
            </text>
          </svg>
        );
      case 'grid_area':
        return (
          <svg viewBox="0 0 200 200" className="h-full w-full">
            <rect x="20" y="20" width="160" height="160" fill={accent} fillOpacity="0.1" stroke={accent} strokeWidth="2.5" />
            {Array.from({ length: 9 }).map((_, i) => {
              const pos = 20 + (i + 1) * 16;
              return (
                <g key={i} stroke={mutedStroke} strokeWidth="1.2">
                  <line x1={pos} y1="20" x2={pos} y2="180" />
                  <line x1="20" y1={pos} x2="180" y2={pos} />
                </g>
              );
            })}
            <rect x="20" y="20" width="64" height="64" fill={accent} fillOpacity="0.32" stroke={accent} strokeWidth="2" />
            <text x="100" y="196" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              10 × 10 = 100%
            </text>
          </svg>
        );
      case 'bar_chart_mini':
        return (
          <svg viewBox="0 0 220 180" className="h-full w-full">
            <line x1="30" y1="20" x2="30" y2="150" stroke={strokeCol} strokeWidth="2.4" />
            <line x1="30" y1="150" x2="205" y2="150" stroke={strokeCol} strokeWidth="2.4" />
            {[
              { x: 48, h: 60, lbl: 'A' },
              { x: 88, h: 105, lbl: 'B' },
              { x: 128, h: 80, lbl: 'C' },
              { x: 168, h: 118, lbl: 'D' },
            ].map((b) => (
              <g key={b.lbl}>
                <rect x={b.x} y={150 - b.h} width="24" height={b.h} rx="4" fill={accent} fillOpacity="0.72" />
                <text x={b.x + 12} y="168" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
                  {b.lbl}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'circuit_basic':
        return (
          <svg viewBox="0 0 240 170" className="h-full w-full">
            <rect x="35" y="30" width="170" height="110" rx="8" fill="none" stroke={strokeCol} strokeWidth="2.6" />
            <rect x="25" y="70" width="20" height="30" fill={isLightBoard ? '#f8fafc' : '#0f172a'} />
            <line x1="20" y1="78" x2="50" y2="78" stroke={accent} strokeWidth="3.5" />
            <line x1="27" y1="92" x2="43" y2="92" stroke={accent} strokeWidth="2.5" />
            <circle cx="205" cy="85" r="18" fill={accent} fillOpacity="0.24" stroke={accent} strokeWidth="2.6" />
            <path d="M 196 76 L 214 94 M 214 76 L 196 94" stroke={strokeCol} strokeWidth="2" />
            <text x="120" y="22" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              วงจรไฟฟ้าอย่างง่าย
            </text>
          </svg>
        );
      case 'cell_diagram':
        return (
          <svg viewBox="0 0 220 190" className="h-full w-full">
            <ellipse cx="110" cy="95" rx="86" ry="68" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="3.2" />
            <circle cx="105" cy="92" r="26" fill={accent} fillOpacity="0.32" stroke={strokeCol} strokeWidth="2.4" />
            <circle cx="105" cy="92" r="9" fill={strokeCol} />
            <ellipse cx="152" cy="70" rx="14" ry="8" fill="none" stroke={strokeCol} strokeWidth="2" />
            <ellipse cx="66" cy="120" rx="16" ry="9" fill="none" stroke={strokeCol} strokeWidth="2" />
            <text x="110" y="180" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              นิวเคลียส & ไซโทพลาซึม
            </text>
          </svg>
        );
      case 'thermometer':
        return (
          <svg viewBox="0 0 110 220" className="h-full w-full">
            <rect x="44" y="16" width="22" height="145" rx="11" fill="none" stroke={strokeCol} strokeWidth="2.8" />
            <circle cx="55" cy="176" r="24" fill={accent} fillOpacity="0.82" stroke={strokeCol} strokeWidth="2.8" />
            <rect x="49" y="68" width="12" height="96" fill={accent} fillOpacity="0.82" />
            {[40, 68, 96, 124].map((y) => (
              <line key={y} x1="70" y1={y} x2="82" y2={y} stroke={strokeCol} strokeWidth="2" />
            ))}
            <text x="86" y="72" fill={strokeCol} fontSize="12" fontWeight="bold">
              °C
            </text>
          </svg>
        );
      case 'flowchart_process':
      case 'flowchart_start_end':
      case 'flowchart_io':
      case 'flowchart_loop': {
        const placeholder =
          data.elementId === 'flowchart_start_end'
            ? 'เริ่มต้น / จบ'
            : data.elementId === 'flowchart_io'
              ? 'รับค่า / แสดงผล'
              : data.elementId === 'flowchart_loop'
                ? 'วนซ้ำ / โปรแกรมย่อย'
                : 'ขั้นตอนการทำงาน';
        return (
          <div className="relative flex h-full w-full items-center justify-center">
            <svg viewBox="0 0 240 120" preserveAspectRatio="none" className="h-full w-full">
              {data.elementId === 'flowchart_start_end' && (
                <rect
                  x="10"
                  y="10"
                  width="220"
                  height="100"
                  rx="50"
                  fill={accent}
                  fillOpacity="0.18"
                  stroke={accent}
                  strokeWidth="3"
                />
              )}
              {data.elementId === 'flowchart_process' && (
                <rect
                  x="10"
                  y="10"
                  width="220"
                  height="100"
                  rx="10"
                  fill={accent}
                  fillOpacity="0.18"
                  stroke={accent}
                  strokeWidth="3"
                />
              )}
              {data.elementId === 'flowchart_io' && (
                <polygon
                  points="36,10 230,10 204,110 10,110"
                  fill={accent}
                  fillOpacity="0.18"
                  stroke={accent}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              )}
              {data.elementId === 'flowchart_loop' && (
                <polygon
                  points="34,10 206,10 230,60 206,110 34,110 10,60"
                  fill={accent}
                  fillOpacity="0.18"
                  stroke={accent}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            <div className="absolute inset-0 flex items-center justify-center px-[14%] py-[12%]">
              {interactive && onChange ? (
                <textarea
                  value={labelText}
                  onChange={(e) => onChange({ ...data, label: e.target.value })}
                  placeholder={placeholder}
                  rows={2}
                  className={`w-full resize-none bg-transparent text-center text-xs font-bold leading-tight outline-none focus:ring-1 focus:ring-cyan-400 rounded ${
                    isLightBoard
                      ? 'text-slate-900 placeholder-slate-500'
                      : 'text-white placeholder-slate-400'
                  }`}
                />
              ) : (
                <span
                  className={`line-clamp-3 text-center text-xs font-bold leading-tight ${
                    isLightBoard ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {labelText || placeholder}
                </span>
              )}
            </div>
          </div>
        );
      }
      case 'thinking_circle_map':
        return (
          <svg viewBox="0 0 220 200" className="h-full w-full">
            <rect x="10" y="10" width="200" height="180" rx="8" fill="none" stroke={mutedStroke} strokeWidth="2" />
            <circle cx="110" cy="100" r="74" fill="none" stroke={accent} strokeWidth="2.8" />
            <circle cx="110" cy="100" r="28" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.8" />
            <text x="110" y="105" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              หัวข้อ
            </text>
          </svg>
        );
      case 'thinking_bubble_map':
        return (
          <svg viewBox="0 0 220 200" className="h-full w-full">
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const a = (i * Math.PI) / 3;
              const bx = 110 + Math.cos(a) * 66;
              const by = 100 + Math.sin(a) * 60;
              return (
                <g key={i}>
                  <line x1="110" y1="100" x2={bx} y2={by} stroke={strokeCol} strokeWidth="2" />
                  <circle cx={bx} cy={by} r="20" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2.2" />
                </g>
              );
            })}
            <circle cx="110" cy="100" r="28" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.8" />
            <text x="110" y="105" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              ลักษณะ
            </text>
          </svg>
        );
      case 'thinking_double_bubble':
        return (
          <svg viewBox="0 0 260 180" className="h-full w-full">
            {[45, 90, 135].map((y) => (
              <g key={y}>
                <line x1="72" y1="90" x2="130" y2={y} stroke={accent} strokeWidth="1.8" />
                <line x1="188" y1="90" x2="130" y2={y} stroke={accent} strokeWidth="1.8" />
                <circle cx="130" cy={y} r="14" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2" />
              </g>
            ))}
            <circle cx="72" cy="90" r="24" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.6" />
            <circle cx="188" cy="90" r="24" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.6" />
            <text x="72" y="95" textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
              A
            </text>
            <text x="188" y="95" textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
              B
            </text>
          </svg>
        );
      case 'thinking_tree_map':
        return (
          <svg viewBox="0 0 240 180" className="h-full w-full">
            <rect x="70" y="14" width="100" height="30" rx="6" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.4" />
            <line x1="120" y1="44" x2="120" y2="68" stroke={accent} strokeWidth="2.2" />
            <line x1="44" y1="68" x2="196" y2="68" stroke={accent} strokeWidth="2.2" />
            {[44, 120, 196].map((cx) => (
              <g key={cx}>
                <line x1={cx} y1="68" x2={cx} y2="84" stroke={accent} strokeWidth="2.2" />
                <rect x={cx - 30} y="84" width="60" height="78" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                <line x1={cx - 30} y1="106" x2={cx + 30} y2="106" stroke={strokeCol} strokeWidth="1.5" />
              </g>
            ))}
          </svg>
        );
      case 'thinking_brace_map':
        return (
          <svg viewBox="0 0 240 180" className="h-full w-full">
            <rect x="12" y="70" width="62" height="40" rx="6" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.2" />
            <text x="43" y="94" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ทั้งหมด
            </text>
            <path d="M 96 32 Q 82 32 84 90 Q 82 148 96 148" fill="none" stroke={accent} strokeWidth="2.6" />
            {[38, 90, 142].map((y, idx) => (
              <rect key={y} x="106" y={y - 16} width="118" height="32" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8">
                <title>{`ส่วนที่ ${idx + 1}`}</title>
              </rect>
            ))}
          </svg>
        );
      case 'thinking_flow_map':
        return (
          <svg viewBox="0 0 260 130" className="h-full w-full">
            {[12, 94, 176].map((x, i) => (
              <g key={x}>
                <rect x={x} y="30" width="68" height="58" rx="8" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.4" />
                <text x={x + 34} y="64" textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
                  {i + 1}
                </text>
                {i < 2 && <line x1={x + 68} y1="59" x2={x + 82} y2="59" stroke={strokeCol} strokeWidth="2.4" />}
              </g>
            ))}
          </svg>
        );
      case 'thinking_multi_flow':
        return (
          <svg viewBox="0 0 260 180" className="h-full w-full">
            <rect x="92" y="54" width="76" height="72" rx="10" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.6" />
            <text x="130" y="94" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              เหตุการณ์
            </text>
            {[36, 90, 144].map((y) => (
              <g key={y}>
                <rect x="10" y={y - 15} width="58" height="30" rx="6" fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                <line x1="68" y1={y} x2="92" y2="90" stroke="#38bdf8" strokeWidth="1.8" />
                <rect x="192" y={y - 15} width="58" height="30" rx="6" fill="none" stroke="#fb923c" strokeWidth="1.8" />
                <line x1="168" y1="90" x2="192" y2={y} stroke="#fb923c" strokeWidth="1.8" />
              </g>
            ))}
          </svg>
        );
      case 'thinking_bridge_map':
        return (
          <svg viewBox="0 0 260 130" className="h-full w-full">
            {[20, 150].map((x, idx) => (
              <g key={x}>
                <rect x={x} y="24" width="84" height="28" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                <line x1={x} y1="66" x2={x + 84} y2="66" stroke={accent} strokeWidth="3" />
                <rect x={x} y="80" width="84" height="28" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                {idx === 0 && (
                  <text x="127" y="72" textAnchor="middle" fill={accent} fontSize="16" fontWeight="bold">
                    as
                  </text>
                )}
              </g>
            ))}
          </svg>
        );
      case 'thinking_six_hats':
        return (
          <svg viewBox="0 0 240 180" className="h-full w-full">
            {[
              { x: 16, y: 16, c: '#e2e8f0', t: 'ขาว' },
              { x: 92, y: 16, c: '#f43f5e', t: 'แดง' },
              { x: 168, y: 16, c: '#64748b', t: 'ดำ' },
              { x: 16, y: 98, c: '#eab308', t: 'เหลือง' },
              { x: 92, y: 98, c: '#22c55e', t: 'เขียว' },
              { x: 168, y: 98, c: '#38bdf8', t: 'ฟ้า' },
            ].map((h) => (
              <g key={h.t}>
                <rect x={h.x} y={h.y} width="58" height="66" rx="10" fill={h.c} fillOpacity="0.22" stroke={h.c} strokeWidth="2.2" />
                <text x={h.x + 29} y={h.y + 39} textAnchor="middle" fill={strokeCol} fontSize="13" fontWeight="bold">
                  {h.t}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'thinking_pmi':
        return (
          <svg viewBox="0 0 250 150" className="h-full w-full">
            {[
              { x: 12, c: '#10b981', t: 'P (+)' },
              { x: 92, c: '#f43f5e', t: 'M (-)' },
              { x: 172, c: '#f59e0b', t: 'I (?)' },
            ].map((col) => (
              <g key={col.t}>
                <rect x={col.x} y="14" width="66" height="122" rx="10" fill={col.c} fillOpacity="0.16" stroke={col.c} strokeWidth="2.2" />
                <text x={col.x + 33} y="38" textAnchor="middle" fill={col.c} fontSize="14" fontWeight="bold">
                  {col.t}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'frayer_vocab':
        return (
          <svg viewBox="0 0 240 190" className="h-full w-full">
            <rect x="14" y="14" width="212" height="162" rx="10" fill="none" stroke={accent} strokeWidth="2.4" />
            <line x1="120" y1="14" x2="120" y2="176" stroke={accent} strokeWidth="2" />
            <line x1="14" y1="95" x2="226" y2="95" stroke={accent} strokeWidth="2" />
            <rect x="78" y="72" width="84" height="46" rx="8" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2.4" />
            <text x="120" y="99" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              คำศัพท์
            </text>
          </svg>
        );
      case 'story_arc':
        return (
          <svg viewBox="0 0 260 160" className="h-full w-full">
            <path d="M 20 132 L 70 132 L 145 34 L 195 112 L 240 112" fill="none" stroke={accent} strokeWidth="3.2" strokeLinejoin="round" />
            {[
              [20, 132, 'เริ่ม'],
              [145, 34, 'จุดพีค'],
              [240, 112, 'จบ'],
            ].map(([x, y, t]) => (
              <g key={String(t)}>
                <circle cx={Number(x)} cy={Number(y)} r="6" fill={accent} />
                <text x={Number(x)} y={Number(y) - 10} textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
                  {t}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'hamburger_paragraph':
        return (
          <svg viewBox="0 0 200 180" className="h-full w-full">
            <path d="M 32 48 Q 100 10 168 48 Z" fill="#f59e0b" fillOpacity="0.32" stroke="#f59e0b" strokeWidth="2.4" />
            <rect x="28" y="56" width="144" height="24" rx="8" fill="#22c55e" fillOpacity="0.28" stroke="#22c55e" strokeWidth="2" />
            <rect x="28" y="88" width="144" height="26" rx="8" fill="#ef4444" fillOpacity="0.28" stroke="#ef4444" strokeWidth="2" />
            <rect x="32" y="122" width="136" height="28" rx="10" fill="#f59e0b" fillOpacity="0.32" stroke="#f59e0b" strokeWidth="2.4" />
            <text x="100" y="40" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ประโยคเปิด (Topic)
            </text>
            <text x="100" y="105" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ใจความ/รายละเอียด
            </text>
            <text x="100" y="140" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              สรุป (Conclusion)
            </text>
          </svg>
        );
      case 'word_web':
        return (
          <svg viewBox="0 0 220 190" className="h-full w-full">
            {[
              [42, 42, 'ความหมาย'],
              [178, 42, 'ชนิดคำ'],
              [42, 148, 'พ้อง/ตรงข้าม'],
              [178, 148, 'ตัวอย่างประโยค'],
            ].map(([x, y, t]) => (
              <g key={String(t)}>
                <line x1="110" y1="95" x2={Number(x)} y2={Number(y)} stroke={strokeCol} strokeWidth="2" />
                <rect x={Number(x) - 34} y={Number(y) - 16} width="68" height="32" rx="8" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2" />
                <text x={Number(x)} y={Number(y) + 4} textAnchor="middle" fill={strokeCol} fontSize="10" fontWeight="bold">
                  {t}
                </text>
              </g>
            ))}
            <circle cx="110" cy="95" r="26" fill={accent} fillOpacity="0.24" stroke={accent} strokeWidth="2.6" />
            <text x="110" y="99" textAnchor="middle" fill={strokeCol} fontSize="12" fontWeight="bold">
              คำหลัก
            </text>
          </svg>
        );
      case 'timeline_history':
        return (
          <svg viewBox="0 0 260 120" className="h-full w-full">
            <line x1="16" y1="62" x2="244" y2="62" stroke={accent} strokeWidth="3.5" />
            {[42, 100, 158, 216].map((x, idx) => (
              <g key={x}>
                <circle cx={x} cy="62" r="7" fill={accent} />
                <text x={x} y={idx % 2 === 0 ? 40 : 92} textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
                  {`ยุค ${idx + 1}`}
                </text>
              </g>
            ))}
          </svg>
        );
      case 'pyramid_hierarchy':
        return (
          <svg viewBox="0 0 220 190" className="h-full w-full">
            <polygon points="110,18 200,170 20,170" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.8" />
            <line x1="78" y1="72" x2="142" y2="72" stroke={strokeCol} strokeWidth="2" />
            <line x1="49" y1="121" x2="171" y2="121" stroke={strokeCol} strokeWidth="2" />
            <text x="110" y="58" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ยอด
            </text>
            <text x="110" y="102" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              กลาง
            </text>
            <text x="110" y="152" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ฐาน
            </text>
          </svg>
        );
      case 'color_wheel':
        return (
          <svg viewBox="0 0 200 200" className="h-full w-full">
            {[
              '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e',
              '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
            ].map((c, idx) => {
              const a1 = (idx * Math.PI * 2) / 12 - Math.PI / 2;
              const a2 = ((idx + 1) * Math.PI * 2) / 12 - Math.PI / 2;
              const x1 = 100 + Math.cos(a1) * 76;
              const y1 = 100 + Math.sin(a1) * 76;
              const x2 = 100 + Math.cos(a2) * 76;
              const y2 = 100 + Math.sin(a2) * 76;
              return (
                <path
                  key={c}
                  d={`M 100 100 L ${x1} ${y1} A 76 76 0 0 1 ${x2} ${y2} Z`}
                  fill={c}
                  fillOpacity="0.82"
                  stroke={isLightBoard ? '#ffffff' : '#0f172a'}
                  strokeWidth="1.5"
                />
              );
            })}
            <circle cx="100" cy="100" r="24" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={strokeCol} strokeWidth="2" />
          </svg>
        );
      case 'music_staff':
        return (
          <svg viewBox="0 0 260 110" className="h-full w-full">
            {[26, 40, 54, 68, 82].map((y) => (
              <line key={y} x1="16" y1={y} x2="244" y2={y} stroke={strokeCol} strokeWidth="1.8" />
            ))}
            <text x="26" y="74" fill={accent} fontSize="48">
              𝄞
            </text>
            {[
              [105, 82],
              [142, 68],
              [179, 54],
              [216, 40],
            ].map(([cx, cy], idx) => (
              <g key={idx}>
                <ellipse cx={cx} cy={cy} rx="8" ry="6" fill={accent} />
                <line x1={cx + 7} y1={cy} x2={cx + 7} y2={cy - 28} stroke={accent} strokeWidth="2.2" />
              </g>
            ))}
          </svg>
        );
      case 'food_pyramid':
        return (
          <svg viewBox="0 0 220 190" className="h-full w-full">
            <polygon points="22,22 198,22 110,174" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.8" />
            <line x1="48" y1="66" x2="172" y2="66" stroke={strokeCol} strokeWidth="1.8" />
            <line x1="74" y1="110" x2="146" y2="110" stroke={strokeCol} strokeWidth="1.8" />
            <text x="110" y="48" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ข้าว-แป้ง (กินพอเหมาะ)
            </text>
            <text x="110" y="92" textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
              ผัก-ผลไม้ & โปรตีน
            </text>
            <text x="110" y="138" textAnchor="middle" fill={strokeCol} fontSize="10" fontWeight="bold">
              ไขมัน/หวาน (น้อย)
            </text>
          </svg>
        );
      case 'pdca_cycle':
        return (
          <svg viewBox="0 0 220 200" className="h-full w-full">
            <circle cx="110" cy="100" r="68" fill="none" stroke={accent} strokeWidth="3" strokeDasharray="10 5" />
            {[
              { x: 110, y: 32, t: 'P วางแผน', c: '#38bdf8' },
              { x: 178, y: 100, t: 'D ทำ', c: '#22c55e' },
              { x: 110, y: 168, t: 'C ตรวจ', c: '#f59e0b' },
              { x: 42, y: 100, t: 'A ปรับปรุง', c: '#ec4899' },
            ].map((step) => (
              <g key={step.t}>
                <rect x={step.x - 32} y={step.y - 16} width="64" height="32" rx="10" fill={step.c} fillOpacity="0.22" stroke={step.c} strokeWidth="2.2" />
                <text x={step.x} y={step.y + 4} textAnchor="middle" fill={strokeCol} fontSize="11" fontWeight="bold">
                  {step.t}
                </text>
              </g>
            ))}
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 200 130" className="h-full w-full">
            <rect
              x="14"
              y="18"
              width="172"
              height="94"
              rx="18"
              fill={accent}
              fillOpacity="0.18"
              stroke={accent}
              strokeWidth="4.5"
              transform="rotate(-6 100 65)"
            />
            <text
              x="100"
              y="72"
              textAnchor="middle"
              fill={accent}
              fontSize="26"
              fontWeight="bold"
              transform="rotate(-6 100 65)"
            >
              ✓ ตรวจแล้ว
            </text>
          </svg>
        );
    }
  };

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-1.5 select-none">
      <div className="min-h-0 flex-1 w-full">{renderGraphic()}</div>
      {!isFlowchartNode &&
        (interactive && onChange ? (
          <input
            type="text"
            value={labelText}
            onChange={(e) => onChange({ ...data, label: e.target.value })}
            placeholder={meta?.label ?? 'คำอธิบายสั้น...'}
            className={`w-full rounded-md bg-transparent px-1.5 py-0.5 text-center text-[11px] font-bold outline-none focus:ring-1 focus:ring-cyan-400 ${
              isLightBoard
                ? 'text-slate-900 placeholder-slate-500'
                : 'text-slate-100 placeholder-slate-500'
            }`}
          />
        ) : (
          labelText && (
            <div
              className={`truncate px-1 text-center text-xs font-bold ${
                isLightBoard
                  ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.85)]'
                  : 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]'
              }`}
            >
              {labelText}
            </div>
          )
        ))}
    </div>
  );
}
