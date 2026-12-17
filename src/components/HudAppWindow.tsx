import React from 'react';
import { DraggablePanelId, FloatingPanelPosition } from '../types/hud';

interface HudAppWindowProps {
  panelId: DraggablePanelId;
  title: string;
  position: FloatingPanelPosition;
  zIndex: number;
  widthClass?: string;
  hoveredControlId: string | null;
  isDragging: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMouseDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

export const HudAppWindow: React.FC<HudAppWindowProps> = ({
  panelId,
  title,
  position,
  zIndex,
  widthClass = 'w-[min(90vw,300px)]',
  hoveredControlId,
  isDragging,
  onFocus,
  onClose,
  onMouseDragStart,
  children,
}) => {
  const dragId = `drag-${panelId}`;
  const closeId = `close-${panelId}`;
  const dragHovered = hoveredControlId === dragId;
  const closeHovered = hoveredControlId === closeId;

  return (
    <section
      onPointerDown={onFocus}
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        zIndex,
      }}
      className={`fixed top-0 left-0 flex flex-col border border-[rgba(var(--hud-accent-rgb),0.75)] bg-black/85 p-3 shadow-[0_0_20px_rgba(0,0,0,0.65)] ${widthClass} ${
        isDragging
          ? 'ring-1 ring-[var(--hud-accent)] shadow-[0_0_24px_rgba(var(--hud-accent-rgb),0.45)]'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[rgba(var(--hud-accent-rgb),0.4)] pb-2 mb-2.5">
        <div
          data-glove-drag={panelId}
          data-glove-target={dragId}
          onPointerDown={onMouseDragStart}
          className={`flex-1 min-w-0 font-terminal text-xs text-[var(--hud-accent)] truncate pr-2 select-none cursor-grab active:cursor-grabbing ${
            dragHovered || isDragging ? 'bg-[rgba(var(--hud-accent-rgb),0.16)]' : ''
          }`}
        >
          <span className="font-semibold tracking-[0.1em]">{title}</span>
          <span className="ml-2 text-[10px] opacity-75">
            {isDragging ? '[MOVING]' : '[GRAB]'}
          </span>
        </div>

        <button
          type="button"
          data-glove-target={closeId}
          onClick={onClose}
          className={`px-2 py-0.5 font-terminal text-[11px] border transition-colors whitespace-nowrap shrink-0 ${
            closeHovered
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.5)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          FECHAR
        </button>
      </div>

      {children}
    </section>
  );
};
