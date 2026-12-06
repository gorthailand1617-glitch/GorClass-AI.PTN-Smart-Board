import type { CanvasConnector, CanvasItem, StemElementId } from '../types';
import { sanitizeStemElementData } from './connectorEngine';

export interface OutlineNode {
  label: string;
  children: OutlineNode[];
}

export function parseOutlineToNodes(text: string): OutlineNode[] {
  const rawLines = text
    .split(/\r?\n/)
    .map((line) => ({
      indent: line.search(/\S/),
      clean: line.trim().replace(/^([-*•+]|\d+[.)])\s+/, '').trim(),
    }))
    .filter((l) => l.clean.length > 0 && l.indent >= 0)
    .slice(0, 24);

  if (rawLines.length === 0) return [];

  const roots: OutlineNode[] = [];
  const stack: Array<{ indent: number; node: OutlineNode }> = [];

  for (const line of rawLines) {
    const node: OutlineNode = { label: line.clean.slice(0, 60), children: [] };
    while (stack.length > 0 && stack[stack.length - 1].indent >= line.indent) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].node.children.push(node);
    }
    stack.push({ indent: line.indent, node });
  }

  return roots;
}

export type OutlineDiagramKind = 'flowchart' | 'tree' | 'brace';

export function generateDiagramFromOutline(
  text: string,
  kind: OutlineDiagramKind,
  baseZIndex = 10,
): { items: CanvasItem[]; connectors: CanvasConnector[] } {
  const roots = parseOutlineToNodes(text);
  if (roots.length === 0) return { items: [], connectors: [] };

  const stamp = Date.now();
  const items: CanvasItem[] = [];
  const connectors: CanvasConnector[] = [];

  if (kind === 'brace') {
    const root = roots[0];
    const children =
      root.children.length > 0
        ? root.children.map((c) => c.label)
        : roots.slice(1).map((r) => r.label);
    items.push({
      id: `item-brace-${stamp}`,
      type: 'element',
      x: 0.25,
      y: 0.22,
      w: 0.44,
      h: 0.44,
      zIndex: baseZIndex,
      data: {
        kind: 'element',
        data: sanitizeStemElementData({
          elementId: 'thinking_brace_map',
          slots: {
            whole: root.label,
            p1: children[0] ?? 'ส่วนประกอบ 1',
            p2: children[1] ?? 'ส่วนประกอบ 2',
            p3: children[2] ?? 'ส่วนประกอบ 3',
          },
        }),
      },
    });
    return { items, connectors };
  }

  if (kind === 'tree') {
    const root = roots[0];
    const branches = root.children.length > 0 ? root.children.slice(0, 5) : roots.slice(1, 6);
    const rootId = `item-tree-root-${stamp}`;
    items.push({
      id: rootId,
      type: 'element',
      x: 0.39,
      y: 0.08,
      w: 0.22,
      h: 0.13,
      zIndex: baseZIndex,
      data: {
        kind: 'element',
        data: sanitizeStemElementData({ elementId: 'flowchart_process', label: root.label }),
      },
    });

    const count = Math.max(1, branches.length);
    const cardW = Math.min(0.22, 0.84 / count);
    const gap = count > 1 ? (0.9 - count * cardW) / (count - 1) : 0;
    const startX = 0.05;

    branches.forEach((br, idx) => {
      const brId = `item-tree-br-${stamp}-${idx}`;
      const bx = startX + idx * (cardW + gap);
      items.push({
        id: brId,
        type: 'sticky',
        x: Math.round(bx * 1000) / 1000,
        y: 0.34,
        w: Math.round(cardW * 1000) / 1000,
        h: 0.22,
        zIndex: baseZIndex + idx + 1,
        data: {
          kind: 'sticky',
          data: {
            text:
              br.children.length > 0
                ? `${br.label}\n• ${br.children.map((c) => c.label).join('\n• ')}`
                : br.label,
            color: (['yellow', 'mint', 'sky', 'lavender', 'pink'] as const)[idx % 5],
            votes: 0,
          },
        },
      });
      connectors.push({
        id: `conn-tree-${stamp}-${idx}`,
        fromId: rootId,
        toId: brId,
        color: '#34d399',
        style: 'solid',
        arrow: 'end',
      });
    });
    return { items, connectors };
  }

  // Flowchart: flatten outline sequentially
  const flatLabels: string[] = [];
  const walk = (nodes: OutlineNode[]) => {
    for (const n of nodes) {
      flatLabels.push(n.label);
      if (n.children.length > 0) walk(n.children);
    }
  };
  walk(roots);
  const steps = flatLabels.slice(0, 8);

  steps.forEach((lbl, idx) => {
    const isFirstOrLast = steps.length >= 3 && (idx === 0 || idx === steps.length - 1);
    const isDecision = lbl.endsWith('?') || lbl.endsWith('？');
    const elementId: StemElementId = isDecision
      ? 'flowchart_decision'
      : isFirstOrLast
        ? 'flowchart_start_end'
        : 'flowchart_process';
    const col = Math.floor(idx / 4);
    const row = idx % 4;
    const itemId = `item-flow-${stamp}-${idx}`;
    items.push({
      id: itemId,
      type: 'element',
      x: 0.1 + col * 0.34,
      y: 0.07 + row * 0.22,
      w: isDecision ? 0.24 : 0.22,
      h: isDecision ? 0.18 : 0.14,
      zIndex: baseZIndex + idx,
      data: {
        kind: 'element',
        data: sanitizeStemElementData({ elementId, label: lbl }),
      },
    });
    if (idx > 0) {
      connectors.push({
        id: `conn-flow-${stamp}-${idx}`,
        fromId: `item-flow-${stamp}-${idx - 1}`,
        toId: itemId,
        color: '#38bdf8',
        style: 'solid',
        arrow: 'end',
      });
    }
  });

  return { items, connectors };
}
