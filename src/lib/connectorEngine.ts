import type {
  CanvasConnector,
  CanvasItem,
  CoBoardConfig,
  CoBoardMode,
  ConnectorArrow,
  ConnectorStyle,
  PresentationFrame,
  StemElementData,
  StemElementId,
} from '../types';

export const STEM_ELEMENT_IDS: ReadonlyArray<StemElementId> = [
  'coord_xy',
  'number_line',
  'triangle_right',
  'circle_geometry',
  'fraction_bar',
  'protractor_angle',
  'grid_area',
  'bar_chart_mini',
  'beaker_lab',
  'microscope',
  'periodic_mini',
  'circuit_basic',
  'cell_diagram',
  'thermometer',
  'flowchart_decision',
  'flowchart_process',
  'flowchart_start_end',
  'flowchart_io',
  'flowchart_loop',
  'thinking_circle_map',
  'thinking_bubble_map',
  'thinking_double_bubble',
  'thinking_tree_map',
  'thinking_brace_map',
  'thinking_flow_map',
  'thinking_multi_flow',
  'thinking_bridge_map',
  'thinking_six_hats',
  'thinking_pmi',
  'frayer_vocab',
  'story_arc',
  'hamburger_paragraph',
  'word_web',
  'timeline_history',
  'pyramid_hierarchy',
  'color_wheel',
  'music_staff',
  'food_pyramid',
  'pdca_cycle',
  'stamp_excellent',
  'stamp_checked',
  'stamp_star',
  'stamp_try_again',
  'shape_pentagon',
  'shape_hexagon',
  'shape_star',
  'shape_cube',
  'shape_cylinder',
  'shape_cone',
  'shape_sphere',
  'shape_callout',
  'shape_double_arrow',
  'sticker_trophy',
  'sticker_medal',
  'sticker_clap',
  'sticker_lightbulb',
  'sticker_rocket',
  'sticker_heart',
  'sticker_fire',
  'sticker_100',
];

const STEM_ELEMENT_ID_SET = new Set<string>(STEM_ELEMENT_IDS);

export interface StemElementMeta {
  id: StemElementId;
  label: string;
  category:
    | 'thinking'
    | 'math'
    | 'science'
    | 'flowchart'
    | 'language'
    | 'humanities'
    | 'shapes'
    | 'sticker'
    | 'stamp';
  defaultW: number;
  defaultH: number;
  defaultAccent: string;
}

