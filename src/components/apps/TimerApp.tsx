import React, { useEffect, useRef, useState } from 'react';

interface TimerAppProps {
  hoveredControlId: string | null;
  externalCommand?: { id: number; seconds: number } | null;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((Math.max(0, ms) % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function playCyberBeep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.28);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.32);
    osc.onended = () => void ctx.close();
  } catch {
    // Ignore audio context restriction
  }
}

export const TimerApp: React.FC<TimerAppProps> = ({
  hoveredControlId,
  externalCommand,
}) => {
  const [mode, setMode] = useState<'timer' | 'stopwatch'>('timer');
  const [durationMs, setDurationMs] = useState(5 * 60 * 1000);
  const [elapsedMs, setElapsedMs] = useState(5 * 60 * 1000);
  const [running, setRunning] = useState(false);
  const lastTickRef = useRef<number>(0);

  useEffect(() => {
    if (!externalCommand) return;
    const ms = Math.max(5, externalCommand.seconds) * 1000;
    setMode('timer');
    setDurationMs(ms);
    setElapsedMs(ms);
    setRunning(true);
    lastTickRef.current = performance.now();
  }, [externalCommand]);

  useEffect(() => {
    if (!running) return;
    lastTickRef.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      setElapsedMs((prev) => {
        if (mode === 'stopwatch') {
          return prev + delta;
        }
        const next = prev - delta;
        if (next <= 0) {
          setRunning(false);
          playCyberBeep();
          return 0;
        }
        return next;
      });
    }, 50);

    return () => window.clearInterval(id);
  }, [mode, running]);

  const switchMode = (nextMode: 'timer' | 'stopwatch') => {
    setRunning(false);
    setMode(nextMode);
    setElapsedMs(nextMode === 'timer' ? durationMs : 0);
  };

  const applyPreset = (secs: number) => {
    const ms = secs * 1000;
    setMode('timer');
    setRunning(false);
    setDurationMs(ms);
    setElapsedMs(ms);
  };

  const toggleRun = () => {
    if (mode === 'timer' && elapsedMs <= 0) {
      setElapsedMs(durationMs);
    }
    setRunning((r) => !r);
  };

  const reset = () => {
    setRunning(false);
    setElapsedMs(mode === 'timer' ? durationMs : 0);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-1.5">
        {(['timer', 'stopwatch'] as const).map((m) => {
          const targetId = `app-timer-mode-${m}`;
          const hovered = hoveredControlId === targetId;
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              data-glove-target={targetId}
              onClick={() => switchMode(m)}
              className={`py-1 font-terminal text-[10px] border transition-colors ${
                hovered
                  ? 'bg-[var(--hud-accent)] text-black border-white'
                  : active
                    ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                    : 'bg-black/70 text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.35)]'
              }`}
            >
              {m === 'timer' ? 'TIMER' : 'CRONÔMETRO'}
            </button>
          );
        })}
      </div>

      <div className="border border-[rgba(var(--hud-accent-rgb),0.5)] bg-black/80 py-3 text-center font-terminal text-2xl text-[var(--hud-accent)] tabular-nums tracking-wider">
        {formatMs(elapsedMs)}
      </div>

      {mode === 'timer' && (
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: '1 MIN', secs: 60 },
            { label: '5 MIN', secs: 300 },
            { label: '10 MIN', secs: 600 },
          ].map((preset) => {
            const targetId = `app-timer-preset-${preset.secs}`;
            const hovered = hoveredControlId === targetId;
            return (
              <button
                key={preset.secs}
                type="button"
                data-glove-target={targetId}
                onClick={() => applyPreset(preset.secs)}
                className={`py-1 font-terminal text-[10px] border transition-colors ${
                  hovered
                    ? 'bg-[var(--hud-accent)] text-black border-white'
                    : 'bg-black/70 text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.35)] hover:border-[var(--hud-accent)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-glove-target="app-timer-toggle"
          onClick={toggleRun}
          className={`py-1.5 font-terminal text-xs border transition-colors ${
            hoveredControlId === 'app-timer-toggle'
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : running
                ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                : 'bg-black/75 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.5)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          {running ? 'PAUSAR' : 'INICIAR'}
        </button>
        <button
          type="button"
          data-glove-target="app-timer-reset"
          onClick={reset}
          className={`py-1.5 font-terminal text-xs border transition-colors ${
            hoveredControlId === 'app-timer-reset'
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/75 text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.4)] hover:border-[var(--hud-accent)]'
          }`}
        >
          ZERAR
        </button>
      </div>
    </div>
  );
};
