import { RotateCcw, RotateCw } from 'lucide-react';
import type { GeometryToolData } from '../types';

interface GeometryToolWidgetProps {
  data: GeometryToolData;
  interactive: boolean;
  isLightBoard?: boolean;
  onChange?: (next: GeometryToolData) => void;
  onStampCompassCircle?: (radiusNorm: number) => void;
}

export function GeometryToolWidget({
  data,
  interactive,
  isLightBoard = false,
  onChange,
  onStampCompassCircle,
}: GeometryToolWidgetProps) {
  const angle = Math.round(data.angleDeg ?? 0);
  const radius = data.radius ?? 0.16;
  const strokeCol = isLightBoard ? '#0f172a' : '#e2e8f0';

  const rotateBy = (delta: number) => {
    if (!onChange) return;
    onChange({ ...data, angleDeg: (((angle + delta) % 360) + 360) % 360 });
  };

  return (
    <div className="flex h-full w-full flex-col justify-between p-1.5 pt-7 select-none">
      {interactive && onChange && (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="z-10 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-slate-950/80 px-2 py-0.5 text-[10px] text-slate-200 backdrop-blur"
        >
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'ruler', label: 'ไม้บรรทัด' },
                { id: 'protractor', label: 'ครึ่งวงกลม' },
                { id: 'compass', label: 'วงเวียน' },
                { id: 'set_square_45', label: 'ฉาก 45°' },
                { id: 'set_square_30', label: 'ฉาก 30-60°' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChange({ ...data, tool: t.id })}
                className={`rounded px-1.5 py-0.5 font-bold ${
                  data.tool === t.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => rotateBy(-15)}
              title="หมุนซ้าย 15°"
              className="rounded bg-slate-800 p-0.5 hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
            <span className="font-mono font-bold text-cyan-300">{angle}°</span>
            <button
              type="button"
              onClick={() => rotateBy(15)}
              title="หมุนขวา 15°"
              className="rounded bg-slate-800 p-0.5 hover:bg-slate-700"
            >
              <RotateCw className="h-3 w-3" />
            </button>
            {data.tool === 'compass' && onStampCompassCircle && (
              <button
                type="button"
                onClick={() => onStampCompassCircle(radius)}
                className="ml-1 rounded bg-emerald-500/25 px-1.5 py-0.5 font-bold text-emerald-200 hover:bg-emerald-500/40"
              >
                วาดวงกลม
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-visible"
        style={{ transform: `rotate(${angle}deg)` }}
      >
        {data.tool === 'ruler' && (
          <svg viewBox="0 0 400 72" className="h-full w-full">
            <rect
              x="4"
              y="8"
              width="392"
              height="56"
              rx="6"
              fill="rgba(250, 204, 21, 0.22)"
              stroke="#facc15"
              strokeWidth="2.4"
            />
            {Array.from({ length: 31 }).map((_, cm) => {
              const x = 18 + cm * 12;
              const isMajor = cm % 5 === 0;
              return (
                <g key={cm}>
                  <line
                    x1={x}
                    y1="8"
                    x2={x}
                    y2={isMajor ? 32 : 20}
                    stroke={strokeCol}
                    strokeWidth={isMajor ? 2 : 1.2}
                  />
                  {isMajor && (
                    <text
                      x={x}
                      y="48"
                      textAnchor="middle"
                      fill={strokeCol}
                      fontSize="11"
                      fontWeight="bold"
                    >
                      {cm / 2}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {data.tool === 'protractor' && (
          <svg viewBox="0 0 260 150" className="h-full w-full">
            <path
              d="M 18 132 A 112 112 0 0 1 242 132 Z"
              fill="rgba(56, 189, 248, 0.18)"
              stroke="#38bdf8"
              strokeWidth="2.6"
            />
            {Array.from({ length: 13 }).map((_, idx) => {
              const deg = idx * 15;
              const rad = (deg * Math.PI) / 180;
              const x1 = 130 - Math.cos(rad) * 112;
              const y1 = 132 - Math.sin(rad) * 112;
              const x2 = 130 - Math.cos(rad) * (deg % 30 === 0 ? 90 : 100);
              const y2 = 132 - Math.sin(rad) * (deg % 30 === 0 ? 90 : 100);
              return (
                <g key={deg}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={strokeCol} strokeWidth="1.6" />
                  {deg % 30 === 0 && (
                    <text
                      x={130 - Math.cos(rad) * 76}
                      y={132 - Math.sin(rad) * 76}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={strokeCol}
                      fontSize="9"
                      fontWeight="bold"
                    >
                      {deg}°
                    </text>
                  )}
                </g>
              );
            })}
            <circle cx="130" cy="132" r="4" fill="#38bdf8" />
          </svg>
        )}

        {data.tool === 'compass' && (
          <svg viewBox="0 0 220 200" className="h-full w-full">
            <circle
              cx="110"
              cy="100"
              r={Math.round(radius * 360)}
              fill="rgba(52, 211, 153, 0.1)"
              stroke="#34d399"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <line x1="110" y1="24" x2="110" y2="100" stroke="#94a3b8" strokeWidth="3.5" />
            <line
              x1="110"
              y1="24"
              x2={110 + Math.round(radius * 360)}
              y2="100"
              stroke="#34d399"
              strokeWidth="3.5"
            />
            <circle cx="110" cy="22" r="7" fill="#34d399" />
            <circle cx="110" cy="100" r="4" fill="#f43f5e" />
            <circle cx={110 + Math.round(radius * 360)} cy="100" r="5" fill="#22d3ee" />
          </svg>
        )}

        {data.tool === 'set_square_45' && (
          <svg viewBox="0 0 200 200" className="h-full w-full">
            <polygon
              points="20,180 20,20 180,180"
              fill="rgba(167, 139, 250, 0.18)"
              stroke="#a78bfa"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <polygon points="48,152 48,88 112,152" fill="none" stroke="#a78bfa" strokeWidth="1.6" />
            <text x="34" y="170" fill={strokeCol} fontSize="11" fontWeight="bold">
              90°
            </text>
            <text x="28" y="48" fill={strokeCol} fontSize="10" fontWeight="bold">
              45°
            </text>
            <text x="148" y="172" fill={strokeCol} fontSize="10" fontWeight="bold">
              45°
            </text>
          </svg>
        )}

        {data.tool === 'set_square_30' && (
          <svg viewBox="0 0 240 160" className="h-full w-full">
            <polygon
              points="20,144 20,20 220,144"
              fill="rgba(251, 146, 60, 0.18)"
              stroke="#fb923c"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <polygon points="46,124 46,64 144,124" fill="none" stroke="#fb923c" strokeWidth="1.6" />
            <text x="30" y="136" fill={strokeCol} fontSize="11" fontWeight="bold">
              90°
            </text>
            <text x="26" y="44" fill={strokeCol} fontSize="10" fontWeight="bold">
              60°
            </text>
            <text x="184" y="138" fill={strokeCol} fontSize="10" fontWeight="bold">
              30°
            </text>
          </svg>
        )}
      </div>

      {interactive && onChange && data.tool === 'compass' && (
        <div
          data-no-pan="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center gap-2 px-2 text-[10px] text-slate-300"
        >
          <span>รัศมี:</span>
          <input
            type="range"
            min={0.08}
            max={0.26}
            step={0.01}
            value={radius}
            onChange={(e) => onChange({ ...data, radius: Number(e.target.value) })}
            className="flex-1 accent-emerald-400"
          />
          <span className="font-mono">{Math.round(radius * 100)}</span>
        </div>
      )}
    </div>
  );
}
