import React, { useCallback, useEffect, useRef } from 'react';
import { TrackedHand } from '../../types/hud';

interface DrawAppProps {
  hudColor: string;
  hoveredControlId: string | null;
  handsRef: React.MutableRefObject<TrackedHand[]>;
}

export const DrawApp: React.FC<DrawAppProps> = ({
  hudColor,
  hoveredControlId,
  handsRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudColorRef = useRef(hudColor);
  hudColorRef.current = hudColor;
  const mouseDrawingRef = useRef(false);
  const lastMousePtRef = useRef<{ x: number; y: number } | null>(null);
  const lastHandPtRef = useRef<Map<number, { x: number; y: number }>>(new Map());

  const drawSegment = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.strokeStyle = hudColorRef.current;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    },
    []
  );

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  // Support drawing with pinched cybernetic gloved fingers inside the canvas area
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const activeIds = new Set<number>();

        for (const hand of handsRef.current) {
          if (!hand.isPinching) {
            lastHandPtRef.current.delete(hand.id);
            continue;
          }
          const px = hand.pinchMidpoint.x;
          const py = hand.pinchMidpoint.y;
          if (
            px >= rect.left &&
            px <= rect.right &&
            py >= rect.top &&
            py <= rect.bottom
          ) {
            activeIds.add(hand.id);
            const lx = ((px - rect.left) / Math.max(1, rect.width)) * canvas.width;
            const ly = ((py - rect.top) / Math.max(1, rect.height)) * canvas.height;
            const prev = lastHandPtRef.current.get(hand.id);
            if (prev) {
              drawSegment(prev.x, prev.y, lx, ly);
            }
            lastHandPtRef.current.set(hand.id, { x: lx, y: ly });
          } else {
            lastHandPtRef.current.delete(hand.id);
          }
        }

        for (const id of Array.from(lastHandPtRef.current.keys())) {
          if (!activeIds.has(id)) {
            lastHandPtRef.current.delete(id);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawSegment, handsRef]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvasRef}
        width={300}
        height={200}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          mouseDrawingRef.current = true;
          const pt = toCanvasCoords(e);
          lastMousePtRef.current = pt;
          if (pt) drawSegment(pt.x, pt.y, pt.x + 0.1, pt.y + 0.1);
        }}
        onPointerMove={(e) => {
          if (!mouseDrawingRef.current) return;
          const pt = toCanvasCoords(e);
          if (pt && lastMousePtRef.current) {
            drawSegment(
              lastMousePtRef.current.x,
              lastMousePtRef.current.y,
              pt.x,
              pt.y
            );
            lastMousePtRef.current = pt;
          }
        }}
        onPointerUp={() => {
          mouseDrawingRef.current = false;
          lastMousePtRef.current = null;
        }}
        onPointerCancel={() => {
          mouseDrawingRef.current = false;
          lastMousePtRef.current = null;
        }}
        className="w-full h-44 bg-black/55 border border-[rgba(var(--hud-accent-rgb),0.45)] cursor-crosshair touch-none"
      />

      <div className="flex items-center justify-between gap-2 font-terminal text-[10px] text-[rgba(var(--hud-accent-rgb),0.78)]">
        <span>MOUSE OU PINÇA NA TELA</span>
        <button
          type="button"
          data-glove-target="app-draw-clear"
          onClick={clearCanvas}
          className={`px-2 py-0.5 border transition-colors whitespace-nowrap shrink-0 ${
            hoveredControlId === 'app-draw-clear'
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.45)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          LIMPAR
        </button>
      </div>
    </div>
  );
};
