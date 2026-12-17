import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HoloShapeType,
  LiveSearchResult,
  SearchImage,
  SearchSource,
  SearchVideo,
} from '../types/hud';
import { NaturalGesture } from '../utils/gestureClassifier';

export type AiConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

interface UseLiveAssistantOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onToolAction: (name: string, args: Record<string, unknown>) => void;
}

interface UseLiveAssistantResult {
  aiState: AiConnectionState;
  aiError: string | null;
  micMuted: boolean;
  searchResult: LiveSearchResult | null;
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  isAiSpeakingRef: React.MutableRefObject<boolean>;
  connectAi: () => Promise<void>;
  disconnectAi: () => void;
  toggleMicMute: () => void;
  sendTextToAi: (text: string) => void;
  sendSilentGesture: (gesture: NaturalGesture) => void;
  sendAiHandTouch: (kind: 'cursor_touch' | 'glove_touch') => void;
  clearSearchResult: () => void;
}

function downsampleFloat32(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (inputRate === targetRate) return input;
  const ratio = inputRate / targetRate;
  const newLength = Math.floor(input.length / ratio);
  const output = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[idx + 1] ?? s0;
    output[i] = s0 + (s1 - s0) * frac;
  }
  return output;
}

function float32ToPcm16Base64(floatData: Float32Array): string {
  const buffer = new ArrayBuffer(floatData.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < floatData.length; i++) {
    const clamped = Math.max(-1, Math.min(1, floatData[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function useLiveAssistant({
  videoRef,
  onToolAction,
}: UseLiveAssistantOptions): UseLiveAssistantResult {
  const [aiState, setAiState] = useState<AiConnectionState>('disconnected');
  const [aiError, setAiError] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [searchResult, setSearchResult] = useState<LiveSearchResult | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isAiSpeakingRef = useRef(false);
  const videoIntervalRef = useRef<number | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const micMutedRef = useRef(micMuted);
  micMutedRef.current = micMuted;
  const pendingTextRef = useRef<string[]>([]);
  const lastActivityRef = useRef(Date.now());
  const proactiveIntervalRef = useRef<number | null>(null);

  const onToolActionRef = useRef(onToolAction);
  onToolActionRef.current = onToolAction;

  const stopScheduledPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    }
    isAiSpeakingRef.current = false;
  }, []);

  const disconnectAi = useCallback(() => {
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (proactiveIntervalRef.current !== null) {
      window.clearInterval(proactiveIntervalRef.current);
      proactiveIntervalRef.current = null;
    }
    stopScheduledPlayback();

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    analyserRef.current = null;

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setAiState('disconnected');
  }, [stopScheduledPlayback]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outCtx = outputCtxRef.current;
    const analyser = analyserRef.current;
    if (!outCtx || !analyser) return;

    if (outCtx.state === 'suspended') {
      void outCtx.resume();
    }

    const floatSamples = base64Pcm16ToFloat32(base64Pcm);
    if (floatSamples.length === 0) return;

    const buffer = outCtx.createBuffer(1, floatSamples.length, 24000);
    buffer.getChannelData(0).set(floatSamples);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(analyser);

    const now = outCtx.currentTime;
    if (nextPlayTimeRef.current < now) {
      nextPlayTimeRef.current = now + 0.02;
    }

    const startAt = nextPlayTimeRef.current;
    nextPlayTimeRef.current = startAt + buffer.duration;
    isAiSpeakingRef.current = true;
    lastActivityRef.current = Date.now();
    activeSourcesRef.current.add(src);

    src.onended = () => {
      activeSourcesRef.current.delete(src);
      if (activeSourcesRef.current.size === 0) {
        isAiSpeakingRef.current = false;
        lastActivityRef.current = Date.now();
      }
    };

    src.start(startAt);
  }, []);

  const connectAi = useCallback(async () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    disconnectAi();
    setAiState('connecting');
    setAiError(null);
    lastActivityRef.current = Date.now();

    try {
      // 1. Setup 24kHz Audio Output + AnalyserNode for lateral voice waves
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      if (outputCtx.state === 'suspended') {
        const unlockAudio = () => {
          void outputCtx.resume();
        };
        window.addEventListener('pointerdown', unlockAudio, { once: true });
        window.addEventListener('keydown', unlockAudio, { once: true });
      }
      const analyser = outputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(outputCtx.destination);
      outputCtxRef.current = outputCtx;
      analyserRef.current = analyser;
      nextPlayTimeRef.current = outputCtx.currentTime;

      // 2. Capture user microphone
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      micStreamRef.current = micStream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(micStream);
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);
      let signaledVoice = false;

      // 3. Connect WebSocket bridge to server (/live)
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            data?: string;
            message?: string;
            name?: string;
            args?: Record<string, unknown>;
            query?: string;
            answer?: string;
            sources?: SearchSource[];
            images?: SearchImage[];
            videos?: SearchVideo[];
            autoPlayVideoId?: string | null;
          };

          if (msg.type === 'ready') {
            setAiState('connected');
            setAiError(null);
            lastActivityRef.current = Date.now();
            while (pendingTextRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
              const queued = pendingTextRef.current.shift();
              if (queued) {
                ws.send(JSON.stringify({ type: 'text', text: queued }));
              }
            }
          } else if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopScheduledPlayback();
          } else if (msg.type === 'tool' && msg.name) {
            onToolActionRef.current(msg.name, msg.args ?? {});
          } else if (msg.type === 'search_loading') {
            setSearchResult({
              query: msg.query || '',
              answer: '',
              sources: [],
              images: [],
              videos: [],
              autoPlayVideoId: null,
              loading: true,
            });
          } else if (msg.type === 'search_result') {
            setSearchResult({
              query: msg.query || '',
              answer: msg.answer || '',
              sources: msg.sources ?? [],
              images: msg.images ?? [],
              videos: msg.videos ?? [],
              autoPlayVideoId: msg.autoPlayVideoId ?? null,
              loading: false,
            });
          } else if (msg.type === 'search_error') {
            setSearchResult({
              query: msg.query || '',
              answer: '',
              sources: [],
              images: [],
              videos: [],
              autoPlayVideoId: null,
              loading: false,
              error: msg.message || 'Erro ao pesquisar na web.',
            });
          } else if (msg.type === 'error') {
            setAiError(msg.message || 'Erro de comunicação com a IA.');
            setAiState('error');
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {
        setAiError('Falha na conexão WebSocket com o servidor.');
        setAiState('error');
      };

      ws.onclose = () => {
        setAiState((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      };

      // 4. Stream 16kHz PCM mic audio + detect voice activity
      processor.onaudioprocess = (e) => {
        if (micMutedRef.current) return;
        if (ws.readyState !== WebSocket.OPEN) return;
        const channel = e.inputBuffer.getChannelData(0);

        let peak = 0;
        for (let i = 0; i < channel.length; i += 8) {
          const a = Math.abs(channel[i]);
          if (a > peak) peak = a;
        }
        if (peak > 0.045) {
          lastActivityRef.current = Date.now();
          if (!signaledVoice && peak > 0.06) {
            signaledVoice = true;
            ws.send(JSON.stringify({ type: 'voice_active' }));
          }
        }

        const pcm16k = downsampleFloat32(channel, inputCtx.sampleRate, 16000);
        const b64 = float32ToPcm16Base64(pcm16k);
        ws.send(JSON.stringify({ type: 'audio', data: b64 }));
      };

      // 5. Stream silent 1 FPS webcam frames so AI studies face & behavior clearly
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement('canvas');
        captureCanvasRef.current.width = 480;
        captureCanvasRef.current.height = 270;
      }

      videoIntervalRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const video = videoRef.current;
        const capCanvas = captureCanvasRef.current;
        if (!video || !capCanvas || video.readyState < 2 || !video.videoWidth) {
          return;
        }
        const ctx = capCanvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(video, -capCanvas.width, 0, capCanvas.width, capCanvas.height);
        ctx.restore();
        const dataUrl = capCanvas.toDataURL('image/jpeg', 0.7);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          ws.send(JSON.stringify({ type: 'video', data: base64 }));
        }
      }, 1000);

      // 6. Natural proactive check-in when user is silent for ~24s
      proactiveIntervalRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (isAiSpeakingRef.current) return;
        if (Date.now() - lastActivityRef.current > 24000) {
          lastActivityRef.current = Date.now();
          ws.send(JSON.stringify({ type: 'proactive_ping' }));
        }
      }, 3000);
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Permissão de microfone negada. Libere o microfone para conversar por voz.'
          : 'Não foi possível iniciar o áudio ao vivo.';
      setAiError(msg);
      setAiState('error');
      disconnectAi();
    }
  }, [disconnectAi, scheduleAudioChunk, stopScheduledPlayback, videoRef]);

  const toggleMicMute = useCallback(() => {
    setMicMuted((m) => !m);
  }, []);

  const clearSearchResult = useCallback(() => {
    setSearchResult(null);
  }, []);

  const sendTextToAi = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    lastActivityRef.current = Date.now();
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'text', text: trimmed }));
    } else {
      pendingTextRef.current.push(trimmed);
    }
  }, []);

  const sendSilentGesture = useCallback((gesture: NaturalGesture) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (
      isAiSpeakingRef.current &&
      gesture !== 'wave_hi' &&
      gesture !== 'open_palm_pause'
    ) {
      return;
    }
    lastActivityRef.current = Date.now();
    ws.send(JSON.stringify({ type: 'gesture', gesture }));
  }, []);

  const sendAiHandTouch = useCallback((kind: 'cursor_touch' | 'glove_touch') => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    lastActivityRef.current = Date.now();
    ws.send(JSON.stringify({ type: 'hand_touch', data: kind }));
  }, []);

  useEffect(() => {
    return () => {
      disconnectAi();
    };
  }, [disconnectAi]);

  return {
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
  };
}

export function normalizeHoloShape(raw: unknown): HoloShapeType {
  if (raw === 'cube' || raw === 'gyro' || raw === 'pyramid' || raw === 'sphere') {
    return raw;
  }
  return 'cube';
}
