import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eraser,
  Eye,
  GitBranch,
  Image as ImageIcon,
  Lasso,
  Layers,
  Lock,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import type { CanvasItem } from '../types';

export type BoardContextMenuTarget =
  | { kind: 'canvas'; clientX: number; clientY: number; nx: number; ny: number }
  | { kind: 'item'; itemId: string; clientX: number; clientY: number; nx: number; ny: number }
  | { kind: 'lasso'; clientX: number; clientY: number; nx: number; ny: number };

interface BoardContextMenuProps {
  target: BoardContextMenuTarget | null;
  item?: CanvasItem | null;
  lassoCount: number;
  hasClipboard: boolean;
  canUndo: boolean;
  hasStrokes: boolean;
  shadeEnabled: boolean;
  onClose: () => void;
  // Item actions
  onCopyItem: (id: string) => void;
  onDuplicateItem: (id: string) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onToggleLock: (id: string) => void;
  onAddConnectedChild?: (id: string) => void;
  onDeleteItem: (id: string) => void;
  // Lasso actions
  onCopyLasso: () => void;
  onDuplicateLasso: () => void;
  onDeleteLasso: () => void;
  onClearLasso: () => void;
  // Canvas / Global actions
  onPasteAt: (nx: number, ny: number) => void;
  onAddTextAt: (nx: number, ny: number) => void;
  onAddNoteAt: (nx: number, ny: number) => void;
  onActivateLasso: () => void;
  onUndo: () => void;
  onClearInk: () => void;
  onAddPage: () => void;
  onToggleShade: () => void;
  onExportPng: () => void;
}

