import type { DrawingData, WhiteboardStroke } from '../types';

interface DrawingWidgetProps {
  data: DrawingData;
}

function buildSmoothPath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x * 1000} ${y * 1000} L ${x * 1000 + 0.5} ${y * 1000 + 0.5}`;
  }
  const pts = points.map(([x, y]) => [x * 1000, y * 1000] as const);
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

function renderStrokeSvg(s: WhiteboardStroke, idx: number) {
  if (!s.points || s.points.length === 0) return null;
  const strokeWidth = Math.max(4, (s.width || 4) * 3.2);
  const opacity = s.tool === 'highlighter' ? 0.38 : 1;
  const color = s.color || '#22d3ee';

  if (s.tool === 'line' && s.points.length >= 2) {
    const [x1, y1] = s.points[0];
    const [x2, y2] = s.points[s.points.length - 1];
    return (
      <line
        key={s.id || idx}
        x1={x1 * 1000}
        y1={y1 * 1000}
        x2={x2 * 1000}
        y2={y2 * 1000}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        opacity={opacity}
        vectorEffect="non-scaling-stroke"
      />
    );
  }

  if (s.tool === 'arrow' && s.points.length >= 2) {
    const [x1, y1] = s.points[0];
    const [x2, y2] = s.points[s.points.length - 1];
    const ax1 = x1 * 1000;
    const ay1 = y1 * 1000;
    const ax2 = x2 * 1000;
    const ay2 = y2 * 1000;
    const angle = Math.atan2(ay2 - ay1, ax2 - ax1);
    const headLen = Math.max(36, strokeWidth * 2.4);
    const hx1 = ax2 - headLen * Math.cos(angle - Math.PI / 6);
    const hy1 = ay2 - headLen * Math.sin(angle - Math.PI / 6);
    const hx2 = ax2 - headLen * Math.cos(angle + Math.PI / 6);
    const hy2 = ay2 - headLen * Math.sin(angle + Math.PI / 6);
    return (
      <g key={s.id || idx} opacity={opacity}>
        <line
          x1={ax1}
          y1={ay1}
          x2={ax2}
          y2={ay2}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={`${hx1},${hy1} ${ax2},${ay2} ${hx2},${hy2}`}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    );
  }

  if (s.tool === 'rect' && s.points.length >= 2) {
    const [x1, y1] = s.points[0];
    const [x2, y2] = s.points[s.points.length - 1];
    const rx = Math.min(x1, x2) * 1000;
    const ry = Math.min(y1, y2) * 1000;
    const rw = Math.abs(x2 - x1) * 1000;
    const rh = Math.abs(y2 - y1) * 1000;
    return (
      <rect
        key={s.id || idx}
        x={rx}
        y={ry}
        width={Math.max(4, rw)}
        height={Math.max(4, rh)}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        opacity={opacity}
        vectorEffect="non-scaling-stroke"
      />
    );
  }

  if (s.tool === 'circle' && s.points.length >= 2) {
    const [x1, y1] = s.points[0];
    const [x2, y2] = s.points[s.points.length - 1];
    const cx = ((x1 + x2) / 2) * 1000;
    const cy = ((y1 + y2) / 2) * 1000;
    const rx = Math.max(4, (Math.abs(x2 - x1) / 2) * 1000);
    const ry = Math.max(4, (Math.abs(y2 - y1) / 2) * 1000);
    return (
      <ellipse
        key={s.id || idx}
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        opacity={opacity}
        vectorEffect="non-scaling-stroke"
      />
    );
  }

  return (
    <path
      key={s.id || idx}
      d={buildSmoothPath(s.points)}
      fill="none"
      stroke={color}
      strokeWidth={s.tool === 'highlighter' ? Math.max(12, strokeWidth * 2.2) : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
      vectorEffect="non-scaling-stroke"
    />
  );
}

export function DrawingWidget({ data }: DrawingWidgetProps) {
  return (
    <div className="h-full w-full select-none">
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
      >
        {data.strokes.map((stroke, idx) => renderStrokeSvg(stroke, idx))}
      </svg>
    </div>
  );
}
