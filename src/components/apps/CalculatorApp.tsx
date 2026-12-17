import React, { useState } from 'react';

interface CalculatorAppProps {
  hoveredControlId: string | null;
}

function evaluateExpression(expr: string): string {
  const sanitized = expr.replace(/[^0-9+\-*/().]/g, '');
  if (!sanitized) return '0';

  // Safe recursive-descent arithmetic parser (no eval)
  let pos = 0;

  const parseNumber = (): number => {
    const start = pos;
    if (sanitized[pos] === '+' || sanitized[pos] === '-') pos++;
    while (pos < sanitized.length && /[0-9.]/.test(sanitized[pos])) pos++;
    const num = Number(sanitized.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('NaN');
    return num;
  };

  const parseFactor = (): number => {
    if (sanitized[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (sanitized[pos] === ')') pos++;
      return val;
    }
    return parseNumber();
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < sanitized.length && (sanitized[pos] === '*' || sanitized[pos] === '/')) {
      const op = sanitized[pos++];
      const rhs = parseFactor();
      if (op === '*') val *= rhs;
      else {
        if (rhs === 0) throw new Error('DIV0');
        val /= rhs;
      }
    }
    return val;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < sanitized.length && (sanitized[pos] === '+' || sanitized[pos] === '-')) {
      const op = sanitized[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  try {
    const result = parseExpr();
    if (!Number.isFinite(result) || pos !== sanitized.length) return 'ERRO';
    const rounded = Math.round(result * 1e9) / 1e9;
    return String(rounded);
  } catch {
    return 'ERRO';
  }
}

const KEYS = [
  'C', '(', ')', '/',
  '7', '8', '9', '*',
  '4', '5', '6', '-',
  '1', '2', '3', '+',
  '0', '.', '⌫', '=',
];

export const CalculatorApp: React.FC<CalculatorAppProps> = ({
  hoveredControlId,
}) => {
  const [display, setDisplay] = useState('0');
  const [justEvaluated, setJustEvaluated] = useState(false);

  const handleKey = (key: string) => {
    if (key === 'C') {
      setDisplay('0');
      setJustEvaluated(false);
      return;
    }
    if (key === '⌫') {
      setDisplay((prev) => (prev.length <= 1 || prev === 'ERRO' ? '0' : prev.slice(0, -1)));
      setJustEvaluated(false);
      return;
    }
    if (key === '=') {
      setDisplay((prev) => evaluateExpression(prev));
      setJustEvaluated(true);
      return;
    }

    const isOp = key === '+' || key === '-' || key === '*' || key === '/';
    setDisplay((prev) => {
      if (prev === 'ERRO') return isOp ? '0' + key : key;
      if (justEvaluated && !isOp) return key;
      if (prev === '0' && !isOp && key !== '.') return key;
      return prev + key;
    });
    setJustEvaluated(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="border border-[rgba(var(--hud-accent-rgb),0.5)] bg-black/80 px-2.5 py-2 text-right font-terminal text-lg text-[var(--hud-accent)] tabular-nums truncate">
        {display}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {KEYS.map((k) => {
          const targetId = `app-calc-${k}`;
          const hovered = hoveredControlId === targetId;
          const isEquals = k === '=';

          return (
            <button
              key={k}
              type="button"
              data-glove-target={targetId}
              onClick={() => handleKey(k)}
              className={`py-2 font-terminal text-xs border transition-colors ${
                hovered
                  ? 'bg-[var(--hud-accent)] text-black border-white'
                  : isEquals
                    ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)] hover:bg-[rgba(var(--hud-accent-rgb),0.35)]'
                    : 'bg-black/70 text-cyan-100 border-[rgba(var(--hud-accent-rgb),0.35)] hover:border-[var(--hud-accent)] hover:bg-[rgba(var(--hud-accent-rgb),0.15)]'
              }`}
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
};
