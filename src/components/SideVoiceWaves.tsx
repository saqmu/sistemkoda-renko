import React, { useEffect, useRef } from 'react';
import { DEFAULT_HUD_COLOR, hexWithAlpha } from '../utils/hudColors';

interface SideVoiceWavesProps {
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  isAiSpeakingRef: React.MutableRefObject<boolean>;
  hudColor?: string;
}

export const SideVoiceWaves: React.FC<SideVoiceWavesProps> = ({
  analyserRef,
  isAiSpeakingRef,
  hudColor = DEFAULT_HUD_COLOR,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudColorRef = useRef(hudColor);
  hudColorRef.current = hudColor;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let timeData = new Uint8Array(64);
    let freqData = new Uint8Array(64);
    let smoothedEnergy = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const drawSideWave = (
      side: 'left' | 'right',
      w: number,
      h: number,
      now: number,
      energy: number
    ) => {
      const topPad = 116;
      const bottomPad = 92;
      const span = Math.max(120, h - topPad - bottomPad);
      const samples = 56;
      const baseX = side === 'left' ? 18 : w - 18;
      const dir = side === 'left' ? 1 : -1;

      // Primary acoustic wave curve along edge
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const y = topPad + t * span;

        // Taper smoothly at top and bottom ends
        const envelope = Math.sin(t * Math.PI);
        const binIndex = Math.min(
          freqData.length - 1,
          Math.floor(Math.abs(t - 0.5) * 2 * (freqData.length * 0.55))
        );
        const binNorm = (freqData[binIndex] ?? 0) / 255;
        const waveSample =
          ((timeData[i % timeData.length] ?? 128) - 128) / 128;

        const amp =
          (10 + binNorm * 44 + Math.abs(waveSample) * 26) *
          energy *
          envelope;

        const ripple =
          Math.sin(t * 14 - now * 0.014 + (side === 'right' ? 1.2 : 0)) *
            amp *
            0.55 +
          amp * 0.55;

        const x = baseX + dir * Math.max(0, ripple);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = hexWithAlpha(hudColorRef.current, 0.15 + energy * 0.85);
      ctx.lineWidth = 1.6 + energy * 1.4;
      ctx.stroke();

      // Secondary harmonic echo wave when actively speaking
      if (energy > 0.08) {
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const t = i / samples;
          const y = topPad + t * span;
          const envelope = Math.sin(t * Math.PI);
          const binIndex = Math.min(
            freqData.length - 1,
            Math.floor(t * (freqData.length * 0.5))
          );
          const binNorm = (freqData[binIndex] ?? 0) / 255;
          const amp = (6 + binNorm * 32) * energy * envelope;
          const ripple =
            Math.cos(t * 18 + now * 0.011) * amp * 0.5 + amp * 0.45;
          const x = baseX + dir * Math.max(0, ripple * 0.72);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = hexWithAlpha(hudColorRef.current, energy * 0.55);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    };

    let wasActive = false;

    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;

      const analyser = analyserRef.current;
      let targetEnergy = 0;

      if (analyser && isAiSpeakingRef.current) {
        if (timeData.length !== analyser.fftSize) {
          timeData = new Uint8Array(analyser.fftSize);
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const v = (timeData[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        targetEnergy = Math.min(1, rms * 4.5);
      }

      smoothedEnergy +=
        (targetEnergy - smoothedEnergy) * (targetEnergy > smoothedEnergy ? 0.38 : 0.14);

      if (smoothedEnergy > 0.012) {
        ctx.clearRect(0, 0, w, h);
        drawSideWave('left', w, h, now, smoothedEnergy);
        drawSideWave('right', w, h, now, smoothedEnergy);
        wasActive = true;
      } else if (wasActive) {
        ctx.clearRect(0, 0, w, h);
        wasActive = false;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [analyserRef, isAiSpeakingRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-30"
    />
  );
};
