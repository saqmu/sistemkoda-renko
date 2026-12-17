import React from 'react';
import { Calculator, LayoutGrid, PenTool, StickyNote, Timer } from 'lucide-react';
import { AiConnectionState } from '../hooks/useLiveAssistant';
import { HudAppId, HudModuleId } from '../types/hud';
import { DEFAULT_HUD_COLOR } from '../utils/hudColors';

interface InvasionFrameProps {
  activeModules: Record<HudModuleId, boolean>;
  openApps: HudAppId[];
  appsMenuOpen: boolean;
  hoveredControlId: string | null;
  handCount: number;
  objectCount: number;
  cameraActive: boolean;
  aiState: AiConnectionState;
  micMuted: boolean;
  hudColor?: string;
  onToggleAi: () => void;
  onToggleMic: () => void;
  onToggleAppsMenu: () => void;
  onToggleApp: (id: HudAppId) => void;
  onToggleModule: (id: HudModuleId) => void;
}

const HUD_APPS: {
  id: HudAppId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'notes', label: 'NOTAS', Icon: StickyNote },
  { id: 'calculator', label: 'CALC', Icon: Calculator },
  { id: 'timer', label: 'TIMER', Icon: Timer },
  { id: 'draw', label: 'DESENHO', Icon: PenTool },
];

const TOP_RIGHT_MODULES: {
  id: HudModuleId;
  shortLabel: string;
  title: string;
}[] = [
  { id: 'spawn_object', shortLabel: '+', title: 'Objeto' },
  { id: 'reset_objects', shortLabel: '02', title: 'Resetar' },
  { id: 'dropzone_grid', shortLabel: '03', title: 'Grid' },
  { id: 'glove_telemetry', shortLabel: '04', title: 'Telemetria' },
  { id: 'reboot_sequence', shortLabel: '05', title: 'Boot Glitch' },
];