interface MenuItemRowProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function MenuItemRow({
  icon: Icon,
  label,
  shortcut,
  danger = false,
  disabled = false,
  onClick,
}: MenuItemRowProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold transition ${
        danger
          ? 'text-rose-200 hover:bg-rose-500/20'
          : 'text-slate-200 hover:bg-slate-800 hover:text-white'
      } disabled:cursor-not-allowed disabled:opacity-35`}
    >
      <span className="flex items-center gap-2 truncate">
        <Icon className={`h-3.5 w-3.5 shrink-0 ${danger ? 'text-rose-400' : 'text-cyan-300'}`} />
        <span className="truncate">{label}</span>
      </span>
      {shortcut && <span className="font-mono text-[10px] text-slate-500">{shortcut}</span>}
    </button>
  );
}

export function BoardContextMenu({
  target,
  item,
  lassoCount,
  hasClipboard,
  canUndo,
  hasStrokes,
  shadeEnabled,
  onClose,
  onCopyItem,
  onDuplicateItem,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onAddConnectedChild,
  onDeleteItem,
  onCopyLasso,
  onDuplicateLasso,
  onDeleteLasso,
  onClearLasso,
  onPasteAt,
  onAddTextAt,
  onAddNoteAt,
  onActivateLasso,
  onUndo,
  onClearInk,
  onAddPage,
  onToggleShade,
  onExportPng,
}: BoardContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!target || typeof window === 'undefined') {
      setPos(null);
      return;
    }
    const el = menuRef.current;
    const menuW = el?.offsetWidth ?? 232;
    const menuH = el?.offsetHeight ?? 320;
    const left = Math.max(8, Math.min(target.clientX, window.innerWidth - menuW - 8));
    const top = Math.max(8, Math.min(target.clientY, window.innerHeight - menuH - 8));
    setPos({ left, top });
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
        onCloseRef.current();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      onCloseRef.current();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [target]);

  if (!target || typeof document === 'undefined') return null;

  const run = (fn: () => void) => {
    fn();
    onCloseRef.current();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: pos ? pos.left : target.clientX,
        top: pos ? pos.top : target.clientY,
      }}
      className="fixed z-50 max-h-[calc(100vh-16px)] w-60 overflow-y-auto rounded-2xl border border-slate-700/90 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-xl"
    >
      {target.kind === 'item' && item && (
        <>
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300/80">
            จัดการวัตถุ ({item.type})
          </div>
          <MenuItemRow
            icon={Copy}
            label="คัดลอก"
            shortcut="Ctrl+C"
            onClick={() => run(() => onCopyItem(item.id))}
          />
          <MenuItemRow
            icon={CopyPlus}
            label="ทำซ้ำบนกระดาน"
            shortcut="Ctrl+D"
            onClick={() => run(() => onDuplicateItem(item.id))}
          />
          {onAddConnectedChild && (
            <MenuItemRow
              icon={GitBranch}
              label="เพิ่มโหนดลูก + โยงเส้น (Mind Map)"
              onClick={() => run(() => onAddConnectedChild(item.id))}
            />
          )}
          <MenuItemRow
            icon={ArrowUpToLine}
            label="นำมาด้านหน้าสุด"
            onClick={() => run(() => onBringToFront(item.id))}
          />
          <MenuItemRow
            icon={ArrowDownToLine}
            label="ส่งไปด้านหลังสุด"
            onClick={() => run(() => onSendToBack(item.id))}
          />
          <MenuItemRow
            icon={item.locked ? Unlock : Lock}
            label={item.locked ? 'ปลดล็อกตำแหน่ง' : 'ตรึงตำแหน่งบนกระดาน'}
            onClick={() => run(() => onToggleLock(item.id))}
          />
          <MenuItemRow
            icon={Trash2}
            label="ลบวัตถุนี้"
            shortcut="Del"
            danger
            onClick={() => run(() => onDeleteItem(item.id))}
          />
          <div className="my-1 h-px bg-slate-800" />
        </>
      )}

      {target.kind === 'lasso' && (
        <>
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300/80">
            พื้นที่ที่เลือก ({lassoCount} รายการ)
          </div>
          <MenuItemRow
            icon={Copy}
            label="คัดลอกพื้นที่ที่เลือก"
            shortcut="Ctrl+C"
            onClick={() => run(onCopyLasso)}
          />
          <MenuItemRow
            icon={CopyPlus}
            label="ทำซ้ำพื้นที่ที่เลือก"
            shortcut="Ctrl+D"
            onClick={() => run(onDuplicateLasso)}
          />
          <MenuItemRow
            icon={Trash2}
            label="ลบพื้นที่ที่เลือก"
            shortcut="Del"
            danger
            onClick={() => run(onDeleteLasso)}
          />
          <MenuItemRow icon={X} label="ยกเลิกการเลือก" onClick={() => run(onClearLasso)} />
          <div className="my-1 h-px bg-slate-800" />
        </>
      )}

      {hasClipboard && (
        <MenuItemRow
          icon={ClipboardPaste}
          label="วางตรงตำแหน่งนี้"
          shortcut="Ctrl+V"
          onClick={() => run(() => onPasteAt(target.nx, target.ny))}
        />
      )}

      <MenuItemRow
        icon={Type}
        label="เพิ่มข้อความตรงนี้ (T)"
        onClick={() => run(() => onAddTextAt(target.nx, target.ny))}
      />
      <MenuItemRow
        icon={StickyNote}
        label="เพิ่มโน้ต / โจทย์ตรงนี้"
        onClick={() => run(() => onAddNoteAt(target.nx, target.ny))}
      />
      <MenuItemRow
        icon={Lasso}
        label="เครื่องมือเลือกพื้นที่ (Lasso)"
        onClick={() => run(onActivateLasso)}
      />

      <div className="my-1 h-px bg-slate-800" />

      <MenuItemRow
        icon={Undo2}
        label="ย้อนกลับล่าสุด"
        shortcut="Ctrl+Z"
        disabled={!canUndo}
        onClick={() => run(onUndo)}
      />
      <MenuItemRow
        icon={Eraser}
        label="ล้างลายเส้นทั้งหน้า"
        danger
        disabled={!hasStrokes}
        onClick={() => run(onClearInk)}
      />
      <MenuItemRow icon={Layers} label="เพิ่มหน้ากระดานใหม่" onClick={() => run(onAddPage)} />
      <MenuItemRow
        icon={Eye}
        label={shadeEnabled ? 'ปิดม่านบังเฉลย' : 'เปิดม่านบังเฉลย'}
        onClick={() => run(onToggleShade)}
      />
      <MenuItemRow
        icon={ImageIcon}
        label="ส่งออกหน้ากระดาน (PNG)"
        onClick={() => run(onExportPng)}
      />
    </div>,
    document.body,
  );
}
