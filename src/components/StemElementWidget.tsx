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
          <svg viewBox="0 0 220 170" className="h-full w-full">
            <polygon
              points="110,16 202,85 110,154 18,85"
              fill={accent}
              fillOpacity="0.18"
              stroke={accent}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <text x="110" y="90" textAnchor="middle" fill={strokeCol} fontSize="16" fontWeight="bold">
              {labelText || 'เงื่อนไข?'}
            </text>
          </svg>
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
      {interactive && onChange ? (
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
      )}
    </div>
  );
}
