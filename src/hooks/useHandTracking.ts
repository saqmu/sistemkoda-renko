import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { HandLandmark, TrackedHand } from '../types/hud';

interface UseHandTrackingResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  handsRef: React.MutableRefObject<TrackedHand[]>;
  handCount: number;
  cameraReady: boolean;
  modelReady: boolean;
  cameraError: string | null;
  retryCamera: () => void;
}

function mapObjectCover(
  nx: number,
  ny: number,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number
): { x: number; y: number } {
  if (!videoW || !videoH) {
    return { x: nx * viewW, y: ny * viewH };
  }
  const videoAspect = videoW / videoH;
  const viewAspect = viewW / viewH;

  let drawW = viewW;
  let drawH = viewH;
  let offsetX = 0;
  let offsetY = 0;

  if (viewAspect > videoAspect) {
    drawW = viewW;
    drawH = viewW / videoAspect;
    offsetY = (viewH - drawH) / 2;
  } else {
    drawH = viewH;
    drawW = viewH * videoAspect;
    offsetX = (viewW - drawW) / 2;
  }

  return {
    x: offsetX + (1 - nx) * drawW,
    y: offsetY + ny * drawH,
  };
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function useHandTracking(
  onHandsFrame?: (hands: TrackedHand[]) => void
): UseHandTrackingResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const handsRef = useRef<TrackedHand[]>([]);
  const onHandsFrameRef = useRef(onHandsFrame);
  onHandsFrameRef.current = onHandsFrame;

  const [handCount, setHandCount] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  // Keyed by stable hand key ("Left-0", "Right-0", etc.) so pinch & smoothing don't jump on hand swap
  const prevPinchRef = useRef<Map<string, boolean>>(new Map());
  const smoothedLandmarksRef = useRef<
    Map<string, { x: number; y: number; z: number }[]>
  >(new Map());
  const lastCountRef = useRef(0);

  const retryCamera = useCallback(() => {
    setCameraError(null);
    setRetryCounter((c) => c + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initModel() {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        let landmarker: HandLandmarker;
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/hand_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.64,
            minHandPresenceConfidence: 0.58,
            minTrackingConfidence: 0.45,
          });
        } catch {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/hand_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.64,
            minHandPresenceConfidence: 0.58,
            minTrackingConfidence: 0.45,
          });
        }

        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setModelReady(true);
      } catch (err) {
        if (!cancelled) {
          console.error('HandLandmarker init error:', err);
          setCameraError('Falha ao carregar o módulo óptico de rastreamento.');
        }
      }
    }

    initModel();
    return () => {
      cancelled = true;
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  // Sharp Full-HD/HD webcam stream with hardware autofocus & autoexposure optimization
  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Navegador sem suporte para acesso à webcam.');
        return;
      }

      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1920, min: 1280 },
              height: { ideal: 1080, min: 720 },
              frameRate: { ideal: 60, min: 24 },
              facingMode: 'user',
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 60, min: 24 },
              facingMode: 'user',
            },
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.applyConstraints === 'function') {
          try {
            await track.applyConstraints({
              advanced: [
                {
                  focusMode: 'continuous',
                  exposureMode: 'continuous',
                  whiteBalanceMode: 'continuous',
                } as MediaTrackConstraintSet,
              ],
            });
          } catch {
            // Optional hardware capability; ignore if unsupported
          }
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          setCameraReady(true);
          setCameraError(null);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Permissão da webcam negada. Libere o acesso à câmera.'
              : 'Não foi possível acessar a webcam. Verifique se a câmera está conectada.';
          setCameraError(message);
          setCameraReady(false);
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [retryCounter]);

  useEffect(() => {
    let rafId = 0;
    let lastVideoTime = -1;

    const loop = () => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (video && landmarker && video.readyState >= 2 && video.videoWidth > 0) {
        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const nowMs = performance.now();

          const videoW = video.videoWidth;
          const videoH = video.videoHeight;

          // Display raw Full-HD <video> while feeding a lightweight 480px frame to MediaPipe for max FPS
          let inferSource: TexImageSource = video;
          if (videoW > 640) {
            if (!inferCanvasRef.current) {
              inferCanvasRef.current = document.createElement('canvas');
            }
            const inferCanvas = inferCanvasRef.current;
            const targetW = 480;
            const targetH = Math.max(180, Math.round((videoH / videoW) * targetW));
            if (inferCanvas.width !== targetW || inferCanvas.height !== targetH) {
              inferCanvas.width = targetW;
              inferCanvas.height = targetH;
            }
            const ictx = inferCanvas.getContext('2d', {
              alpha: false,
              desynchronized: true,
            });
            if (ictx) {
              ictx.drawImage(video, 0, 0, targetW, targetH);
              inferSource = inferCanvas;
            }
          }

          const result = landmarker.detectForVideo(inferSource, nowMs);

          const viewW = window.innerWidth;
          const viewH = window.innerHeight;

          const detectedHands: TrackedHand[] = [];
          const seenKeys = new Set<string>();
          const seenWrists: { x: number; y: number; palmSize: number }[] = [];

          if (result.landmarks && result.landmarks.length > 0) {
            for (let idx = 0; idx < result.landmarks.length; idx++) {
              const rawLandmarks = result.landmarks[idx];
              const handednessEntry = result.handednesses?.[idx]?.[0];
              const confidence = handednessEntry?.score ?? 0;

              if (confidence < 0.64) continue;

              const handedness: 'Left' | 'Right' =
                handednessEntry?.categoryName === 'Left' ? 'Left' : 'Right';

              const rawMapped = rawLandmarks.map((lm: HandLandmark) => {
                const pos = mapObjectCover(
                  lm.x,
                  lm.y,
                  videoW,
                  videoH,
                  viewW,
                  viewH
                );
                return { x: pos.x, y: pos.y, z: lm.z };
              });

              const rawWrist = rawMapped[0];
              const rawMiddleMcp = rawMapped[9];
              const rawIndexMcp = rawMapped[5];
              const rawPinkyMcp = rawMapped[17];

              const palmSize = dist2D(rawWrist, rawMiddleMcp);
              const knuckleSpread = dist2D(rawIndexMcp, rawPinkyMcp);
              const handSpan = dist2D(rawWrist, rawMapped[12]);

              // Strong anatomical check prevents false detection on faces/background
              if (
                palmSize < 26 ||
                palmSize > viewH * 0.62 ||
                knuckleSpread < 16 ||
                knuckleSpread / palmSize < 0.28 ||
                knuckleSpread / palmSize > 1.72 ||
                handSpan < palmSize * 1.1
              ) {
                continue;
              }

              // Deduplicate overlapping detections of the same physical hand
              const isDuplicate = seenWrists.some(
                (w) => dist2D(w, rawWrist) < Math.min(w.palmSize, palmSize) * 0.5
              );
              if (isDuplicate) continue;
              seenWrists.push({ x: rawWrist.x, y: rawWrist.y, palmSize });

              let stableKey: string = handedness;
              if (seenKeys.has(stableKey)) {
                stableKey = `${handedness}-${idx}`;
              }
              seenKeys.add(stableKey);

              // Adaptive velocity-based EMA smoothing: rock-steady when still, zero lag on fast flicks
              const prevSmoothed = smoothedLandmarksRef.current.get(stableKey);
              let direct = rawMapped;
              if (prevSmoothed && prevSmoothed.length === rawMapped.length) {
                const wristMove = dist2D(rawWrist, prevSmoothed[0]);
                const tipMove = dist2D(rawMapped[8], prevSmoothed[8]);
                const speedNorm = Math.max(wristMove, tipMove) / Math.max(1, palmSize);
                // Smooth at rest (alpha ~0.48), nearly raw at fast motion (alpha up to 0.94)
                const alpha = Math.min(0.94, Math.max(0.48, 0.46 + speedNorm * 1.45));
                direct = rawMapped.map((pt, i) => ({
                  x: prevSmoothed[i].x + (pt.x - prevSmoothed[i].x) * alpha,
                  y: prevSmoothed[i].y + (pt.y - prevSmoothed[i].y) * alpha,
                  z: prevSmoothed[i].z + (pt.z - prevSmoothed[i].z) * alpha,
                }));
              }
              smoothedLandmarksRef.current.set(stableKey, direct);

              const wrist = direct[0];
              const thumbTip = direct[4];
              const indexTip = direct[8];
              const pinchRatio = dist2D(thumbTip, indexTip) / palmSize;

              const wasPinching = prevPinchRef.current.get(stableKey) ?? false;
              const isPinching = wasPinching
                ? pinchRatio < 0.45
                : pinchRatio < 0.34;
              prevPinchRef.current.set(stableKey, isPinching);

              const isOpenPalm =
                dist2D(direct[8], wrist) > dist2D(direct[5], wrist) * 1.35 &&
                dist2D(direct[12], wrist) > dist2D(direct[9], wrist) * 1.35 &&
                dist2D(direct[16], wrist) > dist2D(direct[13], wrist) * 1.35;

              const handId =
                stableKey === 'Left' ? 0 : stableKey === 'Right' ? 1 : 2 + idx;

              detectedHands.push({
                id: handId,
                handedness,
                landmarks: rawLandmarks,
                screenLandmarks: direct,
                pointer: { x: indexTip.x, y: indexTip.y },
                thumbTip: { x: thumbTip.x, y: thumbTip.y },
                pinchMidpoint: {
                  x: (thumbTip.x + indexTip.x) * 0.5,
                  y: (thumbTip.y + indexTip.y) * 0.5,
                },
                pinchRatio,
                isPinching,
                justPinched: !wasPinching && isPinching,
                justReleased: wasPinching && !isPinching,
                isOpenPalm,
                confidence,
              });
            }
          }

          // Clean up stale keys for hands no longer visible
          for (const key of Array.from(prevPinchRef.current.keys())) {
            if (!seenKeys.has(key)) {
              prevPinchRef.current.delete(key);
              smoothedLandmarksRef.current.delete(key);
            }
          }

          handsRef.current = detectedHands;
          if (detectedHands.length !== lastCountRef.current) {
            lastCountRef.current = detectedHands.length;
            setHandCount(detectedHands.length);
          }

          if (onHandsFrameRef.current) {
            onHandsFrameRef.current(detectedHands);
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [cameraReady, modelReady]);

  return {
    videoRef,
    handsRef,
    handCount,
    cameraReady,
    modelReady,
    cameraError,
    retryCamera,
  };
}