export const STEM_ELEMENT_CATALOG: ReadonlyArray<StemElementMeta> = [
  {
    id: 'coord_xy',
    label: 'แกนพิกัด X-Y',
    category: 'math',
    defaultW: 0.28,
    defaultH: 0.34,
    defaultAccent: '#22d3ee',
  },
  {
    id: 'number_line',
    label: 'เส้นจำนวน',
    category: 'math',
    defaultW: 0.36,
    defaultH: 0.16,
    defaultAccent: '#38bdf8',
  },
  {
    id: 'triangle_right',
    label: 'สามเหลี่ยมมุมฉาก',
    category: 'math',
    defaultW: 0.24,
    defaultH: 0.26,
    defaultAccent: '#facc15',
  },
  {
    id: 'circle_geometry',
    label: 'วงกลม & รัศมี',
    category: 'math',
    defaultW: 0.24,
    defaultH: 0.28,
    defaultAccent: '#a78bfa',
  },
  {
    id: 'beaker_lab',
    label: 'บีกเกอร์ทดลอง',
    category: 'science',
    defaultW: 0.22,
    defaultH: 0.3,
    defaultAccent: '#34d399',
  },
  {
    id: 'microscope',
    label: 'กล้องจุลทรรศน์',
    category: 'science',
    defaultW: 0.22,
    defaultH: 0.32,
    defaultAccent: '#38bdf8',
  },
  {
    id: 'periodic_mini',
    label: 'การ์ดธาตุเคมี',
    category: 'science',
    defaultW: 0.2,
    defaultH: 0.24,
    defaultAccent: '#f59e0b',
  },
  {
    id: 'flowchart_decision',
    label: 'เงื่อนไขผังงาน',
    category: 'flowchart',
    defaultW: 0.25,
    defaultH: 0.24,
    defaultAccent: '#ec4899',
  },
  {
    id: 'flowchart_process',
    label: 'ผังงาน: กระบวนการ',
    category: 'flowchart',
    defaultW: 0.22,
    defaultH: 0.16,
    defaultAccent: '#38bdf8',
  },
  {
    id: 'flowchart_start_end',
    label: 'ผังงาน: เริ่มต้น / จบ',
    category: 'flowchart',
    defaultW: 0.2,
    defaultH: 0.13,
    defaultAccent: '#10b981',
  },
  {
    id: 'flowchart_io',
    label: 'ผังงาน: รับ/แสดงผล',
    category: 'flowchart',
    defaultW: 0.23,
    defaultH: 0.16,
    defaultAccent: '#f59e0b',
  },
  {
    id: 'flowchart_loop',
    label: 'ผังงาน: วนซ้ำ / ย่อย',
    category: 'flowchart',
    defaultW: 0.22,
    defaultH: 0.16,
    defaultAccent: '#a78bfa',
  },
  // Math extras
  {
    id: 'fraction_bar',
    label: 'แถบเศษส่วน',
    category: 'math',
    defaultW: 0.3,
    defaultH: 0.22,
    defaultAccent: '#fb923c',
  },
  {
    id: 'protractor_angle',
    label: 'ครึ่งวงกลมวัดมุม',
    category: 'math',
    defaultW: 0.28,
    defaultH: 0.2,
    defaultAccent: '#38bdf8',
  },
  {
    id: 'grid_area',
    label: 'ตารางร้อยละ 10×10',
    category: 'math',
    defaultW: 0.24,
    defaultH: 0.28,
    defaultAccent: '#34d399',
  },
  {
    id: 'bar_chart_mini',
    label: 'กราฟแท่งเปรียบเทียบ',
    category: 'math',
    defaultW: 0.26,
    defaultH: 0.26,
    defaultAccent: '#60a5fa',
  },
  // Science extras
  {
    id: 'circuit_basic',
    label: 'วงจรไฟฟ้าเบื้องต้น',
    category: 'science',
    defaultW: 0.26,
    defaultH: 0.24,
    defaultAccent: '#facc15',
  },
  {
    id: 'cell_diagram',
    label: 'โครงสร้างเซลล์',
    category: 'science',
    defaultW: 0.24,
    defaultH: 0.26,
    defaultAccent: '#4ade80',
  },
  {
    id: 'thermometer',
    label: 'เทอร์โมมิเตอร์',
    category: 'science',
    defaultW: 0.16,
    defaultH: 0.32,
    defaultAccent: '#f43f5e',
  },
  // Thinking School (8 Thinking Maps + Six Hats + PMI)
  {
    id: 'thinking_circle_map',
    label: 'Circle Map (บริบท)',
    category: 'thinking',
    defaultW: 0.28,
    defaultH: 0.3,
    defaultAccent: '#22d3ee',
  },
  {
    id: 'thinking_bubble_map',
    label: 'Bubble Map (ลักษณะ)',
    category: 'thinking',
    defaultW: 0.28,
    defaultH: 0.3,
    defaultAccent: '#38bdf8',
  },
  {
    id: 'thinking_double_bubble',
    label: 'Double Bubble (เทียบ)',
    category: 'thinking',
    defaultW: 0.34,
    defaultH: 0.28,
    defaultAccent: '#a78bfa',
  },
  {
    id: 'thinking_tree_map',
    label: 'Tree Map (จัดหมวด)',
    category: 'thinking',
    defaultW: 0.32,
    defaultH: 0.28,
    defaultAccent: '#34d399',
  },
  {
    id: 'thinking_brace_map',
    label: 'Brace Map (แยกส่วน)',
    category: 'thinking',
    defaultW: 0.3,
    defaultH: 0.28,
    defaultAccent: '#fbbf24',
  },
  {
    id: 'thinking_flow_map',
    label: 'Flow Map (ลำดับขั้น)',
    category: 'thinking',
    defaultW: 0.34,
    defaultH: 0.22,
    defaultAccent: '#60a5fa',
  },
  {
    id: 'thinking_multi_flow',
    label: 'Multi-Flow (เหตุ-ผล)',
    category: 'thinking',
    defaultW: 0.34,
    defaultH: 0.28,
    defaultAccent: '#f472b6',
  },
  {
    id: 'thinking_bridge_map',
    label: 'Bridge Map (อุปมา)',
    category: 'thinking',
    defaultW: 0.32,
    defaultH: 0.22,
    defaultAccent: '#2dd4bf',
  },
  {
    id: 'thinking_six_hats',
    label: 'หมวก 6 ใบ (Six Hats)',
    category: 'thinking',
    defaultW: 0.3,
    defaultH: 0.28,
    defaultAccent: '#f59e0b',
  },
  {
    id: 'thinking_pmi',
    label: 'PMI (ดี/เสีย/น่าสนใจ)',
    category: 'thinking',
    defaultW: 0.32,
    defaultH: 0.24,
    defaultAccent: '#10b981',
  },
  // Thai & Foreign Languages
  {
    id: 'frayer_vocab',
    label: 'Frayer Model คำศัพท์',
    category: 'language',
    defaultW: 0.3,
    defaultH: 0.28,
    defaultAccent: '#818cf8',
  },
  {
    id: 'story_arc',
    label: 'กราฟโครงเรื่อง (Plot)',
    category: 'language',
    defaultW: 0.32,
    defaultH: 0.24,
    defaultAccent: '#f43f5e',
  },
  {
    id: 'hamburger_paragraph',
    label: 'แฮมเบอร์เกอร์ย่อหน้า',
    category: 'language',
    defaultW: 0.24,
    defaultH: 0.28,
    defaultAccent: '#fb923c',
  },
  {
    id: 'word_web',
    label: 'แผนผังคำศัพท์/รากศัพท์',
    category: 'language',
    defaultW: 0.28,
    defaultH: 0.28,
    defaultAccent: '#38bdf8',
  },
  // Social Studies, Arts, Health & PE, Career
  {
    id: 'timeline_history',
    label: 'เส้นเวลาประวัติศาสตร์',
    category: 'humanities',
    defaultW: 0.34,
    defaultH: 0.2,
    defaultAccent: '#f59e0b',
  },
  {
    id: 'pyramid_hierarchy',
    label: 'พีระมิดลำดับขั้น',
    category: 'humanities',
    defaultW: 0.26,
    defaultH: 0.26,
    defaultAccent: '#eab308',
  },
  {
    id: 'color_wheel',
    label: 'วงล้อแม่สี 12 สี (ศิลปะ)',
    category: 'humanities',
    defaultW: 0.24,
    defaultH: 0.28,
    defaultAccent: '#ec4899',
  },
  {
    id: 'music_staff',
    label: 'บรรทัด 5 เส้นดนตรี',
    category: 'humanities',
    defaultW: 0.34,
    defaultH: 0.18,
    defaultAccent: '#a78bfa',
  },
  {
    id: 'food_pyramid',
    label: 'ธงโภชนาการ 5 หมู่',
    category: 'humanities',
    defaultW: 0.26,
    defaultH: 0.28,
    defaultAccent: '#22c55e',
  },
  {
    id: 'pdca_cycle',
    label: 'วงจร PDCA (การงานฯ)',
    category: 'humanities',
    defaultW: 0.26,
    defaultH: 0.28,
    defaultAccent: '#06b6d4',
  },
  // Stamps
  {
    id: 'stamp_excellent',
    label: 'ตราดีมาก',
    category: 'stamp',
    defaultW: 0.18,
    defaultH: 0.18,
    defaultAccent: '#10b981',
  },
  {
    id: 'stamp_checked',
    label: 'ตราตรวจแล้ว',
    category: 'stamp',
    defaultW: 0.18,
    defaultH: 0.16,
    defaultAccent: '#22d3ee',
  },
  {
    id: 'stamp_star',
    label: 'ตราดาวเด่นยอดเยี่ยม',
    category: 'stamp',
    defaultW: 0.18,
    defaultH: 0.18,
    defaultAccent: '#facc15',
  },
  {
    id: 'stamp_try_again',
    label: 'ตราพยายามอีกนิด',
    category: 'stamp',
    defaultW: 0.2,
    defaultH: 0.16,
    defaultAccent: '#fb923c',
  },
  // Shapes 2D / 3D
  { id: 'shape_pentagon', label: 'รูปห้าเหลี่ยม', category: 'shapes', defaultW: 0.18, defaultH: 0.22, defaultAccent: '#38bdf8' },
  { id: 'shape_hexagon', label: 'รูปหกเหลี่ยม', category: 'shapes', defaultW: 0.18, defaultH: 0.22, defaultAccent: '#818cf8' },
  { id: 'shape_star', label: 'รูปดาว 5 แฉก', category: 'shapes', defaultW: 0.18, defaultH: 0.22, defaultAccent: '#facc15' },
  { id: 'shape_cube', label: 'ทรงลูกบาศก์ 3D', category: 'shapes', defaultW: 0.2, defaultH: 0.24, defaultAccent: '#22d3ee' },
  { id: 'shape_cylinder', label: 'ทรงกระบอก 3D', category: 'shapes', defaultW: 0.18, defaultH: 0.24, defaultAccent: '#34d399' },
  { id: 'shape_cone', label: 'ทรงกรวย 3D', category: 'shapes', defaultW: 0.18, defaultH: 0.24, defaultAccent: '#fb923c' },
  { id: 'shape_sphere', label: 'ทรงกลม 3D', category: 'shapes', defaultW: 0.18, defaultH: 0.22, defaultAccent: '#a78bfa' },
  { id: 'shape_callout', label: 'กล่องคำพูด', category: 'shapes', defaultW: 0.24, defaultH: 0.2, defaultAccent: '#22d3ee' },
  { id: 'shape_double_arrow', label: 'ลูกศรสองหัว', category: 'shapes', defaultW: 0.24, defaultH: 0.14, defaultAccent: '#f43f5e' },
  // Stickers
  { id: 'sticker_trophy', label: 'ถ้วยรางวัล 🏆', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#facc15' },
  { id: 'sticker_medal', label: 'เหรียญทอง 🥇', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#f59e0b' },
  { id: 'sticker_clap', label: 'ปรบมือ 👏', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#fbbf24' },
  { id: 'sticker_lightbulb', label: 'ปิ๊งไอเดีย 💡', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#fde047' },
  { id: 'sticker_rocket', label: 'จรวด 🚀', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#38bdf8' },
  { id: 'sticker_heart', label: 'หัวใจ ❤️', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#f43f5e' },
  { id: 'sticker_fire', label: 'ไฟลุก 🔥', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#fb923c' },
  { id: 'sticker_100', label: 'เต็ม 100 💯', category: 'sticker', defaultW: 0.14, defaultH: 0.18, defaultAccent: '#ef4444' },
];

function cleanHex(raw: unknown, fallback = '#22d3ee'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)
    ? trimmed
    : fallback;
}

export function sanitizeStemElementData(raw: unknown): StemElementData {
  const src =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<StemElementData>)
      : {};
  const elementId: StemElementId =
    typeof src.elementId === 'string' && STEM_ELEMENT_ID_SET.has(src.elementId)
      ? (src.elementId as StemElementId)
      : 'coord_xy';
  const meta = STEM_ELEMENT_CATALOG.find((m) => m.id === elementId);
  const label =
    typeof src.label === 'string' && src.label.trim() ? src.label.trim().slice(0, 60) : undefined;
  const yesLabel =
    typeof src.yesLabel === 'string' && src.yesLabel.trim()
      ? src.yesLabel.trim().slice(0, 24)
      : undefined;
  const noLabel =
    typeof src.noLabel === 'string' && src.noLabel.trim()
      ? src.noLabel.trim().slice(0, 24)
      : undefined;
  const accentColor = cleanHex(src.accentColor, meta?.defaultAccent ?? '#22d3ee');
  let slots: Record<string, string> | undefined;
  if (src.slots && typeof src.slots === 'object' && !Array.isArray(src.slots)) {
    const cleaned: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(src.slots)) {
      if (count >= 16) break;
      if (typeof k === 'string' && k.trim() && typeof v === 'string') {
        const cleanVal = v.slice(0, 120);
        if (cleanVal.length > 0) {
          cleaned[k.trim().slice(0, 24)] = cleanVal;
          count += 1;
        }
      }
    }
    if (count > 0) slots = cleaned;
  }
  return {
    elementId,
    ...(label ? { label } : {}),
    ...(yesLabel ? { yesLabel } : {}),
    ...(noLabel ? { noLabel } : {}),
    ...(slots ? { slots } : {}),
    accentColor,
  };
}

export function sanitizeConnectors(
  raw: unknown,
  validItemIds: ReadonlySet<string>,
): CanvasConnector[] {
  if (!Array.isArray(raw)) return [];
  const out: CanvasConnector[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw.slice(0, 120)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const c = entry as Partial<CanvasConnector>;
    const fromId = typeof c.fromId === 'string' ? c.fromId.trim().slice(0, 64) : '';
    const toId = typeof c.toId === 'string' ? c.toId.trim().slice(0, 64) : '';
    if (!fromId || !toId || fromId === toId) continue;
    if (!validItemIds.has(fromId) || !validItemIds.has(toId)) continue;

    const rawId =
      typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 64) : `conn-${out.length}`;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const style: ConnectorStyle = c.style === 'dashed' ? 'dashed' : 'solid';
    const arrow: ConnectorArrow =
      c.arrow === 'both' || c.arrow === 'none' || c.arrow === 'end' ? c.arrow : 'end';
    const label =
      typeof c.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 60) : undefined;

    out.push({
      id: rawId,
      fromId,
      toId,
      color: cleanHex(c.color, '#38bdf8'),
      style,
      arrow,
      ...(label ? { label } : {}),
    });
  }
  return out;
}

export interface ConnectorGeometry {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  mx: number;
  my: number;
  pathD: string;
  startAngleRad: number;
  endAngleRad: number;
}

export function computeConnectorGeometry(
  fromBox: Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>,
  toBox: Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>,
  boardW = 1280,
  boardH = 720,
): ConnectorGeometry {
  const fcx = (fromBox.x + fromBox.w / 2) * boardW;
  const fcy = (fromBox.y + fromBox.h / 2) * boardH;
  const tcx = (toBox.x + toBox.w / 2) * boardW;
  const tcy = (toBox.y + toBox.h / 2) * boardH;

  const dx = tcx - fcx;
  const dy = tcy - fcy;

  let sx = fcx;
  let sy = fcy;
  let ex = tcx;
  let ey = tcy;
  let c1x = fcx;
  let c1y = fcy;
  let c2x = tcx;
  let c2y = tcy;

  const horizontalDominant = Math.abs(dx) >= Math.abs(dy);
  if (horizontalDominant) {
    const dir = dx >= 0 ? 1 : -1;
    sx = fcx + (dir * fromBox.w * boardW) / 2;
    sy = fcy;
    ex = tcx - (dir * toBox.w * boardW) / 2;
    ey = tcy;
    const offset = Math.max(48, Math.abs(ex - sx) * 0.45);
    c1x = sx + dir * offset;
    c1y = sy;
    c2x = ex - dir * offset;
    c2y = ey;
  } else {
    const dir = dy >= 0 ? 1 : -1;
    sx = fcx;
    sy = fcy + (dir * fromBox.h * boardH) / 2;
    ex = tcx;
    ey = tcy - (dir * toBox.h * boardH) / 2;
    const offset = Math.max(40, Math.abs(ey - sy) * 0.45);
    c1x = sx;
    c1y = sy + dir * offset;
    c2x = ex;
    c2y = ey - dir * offset;
  }

  // Cubic Bezier midpoint at t = 0.5
  const mx = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * ex;
  const my = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ey;
  const startAngleRad = Math.atan2(c1y - sy, c1x - sx);
  const endAngleRad = Math.atan2(ey - c2y, ex - c2x);

  return {
    sx,
    sy,
    ex,
    ey,
    c1x,
    c1y,
    c2x,
    c2y,
    mx,
    my,
    pathD: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    startAngleRad,
    endAngleRad,
  };
}

export function sanitizePresentationFrames(raw: unknown): PresentationFrame[] {
  if (!Array.isArray(raw)) return [];
  const out: PresentationFrame[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw.slice(0, 20)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const f = entry as Partial<PresentationFrame>;
    const id =
      typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 64) : `frm-${out.length}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const w =
      typeof f.w === 'number' && Number.isFinite(f.w)
        ? Math.max(0.15, Math.min(1, Math.round(f.w * 1000) / 1000))
        : 0.45;
    const h =
      typeof f.h === 'number' && Number.isFinite(f.h)
        ? Math.max(0.15, Math.min(1, Math.round(f.h * 1000) / 1000))
        : 0.45;
    const x =
      typeof f.x === 'number' && Number.isFinite(f.x)
        ? Math.max(0, Math.min(1 - w, Math.round(f.x * 1000) / 1000))
        : 0.05;
    const y =
      typeof f.y === 'number' && Number.isFinite(f.y)
        ? Math.max(0, Math.min(1 - h, Math.round(f.y * 1000) / 1000))
        : 0.08;
    const title =
      typeof f.title === 'string'
        ? f.title.slice(0, 60)
        : `เฟรม ${out.length + 1}`;
    const order =
      typeof f.order === 'number' && Number.isFinite(f.order) ? Math.round(f.order) : out.length;

    out.push({ id, title, x, y, w, h, order });
  }

  out.sort((a, b) => a.order - b.order);
  return out.map((f, idx) => ({ ...f, order: idx }));
}

export interface CameraTransform {
  scale: number;
  tx: number;
  ty: number;
}

export function computeFrameCameraTransform(
  frame: Pick<PresentationFrame, 'x' | 'y' | 'w' | 'h'> | null | undefined,
  boardW = 1280,
  boardH = 720,
): CameraTransform {
  if (!frame) return { scale: 1, tx: 0, ty: 0 };
  const safeW = Math.max(0.15, Math.min(1, frame.w));
  const safeH = Math.max(0.15, Math.min(1, frame.h));
  const scale = Math.max(1, Math.min(4.5, Math.min(0.94 / safeW, 0.94 / safeH)));
  const centerX = (frame.x + safeW / 2) * boardW;
  const centerY = (frame.y + safeH / 2) * boardH;
  const tx = Math.round((boardW / 2 - centerX * scale) * 10) / 10;
  const ty = Math.round((boardH / 2 - centerY * scale) * 10) / 10;
  return { scale: Math.round(scale * 1000) / 1000, tx, ty };
}

export function sanitizeCoBoardConfig(raw: unknown): CoBoardConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Partial<CoBoardConfig>;
  const mode: CoBoardMode =
    src.mode === 'all' || src.mode === 'selected' || src.mode === 'view_only'
      ? src.mode
      : 'view_only';
  const allowedHashes = Array.isArray(src.allowedHashes)
    ? Array.from(
        new Set(
          src.allowedHashes
            .filter((h): h is string => typeof h === 'string' && /^prs-[a-z0-9-]+$/i.test(h.trim()))
            .map((h) => h.trim().slice(0, 32)),
        ),
      ).slice(0, 60)
    : [];
  const grantedAt =
    typeof src.grantedAt === 'number' && Number.isFinite(src.grantedAt) && src.grantedAt > 0
      ? src.grantedAt
      : 0;

  return {
    mode,
    frozen: Boolean(src.frozen),
    allowedHashes,
    grantedAt,
  };
}

/**
 * Resolves the automatic connector label when connecting from a `flowchart_decision`
 * element's `'bottom'` (yes) or `'right'` (no) port.
 */
export function resolveDecisionAutoLabel(
  srcItem: Pick<CanvasItem, 'data'> | undefined,
  port: 'top' | 'right' | 'bottom' | 'left' | null,
): string | undefined {
  if (
    srcItem?.data.kind === 'element' &&
    srcItem.data.data.elementId === 'flowchart_decision'
  ) {
    if (port === 'bottom') {
      return srcItem.data.data.yesLabel || 'จริง';
    }
    if (port === 'right') {
      return srcItem.data.data.noLabel || 'เท็จ';
    }
  }
  return undefined;
}
