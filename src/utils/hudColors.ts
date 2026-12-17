export const DEFAULT_HUD_COLOR = '#00f5d4';

const COLOR_MAP: Record<string, string> = {
  ciano: '#00f5d4',
  cyan: '#00f5d4',
  turquesa: '#00f5d4',
  padrao: '#00f5d4',
  default: '#00f5d4',
  azul: '#38bdf8',
  blue: '#38bdf8',
  anil: '#6366f1',
  indigo: '#6366f1',
  roxo: '#a855f7',
  purple: '#a855f7',
  violeta: '#a855f7',
  rosa: '#ff2a85',
  pink: '#ff2a85',
  magenta: '#ff2a85',
  vermelho: '#ef4444',
  red: '#ef4444',
  rubro: '#ef4444',
  verde: '#22c55e',
  green: '#22c55e',
  esmeralda: '#10b981',
  lima: '#84cc16',
  lime: '#84cc16',
  amarelo: '#facc15',
  yellow: '#facc15',
  dourado: '#facc15',
  gold: '#facc15',
  ouro: '#facc15',
  laranja: '#f97316',
  orange: '#f97316',
  branco: '#ffffff',
  white: '#ffffff',
  prata: '#e2e8f0',
  silver: '#e2e8f0',
};

export function normalizeHudColor(raw: unknown, fallback = DEFAULT_HUD_COLOR): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!trimmed) return fallback;
  if (COLOR_MAP[trimmed]) return COLOR_MAP[trimmed];

  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }

  for (const [name, hex] of Object.entries(COLOR_MAP)) {
    if (trimmed.includes(name)) return hex;
  }
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHudColor(hex).slice(1);
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
