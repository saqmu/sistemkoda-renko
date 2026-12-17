import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BootSequence } from './components/BootSequence';
import { CyberGloveCanvas } from './components/CyberGloveCanvas';
import { GloveTelemetryPanel } from './components/GloveTelemetryPanel';
import { HudAppWindow } from './components/HudAppWindow';
import { InvasionFrame } from './components/InvasionFrame';
import { SearchResultPanel } from './components/SearchResultPanel';
import { SideVoiceWaves } from './components/SideVoiceWaves';
import { CalculatorApp } from './components/apps/CalculatorApp';
import { DrawApp } from './components/apps/DrawApp';
import { NotesApp } from './components/apps/NotesApp';
import { TimerApp } from './components/apps/TimerApp';
import { useHandTracking } from './hooks/useHandTracking';
import {
  normalizeHoloShape,
  useLiveAssistant,
} from './hooks/useLiveAssistant';
import {
  AiHandCommand,
  AiHandCommandType,
  DraggablePanelId,
  FloatingPanelPosition,
  HoloShapeType,
  HudAppId,
  HudModuleId,
  TrackedHand,
  WeightlessHoloObject,
} from './types/hud';
import {
  NaturalGesture,
  SilentGestureTracker,
} from './utils/gestureClassifier';
import {
  DEFAULT_HUD_COLOR,
  hexToRgbTuple,
  normalizeHudColor,
} from './utils/hudColors';

const NOTES_STORAGE_KEY = 'renko_notes_v1';

const APP_TITLES: Record<HudAppId, string> = {
  notes: 'NOTAS',
  calculator: 'CALCULADORA',
  timer: 'TIMER & CRONÔMETRO',
  draw: 'DESENHO HOLO',
};

function normalizeAppId(raw: unknown): HudAppId | null {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'notes' || s === 'notas' || s === 'note') return 'notes';
  if (s === 'calculator' || s === 'calculadora' || s === 'calc') return 'calculator';
  if (s === 'timer' || s === 'cronometro' || s === 'cronômetro' || s === 'stopwatch') {
    return 'timer';
  }
  if (s === 'draw' || s === 'desenho' || s === 'paint') return 'draw';
  return null;
}

interface ActiveDrag {
  handId: number;
  panelId: DraggablePanelId;
  offsetX: number;
  offsetY: number;
}

interface MousePanelDrag {
  panelId: DraggablePanelId;
  offsetX: number;
  offsetY: number;
}

const SHAPE_SEQUENCE: { shape: HoloShapeType; label: string }[] = [
  { shape: 'cube', label: 'CUBE' },
  { shape: 'gyro', label: 'GYRO' },
  { shape: 'pyramid', label: 'APEX' },
  { shape: 'sphere', label: 'ORB' },
];

