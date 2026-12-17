import React, { useEffect, useState } from 'react';
import { FloatingPanelPosition, TrackedHand } from '../types/hud';

interface GloveTelemetryPanelProps {
  position: FloatingPanelPosition;
  hoveredControlId: string | null;
  isDragging: boolean;
  handsRef: React.MutableRefObject<TrackedHand[]>;
  onMouseDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const GloveTelemetryPanel: React.FC<GloveTelemetryPanelProps> = ({
  position,
  hoveredControlId,
  isDragging,
  handsRef,
  onMouseDragStart,
}) => {
  const [snapshot, setSnapshot] = useState<TrackedHand[]>([]);
  const dragHovered = hoveredControlId === 'drag-glove_telemetry';

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = handsRef.current;
      setSnapshot((prev) => (prev.length === 0 && next.length === 0 ? prev : [...next]));
    }, 80);
    return () => window.clearInterval(id);
  }, [handsRef]);

  return (
    <div
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
      }}
      className={`fixed top-0 left-0 z-30 w-[260px] border border-[rgba(var(--hud-accent-rgb),0.7)] bg-black/80 p-3 ${
        isDragging ? 'ring-1 ring-[var(--hud-accent)]' : ''
      }`}
    >
      <div
        data-glove-drag="glove_telemetry"
        data-glove-target="drag-glove_telemetry"
        onPointerDown={onMouseDragStart}
        className={`flex items-center justify-between border-b border-[rgba(var(--hud-accent-rgb),0.4)] pb-1.5 mb-2 font-terminal text-[var(--hud-accent)] select-none cursor-grab active:cursor-grabbing ${
          dragHovered || isDragging ? 'bg-[rgba(var(--hud-accent-rgb),0.15)]' : ''
        }`}
      >
        <span className="text-xs font-semibold tracking-[0.12em]">
          GLOVE TELEMETRY
        </span>
        <span className="text-[10px] opacity-80">
          {isDragging ? '[MOVING]' : '[GRAB]'}
        </span>
      </div>

      {snapshot.length === 0 ? (
        <div className="font-terminal text-[11px] text-[rgba(var(--hud-accent-rgb),0.7)] py-2">
          AWAITING HAND...
        </div>
      ) : (
        <div className="space-y-2 font-terminal text-[11px] text-[var(--hud-accent)] tabular-nums">
          {snapshot.map((hand) => (
            <div
              key={hand.id}
              className="border border-[rgba(var(--hud-accent-rgb),0.3)] bg-black/50 p-2 space-y-1"
            >
              <div className="flex justify-between font-semibold">
                <span>{hand.handedness.toUpperCase()} HAND</span>
                <span>{hand.isPinching ? 'PINCH' : 'LIVE'}</span>
              </div>
              <div className="flex justify-between text-[rgba(var(--hud-accent-rgb),0.75)]">
                <span>XY:</span>
                <span>
                  {Math.round(hand.pointer.x)}, {Math.round(hand.pointer.y)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