export const InvasionFrame: React.FC<InvasionFrameProps> = ({
  activeModules,
  openApps,
  appsMenuOpen,
  hoveredControlId,
  handCount,
  objectCount,
  cameraActive,
  aiState,
  micMuted,
  hudColor = DEFAULT_HUD_COLOR,
  onToggleAi,
  onToggleMic,
  onToggleAppsMenu,
  onToggleApp,
  onToggleModule,
}) => {
  const aiLabel =
    aiState === 'connected'
      ? 'IA VOZ: ATIVA'
      : aiState === 'connecting'
        ? 'IA VOZ: CONECTANDO'
        : aiState === 'error'
          ? 'IA VOZ: RECONECTAR'
          : 'ATIVAR IA VOZ';

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-2 md:p-4">
      {/* TOP CHAMFERED HUD FRAME */}
      <div className="relative w-full">
        <svg
          className="w-full h-24 md:h-28 overflow-visible"
          viewBox="0 0 1400 110"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points="12,110 12,48 52,12 465,12 485,2 915,2 935,12 1348,12 1388,48 1388,110"
            fill="none"
            stroke={hudColor}
            strokeWidth="2.2"
            strokeOpacity="0.9"
          />
          <polyline
            points="22,110 22,52 58,20 460,20 480,32 920,32 940,20 1342,20 1378,52 1378,110"
            fill="none"
            stroke={hudColor}
            strokeWidth="1.2"
            strokeOpacity="0.5"
          />
          <text
            x="92"
            y="18"
            fill={hudColor}
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="3"
            opacity="0.85"
          >
            {'<<<<<<<<<<<<<<<<<<<<<<<<<<<'}
          </text>
          <text
            x="958"
            y="18"
            fill={hudColor}
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="3"
            opacity="0.85"
          >
            {'>>>>>>>>>>>>>>>>>>>>>>>>>>>'}
          </text>
        </svg>

        {/* Top-Left AI Voice Controls */}
        <div className="pointer-events-auto absolute top-5 left-6 md:left-12 flex items-center gap-1.5">
          <button
            type="button"
            data-glove-target="ai-voice-toggle"
            onClick={onToggleAi}
            className={`px-2.5 py-1.5 font-terminal text-[10px] md:text-xs transition-transform duration-100 whitespace-nowrap shrink-0 border ${
              hoveredControlId === 'ai-voice-toggle'
                ? 'bg-[var(--hud-accent)] text-black border-white scale-105'
                : aiState === 'connected'
                  ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                  : 'bg-black/70 text-[rgba(var(--hud-accent-rgb),0.85)] border-[rgba(var(--hud-accent-rgb),0.45)]'
            }`}
            style={{
              clipPath:
                'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
            }}
          >
            {aiLabel}
          </button>

          {aiState === 'connected' && (
            <button
              type="button"
              data-glove-target="ai-mic-toggle"
              onClick={onToggleMic}
              className={`px-2.5 py-1.5 font-terminal text-[10px] md:text-xs transition-transform duration-100 whitespace-nowrap shrink-0 border ${
                hoveredControlId === 'ai-mic-toggle'
                  ? 'bg-[var(--hud-accent)] text-black border-white scale-105'
                  : micMuted
                    ? 'bg-black/80 text-rose-400 border-rose-400/60'
                    : 'bg-[rgba(var(--hud-accent-rgb),0.2)] text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.7)]'
              }`}
              style={{
                clipPath:
                  'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
              }}
            >
              {micMuted ? 'MIC: MUDO' : 'MIC: ON'}
            </button>
          )}

          <button
            type="button"
            data-glove-target="hud-apps-menu"
            onClick={onToggleAppsMenu}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-terminal text-[10px] md:text-xs transition-transform duration-100 whitespace-nowrap shrink-0 border tabular-nums ${
              hoveredControlId === 'hud-apps-menu'
                ? 'bg-[var(--hud-accent)] text-black border-white scale-105'
                : appsMenuOpen || openApps.length > 0
                  ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                  : 'bg-black/70 text-[rgba(var(--hud-accent-rgb),0.85)] border-[rgba(var(--hud-accent-rgb),0.45)]'
            }`}
            style={{
              clipPath:
                'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
            }}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{openApps.length > 0 ? `APPS (${openApps.length})` : 'APPS'}</span>
          </button>
        </div>

        {/* App Launcher Bar */}
        {appsMenuOpen && (
          <div className="pointer-events-auto absolute top-14 md:top-16 left-6 md:left-12 flex flex-wrap items-center gap-1.5 border border-[rgba(var(--hud-accent-rgb),0.65)] bg-black/90 p-1.5 shadow-[0_0_20px_rgba(0,0,0,0.75)]">
            {HUD_APPS.map(({ id, label, Icon }) => {
              const targetId = `launch-app-${id}`;
              const isOpen = openApps.includes(id);
              const hovered = hoveredControlId === targetId;
              return (
                <button
                  key={id}
                  type="button"
                  data-glove-target={targetId}
                  onClick={() => onToggleApp(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-terminal text-[11px] border transition-colors whitespace-nowrap shrink-0 ${
                    hovered
                      ? 'bg-[var(--hud-accent)] text-black border-white'
                      : isOpen
                        ? 'bg-[rgba(var(--hud-accent-rgb),0.25)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                        : 'bg-black/70 text-cyan-100 border-[rgba(var(--hud-accent-rgb),0.35)] hover:border-[var(--hud-accent)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Center Plaque: RENKO PROGRA */}
        <div className="absolute top-1 left-1/2 -translate-x-1/2 flex flex-col items-center text-center bg-black/65 px-6 py-1 border-x border-[rgba(var(--hud-accent-rgb),0.5)]">
          <div className="text-[var(--hud-accent)] font-hud text-base md:text-xl font-bold tracking-[0.22em] leading-tight">
            RENKO PROGRA
          </div>
          <div className="text-[rgba(var(--hud-accent-rgb),0.9)] font-terminal text-[10px] md:text-[11px] tracking-[0.18em]">
            ZERO-G HOLO INTERFACE
          </div>
          <div className="flex items-center gap-4 text-[10px] font-terminal text-[rgba(var(--hud-accent-rgb),0.75)] mt-0.5 tabular-nums">
            <span>OBJ[{objectCount}]</span>
            <span>J[222]</span>
          </div>
        </div>

        {/* Top-Right Controls */}
        <div className="pointer-events-auto absolute top-5 right-6 md:right-12 flex items-center gap-1.5">
          {TOP_RIGHT_MODULES.map((mod) => {
            const controlId = `module-${mod.id}`;
            const isToggleable =
              mod.id === 'dropzone_grid' || mod.id === 'glove_telemetry';
            const isActive = isToggleable ? activeModules[mod.id] : false;
            const isHovered = hoveredControlId === controlId;

            return (
              <button
                key={mod.id}
                type="button"
                data-glove-target={controlId}
                onClick={() => onToggleModule(mod.id)}
                title={mod.title}
                className={`relative px-2.5 py-1.5 font-terminal text-[10px] md:text-xs transition-transform duration-100 whitespace-nowrap shrink-0 border ${
                  isHovered
                    ? 'bg-[var(--hud-accent)] text-black border-white scale-105'
                    : isActive
                      ? 'bg-[rgba(var(--hud-accent-rgb),0.24)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                      : 'bg-black/70 text-[rgba(var(--hud-accent-rgb),0.75)] border-[rgba(var(--hud-accent-rgb),0.4)]'
                }`}
                style={{
                  clipPath:
                    'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
                }}
              >
                <span className="mr-1 opacity-80">{mod.shortLabel}</span>
                <span className="hidden xl:inline">{mod.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* BOTTOM CHAMFERED HUD FRAME */}
      <div className="relative w-full">
        <svg
          className="w-full h-16 md:h-20 overflow-visible"
          viewBox="0 0 1400 80"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points="12,0 12,40 52,72 1020,72"
            fill="none"
            stroke={hudColor}
            strokeWidth="2.2"
            strokeOpacity="0.9"
          />
          <polyline
            points="1160,72 1348,72 1388,40 1388,0"
            fill="none"
            stroke={hudColor}
            strokeWidth="2.2"
            strokeOpacity="0.9"
          />
          <polyline
            points="22,0 22,36 58,64 1010,64"
            fill="none"
            stroke={hudColor}
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />
          <text
            x="160"
            y="71"
            fill={hudColor}
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="3"
            opacity="0.85"
          >
            {'<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<'}
          </text>
        </svg>

        <div className="absolute bottom-2.5 left-8 md:left-16 right-8 md:right-16 flex items-center justify-between font-terminal text-[11px] text-[var(--hud-accent)] tabular-nums">
          <div className="bg-black/70 px-2.5 py-0.5 border border-[rgba(var(--hud-accent-rgb),0.35)]">
            {cameraActive
              ? `RENKO CAM · MÃOS: ${handCount}`
              : 'CAM: CONNECTING...'}
          </div>
          <div className="bg-black/70 px-2.5 py-0.5 border border-[rgba(var(--hud-accent-rgb),0.35)] hidden sm:block">
            MOUSE OU PINÇA: MOVER · SCROLL/[-/+]: TAMANHO · MINI MÃO IA ATIVA
          </div>
        </div>
      </div>
    </div>
  );
};