function createDefaultObjects(color = DEFAULT_HUD_COLOR): WeightlessHoloObject[] {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  return [
    {
      id: 'obj-1',
      label: 'CUBE',
      shape: 'cube',
      color,
      x: 170,
      y: Math.max(210, vh * 0.34),
      vx: 14,
      vy: 10,
      scale: 1,
      targetScale: 1,
      baseRadius: 46,
      rotX: 0.4,
      rotY: 0.7,
      rotZ: 0.1,
      spinVx: 0,
      spinVy: 0,
      grabbedByHandId: null,
      grabOffsetX: 0,
      grabOffsetY: 0,
      glitchTimer: 0.25,
    },
    {
      id: 'obj-2',
      label: 'GYRO',
      shape: 'gyro',
      color,
      x: Math.max(260, vw - 170),
      y: Math.max(210, vh * 0.34),
      vx: -14,
      vy: 12,
      scale: 1,
      targetScale: 1,
      baseRadius: 46,
      rotX: 0.8,
      rotY: 0.2,
      rotZ: 0.4,
      spinVx: 0,
      spinVy: 0,
      grabbedByHandId: null,
      grabOffsetX: 0,
      grabOffsetY: 0,
      glitchTimer: 0.25,
    },
    {
      id: 'obj-3',
      label: 'APEX',
      shape: 'pyramid',
      color,
      x: 190,
      y: Math.max(320, vh - 190),
      vx: 10,
      vy: -12,
      scale: 0.95,
      targetScale: 0.95,
      baseRadius: 46,
      rotX: 0.2,
      rotY: 1.1,
      rotZ: 0.2,
      spinVx: 0,
      spinVy: 0,
      grabbedByHandId: null,
      grabOffsetX: 0,
      grabOffsetY: 0,
      glitchTimer: 0.25,
    },
  ];
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootKey, setBootKey] = useState(0);
  const [hudColor, setHudColor] = useState<string>(DEFAULT_HUD_COLOR);
  const [cleanScreen, setCleanScreen] = useState(false);
  const [searchPanelSize, setSearchPanelSize] = useState<'compact' | 'expanded'>(
    'compact'
  );
  const [aiCommand, setAiCommand] = useState<AiHandCommand | null>(null);
  const aiCommandIdRef = useRef(1);

  const [activeModules, setActiveModules] = useState<
    Record<HudModuleId, boolean>
  >({
    spawn_object: false,
    reset_objects: false,
    dropzone_grid: false,
    glove_telemetry: false,
    reboot_sequence: false,
  });

  const [openApps, setOpenApps] = useState<HudAppId[]>([]);
  const [appsMenuOpen, setAppsMenuOpen] = useState(false);
  const [notesText, setNotesText] = useState<string>(() => {
    try {
      return localStorage.getItem(NOTES_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [timerCmd, setTimerCmd] = useState<{ id: number; seconds: number } | null>(
    null
  );
  const timerCmdIdRef = useRef(1);

  const objectsRef = useRef<WeightlessHoloObject[]>(createDefaultObjects());
  const [objectCount, setObjectCount] = useState(objectsRef.current.length);
  const nextObjCounterRef = useRef(4);

  const [panelPositions, setPanelPositions] = useState<
    Record<DraggablePanelId, FloatingPanelPosition>
  >(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 820;
    return {
      glove_telemetry: { x: Math.max(20, vw - 290), y: 120 },
      search_result: { x: 24, y: 120 },
      app_notes: { x: Math.max(24, Math.round(vw * 0.08)), y: 132 },
      app_calculator: { x: Math.max(24, Math.round(vw * 0.34)), y: 132 },
      app_timer: { x: Math.max(24, Math.round(vw * 0.6)), y: 132 },
      app_draw: {
        x: Math.max(24, Math.round(vw * 0.52)),
        y: Math.max(140, Math.round(vh * 0.44)),
      },
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, notesText);
    } catch {
      // Ignore storage quota errors
    }
  }, [notesText]);

  const [hoveredControlId, setHoveredControlId] = useState<string | null>(null);
  const [draggingPanel, setDraggingPanel] = useState<DraggablePanelId | null>(
    null
  );
  const [textDraft, setTextDraft] = useState('');

  const bootingRef = useRef(booting);
  bootingRef.current = booting;
  const hudColorRef = useRef(hudColor);
  hudColorRef.current = hudColor;

  const hoveredRef = useRef<string | null>(null);
  const activeDragRef = useRef<ActiveDrag | null>(null);
  const mouseDragRef = useRef<MousePanelDrag | null>(null);
  const panelPositionsRef = useRef(panelPositions);
  panelPositionsRef.current = panelPositions;
  const lastHitTestTimeRef = useRef(0);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const gestureTrackerRef = useRef(new SilentGestureTracker());
  const sendGestureRef = useRef<(g: NaturalGesture) => void>(() => {});
  const autoStartedAiRef = useRef(false);

  useEffect(() => {
    const [r, g, b] = hexToRgbTuple(hudColor);
    document.documentElement.style.setProperty('--hud-accent', hudColor);
    document.documentElement.style.setProperty(
      '--hud-accent-rgb',
      `${r}, ${g}, ${b}`
    );
  }, [hudColor]);

  const spawnObject = useCallback(
    (forcedShape?: HoloShapeType, forcedColor?: string, forcedScale?: number) => {
      if (objectsRef.current.length >= 10) return;
      const idx = nextObjCounterRef.current++;
      const spec = forcedShape
        ? SHAPE_SEQUENCE.find((s) => s.shape === forcedShape) ?? SHAPE_SEQUENCE[0]
        : SHAPE_SEQUENCE[idx % SHAPE_SEQUENCE.length];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const sideX = idx % 2 === 0 ? vw * 0.22 : vw * 0.78;
      const initialScale =
        typeof forcedScale === 'number' && Number.isFinite(forcedScale)
          ? Math.max(0.42, Math.min(3.1, forcedScale))
          : 1;
      const objColor = forcedColor
        ? normalizeHudColor(forcedColor, hudColorRef.current)
        : hudColorRef.current;

      objectsRef.current.push({
        id: `obj-${idx}`,
        label: spec.label,
        shape: spec.shape,
        color: objColor,
        x: sideX,
        y: vh * 0.48,
        vx: (Math.random() - 0.5) * 45,
        vy: (Math.random() - 0.5) * 45,
        scale: initialScale,
        targetScale: initialScale,
        baseRadius: 46,
        rotX: Math.random() * 2,
        rotY: Math.random() * 2,
        rotZ: 0,
        spinVx: 0.4,
        spinVy: 0.4,
        grabbedByHandId: null,
        grabOffsetX: 0,
        grabOffsetY: 0,
        glitchTimer: 0.3,
      });
      setObjectCount(objectsRef.current.length);
    },
    []
  );

  const resetObjects = useCallback(() => {
    setHudColor(DEFAULT_HUD_COLOR);
    setCleanScreen(false);
    objectsRef.current = createDefaultObjects(DEFAULT_HUD_COLOR);
    setObjectCount(objectsRef.current.length);
  }, []);

  const handleHandsFrame = useCallback((hands: TrackedHand[]) => {
    if (bootingRef.current) return;

    const now = performance.now();

    // Silent natural gesture recognition (no UI overlays or command badges)
    const detectedGesture = gestureTrackerRef.current.update(hands, now);
    if (detectedGesture) {
      sendGestureRef.current(detectedGesture);
    }

    const drag = activeDragRef.current;
    if (drag) {
      const dragHand = hands.find((h) => h.id === drag.handId);
      if (!dragHand || !dragHand.isPinching || dragHand.justReleased) {
        activeDragRef.current = null;
        setDraggingPanel(null);
      } else {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const nextX = Math.min(
          Math.max(12, dragHand.pinchMidpoint.x - drag.offsetX),
          Math.max(12, vw - 320)
        );
        const nextY = Math.min(
          Math.max(96, dragHand.pinchMidpoint.y - drag.offsetY),
          Math.max(96, vh - 160)
        );
        const cur = panelPositionsRef.current[drag.panelId];
        if (Math.abs(nextX - cur.x) >= 0.5 || Math.abs(nextY - cur.y) >= 0.5) {
          setPanelPositions((prev) => ({
            ...prev,
            [drag.panelId]: { x: nextX, y: nextY },
          }));
        }
      }
    }

    const hasPinchEdge = hands.some((h) => h.justPinched);
    if (!hasPinchEdge && now - lastHitTestTimeRef.current < 45) {
      return;
    }
    lastHitTestTimeRef.current = now;

    let nextHover: string | null = null;

    for (const hand of hands) {
      const probe = hand.isPinching ? hand.pinchMidpoint : hand.pointer;
      const elements = document.elementsFromPoint(probe.x, probe.y);

      const targetEl = elements.find((el) =>
        el.hasAttribute('data-glove-target')
      ) as HTMLElement | undefined;

      const dragEl = elements.find((el) =>
        el.hasAttribute('data-glove-drag')
      ) as HTMLElement | undefined;

      if (targetEl && !nextHover) {
        nextHover = targetEl.getAttribute('data-glove-target');
      }

      if (hand.justPinched) {
        if (dragEl && !activeDragRef.current) {
          const panelId = dragEl.getAttribute(
            'data-glove-drag'
          ) as DraggablePanelId;
          const pos = panelPositionsRef.current[panelId];
          if (pos) {
            activeDragRef.current = {
              handId: hand.id,
              panelId,
              offsetX: hand.pinchMidpoint.x - pos.x,
              offsetY: hand.pinchMidpoint.y - pos.y,
            };
            setDraggingPanel(panelId);
          }
        } else if (targetEl) {
          targetEl.click();
          if (targetEl.tagName === 'INPUT') {
            targetEl.focus();
          }
        }
      }
    }

    if (hoveredRef.current !== nextHover) {
      hoveredRef.current = nextHover;
      setHoveredControlId(nextHover);
    }
  }, []);

  const { videoRef, handsRef, handCount, cameraReady, cameraError, retryCamera } =
    useHandTracking(handleHandsFrame);

  const clearSearchRef = useRef<() => void>(() => {});

  const handleAiToolAction = useCallback(
    (name: string, args: Record<string, unknown>) => {
      if (name === 'spawn_holo_object') {
        spawnObject(
          normalizeHoloShape(args.shape),
          typeof args.color === 'string' ? args.color : undefined,
          typeof args.scale === 'number' ? args.scale : undefined
        );
      } else if (name === 'resize_holo_objects') {
        const target = String(args.target ?? 'all').toLowerCase();
        const action = String(args.action ?? 'bigger').toLowerCase();
        const explicitScale =
          typeof args.scale === 'number' ? args.scale : undefined;

        if (target === 'panel') {
          if (action === 'bigger') setSearchPanelSize('expanded');
          else if (action === 'smaller') setSearchPanelSize('compact');
          return;
        }

        const objs = objectsRef.current;
        for (let i = 0; i < objs.length; i++) {
          const obj = objs[i];
          const matches =
            target === 'all' ||
            (target === 'latest' && i === objs.length - 1) ||
            obj.shape === target;
          if (!matches) continue;

          let next = obj.targetScale;
          if (action === 'set' && explicitScale !== undefined) {
            next = explicitScale;
          } else if (action === 'bigger') {
            next = obj.targetScale * 1.38;
          } else if (action === 'smaller') {
            next = obj.targetScale * 0.72;
          }
          obj.targetScale = Math.max(0.42, Math.min(3.1, next));
          obj.glitchTimer = 0.25;
        }
        setAiCommand({
          id: aiCommandIdRef.current++,
          action: 'resize_pulse',
          target,
        });
      } else if (name === 'change_workspace_color') {
        const target = String(args.target ?? 'all').toLowerCase();
        const nextColor = normalizeHudColor(args.color, hudColorRef.current);

        if (target === 'all' || target === 'hud') {
          setHudColor(nextColor);
        }
        if (target !== 'hud') {
          const objs = objectsRef.current;
          for (let i = 0; i < objs.length; i++) {
            const obj = objs[i];
            const matches =
              target === 'all' ||
              target === 'objects' ||
              (target === 'latest' && i === objs.length - 1) ||
              obj.shape === target;
            if (matches) {
              obj.color = nextColor;
              obj.glitchTimer = 0.22;
            }
          }
          setAiCommand({
            id: aiCommandIdRef.current++,
            action: 'recolor_pulse',
            target,
          });
        }
      } else if (name === 'ai_hand_action') {
        const rawAction = String(args.action ?? 'interact_cursor').toLowerCase();
        const allowed: AiHandCommandType[] = [
          'grab_and_move',
          'toss_object',
          'interact_cursor',
          'high_five_cursor',
          'follow_cursor',
          'wave',
          'idle',
        ];
        const action = allowed.includes(rawAction as AiHandCommandType)
          ? (rawAction as AiHandCommandType)
          : 'interact_cursor';
        setAiCommand({
          id: aiCommandIdRef.current++,
          action,
          target: typeof args.target === 'string' ? args.target : undefined,
        });
      } else if (name === 'hud_app_control') {
        const action = String(args.action ?? 'open').toLowerCase();
        const appId = normalizeAppId(args.app);

        if (action === 'close_all') {
          setOpenApps([]);
          setAppsMenuOpen(false);
        } else if (action === 'close' && appId) {
          setOpenApps((prev) => prev.filter((id) => id !== appId));
        } else if (action === 'add_note') {
          const noteLine = String(args.text ?? '').trim();
          setCleanScreen(false);
          setOpenApps((prev) =>
            prev.includes('notes')
              ? [...prev.filter((id) => id !== 'notes'), 'notes']
              : [...prev, 'notes']
          );
          if (noteLine) {
            setNotesText((prev) => (prev.trim() ? `${prev.trimEnd()}\n• ${noteLine}` : `• ${noteLine}`));
          }
        } else if (action === 'clear_notes') {
          setNotesText('');
        } else if (action === 'start_timer') {
          const secs =
            typeof args.seconds === 'number' && Number.isFinite(args.seconds)
              ? Math.max(5, Math.min(7200, Math.round(args.seconds)))
              : 300;
          setCleanScreen(false);
          setOpenApps((prev) =>
            prev.includes('timer')
              ? [...prev.filter((id) => id !== 'timer'), 'timer']
              : [...prev, 'timer']
          );
          setTimerCmd({ id: timerCmdIdRef.current++, seconds: secs });
        } else if (appId) {
          setCleanScreen(false);
          setOpenApps((prev) =>
            prev.includes(appId)
              ? [...prev.filter((id) => id !== appId), appId]
              : [...prev, appId]
          );
        }
      } else if (name === 'workspace_reset_or_clear') {
        const mode = String(args.mode ?? 'reset_defaults').toLowerCase();
        if (mode === 'clear_all_screen') {
          objectsRef.current = [];
          setObjectCount(0);
          clearSearchRef.current();
          setOpenApps([]);
          setAppsMenuOpen(false);
          setActiveModules({
            spawn_object: false,
            reset_objects: false,
            dropzone_grid: false,
            glove_telemetry: false,
            reboot_sequence: false,
          });
          setCleanScreen(true);
        } else if (mode === 'clear_objects') {
          objectsRef.current = [];
          setObjectCount(0);
          clearSearchRef.current();
        } else if (mode === 'close_media') {
          clearSearchRef.current();
        } else if (mode === 'restore_hud') {
          setCleanScreen(false);
        } else {
          clearSearchRef.current();
          resetObjects();
        }
      } else if (name === 'reset_holo_objects') {
        clearSearchRef.current();
        resetObjects();
      }
    },
    [resetObjects, spawnObject]
  );

  const {
    aiState,
    aiError,
    micMuted,
    searchResult,
    analyserRef,
    isAiSpeakingRef,
    connectAi,
    disconnectAi,
    toggleMicMute,
    sendTextToAi,
    sendSilentGesture,
    sendAiHandTouch,
    clearSearchResult,
  } = useLiveAssistant({
    videoRef,
    onToolAction: handleAiToolAction,
  });

  clearSearchRef.current = clearSearchResult;
  sendGestureRef.current = sendSilentGesture;

  // Automatically start the AI companion after boot so it can initiate conversation
  useEffect(() => {
    if (!booting && !autoStartedAiRef.current) {
      autoStartedAiRef.current = true;
      void connectAi();
    }
  }, [booting, connectAi]);

  // Allow restoring empty clean screen with Escape or H key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (cleanScreen && (e.key === 'Escape' || e.key.toLowerCase() === 'h')) {
        setCleanScreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cleanScreen]);

  const handleToggleAi = useCallback(() => {
    if (aiState === 'connected' || aiState === 'connecting') {
      disconnectAi();
    } else {
      void connectAi();
    }
  }, [aiState, connectAi, disconnectAi]);

  const handleSendText = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = textDraft.trim();
      if (!trimmed) return;
      sendTextToAi(trimmed);
      if (aiState !== 'connected' && aiState !== 'connecting') {
        void connectAi();
      }
      setTextDraft('');
    },
    [aiState, connectAi, sendTextToAi, textDraft]
  );

  const handleBootComplete = useCallback(() => {
    setBooting(false);
  }, []);

  const handleToggleModule = useCallback(
    (id: HudModuleId) => {
      if (id === 'reboot_sequence') {
        setBootKey((k) => k + 1);
        setBooting(true);
        return;
      }
      if (id === 'spawn_object') {
        spawnObject();
        return;
      }
      if (id === 'reset_objects') {
        clearSearchResult();
        resetObjects();
        return;
      }
      setActiveModules((prev) => ({
        ...prev,
        [id]: !prev[id],
      }));
    },
    [clearSearchResult, resetObjects, spawnObject]
  );

  const startMousePanelDrag = useCallback(
    (panelId: DraggablePanelId, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const pos = panelPositionsRef.current[panelId];
      mouseDragRef.current = {
        panelId,
        offsetX: e.clientX - pos.x,
        offsetY: e.clientY - pos.y,
      };
      setDraggingPanel(panelId);
    },
    []
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const mDrag = mouseDragRef.current;
      if (!mDrag) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextX = Math.min(
        Math.max(12, e.clientX - mDrag.offsetX),
        Math.max(12, vw - 320)
      );
      const nextY = Math.min(
        Math.max(96, e.clientY - mDrag.offsetY),
        Math.max(96, vh - 160)
      );
      const cur = panelPositionsRef.current[mDrag.panelId];
      if (Math.abs(nextX - cur.x) < 0.5 && Math.abs(nextY - cur.y) < 0.5) {
        return;
      }
      setPanelPositions((prev) => ({
        ...prev,
        [mDrag.panelId]: { x: nextX, y: nextY },
      }));
    };

    const onPointerUp = () => {
      if (!mouseDragRef.current) return;
      mouseDragRef.current = null;
      if (!activeDragRef.current) {
        setDraggingPanel(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const toggleApp = useCallback((appId: HudAppId) => {
    setOpenApps((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  }, []);

  const focusApp = useCallback((appId: HudAppId) => {
    setOpenApps((prev) =>
      prev[prev.length - 1] === appId
        ? prev
        : [...prev.filter((id) => id !== appId), appId]
    );
  }, []);

  const closeApp = useCallback((appId: HudAppId) => {
    setOpenApps((prev) => prev.filter((id) => id !== appId));
  }, []);

  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setPanelPositions((prev) => {
        const clamp = (pos: FloatingPanelPosition, maxW = 320, maxH = 180) => ({
          x: Math.min(Math.max(12, pos.x), Math.max(12, vw - maxW)),
          y: Math.min(Math.max(96, pos.y), Math.max(96, vh - maxH)),
        });
        return {
          glove_telemetry: clamp(prev.glove_telemetry, 280, 160),
          search_result: clamp(prev.search_result, 360, 220),
          app_notes: clamp(prev.app_notes, 310, 220),
          app_calculator: clamp(prev.app_calculator, 280, 260),
          app_timer: clamp(prev.app_timer, 290, 220),
          app_draw: clamp(prev.app_draw, 330, 240),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-black">
      {/* 1. RAW, NORMAL, MIRRORED WEBCAM FEED (ZERO effects, ZERO filters) */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="fixed inset-0 w-full h-full object-cover z-0 -scale-x-100 transform-gpu"
      />

      {/* Optional edge reticle when Grid is enabled */}
      {!cleanScreen && activeModules.dropzone_grid && !booting && (
        <div
          className="fixed inset-6 border border-[rgba(var(--hud-accent-rgb),0.2)] pointer-events-none z-10"
          aria-hidden="true"
        >
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-6 bg-[rgba(var(--hud-accent-rgb),0.45)]" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-px h-6 bg-[rgba(var(--hud-accent-rgb),0.45)]" />
          <div className="absolute left-0 top-1/2 -translate-y-1/2 h-px w-6 bg-[rgba(var(--hud-accent-rgb),0.45)]" />
          <div className="absolute right-0 top-1/2 -translate-y-1/2 h-px w-6 bg-[rgba(var(--hud-accent-rgb),0.45)]" />
        </div>
      )}

      {/* 2. RENKO PROGRA Chamfered HUD Frame + App Launcher */}
      {!booting && !cleanScreen && (
        <InvasionFrame
          activeModules={activeModules}
          openApps={openApps}
          appsMenuOpen={appsMenuOpen}
          hoveredControlId={hoveredControlId}
          handCount={handCount}
          objectCount={objectCount}
          cameraActive={cameraReady}
          aiState={aiState}
          micMuted={micMuted}
          hudColor={hudColor}
          onToggleAi={handleToggleAi}
          onToggleMic={toggleMicMute}
          onToggleAppsMenu={() => setAppsMenuOpen((o) => !o)}
          onToggleApp={toggleApp}
          onToggleModule={handleToggleModule}
        />
      )}

      {/* 3. Lateral Acoustic Waves (visible on left/right edges when AI speaks) */}
      {!booting && (
        <SideVoiceWaves
          analyserRef={analyserRef}
          isAiSpeakingRef={isAiSpeakingRef}
          hudColor={hudColor}
        />
      )}

      {/* 4. Real-time Search, Images & YouTube Media Panel */}
      {!booting && searchResult && (
        <SearchResultPanel
          position={panelPositions.search_result}
          result={searchResult}
          hoveredControlId={hoveredControlId}
          isDragging={draggingPanel === 'search_result'}
          panelSize={searchPanelSize}
          onToggleSize={() =>
            setSearchPanelSize((s) => (s === 'compact' ? 'expanded' : 'compact'))
          }
          onClose={clearSearchResult}
          onMouseDragStart={(e) => startMousePanelDrag('search_result', e)}
        />
      )}

      {/* 5. Minimal single-line text input to write to the AI */}
      {!booting && !cleanScreen && (
        <form
          onSubmit={handleSendText}
          className="fixed bottom-12 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 w-[min(92vw,420px)]"
        >
          <input
            ref={textInputRef}
            type="text"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            data-glove-target="ai-text-input"
            placeholder={
              aiState === 'connected'
                ? 'Fale ou escreva para a IA...'
                : 'Escreva aqui ou ative IA VOZ...'
            }
            className={`flex-1 bg-black/75 border px-3 py-1.5 font-terminal text-xs text-[var(--hud-accent)] placeholder-[rgba(var(--hud-accent-rgb),0.45)] focus:outline-none ${
              hoveredControlId === 'ai-text-input'
                ? 'border-white'
                : 'border-[rgba(var(--hud-accent-rgb),0.45)] focus:border-[var(--hud-accent)]'
            }`}
          />
          <button
            type="submit"
            data-glove-target="ai-text-send"
            className={`px-3 py-1.5 font-terminal text-xs border transition-colors whitespace-nowrap shrink-0 ${
              hoveredControlId === 'ai-text-send'
                ? 'bg-[var(--hud-accent)] text-black border-white'
                : 'bg-black/80 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.55)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
            }`}
          >
            ENVIAR
          </button>
        </form>
      )}

      {/* Hidden-until-hovered corner trigger to restore HUD from completely empty screen */}
      {!booting && cleanScreen && (
        <button
          type="button"
          data-glove-target="restore-clean-hud"
          onClick={() => setCleanScreen(false)}
          className={`fixed bottom-3 right-3 z-50 px-2.5 py-1 font-terminal text-[10px] border transition-opacity ${
            hoveredControlId === 'restore-clean-hud'
              ? 'opacity-100 bg-[var(--hud-accent)] text-black border-white'
              : 'opacity-0 hover:opacity-90 bg-black/80 text-[var(--hud-accent)] border-[var(--hud-accent)]'
          }`}
        >
          HUD
        </button>
      )}

      {/* Optional AI Voice Error notice */}
      {!booting && !cleanScreen && aiError && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-30 bg-black/85 border border-rose-400/70 px-3 py-1.5 font-terminal text-[11px] text-rose-300">
          {aiError}
        </div>
      )}

      {/* 6. Built-in Holographic Floating Apps */}
      {!booting &&
        !cleanScreen &&
        openApps.map((appId, idx) => {
          const panelId = `app_${appId}` as DraggablePanelId;
          const widthClass =
            appId === 'draw'
              ? 'w-[min(90vw,320px)]'
              : appId === 'calculator'
                ? 'w-[min(86vw,264px)]'
                : 'w-[min(88vw,296px)]';

          return (
            <HudAppWindow
              key={appId}
              panelId={panelId}
              title={APP_TITLES[appId]}
              position={panelPositions[panelId]}
              zIndex={31 + idx}
              widthClass={widthClass}
              hoveredControlId={hoveredControlId}
              isDragging={draggingPanel === panelId}
              onFocus={() => focusApp(appId)}
              onClose={() => closeApp(appId)}
              onMouseDragStart={(e) => startMousePanelDrag(panelId, e)}
            >
              {appId === 'notes' && (
                <NotesApp
                  notes={notesText}
                  hoveredControlId={hoveredControlId}
                  onChange={setNotesText}
                />
              )}
              {appId === 'calculator' && (
                <CalculatorApp hoveredControlId={hoveredControlId} />
              )}
              {appId === 'timer' && (
                <TimerApp
                  hoveredControlId={hoveredControlId}
                  externalCommand={timerCmd}
                />
              )}
              {appId === 'draw' && (
                <DrawApp
                  hudColor={hudColor}
                  hoveredControlId={hoveredControlId}
                  handsRef={handsRef}
                />
              )}
            </HudAppWindow>
          );
        })}

      {/* 7. Optional Glove Telemetry Panel */}
      {!booting && !cleanScreen && activeModules.glove_telemetry && (
        <GloveTelemetryPanel
          position={panelPositions.glove_telemetry}
          hoveredControlId={hoveredControlId}
          isDragging={draggingPanel === 'glove_telemetry'}
          handsRef={handsRef}
          onMouseDragStart={(e) => startMousePanelDrag('glove_telemetry', e)}
        />
      )}

      {/* 7. Weightless 3D Objects + Mouse/Glove Physics + AI Mini Hand */}
      {!booting && (
        <CyberGloveCanvas
          handsRef={handsRef}
          objectsRef={objectsRef}
          hoveredControlId={hoveredControlId}
          hudColor={hudColor}
          hideGloves={cleanScreen && objectCount === 0}
          aiConnected={aiState === 'connected'}
          isAiSpeakingRef={isAiSpeakingRef}
          aiCommand={aiCommand}
          onAiHandInteracted={sendAiHandTouch}
        />
      )}

      {/* Camera Error Recovery Overlay */}
      {!booting && cameraError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
          <div className="max-w-md w-full border border-[#00f5d4] bg-black p-6">
            <h2 className="font-terminal text-sm font-bold text-[#00f5d4] tracking-wider mb-2">
              OPTICAL SENSOR OFFLINE
            </h2>
            <p className="font-terminal text-xs text-cyan-100 leading-relaxed mb-4">
              {cameraError}
            </p>
            <button
              type="button"
              onClick={retryCamera}
              className="px-4 py-2 font-terminal text-xs font-semibold bg-[#00f5d4] text-black hover:bg-cyan-300 transition-colors"
            >
              ATIVAR WEBCAM E LUVAS
            </button>
          </div>
        </div>
      )}

      {/* 7. Futuristic Glitch + Holographic Boot Sequence */}
      {booting && (
        <BootSequence
          key={bootKey}
          onComplete={handleBootComplete}
          cameraReady={cameraReady}
        />
      )}
    </main>
  );
}
