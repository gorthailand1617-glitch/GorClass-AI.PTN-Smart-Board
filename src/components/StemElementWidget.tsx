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
  const isOrganizerWidget =
    data.elementId === 'thinking_circle_map' ||
    data.elementId === 'thinking_bubble_map' ||
    data.elementId === 'thinking_double_bubble' ||
    data.elementId === 'thinking_tree_map' ||
    data.elementId === 'thinking_brace_map' ||
    data.elementId === 'thinking_flow_map' ||
    data.elementId === 'thinking_multi_flow' ||
    data.elementId === 'thinking_bridge_map' ||
    data.elementId === 'thinking_six_hats' ||
    data.elementId === 'thinking_pmi' ||
    data.elementId === 'frayer_vocab';

  const updateSlot = (key: string, value: string) => {
    if (!onChange) return;
    onChange({
      ...data,
      slots: {
        ...(data.slots ?? {}),
        [key]: value,
      },
    });
  };

  const renderSlotBox = (
    key: string,
    placeholder: string,
    boxStyle: React.CSSProperties,
    multiline = false,
    textCls = 'text-[11px]',
  ) => {
    const val = data.slots?.[key] ?? '';
    return (
      <div
        key={key}
        style={boxStyle}
        className="absolute flex items-center justify-center px-1"
      >
        {interactive && onChange ? (
          multiline ? (
            <textarea
              value={val}
              placeholder={placeholder}
              data-no-pan="true"
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => updateSlot(key, e.target.value)}
              rows={2}
              className={`h-full w-full resize-none rounded bg-transparent text-center font-bold leading-tight outline-none focus:ring-1 focus:ring-cyan-400 ${textCls} ${
                isLightBoard ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-slate-400'
              }`}
            />
          ) : (
            <input
              type="text"
              value={val}
              placeholder={placeholder}
              data-no-pan="true"
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => updateSlot(key, e.target.value)}
              className={`w-full rounded bg-transparent text-center font-bold outline-none focus:ring-1 focus:ring-cyan-400 ${textCls} ${
                isLightBoard ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-slate-400'
              }`}
            />
          )
        ) : (
          <span
            className={`line-clamp-3 text-center font-bold leading-tight ${textCls} ${
              isLightBoard ? 'text-slate-900' : 'text-white'
            }`}
          >
            {val || placeholder}
          </span>
        )}
      </div>
    );
  };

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
          <div className="relative h-full w-full">
            <svg viewBox="0 0 220 200" preserveAspectRatio="none" className="h-full w-full">
              <rect x="10" y="10" width="200" height="180" rx="8" fill="none" stroke={mutedStroke} strokeWidth="2" />
              <circle cx="110" cy="100" r="74" fill="none" stroke={accent} strokeWidth="2.8" />
              <circle cx="110" cy="100" r="28" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.8" />
            </svg>
            {renderSlotBox('center', 'หัวข้อ', { left: '37%', top: '38%', width: '26%', height: '24%' }, true, 'text-[11px]')}
            {renderSlotBox('outer_top', 'บริบท/คำนิยาม...', { left: '22%', top: '14%', width: '56%', height: '18%' }, false, 'text-[10px]')}
            {renderSlotBox('outer_bottom', 'แหล่งอ้างอิง...', { left: '22%', top: '68%', width: '56%', height: '18%' }, false, 'text-[10px]')}
          </div>
        );
      case 'thinking_bubble_map':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 220 200" preserveAspectRatio="none" className="h-full w-full">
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
            </svg>
            {renderSlotBox('center', 'สิ่งที่บรรยาย', { left: '37%', top: '38%', width: '26%', height: '24%' }, true, 'text-[11px]')}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const a = (i * Math.PI) / 3;
              const leftPct = ((110 + Math.cos(a) * 66 - 18) / 220) * 100;
              const topPct = ((100 + Math.sin(a) * 60 - 16) / 200) * 100;
              return renderSlotBox(
                `b${i}`,
                `ลักษณะ ${i + 1}`,
                { left: `${leftPct}%`, top: `${topPct}%`, width: '16.5%', height: '16%' },
                false,
                'text-[9px]',
              );
            })}
          </div>
        );
      case 'thinking_double_bubble':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 260 180" preserveAspectRatio="none" className="h-full w-full">
              {[45, 90, 135].map((y) => (
                <g key={y}>
                  <line x1="72" y1="90" x2="130" y2={y} stroke={accent} strokeWidth="1.8" />
                  <line x1="188" y1="90" x2="130" y2={y} stroke={accent} strokeWidth="1.8" />
                  <circle cx="130" cy={y} r="15" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2" />
                </g>
              ))}
              <circle cx="72" cy="90" r="25" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.6" />
              <circle cx="188" cy="90" r="25" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.6" />
            </svg>
            {renderSlotBox('left', 'หัวข้อ A', { left: '18%', top: '37%', width: '19%', height: '26%' }, true, 'text-[11px]')}
            {renderSlotBox('right', 'หัวข้อ B', { left: '63%', top: '37%', width: '19%', height: '26%' }, true, 'text-[11px]')}
            {[45, 90, 135].map((y, idx) =>
              renderSlotBox(
                `s${idx}`,
                'เหมือน',
                { left: '43.5%', top: `${((y - 13) / 180) * 100}%`, width: '13%', height: '15%' },
                false,
                'text-[9px]',
              ),
            )}
          </div>
        );
      case 'thinking_tree_map':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 240 180" preserveAspectRatio="none" className="h-full w-full">
              <rect x="65" y="14" width="110" height="30" rx="6" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.4" />
              <line x1="120" y1="44" x2="120" y2="68" stroke={accent} strokeWidth="2.2" />
              <line x1="44" y1="68" x2="196" y2="68" stroke={accent} strokeWidth="2.2" />
              {[44, 120, 196].map((cx) => (
                <g key={cx}>
                  <line x1={cx} y1="68" x2={cx} y2="84" stroke={accent} strokeWidth="2.2" />
                  <rect x={cx - 32} y="84" width="64" height="80" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                  <line x1={cx - 32} y1="108" x2={cx + 32} y2="108" stroke={strokeCol} strokeWidth="1.5" />
                </g>
              ))}
            </svg>
            {renderSlotBox('title', 'หัวข้อหลัก', { left: '27%', top: '8%', width: '46%', height: '16%' }, false, 'text-[11px]')}
            {[44, 120, 196].map((cx, idx) => (
              <div key={cx}>
                {renderSlotBox(
                  `c${idx + 1}`,
                  `หมวด ${idx + 1}`,
                  { left: `${((cx - 30) / 240) * 100}%`, top: '47%', width: '25%', height: '13%' },
                  false,
                  'text-[10px]',
                )}
                {renderSlotBox(
                  `b${idx + 1}`,
                  'รายการ...',
                  { left: `${((cx - 30) / 240) * 100}%`, top: '61%', width: '25%', height: '30%' },
                  true,
                  'text-[10px]',
                )}
              </div>
            ))}
          </div>
        );
      case 'thinking_brace_map':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 240 180" preserveAspectRatio="none" className="h-full w-full">
              <rect x="12" y="68" width="62" height="44" rx="6" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.2" />
              <path d="M 96 32 Q 82 32 84 90 Q 82 148 96 148" fill="none" stroke={accent} strokeWidth="2.6" />
              {[38, 90, 142].map((y) => (
                <rect key={y} x="106" y={y - 18} width="120" height="36" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
              ))}
            </svg>
            {renderSlotBox('whole', 'ทั้งหมด', { left: '5%', top: '38%', width: '25.8%', height: '24%' }, true, 'text-[11px]')}
            {[
              { key: 'p1', top: '11%', ph: 'ส่วนประกอบ 1' },
              { key: 'p2', top: '40%', ph: 'ส่วนประกอบ 2' },
              { key: 'p3', top: '69%', ph: 'ส่วนประกอบ 3' },
            ].map((slot) =>
              renderSlotBox(slot.key, slot.ph, { left: '44.5%', top: slot.top, width: '49.5%', height: '20%' }, false, 'text-[11px]'),
            )}
          </div>
        );
      case 'thinking_flow_map':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 260 130" preserveAspectRatio="none" className="h-full w-full">
              {[12, 94, 176].map((x, i) => (
                <g key={x}>
                  <rect x={x} y="22" width="68" height="86" rx="8" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.4" />
                  {i < 2 && <line x1={x + 68} y1="65" x2={x + 82} y2="65" stroke={strokeCol} strokeWidth="2.4" />}
                </g>
              ))}
            </svg>
            {[12, 94, 176].map((x, i) =>
              renderSlotBox(
                `s${i + 1}`,
                `ขั้นที่ ${i + 1}`,
                { left: `${(x / 260) * 100}%`, top: '18%', width: '26%', height: '64%' },
                true,
                'text-[11px]',
              ),
            )}
          </div>
        );
      case 'thinking_multi_flow':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 260 180" preserveAspectRatio="none" className="h-full w-full">
              <rect x="92" y="52" width="76" height="76" rx="10" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="2.6" />
              {[36, 90, 144].map((y) => (
                <g key={y}>
                  <rect x="8" y={y - 18} width="62" height="36" rx="6" fill="none" stroke="#38bdf8" strokeWidth="1.8" />
                  <line x1="70" y1={y} x2="92" y2="90" stroke="#38bdf8" strokeWidth="1.8" />
                  <rect x="190" y={y - 18} width="62" height="36" rx="6" fill="none" stroke="#fb923c" strokeWidth="1.8" />
                  <line x1="168" y1="90" x2="190" y2={y} stroke="#fb923c" strokeWidth="1.8" />
                </g>
              ))}
            </svg>
            {renderSlotBox('event', 'เหตุการณ์', { left: '35.5%', top: '30%', width: '29%', height: '40%' }, true, 'text-[11px]')}
            {[36, 90, 144].map((y, idx) => (
              <div key={y}>
                {renderSlotBox(
                  `c${idx + 1}`,
                  `เหตุ ${idx + 1}`,
                  { left: '3%', top: `${((y - 17) / 180) * 100}%`, width: '24%', height: '19%' },
                  false,
                  'text-[10px]',
                )}
                {renderSlotBox(
                  `e${idx + 1}`,
                  `ผล ${idx + 1}`,
                  { left: '73%', top: `${((y - 17) / 180) * 100}%`, width: '24%', height: '19%' },
                  false,
                  'text-[10px]',
                )}
              </div>
            ))}
          </div>
        );
      case 'thinking_bridge_map':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 260 130" preserveAspectRatio="none" className="h-full w-full">
              {[16, 154].map((x, idx) => (
                <g key={x}>
                  <rect x={x} y="16" width="90" height="34" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                  <line x1={x} y1="62" x2={x + 90} y2="62" stroke={accent} strokeWidth="3" />
                  <rect x={x} y="74" width="90" height="34" rx="6" fill="none" stroke={strokeCol} strokeWidth="1.8" />
                  {idx === 0 && (
                    <text x="130" y="68" textAnchor="middle" fill={accent} fontSize="15" fontWeight="bold">
                      as
                    </text>
                  )}
                </g>
              ))}
            </svg>
            {renderSlotBox('a1', 'คำ A1', { left: '6%', top: '13%', width: '34.5%', height: '25%' }, false, 'text-[11px]')}
            {renderSlotBox('a2', 'คำ A2', { left: '6%', top: '58%', width: '34.5%', height: '25%' }, false, 'text-[11px]')}
            {renderSlotBox('b1', 'คำ B1', { left: '59.5%', top: '13%', width: '34.5%', height: '25%' }, false, 'text-[11px]')}
            {renderSlotBox('b2', 'คำ B2', { left: '59.5%', top: '58%', width: '34.5%', height: '25%' }, false, 'text-[11px]')}
            {renderSlotBox('factor', 'ความสัมพันธ์: ...', { left: '15%', top: '84%', width: '70%', height: '16%' }, false, 'text-[10px]')}
          </div>
        );
      case 'thinking_six_hats':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 240 180" preserveAspectRatio="none" className="h-full w-full">
              {[
                { x: 10, y: 10, c: '#e2e8f0' },
                { x: 88, y: 10, c: '#f43f5e' },
                { x: 166, y: 10, c: '#64748b' },
                { x: 10, y: 95, c: '#eab308' },
                { x: 88, y: 95, c: '#22c55e' },
                { x: 166, y: 95, c: '#38bdf8' },
              ].map((h, i) => (
                <rect key={i} x={h.x} y={h.y} width="64" height="75" rx="10" fill={h.c} fillOpacity="0.2" stroke={h.c} strokeWidth="2.2" />
              ))}
            </svg>
            {[
              { k: 'white', ph: 'ขาว: ข้อมูล', l: '4.5%', t: '7%' },
              { k: 'red', ph: 'แดง: รู้สึก', l: '37%', t: '7%' },
              { k: 'black', ph: 'ดำ: จุดเสี่ยง', l: '69.5%', t: '7%' },
              { k: 'yellow', ph: 'เหลือง: ข้อดี', l: '4.5%', t: '54%' },
              { k: 'green', ph: 'เขียว: ไอเดีย', l: '37%', t: '54%' },
              { k: 'blue', ph: 'ฟ้า: สรุป', l: '69.5%', t: '54%' },
            ].map((h) =>
              renderSlotBox(h.k, h.ph, { left: h.l, top: h.t, width: '26%', height: '39%' }, true, 'text-[10px]'),
            )}
          </div>
        );
      case 'thinking_pmi':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 250 150" preserveAspectRatio="none" className="h-full w-full">
              {[
                { x: 8, c: '#10b981', t: 'P (+)' },
                { x: 90, c: '#f43f5e', t: 'M (-)' },
                { x: 172, c: '#f59e0b', t: 'I (?)' },
              ].map((col) => (
                <g key={col.t}>
                  <rect x={col.x} y="10" width="70" height="130" rx="10" fill={col.c} fillOpacity="0.16" stroke={col.c} strokeWidth="2.2" />
                  <text x={col.x + 35} y="30" textAnchor="middle" fill={col.c} fontSize="13" fontWeight="bold">
                    {col.t}
                  </text>
                </g>
              ))}
            </svg>
            {renderSlotBox('plus', 'ข้อดี...', { left: '3.5%', top: '24%', width: '27.5%', height: '68%' }, true, 'text-[10px]')}
            {renderSlotBox('minus', 'ข้อเสีย...', { left: '36.2%', top: '24%', width: '27.5%', height: '68%' }, true, 'text-[10px]')}
            {renderSlotBox('interesting', 'น่าสนใจ...', { left: '69%', top: '24%', width: '27.5%', height: '68%' }, true, 'text-[10px]')}
          </div>
        );
      case 'frayer_vocab':
        return (
          <div className="relative h-full w-full">
            <svg viewBox="0 0 240 190" preserveAspectRatio="none" className="h-full w-full">
              <rect x="10" y="10" width="220" height="170" rx="10" fill="none" stroke={accent} strokeWidth="2.4" />
              <line x1="120" y1="10" x2="120" y2="180" stroke={accent} strokeWidth="2" />
              <line x1="10" y1="95" x2="230" y2="95" stroke={accent} strokeWidth="2" />
              <rect x="78" y="72" width="84" height="46" rx="8" fill={isLightBoard ? '#f8fafc' : '#0f172a'} stroke={accent} strokeWidth="2.4" />
            </svg>
            {renderSlotBox('word', 'คำศัพท์', { left: '33%', top: '39%', width: '34%', height: '22%' }, false, 'text-[11px]')}
            {renderSlotBox('def', 'นิยาม...', { left: '5%', top: '7%', width: '43%', height: '35%' }, true, 'text-[10px]')}
            {renderSlotBox('char', 'ลักษณะ...', { left: '52%', top: '7%', width: '43%', height: '35%' }, true, 'text-[10px]')}
            {renderSlotBox('ex', 'ตัวอย่าง...', { left: '5%', top: '57%', width: '43%', height: '35%' }, true, 'text-[10px]')}
            {renderSlotBox('nonex', 'ไม่ใช่ตัวอย่าง...', { left: '52%', top: '57%', width: '43%', height: '35%' }, true, 'text-[10px]')}
          </div>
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
      case 'shape_pentagon':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <polygon points="90,14 166,68 136,158 44,158 14,68" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="3.2" strokeLinejoin="round" />
          </svg>
        );
      case 'shape_hexagon':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <polygon points="90,14 158,52 158,128 90,166 22,128 22,52" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="3.2" strokeLinejoin="round" />
          </svg>
        );
      case 'shape_star':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <polygon points="90,12 113,62 168,68 126,105 138,160 90,132 42,160 54,105 12,68 67,62" fill={accent} fillOpacity="0.24" stroke={accent} strokeWidth="3.2" strokeLinejoin="round" />
          </svg>
        );
      case 'shape_cube':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <polygon points="36,56 116,56 148,28 68,28" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="2.6" strokeLinejoin="round" />
            <rect x="36" y="56" width="80" height="92" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.6" strokeLinejoin="round" />
            <polygon points="116,56 148,28 148,120 116,148" fill={accent} fillOpacity="0.1" stroke={accent} strokeWidth="2.6" strokeLinejoin="round" />
          </svg>
        );
      case 'shape_cylinder':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <path d="M 40 42 L 40 138 A 50 18 0 0 0 140 138 L 140 42" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="2.8" />
            <ellipse cx="90" cy="42" rx="50" ry="18" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="2.8" />
          </svg>
        );
      case 'shape_cone':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <path d="M 90 18 L 36 142 A 54 16 0 0 0 144 142 Z" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="2.8" strokeLinejoin="round" />
            <ellipse cx="90" cy="142" rx="54" ry="16" fill="none" stroke={accent} strokeWidth="2" strokeDasharray="5 4" />
          </svg>
        );
      case 'shape_sphere':
        return (
          <svg viewBox="0 0 180 180" className="h-full w-full">
            <circle cx="90" cy="90" r="70" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="3" />
            <ellipse cx="90" cy="90" rx="70" ry="22" fill="none" stroke={accent} strokeWidth="1.8" strokeDasharray="6 4" />
            <ellipse cx="90" cy="90" rx="26" ry="70" fill="none" stroke={accent} strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>
        );
      case 'shape_callout':
        return (
          <svg viewBox="0 0 220 160" className="h-full w-full">
            <path d="M 20 18 H 200 A 14 14 0 0 1 214 32 V 104 A 14 14 0 0 1 200 118 H 84 L 46 148 L 56 118 H 20 A 14 14 0 0 1 6 104 V 32 A 14 14 0 0 1 20 18 Z" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="2.8" strokeLinejoin="round" />
          </svg>
        );
      case 'shape_double_arrow':
        return (
          <svg viewBox="0 0 240 110" className="h-full w-full">
            <polygon points="10,55 54,20 54,40 186,40 186,20 230,55 186,90 186,70 54,70 54,90" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="2.8" strokeLinejoin="round" />
          </svg>
        );
      case 'sticker_trophy':
      case 'sticker_medal':
      case 'sticker_clap':
      case 'sticker_lightbulb':
      case 'sticker_rocket':
      case 'sticker_heart':
      case 'sticker_fire':
      case 'sticker_100': {
        const emojiMap: Record<string, string> = {
          sticker_trophy: '🏆',
          sticker_medal: '🥇',
          sticker_clap: '👏',
          sticker_lightbulb: '💡',
          sticker_rocket: '🚀',
          sticker_heart: '❤️',
          sticker_fire: '🔥',
          sticker_100: '💯',
        };
        return (
          <div className="flex h-full w-full items-center justify-center">
            <span className="text-5xl sm:text-6xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]">
              {emojiMap[data.elementId] ?? '⭐'}
            </span>
          </div>
        );
      }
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
        !isOrganizerWidget &&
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
