import React, { useEffect, useRef, useState } from 'react';

interface BootSequenceProps {
  onComplete: () => void;
  cameraReady: boolean;
}

const BOOT_DURATION_MS = 1100;

export const BootSequence: React.FC<BootSequenceProps> = ({
  onComplete,
  cameraReady,
}) => {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'glitch' | 'hologram' | 'fade'>('glitch');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(1, elapsed / BOOT_DURATION_MS);
      setProgress(pct);

      if (pct < 0.45) {
        setPhase('glitch');
      } else if (pct < 0.85) {
        setPhase('hologram');
      } else {
        setPhase('fade');
      }

      if (pct >= 1) {
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  // Fast holographic glitch & + crosshair grid canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = (t: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Reference 1: + Crosshair grid markers
      ctx.strokeStyle =
        phase === 'glitch'
          ? 'rgba(0, 245, 212, 0.34)'
          : 'rgba(0, 245, 212, 0.18)';
      ctx.lineWidth = 1;
      const step = 56;
      for (let gx = step; gx < w; gx += step) {
        for (let gy = step; gy < h; gy += step) {
          ctx.beginPath();
          ctx.moveTo(gx - 3, gy);
          ctx.lineTo(gx + 3, gy);
          ctx.moveTo(gx, gy - 3);
          ctx.lineTo(gx, gy + 3);
          ctx.stroke();
        }
      }

      // Glitch slice bars
      const sliceCount = phase === 'glitch' ? 16 : 6;
      for (let i = 0; i < sliceCount; i++) {
        if (Math.sin(t * 0.025 + i * 7.3) > 0.2) {
          const sy = ((Math.sin(t * 0.015 + i * 19.1) + 1) * 0.5) * h;
          const sh = 2 + ((i * 7) % 14);
          const sx = ((Math.cos(t * 0.02 + i * 3.7) + 1) * 0.5) * w * 0.4;
          const sw = 120 + ((i * 97) % (w * 0.6));

          ctx.fillStyle =
            i % 2 === 0
              ? 'rgba(0, 245, 212, 0.22)'
              : 'rgba(139, 233, 253, 0.16)';
          ctx.fillRect(sx, sy, sw, sh);
        }
      }

      // Holographic projection scan beam
      const beamY = ((t * 0.55) % (h + 120)) - 60;
      const grad = ctx.createLinearGradient(0, beamY - 40, 0, beamY + 40);
      grad.addColorStop(0, 'rgba(0, 245, 212, 0)');
      grad.addColorStop(0.5, 'rgba(0, 245, 212, 0.26)');
      grad.addColorStop(1, 'rgba(0, 245, 212, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, beamY - 40, w, 80);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [phase]);

  const percentText = Math.round(progress * 100)
    .toString()
    .padStart(3, '0');

  return (
    <div
      className={`fixed inset-0 z-50 bg-black flex items-center justify-center transition-opacity duration-300 ${
        phase === 'fade' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      <div className="absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-cyan-300/20 to-transparent animate-holo-sweep pointer-events-none" />

      {/* Center Reference 1 Cyan Chamfered Boot Projection */}
      <div className="relative z-10 w-full max-w-xl px-6">
        <div
          className={`relative w-full border border-[#00f5d4]/80 bg-black/80 p-6 md:p-8 ${
            phase === 'glitch' ? 'animate-hud-glitch' : ''
          }`}
          style={{
            clipPath:
              'polygon(22px 0, calc(100% - 22px) 0, 100% 22px, 100% calc(100% - 22px), calc(100% - 22px) 100%, 22px 100%, 0 calc(100% - 22px), 0 22px)',
            boxShadow: '0 0 32px rgba(0, 245, 212, 0.16) inset',
          }}
        >
          <div className="flex items-center justify-between border-b border-[#00f5d4]/40 pb-3 mb-4">
            <div>
              <div className="text-[#00f5d4] font-hud text-xl md:text-2xl font-bold tracking-[0.2em]">
                RENKO PROGRA
              </div>
              <div className="text-[#00f5d4]/80 font-terminal text-[11px] tracking-[0.18em]">
                HOLOGRAPHIC HAND INTERFACE · J[222]
              </div>
            </div>
            <div className="text-right font-terminal text-xs text-[#00f5d4] tabular-nums">
              <div>{percentText}%</div>
              <div className="text-[10px] text-[#00f5d4]/75">
                {cameraReady ? 'OPTICAL: LOCKED' : 'OPTICAL: SYNC'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 font-terminal text-xs text-[#00f5d4]/90">
            <div className="flex justify-between">
              <span className="text-[#00f5d4]/65">CAMERA FEED</span>
              <span>HD SHARP · MIRRORED</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#00f5d4]/65">CONTROLE</span>
              <span>MOUSE + LUVAS + MINI MÃO IA</span>
            </div>
          </div>

          <div className="mt-5 h-1.5 w-full bg-[#00f5d4]/15 overflow-hidden">
            <div
              className="h-full bg-[#00f5d4] transition-transform duration-75 origin-left"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
