import type { ControllerUndoSnapshot } from '../types';

export const MAX_UNDO_HISTORY = 20;

export function pushUndo(
  stack: ControllerUndoSnapshot[],
  snapshot: ControllerUndoSnapshot,
  maxItems = MAX_UNDO_HISTORY,
): ControllerUndoSnapshot[] {
  const next = [...stack, snapshot];
  if (next.length > maxItems) {
    return next.slice(next.length - maxItems);
  }
  return next;
}

export function popUndo(stack: ControllerUndoSnapshot[]): {
  snapshot: ControllerUndoSnapshot | null;
  remaining: ControllerUndoSnapshot[];
} {
  if (stack.length === 0) {
    return { snapshot: null, remaining: stack };
  }
  const snapshot = stack[stack.length - 1];
  return {
    snapshot,
    remaining: stack.slice(0, -1),
  };
}
