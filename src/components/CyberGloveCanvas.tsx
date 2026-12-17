import React, { useEffect, useRef } from 'react';
import {
  AiHandCommand,
  TrackedHand,
  WeightlessHoloObject,
} from '../types/hud';
import { DEFAULT_HUD_COLOR, hexWithAlpha } from '../utils/hudColors';

interface CyberGloveCanvasProps {
  handsRef: React.MutableRefObject<TrackedHand[]>;
  objectsRef: React.MutableRefObject<WeightlessHoloObject[]>;
  hoveredControlId: string | null;
  hudColor?: string;
  hideGloves?: boolean;
  aiConnected?: boolean;
  isAiSpeakingRef?: React.MutableRefObject<boolean>;
  aiCommand?: AiHandCommand | null;
  onAiHandInteracted?: (kind: 'cursor_touch' | 'glove_touch') => void;
}

interface PulseRing {
  x: number;
  y: number;
  color: string;
  bornAt: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

interface AiMiniHandState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  pinch: number;
  wavePhase: number;
  mode:
    | 'idle'
    | 'grab_and_move'
    | 'toss_object'
    | 'resize_pulse'
    | 'recolor_pulse'
    | 'interact_cursor'
    | 'high_five_cursor'
    | 'follow_cursor'
    | 'wave';
  modeUntil: number;
  targetObjectId: string | null;
  grabbedObjectId: string | null;
  destX: number;
  destY: number;
  touchedCursorAt: number;
  nextAutoAt: number;
  hitCooldownUntil: number;
}

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1],
  [0, 5],
  [0, 9],
  [0, 13],
  [0, 17],
  [5, 9],
  [9, 13],
  [13, 17],
  [1, 2],
  [2, 3],
  [3, 4],
  [5, 6],
  [6, 7],
  [7, 8],
  [9, 10],
  [10, 11],
  [11, 12],
  [13, 14],
  [14, 15],
  [15, 16],
  [17, 18],
  [18, 19],
  [19, 20],
];

const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

const CUBE_VERTS: [number, number, number][] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];
const CUBE_EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

const OCTA_VERTS: [number, number, number][] = [
  [0, -1.25, 0],
  [1, 0, 0],
  [0, 0, 1],
  [-1, 0, 0],
  [0, 0, -1],
  [0, 1.25, 0],
];
const OCTA_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [5, 1],
  [5, 2],
  [5, 3],
  [5, 4],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 1],
];

const SPHERE_RINGS = 3;
const SPHERE_SEGMENTS = 12;

function project3D(
  vx: number,
  vy: number,
  vz: number,
  rx: number,
  ry: number,
  rz: number,
  cx: number,
  cy: number,
  radius: number
): { x: number; y: number; z: number } {
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = vy * cosX - vz * sinX;
  const z1 = vy * sinX + vz * cosX;

  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x2 = vx * cosY + z1 * sinY;
  const z2 = -vx * sinY + z1 * cosY;

  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  const x3 = x2 * cosZ - y1 * sinZ;
  const y3 = x2 * sinZ + y1 * cosZ;

  const perspective = 3.2 / (3.2 - z2 * 0.45);
  return {
    x: cx + x3 * radius * perspective,
    y: cy + y3 * radius * perspective,
    z: z2,
  };
}

