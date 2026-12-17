export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  id: number;
  handedness: 'Left' | 'Right';
  landmarks: HandLandmark[];
  screenLandmarks: { x: number; y: number; z: number }[];
  pointer: { x: number; y: number };
  thumbTip: { x: number; y: number };
  pinchMidpoint: { x: number; y: number };
  pinchRatio: number;
  isPinching: boolean;
  justPinched: boolean;
  justReleased: boolean;
  isOpenPalm: boolean;
  confidence: number;
}

export type HudModuleId =
  | 'spawn_object'
  | 'reset_objects'
  | 'dropzone_grid'
  | 'glove_telemetry'
  | 'reboot_sequence';

export type HudAppId = 'notes' | 'calculator' | 'timer' | 'draw';

export type DraggablePanelId =
  | 'glove_telemetry'
  | 'search_result'
  | 'app_notes'
  | 'app_calculator'
  | 'app_timer'
  | 'app_draw';

export interface FloatingPanelPosition {
  x: number;
  y: number;
}

export type HoloShapeType = 'cube' | 'sphere' | 'pyramid' | 'gyro';

export interface WeightlessHoloObject {
  id: string;
  label: string;
  shape: HoloShapeType;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  targetScale: number;
  baseRadius: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinVx: number;
  spinVy: number;
  grabbedByHandId: number | null;
  grabOffsetX: number;
  grabOffsetY: number;
  glitchTimer: number;
}

export type AiHandCommandType =
  | 'grab_and_move'
  | 'toss_object'
  | 'resize_pulse'
  | 'recolor_pulse'
  | 'interact_cursor'
  | 'high_five_cursor'
  | 'follow_cursor'
  | 'wave'
  | 'idle';

export interface AiHandCommand {
  id: number;
  action: AiHandCommandType;
  target?: string;
}

export interface SearchSource {
  title?: string;
  url: string;
}

export interface SearchImage {
  url: string;
  title?: string;
  sourceUrl?: string;
}

export interface SearchVideo {
  videoId: string;
  title: string;
  url: string;
  thumbnailUrl: string;
}

export interface LiveSearchResult {
  query: string;
  answer: string;
  sources: SearchSource[];
  images: SearchImage[];
  videos: SearchVideo[];
  autoPlayVideoId?: string | null;
  loading: boolean;
  error?: string;
}