function drawAiMiniHand(
  ctx: CanvasRenderingContext2D,
  hand: AiMiniHandState,
  accent: string,
  speaking: boolean,
  hoveredByMouse: boolean,
  now: number
) {
  ctx.save();
  ctx.translate(hand.x, hand.y);
  const waveTilt =
    hand.mode === 'wave' ? Math.sin(hand.wavePhase) * 0.36 : 0;
  ctx.rotate(hand.angle + waveTilt);

  const scale = hoveredByMouse ? 1.12 : 1;
  ctx.scale(scale, scale);

  const mainStroke = hand.pinch > 0.6 || hoveredByMouse ? '#ffffff' : accent;
  const glowColor = hexWithAlpha(accent, speaking ? 0.95 : 0.72);

  // Palm outline (compact cyber pentagon)
  const palmPts: [number, number][] = [
    [-8, 12],
    [8, 12],
    [13, -3],
    [0, -9],
    [-13, -3],
  ];

  ctx.beginPath();
  palmPts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(2, 14, 18, 0.78)';
  ctx.fill();
  ctx.strokeStyle = mainStroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Wrist ring
  ctx.beginPath();
  ctx.arc(0, 16, 10, Math.PI * 1.15, Math.PI * 1.85);
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Core energy diamond inside mini palm
  const pulse = 3.2 + (speaking ? Math.abs(Math.sin(now * 0.015)) * 2.2 : 0.6);
  ctx.beginPath();
  ctx.moveTo(0, -pulse);
  ctx.lineTo(pulse, 2);
  ctx.lineTo(0, 2 + pulse);
  ctx.lineTo(-pulse, 2);
  ctx.closePath();
  ctx.fillStyle = mainStroke;
  ctx.fill();

  // 5 Articulated Mini Fingers (thumb + 4 fingers)
  const curl = hand.pinch;
  const fingerSpecs = [
    { base: [-12, 2], ang: -0.95 + curl * 0.65, len: 15 * (1 - curl * 0.25) },
    { base: [-9, -5], ang: -0.25 + curl * 0.3, len: 21 * (1 - curl * 0.45) },
    { base: [-3, -8], ang: -0.04 + curl * 0.12, len: 24 * (1 - curl * 0.5) },
    { base: [4, -7], ang: 0.16 - curl * 0.15, len: 21 * (1 - curl * 0.5) },
    { base: [11, -3], ang: 0.42 - curl * 0.25, len: 16 * (1 - curl * 0.45) },
  ];

  for (let i = 0; i < fingerSpecs.length; i++) {
    const f = fingerSpecs[i];
    const idleFlex =
      Math.sin(now * 0.004 + i * 0.9) * (speaking ? 0.1 : 0.04);
    const a = f.ang + idleFlex;
    const midX = f.base[0] + Math.sin(a) * (f.len * 0.55);
    const midY = f.base[1] - Math.cos(a) * (f.len * 0.55);
    const tipX = midX + Math.sin(a * (1 - curl * 0.3)) * (f.len * 0.45);
    const tipY = midY - Math.cos(a * (1 - curl * 0.3)) * (f.len * 0.45);

    ctx.beginPath();
    ctx.moveTo(f.base[0], f.base[1]);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle = mainStroke;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  ctx.restore();

  // Crisp compact "IA" badge below wrist
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.fillStyle = hexWithAlpha(accent, 0.92);
  ctx.fillText('IA', hand.x - 6, hand.y + 31);
}

function pickObjectByTarget(
  objects: WeightlessHoloObject[],
  target: string | undefined,
  cursorX: number,
  cursorY: number
): WeightlessHoloObject | null {
  if (objects.length === 0) return null;
  const key = (target || 'latest').toLowerCase();

  if (key === 'nearest_cursor') {
    let best = objects[0];
    let bestDist = Infinity;
    for (const o of objects) {
      const d = Math.hypot(o.x - cursorX, o.y - cursorY);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  }

  if (key === 'cube' || key === 'gyro' || key === 'pyramid' || key === 'sphere') {
    const found = objects.find((o) => o.shape === key);
    if (found) return found;
  }

  return objects[objects.length - 1];
}

export const CyberGloveCanvas: React.FC<CyberGloveCanvasProps> = ({
  handsRef,
  objectsRef,
  hoveredControlId,
  hudColor = DEFAULT_HUD_COLOR,
  hideGloves = false,
  aiConnected = false,
  isAiSpeakingRef,
  aiCommand,
  onAiHandInteracted,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRef = useRef<string | null>(hoveredControlId);
  const hudColorRef = useRef<string>(hudColor);
  const hideGlovesRef = useRef<boolean>(hideGloves);
  const aiConnectedRef = useRef<boolean>(aiConnected);
  const onAiHandInteractedRef = useRef(onAiHandInteracted);
  onAiHandInteractedRef.current = onAiHandInteracted;

  const pulsesRef = useRef<PulseRing[]>([]);
  const sparksRef = useRef<SparkParticle[]>([]);

  const bimanualRef = useRef<{
    objectId: string;
    initialHandDist: number;
    initialScale: number;
  } | null>(null);

  const prevPinchPosRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );

  const mouseRef = useRef({
    x: typeof window !== 'undefined' ? window.innerWidth * 0.5 : 640,
    y: typeof window !== 'undefined' ? window.innerHeight * 0.5 : 360,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    lastMoveAt: 0,
    active: false,
    isDown: false,
    grabbedObjectId: null as string | null,
    grabOffsetX: 0,
    grabOffsetY: 0,
  });

  const aiHandRef = useRef<AiMiniHandState>({
    x: typeof window !== 'undefined' ? window.innerWidth * 0.72 : 900,
    y: typeof window !== 'undefined' ? window.innerHeight * 0.36 : 260,
    vx: 0,
    vy: 0,
    angle: 0,
    pinch: 0,
    wavePhase: 0,
    mode: 'idle',
    modeUntil: 0,
    targetObjectId: null,
    grabbedObjectId: null,
    destX: 480,
    destY: 300,
    touchedCursorAt: 0,
    nextAutoAt: performance.now() + 9000,
    hitCooldownUntil: 0,
  });

  useEffect(() => {
    hoveredRef.current = hoveredControlId;
  }, [hoveredControlId]);

  useEffect(() => {
    hudColorRef.current = hudColor;
  }, [hudColor]);

  useEffect(() => {
    hideGlovesRef.current = hideGloves;
  }, [hideGloves]);

  useEffect(() => {
    aiConnectedRef.current = aiConnected;
  }, [aiConnected]);

  // Apply external AI tool commands to the AI mini hand
  useEffect(() => {
    if (!aiCommand) return;
    const now = performance.now();
    const h = aiHandRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const objects = objectsRef.current;

    // Release previous AI grab cleanly
    if (h.grabbedObjectId) {
      const prevObj = objects.find((o) => o.id === h.grabbedObjectId);
      if (prevObj && prevObj.grabbedByHandId === -99) {
        prevObj.grabbedByHandId = null;
      }
      h.grabbedObjectId = null;
    }

    h.touchedCursorAt = 0;

    if (aiCommand.action === 'idle') {
      h.mode = 'idle';
      h.targetObjectId = null;
      return;
    }

    if (aiCommand.action === 'wave') {
      h.mode = 'wave';
      h.modeUntil = now + 2600;
      h.destX = vw * 0.62;
      h.destY = vh * 0.3;
      return;
    }

    if (
      aiCommand.action === 'interact_cursor' ||
      aiCommand.action === 'high_five_cursor'
    ) {
      h.mode = aiCommand.action;
      h.modeUntil = now + 3200;
      h.targetObjectId = null;
      return;
    }

    if (aiCommand.action === 'follow_cursor') {
      h.mode = 'follow_cursor';
      h.modeUntil = now + 10000;
      h.targetObjectId = null;
      return;
    }

    const picked = pickObjectByTarget(
      objects,
      aiCommand.target,
      mouseRef.current.x,
      mouseRef.current.y
    );
    if (!picked) {
      h.mode = 'wave';
      h.modeUntil = now + 1800;
      return;
    }

    h.targetObjectId = picked.id;
    if (
      aiCommand.action === 'grab_and_move' ||
      aiCommand.action === 'toss_object'
    ) {
      h.mode = aiCommand.action;
      h.modeUntil = now + 2800;
      h.destX =
        aiCommand.target === 'nearest_cursor'
          ? Math.min(vw - 120, Math.max(120, mouseRef.current.x + (Math.random() - 0.5) * 140))
          : vw * (0.24 + Math.random() * 0.52);
      h.destY = vh * (0.3 + Math.random() * 0.38);
    } else if (
      aiCommand.action === 'resize_pulse' ||
      aiCommand.action === 'recolor_pulse'
    ) {
      h.mode = aiCommand.action;
      h.modeUntil = now + 1700;
    }
  }, [aiCommand, objectsRef]);

  // Unified interactive Mouse Pointer + Wheel listener
  useEffect(() => {
    const isDomInteractive = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(target.closest('button, a, input, textarea, aside, section, form, iframe'));

    const spawnSparksAt = (x: number, y: number, count: number, color: string) => {
      const list = sparksRef.current;
      for (let i = 0; i < count; i++) {
        if (list.length >= 84) break;
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 4.5;
        list.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          life: 0,
          maxLife: 18 + Math.random() * 14,
        });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const m = mouseRef.current;
      const now = performance.now();
      m.prevX = m.x;
      m.prevY = m.y;
      m.x = e.clientX;
      m.y = e.clientY;
      m.lastMoveAt = now;
      m.active = true;

      if (m.isDown && m.grabbedObjectId) {
        const obj = objectsRef.current.find((o) => o.id === m.grabbedObjectId);
        if (obj) {
          obj.x = m.x + m.grabOffsetX;
          obj.y = m.y + m.grabOffsetY;
          obj.vx = Math.max(-900, Math.min(900, (m.x - m.prevX) * 26));
          obj.vy = Math.max(-900, Math.min(900, (m.y - m.prevY) * 26));
          obj.spinVx = obj.vy * 0.004;
          obj.spinVy = obj.vx * 0.004;
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (isDomInteractive(e.target)) return;
      const m = mouseRef.current;
      m.x = e.clientX;
      m.y = e.clientY;
      m.prevX = m.x;
      m.prevY = m.y;
      m.active = true;
      m.isDown = true;

      const accent = hudColorRef.current;
      const now = performance.now();
      const objects = objectsRef.current;

      // 1. Check object [-] / [+] scale buttons first
      for (let i = objects.length - 1; i >= 0; i--) {
        const obj = objects[i];
        const r = obj.baseRadius * obj.scale;
        const btnY = obj.y + r + 22;
        if (Math.hypot(m.x - (obj.x - 26), m.y - btnY) < 20) {
          obj.targetScale = Math.max(0.42, obj.targetScale - 0.25);
          obj.glitchTimer = 0.2;
          spawnSparksAt(obj.x - 26, btnY, 8, obj.color || accent);
          return;
        }
        if (Math.hypot(m.x - (obj.x + 26), m.y - btnY) < 20) {
          obj.targetScale = Math.min(3.1, obj.targetScale + 0.25);
          obj.glitchTimer = 0.2;
          spawnSparksAt(obj.x + 26, btnY, 8, obj.color || accent);
          return;
        }
      }

      // 2. Check clicking on the AI Mini Hand (high-five / boop)
      const aiH = aiHandRef.current;
      if (
        !hideGlovesRef.current &&
        aiConnectedRef.current &&
        Math.hypot(m.x - aiH.x, m.y - aiH.y) < 34
      ) {
        pulsesRef.current.push({ x: aiH.x, y: aiH.y, color: accent, bornAt: now });
        spawnSparksAt(aiH.x, aiH.y, 16, '#ffffff');
        aiH.vx += (aiH.x - m.x) * 2.5 + (Math.random() - 0.5) * 90;
        aiH.vy -= 110;
        aiH.mode = 'wave';
        aiH.modeUntil = now + 1800;
        if (now > aiH.hitCooldownUntil) {
          aiH.hitCooldownUntil = now + 8000;
          onAiHandInteractedRef.current?.('cursor_touch');
        }
        return;
      }

      // 3. Check grabbing a 3D holographic object with mouse cursor
      for (let i = objects.length - 1; i >= 0; i--) {
        const obj = objects[i];
        const hitRadius = obj.baseRadius * obj.scale + 24;
        if (Math.hypot(m.x - obj.x, m.y - obj.y) <= hitRadius) {
          m.grabbedObjectId = obj.id;
          m.grabOffsetX = obj.x - m.x;
          m.grabOffsetY = obj.y - m.y;
          obj.grabbedByHandId = -1; // mouse grab sentinel
          obj.glitchTimer = 0.16;
          pulsesRef.current.push({
            x: m.x,
            y: m.y,
            color: obj.color || accent,
            bornAt: now,
          });
          spawnSparksAt(obj.x, obj.y, 10, obj.color || accent);
          return;
        }
      }
    };

    const onPointerUp = () => {
      const m = mouseRef.current;
      m.isDown = false;
      if (m.grabbedObjectId) {
        const obj = objectsRef.current.find((o) => o.id === m.grabbedObjectId);
        if (obj && obj.grabbedByHandId === -1) {
          obj.grabbedByHandId = null;
          // If the user paused briefly before releasing, drop smoothly instead of launching stale velocity
          if (performance.now() - m.lastMoveAt > 75) {
            obj.vx *= 0.12;
            obj.vy *= 0.12;
          }
          spawnSparksAt(obj.x, obj.y, 6, obj.color || hudColorRef.current);
        }
        m.grabbedObjectId = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (isDomInteractive(e.target)) return;
      const m = mouseRef.current;
      const objects = objectsRef.current;
      for (let i = objects.length - 1; i >= 0; i--) {
        const obj = objects[i];
        const hitRadius = obj.baseRadius * obj.scale + 34;
        if (Math.hypot(m.x - obj.x, m.y - obj.y) <= hitRadius) {
          const step = e.deltaY < 0 ? 0.16 : -0.16;
          obj.targetScale = Math.max(0.42, Math.min(3.1, obj.targetScale + step));
          obj.glitchTimer = 0.15;
          break;
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      document.body.style.cursor = '';
    };
  }, [objectsRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastCursorStyle = '';

    const setCursorStyle = (next: string) => {
      if (lastCursorStyle !== next) {
        lastCursorStyle = next;
        document.body.style.cursor = next;
      }
    };

    const spawnSparks = (
      x: number,
      y: number,
      count: number,
      color: string
    ) => {
      const list = sparksRef.current;
      for (let i = 0; i < count; i++) {
        if (list.length >= 84) break;
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 4.2;
        list.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          life: 0,
          maxLife: 18 + Math.random() * 14,
        });
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const activeHands = handsRef.current;
      const objects = objectsRef.current;
      const activeHud = hudColorRef.current;
      const mouse = mouseRef.current;
      const speaking = Boolean(isAiSpeakingRef?.current);

      // 1. Bimanual two-hand pinch scaling
      const pinchingHands = activeHands.filter((hand) => hand.isPinching);
      let bimanualTargetId: string | null = null;

      if (pinchingHands.length === 2 && objects.length > 0) {
        const h1 = pinchingHands[0];
        const h2 = pinchingHands[1];
        const handDist = Math.hypot(
          h1.pinchMidpoint.x - h2.pinchMidpoint.x,
          h1.pinchMidpoint.y - h2.pinchMidpoint.y
        );
        const midX = (h1.pinchMidpoint.x + h2.pinchMidpoint.x) * 0.5;
        const midY = (h1.pinchMidpoint.y + h2.pinchMidpoint.y) * 0.5;

        if (!bimanualRef.current) {
          const grabbed = objects.find((o) => o.grabbedByHandId !== null);
          let chosen = grabbed;
          if (!chosen) {
            let bestDist = 260;
            for (const o of objects) {
              const d = Math.hypot(o.x - midX, o.y - midY);
              if (d < bestDist) {
                bestDist = d;
                chosen = o;
              }
            }
          }
          if (chosen) {
            bimanualRef.current = {
              objectId: chosen.id,
              initialHandDist: Math.max(30, handDist),
              initialScale: chosen.scale,
            };
            chosen.glitchTimer = 0.25;
            spawnSparks(chosen.x, chosen.y, 10, chosen.color || activeHud);
          }
        }

        if (bimanualRef.current) {
          const targetObj = objects.find(
            (o) => o.id === bimanualRef.current!.objectId
          );
          if (targetObj) {
            bimanualTargetId = targetObj.id;
            const ratio = handDist / bimanualRef.current.initialHandDist;
            targetObj.targetScale = Math.max(
              0.42,
              Math.min(3.1, bimanualRef.current.initialScale * ratio)
            );
            targetObj.x += (midX - targetObj.x) * 0.28;
            targetObj.y += (midY - targetObj.y) * 0.28;
            targetObj.vx = 0;
            targetObj.vy = 0;

            ctx.beginPath();
            ctx.moveTo(h1.pinchMidpoint.x, h1.pinchMidpoint.y);
            ctx.lineTo(h2.pinchMidpoint.x, h2.pinchMidpoint.y);
            ctx.strokeStyle = hexWithAlpha(targetObj.color || activeHud, 0.85);
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = '600 11px "JetBrains Mono", monospace';
            ctx.fillStyle = targetObj.color || activeHud;
            ctx.fillText(
              `SCALE ${targetObj.scale.toFixed(2)}x`,
              midX - 38,
              midY - targetObj.baseRadius * targetObj.scale - 14
            );
          }
        }
      } else {
        bimanualRef.current = null;
      }

      // 2. Single-hand pinch grab, move, throw, +/- scale, and glove->AI hand tap
      const aiH = aiHandRef.current;
      for (const hand of activeHands) {
        const px = hand.pinchMidpoint.x;
        const py = hand.pinchMidpoint.y;
        const prevPinch = prevPinchPosRef.current.get(hand.id);

        if (hand.justPinched) {
          pulsesRef.current.push({ x: px, y: py, color: activeHud, bornAt: now });
          spawnSparks(px, py, 7, activeHud);

          let consumed = false;
          for (let i = objects.length - 1; i >= 0; i--) {
            const obj = objects[i];
            const r = obj.baseRadius * obj.scale;
            const minusX = obj.x - 26;
            const plusX = obj.x + 26;
            const btnY = obj.y + r + 22;

            if (Math.hypot(px - minusX, py - btnY) < 22) {
              obj.targetScale = Math.max(0.42, obj.targetScale - 0.25);
              obj.glitchTimer = 0.2;
              spawnSparks(minusX, btnY, 8, obj.color || activeHud);
              consumed = true;
              break;
            }
            if (Math.hypot(px - plusX, py - btnY) < 22) {
              obj.targetScale = Math.min(3.1, obj.targetScale + 0.25);
              obj.glitchTimer = 0.2;
              spawnSparks(plusX, btnY, 8, obj.color || activeHud);
              consumed = true;
              break;
            }
          }

          if (
            !consumed &&
            aiConnectedRef.current &&
            !hideGlovesRef.current &&
            Math.hypot(px - aiH.x, py - aiH.y) < 38
          ) {
            pulsesRef.current.push({ x: aiH.x, y: aiH.y, color: '#ffffff', bornAt: now });
            spawnSparks(aiH.x, aiH.y, 16, activeHud);
            aiH.vx += (aiH.x - px) * 3;
            aiH.vy -= 120;
            aiH.mode = 'wave';
            aiH.modeUntil = now + 1800;
            if (now > aiH.hitCooldownUntil) {
              aiH.hitCooldownUntil = now + 8000;
              onAiHandInteractedRef.current?.('glove_touch');
            }
            consumed = true;
          }

          if (!consumed && !bimanualTargetId) {
            const elAtPinch = document.elementFromPoint(px, py);
            const overHudWindow =
              elAtPinch instanceof HTMLElement &&
              Boolean(
                elAtPinch.closest(
                  'button, a, input, textarea, aside, section, form, iframe, [data-glove-drag]'
                )
              );

            if (!overHudWindow) {
              for (let i = objects.length - 1; i >= 0; i--) {
                const obj = objects[i];
                const hitRadius = obj.baseRadius * obj.scale + 26;
                if (
                  obj.grabbedByHandId === null &&
                  Math.hypot(px - obj.x, py - obj.y) <= hitRadius
                ) {
                  obj.grabbedByHandId = hand.id;
                  obj.grabOffsetX = obj.x - px;
                  obj.grabOffsetY = obj.y - py;
                  obj.glitchTimer = 0.18;
                  spawnSparks(obj.x, obj.y, 10, obj.color || activeHud);
                  break;
                }
              }
            }
          }
        }

        // Open-hand fingertip touch / high-five with the AI mini hand
        if (
          !hand.justPinched &&
          aiConnectedRef.current &&
          !hideGlovesRef.current &&
          now > aiH.hitCooldownUntil &&
          Math.hypot(hand.pointer.x - aiH.x, hand.pointer.y - aiH.y) < 28
        ) {
          pulsesRef.current.push({ x: aiH.x, y: aiH.y, color: '#ffffff', bornAt: now });
          spawnSparks(aiH.x, aiH.y, 14, activeHud);
          aiH.vx += (aiH.x - hand.pointer.x) * 2.4;
          aiH.vy -= 100;
          aiH.mode = 'wave';
          aiH.modeUntil = now + 1700;
          aiH.hitCooldownUntil = now + 8000;
          onAiHandInteractedRef.current?.('glove_touch');
        }

        if (hand.isPinching && !bimanualTargetId) {
          for (const obj of objects) {
            if (obj.grabbedByHandId === hand.id) {
              const targetX = px + obj.grabOffsetX;
              const targetY = py + obj.grabOffsetY;
              const handVx = prevPinch ? (px - prevPinch.x) / Math.max(dt, 0.008) : 0;
              const handVy = prevPinch ? (py - prevPinch.y) / Math.max(dt, 0.008) : 0;
              obj.x = targetX;
              obj.y = targetY;
              obj.vx = Math.max(-900, Math.min(900, handVx * 0.45));
              obj.vy = Math.max(-900, Math.min(900, handVy * 0.45));
              obj.spinVx = obj.vy * 0.004;
              obj.spinVy = obj.vx * 0.004;

              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(obj.x, obj.y);
              ctx.strokeStyle = hexWithAlpha(obj.color || activeHud, 0.58);
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }
        }

        if (!hand.isPinching || hand.justReleased) {
          for (const obj of objects) {
            if (obj.grabbedByHandId === hand.id) {
              obj.grabbedByHandId = null;
              spawnSparks(obj.x, obj.y, 6, obj.color || activeHud);
            }
          }
        }

        prevPinchPosRef.current.set(hand.id, { x: px, y: py });
      }

      // Release orphaned real-hand grabs (preserve -1 mouse & -99 AI mini hand)
      const activeIds = new Set(activeHands.map((h) => h.id));
      for (const obj of objects) {
        if (
          obj.grabbedByHandId !== null &&
          obj.grabbedByHandId >= 0 &&
          !activeIds.has(obj.grabbedByHandId)
        ) {
          obj.grabbedByHandId = null;
        }
      }

      // 3. AI Mini Hand Physics, Autonomous Play & Cursor/Object Interaction
      if (aiConnectedRef.current && !hideGlovesRef.current) {
        // Gentle autonomous life if completely idle for a while
        if (aiH.mode === 'idle' && now > aiH.nextAutoAt) {
          aiH.nextAutoAt = now + 11000 + Math.random() * 6000;
          if (objects.length > 0 && Math.random() < 0.65) {
            const pick = objects[Math.floor(Math.random() * objects.length)];
            aiH.targetObjectId = pick.id;
            aiH.mode = 'grab_and_move';
            aiH.modeUntil = now + 2400;
            aiH.destX = w * (0.22 + Math.random() * 0.56);
            aiH.destY = h * (0.32 + Math.random() * 0.34);
          } else if (mouse.active) {
            aiH.mode = 'interact_cursor';
            aiH.modeUntil = now + 2400;
          }
        }

        if (aiH.mode !== 'idle' && now > aiH.modeUntil) {
          if (aiH.grabbedObjectId) {
            const held = objects.find((o) => o.id === aiH.grabbedObjectId);
            if (held && held.grabbedByHandId === -99) {
              held.grabbedByHandId = null;
              if (aiH.mode === 'toss_object') {
                held.vx = (Math.random() - 0.5) * 420;
                held.vy = (Math.random() - 0.5) * 320;
                held.spinVx = 1.6;
                held.spinVy = 1.4;
              }
            }
            aiH.grabbedObjectId = null;
          }
          aiH.mode = 'idle';
          aiH.targetObjectId = null;
        }

        let goalX = w * 0.76 + Math.cos(now * 0.0011) * 34;
        let goalY = h * 0.34 + Math.sin(now * 0.0015) * 26;
        let targetPinch = 0;

        if (aiH.mode === 'wave') {
          goalX = aiH.destX;
          goalY = aiH.destY;
          aiH.wavePhase += dt * 11;
        } else if (aiH.mode === 'follow_cursor') {
          const orbitAng = now * 0.0024;
          goalX = Math.min(w - 60, Math.max(60, mouse.x + Math.cos(orbitAng) * 68));
          goalY = Math.min(h - 90, Math.max(100, mouse.y + Math.sin(orbitAng) * 52));
          // Magnetic tether to user's mouse cursor
          ctx.beginPath();
          ctx.moveTo(aiH.x, aiH.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.strokeStyle = hexWithAlpha(activeHud, 0.35);
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (
          aiH.mode === 'interact_cursor' ||
          aiH.mode === 'high_five_cursor'
        ) {
          goalX = mouse.x;
          goalY = mouse.y;
          const distToCursor = Math.hypot(aiH.x - mouse.x, aiH.y - mouse.y);
          if (distToCursor < 32 && aiH.touchedCursorAt === 0) {
            aiH.touchedCursorAt = now;
            targetPinch = 0.2;
            pulsesRef.current.push({
              x: mouse.x,
              y: mouse.y,
              color: '#ffffff',
              bornAt: now,
            });
            pulsesRef.current.push({
              x: mouse.x,
              y: mouse.y,
              color: activeHud,
              bornAt: now + 90,
            });
            spawnSparks(mouse.x, mouse.y, 18, activeHud);
            // Ripple push on nearby objects around user's mouse cursor
            for (const o of objects) {
              const d = Math.hypot(o.x - mouse.x, o.y - mouse.y);
              if (d < 260 && o.grabbedByHandId === null) {
                const nx = (o.x - mouse.x) / Math.max(1, d);
                const ny = (o.y - mouse.y) / Math.max(1, d);
                o.vx += nx * 160;
                o.vy += ny * 160;
                o.spinVx += 1.2;
                o.glitchTimer = 0.18;
              }
            }
          }
          if (aiH.touchedCursorAt > 0 && now - aiH.touchedCursorAt < 900) {
            ctx.beginPath();
            ctx.moveTo(aiH.x, aiH.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = hexWithAlpha('#ffffff', 0.75);
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        } else if (aiH.targetObjectId) {
          const tObj = objects.find((o) => o.id === aiH.targetObjectId);
          if (tObj) {
            if (aiH.mode === 'resize_pulse' || aiH.mode === 'recolor_pulse') {
              goalX = tObj.x + tObj.baseRadius * tObj.scale * 0.65;
              goalY = tObj.y - 12;
              targetPinch = 0.85;
              if (Math.hypot(aiH.x - goalX, aiH.y - goalY) < 42) {
                spawnSparks(tObj.x, tObj.y, 2, tObj.color || activeHud);
              }
            } else if (aiH.mode === 'grab_and_move' || aiH.mode === 'toss_object') {
              if (!aiH.grabbedObjectId) {
                goalX = tObj.x;
                goalY = tObj.y;
                if (
                  Math.hypot(aiH.x - tObj.x, aiH.y - tObj.y) < 34 &&
                  tObj.grabbedByHandId === null
                ) {
                  aiH.grabbedObjectId = tObj.id;
                  tObj.grabbedByHandId = -99;
                  tObj.glitchTimer = 0.18;
                  spawnSparks(tObj.x, tObj.y, 10, tObj.color || activeHud);
                }
              } else {
                goalX = aiH.destX;
                goalY = aiH.destY;
                targetPinch = 1;
                tObj.x += (aiH.x - tObj.x) * 0.36;
                tObj.y += (aiH.y - tObj.y) * 0.36;
                tObj.vx = aiH.vx * 0.7;
                tObj.vy = aiH.vy * 0.7;
                ctx.beginPath();
                ctx.moveTo(aiH.x, aiH.y);
                ctx.lineTo(tObj.x, tObj.y);
                ctx.strokeStyle = hexWithAlpha(tObj.color || activeHud, 0.72);
                ctx.lineWidth = 1.4;
                ctx.stroke();

                if (
                  aiH.mode === 'grab_and_move' &&
                  Math.hypot(aiH.x - aiH.destX, aiH.y - aiH.destY) < 24
                ) {
                  aiH.modeUntil = Math.min(aiH.modeUntil, now + 180);
                }
              }
            }
          }
        }

        const ax = (goalX - aiH.x) * 14 - aiH.vx * 5.2;
        const ay = (goalY - aiH.y) * 14 - aiH.vy * 5.2;
        aiH.vx += ax * dt;
        aiH.vy += ay * dt;
        aiH.x += aiH.vx * dt;
        aiH.y += aiH.vy * dt;

        // Subtle glance toward mouse cursor when idle, or bank with velocity when flying
        const speed = Math.hypot(aiH.vx, aiH.vy);
        const lookBias =
          aiH.mode === 'idle' && mouse.active
            ? Math.max(-0.28, Math.min(0.28, (mouse.x - aiH.x) * 0.0007))
            : 0;
        const targetAng = Math.max(-0.48, Math.min(0.48, aiH.vx * 0.0014 + lookBias));
        aiH.angle += (targetAng - aiH.angle) * 0.16;
        aiH.pinch += (targetPinch - aiH.pinch) * 0.22;

        // Subtle flight wake when zooming across workspace
        if (speed > 260) {
          ctx.beginPath();
          ctx.moveTo(aiH.x, aiH.y);
          ctx.lineTo(aiH.x - aiH.vx * 0.055, aiH.y - aiH.vy * 0.055);
          ctx.strokeStyle = hexWithAlpha(activeHud, 0.32);
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // Soft zero-gravity elastic repulsion between free objects
      for (let i = 0; i < objects.length; i++) {
        for (let j = i + 1; j < objects.length; j++) {
          const a = objects[i];
          const b = objects[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = (a.baseRadius * a.scale + b.baseRadius * b.scale) * 0.92;
          if (dist > 0.5 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            if (a.grabbedByHandId === null) {
              a.x -= nx * overlap * 0.5;
              a.y -= ny * overlap * 0.5;
              a.vx -= nx * 24;
              a.vy -= ny * 24;
            }
            if (b.grabbedByHandId === null) {
              b.x += nx * overlap * 0.5;
              b.y += ny * overlap * 0.5;
              b.vx += nx * 24;
              b.vy += ny * 24;
            }
          }
        }
      }

      // 4. Update & Render Weightless 3D Objects
      const minX = 70;
      const maxX = w - 70;
      const minY = 125;
      const maxY = h - 115;

      let cursorHoveredSomething: 'grab' | 'grabbing' | 'pointer' | '' = '';
      if (mouse.grabbedObjectId) cursorHoveredSomething = 'grabbing';

      for (const obj of objects) {
        obj.scale += (obj.targetScale - obj.scale) * 0.22;
        if (obj.glitchTimer > 0) obj.glitchTimer = Math.max(0, obj.glitchTimer - dt);

        if (obj.grabbedByHandId === null && bimanualTargetId !== obj.id) {
          obj.x += obj.vx * dt;
          obj.y += obj.vy * dt;
          obj.vx *= 0.992;
          obj.vy *= 0.992;

          if (Math.hypot(obj.vx, obj.vy) < 12) {
            obj.vx += Math.cos(now * 0.0007 + obj.x * 0.01) * 0.35;
            obj.vy += Math.sin(now * 0.0009 + obj.y * 0.01) * 0.35;
          }

          const pad = obj.baseRadius * obj.scale * 0.7;
          let bounced = false;
          if (obj.x < minX + pad) {
            obj.x = minX + pad;
            if (Math.abs(obj.vx) > 120) bounced = true;
            obj.vx = Math.abs(obj.vx) * 0.85;
          } else if (obj.x > maxX - pad) {
            obj.x = maxX - pad;
            if (Math.abs(obj.vx) > 120) bounced = true;
            obj.vx = -Math.abs(obj.vx) * 0.85;
          }
          if (obj.y < minY + pad) {
            obj.y = minY + pad;
            if (Math.abs(obj.vy) > 120) bounced = true;
            obj.vy = Math.abs(obj.vy) * 0.85;
          } else if (obj.y > maxY - pad) {
            obj.y = maxY - pad;
            if (Math.abs(obj.vy) > 120) bounced = true;
            obj.vy = -Math.abs(obj.vy) * 0.85;
          }
          if (bounced) {
            obj.spinVx += (Math.random() - 0.5) * 1.4;
            obj.spinVy += (Math.random() - 0.5) * 1.4;
            spawnSparks(obj.x, obj.y, 4, obj.color || activeHud);
          }
        }

        obj.rotX += (0.55 + obj.spinVx) * dt;
        obj.rotY += (0.85 + obj.spinVy) * dt;
        obj.rotZ += 0.25 * dt;
        obj.spinVx *= 0.96;
        obj.spinVy *= 0.96;

        const r = obj.baseRadius * obj.scale;
        const hoveredByHand = activeHands.some(
          (hand) => Math.hypot(hand.pointer.x - obj.x, hand.pointer.y - obj.y) <= r + 34
        );
        const hoveredByMouse =
          mouse.active && Math.hypot(mouse.x - obj.x, mouse.y - obj.y) <= r + 34;

        if (hoveredByMouse && !cursorHoveredSomething) {
          const btnY = obj.y + r + 22;
          if (
            Math.hypot(mouse.x - (obj.x - 26), mouse.y - btnY) < 20 ||
            Math.hypot(mouse.x - (obj.x + 26), mouse.y - btnY) < 20
          ) {
            cursorHoveredSomething = 'pointer';
          } else {
            cursorHoveredSomething = 'grab';
          }
        }

        const isHovered = hoveredByHand || hoveredByMouse;
        const isGrabbed = obj.grabbedByHandId !== null || bimanualTargetId === obj.id;
        const glitchOffset =
          obj.glitchTimer > 0 ? (Math.random() - 0.5) * 10 : 0;
        const drawX = obj.x + glitchOffset;
        const drawY = obj.y;

        const objColor = obj.color || activeHud;
        const wireColor = isGrabbed ? '#ffffff' : objColor;

        const btnY = drawY + r + 22;
        const minusBtnHovered =
          (mouse.active && Math.hypot(mouse.x - (drawX - 26), mouse.y - btnY) < 20) ||
          activeHands.some((hand) => Math.hypot(hand.pointer.x - (drawX - 26), hand.pointer.y - btnY) < 22);
        const plusBtnHovered =
          (mouse.active && Math.hypot(mouse.x - (drawX + 26), mouse.y - btnY) < 20) ||
          activeHands.some((hand) => Math.hypot(hand.pointer.x - (drawX + 26), hand.pointer.y - btnY) < 22);

        if (isHovered || isGrabbed) {
          ctx.beginPath();
          ctx.arc(drawX, drawY, r + 10, now * 0.002, now * 0.002 + Math.PI * 1.6);
          ctx.strokeStyle = isGrabbed
            ? 'rgba(255, 255, 255, 0.85)'
            : hexWithAlpha(objColor, 0.7);
          ctx.lineWidth = 1.4;
          ctx.stroke();

          for (const [bx, sym, btnHov] of [
            [drawX - 26, '-', minusBtnHovered],
            [drawX + 26, '+', plusBtnHovered],
          ] as [number, string, boolean][]) {
            ctx.fillStyle = btnHov ? objColor : 'rgba(0, 12, 16, 0.85)';
            ctx.strokeStyle = btnHov ? '#ffffff' : objColor;
            ctx.lineWidth = 1.3;
            ctx.fillRect(bx - 13, btnY - 11, 26, 22);
            ctx.strokeRect(bx - 13, btnY - 11, 26, 22);
            ctx.font = '700 13px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = btnHov ? '#000000' : objColor;
            ctx.fillText(sym, bx, btnY + 4);
          }
          ctx.textAlign = 'left';
        }

        ctx.strokeStyle = wireColor;
        ctx.lineWidth = isGrabbed ? 2.1 : 1.5;

        if (obj.shape === 'cube') {
          const pts2D = CUBE_VERTS.map(([vx, vy, vz]) =>
            project3D(vx, vy, vz, obj.rotX, obj.rotY, obj.rotZ, drawX, drawY, r * 0.65)
          );
          ctx.beginPath();
          for (const [a, b] of CUBE_EDGES) {
            ctx.moveTo(pts2D[a].x, pts2D[a].y);
            ctx.lineTo(pts2D[b].x, pts2D[b].y);
          }
          ctx.stroke();

          for (const pt of pts2D) {
            const nodeSize = pt.z > 0 ? 3.4 : 2.2;
            ctx.fillStyle = pt.z > 0 ? '#ffffff' : hexWithAlpha(wireColor, 0.7);
            ctx.fillRect(pt.x - nodeSize * 0.5, pt.y - nodeSize * 0.5, nodeSize, nodeSize);
          }

          const inner2D = CUBE_VERTS.map(([vx, vy, vz]) =>
            project3D(vx, vy, vz, -obj.rotX, -obj.rotY, obj.rotZ, drawX, drawY, r * 0.28)
          );
          ctx.beginPath();
          for (const [a, b] of CUBE_EDGES) {
            ctx.moveTo(inner2D[a].x, inner2D[a].y);
            ctx.lineTo(inner2D[b].x, inner2D[b].y);
          }
          ctx.strokeStyle = hexWithAlpha(objColor, 0.62);
          ctx.stroke();
        } else if (obj.shape === 'pyramid') {
          const pts2D = OCTA_VERTS.map(([vx, vy, vz]) =>
            project3D(vx, vy, vz, obj.rotX, obj.rotY, obj.rotZ, drawX, drawY, r * 0.8)
          );
          ctx.beginPath();
          for (const [a, b] of OCTA_EDGES) {
            ctx.moveTo(pts2D[a].x, pts2D[a].y);
            ctx.lineTo(pts2D[b].x, pts2D[b].y);
          }
          ctx.stroke();
          for (const pt of pts2D) {
            const nodeSize = pt.z > 0 ? 3.5 : 2.2;
            ctx.fillStyle = pt.z > 0 ? '#ffffff' : hexWithAlpha(wireColor, 0.7);
            ctx.fillRect(pt.x - nodeSize * 0.5, pt.y - nodeSize * 0.5, nodeSize, nodeSize);
          }
        } else if (obj.shape === 'sphere') {
          const orbR = r * 0.82;
          ctx.beginPath();
          ctx.arc(drawX, drawY, orbR, 0, Math.PI * 2);
          ctx.stroke();

          // True 3D latitude/longitude wireframe arcs via project3D
          for (let ring = 0; ring < SPHERE_RINGS; ring++) {
            const tilt = (ring * Math.PI) / SPHERE_RINGS;
            ctx.beginPath();
            for (let s = 0; s <= SPHERE_SEGMENTS; s++) {
              const theta = (s / SPHERE_SEGMENTS) * Math.PI * 2;
              const px3 = Math.cos(theta) * Math.cos(tilt);
              const py3 = Math.sin(theta);
              const pz3 = Math.cos(theta) * Math.sin(tilt);
              const p = project3D(px3, py3, pz3, obj.rotX, obj.rotY, obj.rotZ, drawX, drawY, orbR);
              if (s === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            }
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(drawX, drawY, Math.max(2.5, r * 0.08), 0, Math.PI * 2);
          ctx.fillStyle = wireColor;
          ctx.fill();
        } else {
          for (let g = 0; g < 3; g++) {
            ctx.save();
            ctx.translate(drawX, drawY);
            ctx.rotate(obj.rotZ + g * 1.05);
            ctx.beginPath();
            ctx.ellipse(
              0,
              0,
              r * (0.9 - g * 0.18),
              r * (0.35 + Math.abs(Math.sin(obj.rotX + g)) * 0.45),
              0,
              0,
              Math.PI * 2
            );
            ctx.stroke();
            ctx.restore();
          }
          ctx.beginPath();
          ctx.arc(drawX, drawY, Math.max(2.5, r * 0.08), 0, Math.PI * 2);
          ctx.fillStyle = wireColor;
          ctx.fill();
        }

        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = hexWithAlpha(objColor, 0.9);
        ctx.fillText(
          `${obj.label} ${obj.scale.toFixed(1)}x`,
          drawX,
          drawY - r - 9
        );
        ctx.textAlign = 'left';
      }

      // 5. Render AI Mini Holographic Hand & Mouse Hover Highlight
      if (aiConnectedRef.current && !hideGlovesRef.current) {
        const hoveredAiByMouse =
          mouse.active && Math.hypot(mouse.x - aiH.x, mouse.y - aiH.y) < 34;
        if (hoveredAiByMouse && !cursorHoveredSomething) {
          cursorHoveredSomething = 'pointer';
        }
        drawAiMiniHand(ctx, aiH, activeHud, speaking, hoveredAiByMouse, now);
      }

      setCursorStyle(cursorHoveredSomething);

      // 6. Cybernetic Sparks (in-place compaction for zero-GC 60fps loop)
      const sparks = sparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.94;
        s.vy *= 0.94;
        s.life += 1;
        if (s.life >= s.maxLife) {
          sparks[i] = sparks[sparks.length - 1];
          sparks.pop();
          continue;
        }
        const alpha = 1 - s.life / s.maxLife;
        ctx.fillStyle = hexWithAlpha(s.color || activeHud, alpha);
        ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
      }

      // 7. Pinch & Cursor Shockwave Rings (in-place compaction)
      const pulses = pulsesRef.current;
      for (let i = pulses.length - 1; i >= 0; i--) {
        const pulse = pulses[i];
        const age = now - pulse.bornAt;
        if (age >= 320) {
          pulses[i] = pulses[pulses.length - 1];
          pulses.pop();
          continue;
        }
        if (age < 0) continue;
        const t = age / 320;
        ctx.beginPath();
        ctx.arc(pulse.x, pulse.y, 8 + t * 36, 0, Math.PI * 2);
        ctx.strokeStyle = hexWithAlpha(pulse.color || activeHud, 1 - t);
        ctx.lineWidth = 2 * (1 - t);
        ctx.stroke();
      }

      // 8. Simplified High-Speed Cybernetic Gloves
      if (!hideGlovesRef.current) {
        for (const hand of activeHands) {
          const pts = hand.screenLandmarks;
          if (pts.length < 21) continue;

          const mainColor = hand.isPinching ? '#ffffff' : activeHud;
          const lineColor = hand.isPinching
            ? 'rgba(255, 255, 255, 0.92)'
            : hexWithAlpha(activeHud, 0.88);

          ctx.beginPath();
          for (const [a, b] of HAND_CONNECTIONS) {
            ctx.moveTo(pts[a].x, pts[a].y);
            ctx.lineTo(pts[b].x, pts[b].y);
          }
          ctx.strokeStyle = lineColor;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.stroke();

          const wrist = pts[0];
          const midMcp = pts[9];
          const angle = Math.atan2(midMcp.y - wrist.y, midMcp.x - wrist.x);
          ctx.beginPath();
          ctx.arc(wrist.x, wrist.y, 14, angle + 1.1, angle + Math.PI * 2 - 1.1);
          ctx.strokeStyle = mainColor;
          ctx.lineWidth = 2.2;
          ctx.stroke();

          for (let i = 0; i < pts.length; i++) {
            const pt = pts[i];
            const isTip = FINGERTIPS.has(i);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, isTip ? 4.2 : 2.5, 0, Math.PI * 2);
            ctx.fillStyle = isTip ? mainColor : '#041216';
            ctx.fill();
            ctx.strokeStyle = mainColor;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }

          const thumbTip = pts[4];
          const indexTip = pts[8];
          const pinchDist = Math.hypot(
            thumbTip.x - indexTip.x,
            thumbTip.y - indexTip.y
          );
          if (pinchDist < 90) {
            ctx.beginPath();
            ctx.moveTo(thumbTip.x, thumbTip.y);
            ctx.lineTo(indexTip.x, indexTip.y);
            ctx.strokeStyle = hand.isPinching
              ? '#ffffff'
              : hexWithAlpha(activeHud, 0.65);
            ctx.lineWidth = hand.isPinching ? 2.4 : 1.2;
            ctx.stroke();
          }

          const r = hand.isPinching ? 10 : hoveredRef.current ? 16 : 13;
          ctx.beginPath();
          ctx.arc(indexTip.x, indexTip.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = mainColor;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.body.style.cursor = '';
    };
  }, [handsRef, isAiSpeakingRef, objectsRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-40"
    />
  );
};
