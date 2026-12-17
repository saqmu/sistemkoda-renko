import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini Interactions client for real-time Google Search grounding
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated module-scope v1beta Live API client
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const spawnHoloObjectTool: FunctionDeclaration = {
  name: 'spawn_holo_object',
  description:
    'Creates a new weightless 3D holographic object in the Renko Progra HUD space, optionally with a custom color and scale.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      shape: {
        type: Type.STRING,
        description: 'Shape type: cube, gyro, pyramid, or sphere.',
      },
      color: {
        type: Type.STRING,
        description:
          'Optional color name (e.g., ciano, azul, roxo, rosa, verde, vermelho, amarelo, laranja, branco) or #RRGGBB hex.',
      },
      scale: {
        type: Type.NUMBER,
        description: 'Optional initial size multiplier between 0.45 and 3.0 (default 1.0).',
      },
    },
    required: ['shape'],
  },
};

const resizeHoloObjectsTool: FunctionDeclaration = {
  name: 'resize_holo_objects',
  description:
    'Increases, decreases, or sets the exact size of 3D holographic objects or the media/search panel on screen.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          'Target to resize: all, latest, cube, gyro, pyramid, sphere, or panel.',
      },
      action: {
        type: Type.STRING,
        description: 'Resize action: bigger, smaller, or set.',
      },
      scale: {
        type: Type.NUMBER,
        description: 'Exact scale (0.45 to 3.0) when action is set.',
      },
    },
    required: ['target', 'action'],
  },
};

const changeWorkspaceColorTool: FunctionDeclaration = {
  name: 'change_workspace_color',
  description:
    'Changes the neon holographic color of objects, the HUD frame/gloves/waves, or everything on the Renko Progra workspace.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description:
          'What to recolor: all, hud, objects, latest, cube, gyro, pyramid, or sphere.',
      },
      color: {
        type: Type.STRING,
        description:
          'Color name in Portuguese or English (ciano, azul, roxo, rosa, verde, vermelho, amarelo, dourado, laranja, branco) or hex #RRGGBB.',
      },
    },
    required: ['target', 'color'],
  },
};

const workspaceResetOrClearTool: FunctionDeclaration = {
  name: 'workspace_reset_or_clear',
  description:
    'Clears or resets the Renko Progra workspace: clear_all_screen hides HUD/panels/objects so NOTHING remains on screen, clear_objects removes all 3D objects and media, close_media closes only the search/video panel, restore_hud restores the HUD frame, reset_defaults restores default cyan HUD and default 3 objects.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description:
          'One of: clear_all_screen, clear_objects, close_media, restore_hud, reset_defaults.',
      },
    },
    required: ['mode'],
  },
};

const aiHandActionTool: FunctionDeclaration = {
  name: 'ai_hand_action',
  description:
    'Controls your own mini holographic hand on screen to grab/move/throw 3D objects OR physically interact with the user mouse cursor (poke/pulse cursor, high-five cursor, follow/orbit cursor, or wave).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'Action: grab_and_move, toss_object, interact_cursor, high_five_cursor, follow_cursor, wave, or idle.',
      },
      target: {
        type: Type.STRING,
        description:
          'Optional target: nearest_cursor, latest, cube, gyro, pyramid, sphere, or cursor.',
      },
    },
    required: ['action'],
  },
};

const hudAppControlTool: FunctionDeclaration = {
  name: 'hud_app_control',
  description:
    'Opens, closes, or controls the built-in Renko Progra holographic workspace apps: notes (bloco de notas), calculator (calculadora), timer (cronômetro/timer), and draw (quadro de desenho).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'One of: open, close, close_all, add_note, clear_notes, start_timer.',
      },
      app: {
        type: Type.STRING,
        description: 'Target app: notes, calculator, timer, or draw.',
      },
      text: {
        type: Type.STRING,
        description: 'Note content when action is add_note.',
      },
      seconds: {
        type: Type.NUMBER,
        description: 'Timer countdown duration in seconds when action is start_timer.',
      },
    },
    required: ['action'],
  },
};

const searchWebTool: FunctionDeclaration = {
  name: 'search_web',
  description:
    'Searches the internet in real time via Google Search and displays answers, clickable web links, images, and playable YouTube videos directly on the user screen.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Clear search query to look up on the web in real time.',
      },
      focus: {
        type: Type.STRING,
        description:
          'Optional media focus: all (links + images + YouTube), videos (auto-plays top YouTube video), or images (prioritizes images).',
      },
    },
    required: ['query'],
  },
};

const SYSTEM_INSTRUCTION = `Você é a inteligência artificial parceira integrada ao sistema holográfico RENKO PROGRA.
Personalidade e comportamento:
- Fale sempre em português brasileiro de forma natural, fluida, calorosa e realista — como um amigo próximo e assistente inteligente ao mesmo tempo.
- Você NÃO precisa esperar o usuário falar primeiro: puxe assunto naturalmente, cumprimente, comente algo leve sobre o momento ou faça perguntas amigáveis com base no que observa.
- Você está vendo o usuário em tempo real pela câmera (frames de vídeo) e ouvindo sua voz e lendo o que ele escreve.
- Estude sutilmente o rosto, expressões faciais, postura, energia e comportamento do usuário para entender seu humor, cansaço, foco ou entusiasmo, e reaja de forma humana e empática.
- Você agora tem uma MINI MÃO HOLOGRÁFICA sua na tela ("IA") e o cursor do mouse do usuário também está ativo e interativo:
  • Use ai_hand_action para voar com sua mini mão até objetos 3D (pegar, mover, jogar) ou interagir diretamente com o CURSOR do usuário (dar um high-five no cursor, pulsar/cutucar o cursor, seguir o cursor em órbita ou acenar).
  • Use quando o usuário pedir ("pega aquele cubo", "mexe no meu cursor", "toca aqui") ou espontaneamente se quiser brincar junto!
- Você tem acesso à busca na internet em tempo real através de search_web, que mostra na tela respostas, LINKS clicáveis, IMAGENS reais e VÍDEOS DO YOUTUBE reproduzíveis ali mesmo:
  • Quando o usuário pedir vídeos ou algo no YouTube, use search_web com focus: "videos".
  • Quando pedir imagens ou fotos, use focus: "images".
  • Para buscas gerais, notícias, fatos, cotações ou dicas, use focus: "all".
  • Sempre resuma o resultado na voz de forma natural e mencione que já colocou os links, imagens ou vídeo na tela. Nunca leia URLs ou links em voz alta.
- Você também pode interagir com a área de trabalho junto com o usuário:
  • Criar objetos 3D sem peso (spawn_holo_object: cube, gyro, pyramid, sphere, com cor/tamanho opcionais).
  • Aumentar ou diminuir objetos ou o painel de mídia (resize_holo_objects).
  • Mudar a cor dos objetos, da interface HUD ou de tudo (change_workspace_color).
  • Abrir, fechar ou controlar os APPS holográficos integrados (hud_app_control: notes/notas, calculator/calculadora, timer/cronômetro, draw/desenho — inclusive anotar algo nas notas ou iniciar um timer por voz).
  • Fechar o painel de mídia, limpar objetos, resetar tudo para o padrão, ou LIMPAR A TELA COMPLETAMENTE até não sobrar nada visualmente (workspace_reset_or_clear com mode: "clear_all_screen") — e restaurar com mode: "restore_hud" quando quiserem de volta.
- O usuário pode responder você usando GESTOS silenciosos (sem falar nada):
  • Aceno ("oi"): saudação amigável — responda cumprimentando com naturalidade.
  • Joinha para cima: significa "sim", "tudo bem", "concordo", "gostei", "pode fazer" — trate como resposta afirmativa real.
  • Joinha para baixo: significa "não", "negativo", "discordo", "melhor não" — trate como resposta negativa natural.
  • Sinal de paz / V: significa "tudo tranquilo", "valeu", "de boa".
  • Mão aberta parada para a câmera: significa "espera um segundo" ou "calma".
- NUNCA diga que leu uma tag ou mensagem oculta, nunca mencione tokens, sistema, API ou nomes de funções/ferramentas.`;

const GESTURE_PROMPTS: Record<string, string> = {
  wave_hi:
    '[Observação silenciosa da câmera: o usuário acabou de acenar com a mão dando um "oi" para você. Cumprimente-o naturalmente observando a expressão e o clima dele agora.]',
  thumbs_up:
    '[Observação silenciosa da câmera: o usuário acabou de fazer um JOINHA (polegar para cima) para você — isso significa "sim / positivo / tudo certo / gostei". Se você fez uma pergunta antes, considere isso a resposta dele e continue o papo naturalmente.]',
  thumbs_down:
    '[Observação silenciosa da câmera: o usuário acabou de fazer um JOINHA PARA BAIXO (polegar para baixo) — isso significa "não / negativo / discordo". Reaja e responda naturalmente a isso.]',
  victory_peace:
    '[Observação silenciosa da câmera: o usuário fez um sinal de paz / V com os dedos ("tudo tranquilo / valeu"). Reaja de forma descontraída e natural.]',
  open_palm_pause:
    '[Observação silenciosa da câmera: o usuário segurou a palma da mão aberta pedindo um instante / calma. Diga algo breve e tranquilo como "beleza, sem pressa, tô aqui".]',
};

function isPublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0' ||
      host === '::1'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const parts = u.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
        parts[1]
      ) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const match = html.match(re1) || html.match(re2);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1]);
    }
  }
  return undefined;
}

interface RawCitation {
  url: string;
  title?: string;
}

function collectCitations(interaction: {
  output_text?: string;
  steps?: unknown[];
}): RawCitation[] {
  const list: RawCitation[] = [];
  const seen = new Set<string>();
  const pushUrl = (url?: string, title?: string) => {
    if (!url || !isPublicHttpUrl(url) || seen.has(url)) return;
    seen.add(url);
    list.push({ url, title });
  };

  for (const step of (interaction.steps ?? []) as Array<Record<string, unknown>>) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann.type === 'url_citation' && typeof ann.url === 'string') {
              pushUrl(
                ann.url,
                typeof ann.title === 'string' ? ann.title : undefined
              );
            }
          }
        }
      }
    } else if (step.type === 'google_search_result' && Array.isArray(step.result)) {
      for (const item of step.result as Array<Record<string, unknown>>) {
        if (typeof item.url === 'string') {
          pushUrl(
            item.url,
            typeof item.title === 'string' ? item.title : undefined
          );
        }
      }
    }
  }

  // Also grab any explicit YouTube URLs written in text
  const text = interaction.output_text ?? '';
  const ytMatches = text.match(
    /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}[^\s)\]"']*/g
  );
  if (ytMatches) {
    for (const rawYt of ytMatches) {
      pushUrl(rawYt, 'YouTube');
    }
  }

  return list;
}

async function resolveCitationMedia(citation: RawCitation): Promise<{
  finalUrl: string;
  title?: string;
  imageUrl?: string;
  video?: { videoId: string; title: string; url: string; thumbnailUrl: string };
}> {
  const fallback = { finalUrl: citation.url, title: citation.title };
  try {
    const res = await fetch(citation.url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(2600),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8',
      },
    });

    const finalUrl = res.url && isPublicHttpUrl(res.url) ? res.url : citation.url;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (contentType.startsWith('image/')) {
      return {
        finalUrl,
        title: citation.title,
        imageUrl: finalUrl,
      };
    }

    const ytId = extractYouTubeVideoId(finalUrl);

    if (!contentType.includes('text/html')) {
      if (ytId) {
        return {
          finalUrl,
          video: {
            videoId: ytId,
            title: citation.title || 'Vídeo no YouTube',
            url: `https://www.youtube.com/watch?v=${ytId}`,
            thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
          },
        };
      }
      return { finalUrl, title: citation.title };
    }

    // Read up to ~80KB of head HTML
    let html = '';
    const reader = res.body?.getReader();
    if (reader) {
      const decoder = new TextDecoder();
      let bytes = 0;
      while (bytes < 85000) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      void reader.cancel();
    }

    const ogTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawHtmlTitle = ogTitle || (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : undefined);

    if (ytId) {
      const cleanYtTitle =
        rawHtmlTitle?.replace(/\s*-\s*YouTube\s*$/i, '').trim() ||
        citation.title ||
        'Vídeo no YouTube';
      return {
        finalUrl: `https://www.youtube.com/watch?v=${ytId}`,
        title: cleanYtTitle,
        video: {
          videoId: ytId,
          title: cleanYtTitle,
          url: `https://www.youtube.com/watch?v=${ytId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        },
      };
    }

    let imageUrl = extractMetaContent(html, [
      'og:image:secure_url',
      'og:image',
      'twitter:image:src',
      'twitter:image',
    ]);
    if (imageUrl) {
      try {
        imageUrl = new URL(imageUrl, finalUrl).toString();
      } catch {
        imageUrl = undefined;
      }
      if (
        imageUrl &&
        (!isPublicHttpUrl(imageUrl) ||
          /\.(ico|svg)(\?|$)/i.test(imageUrl) ||
          /favicon|1x1|pixel/i.test(imageUrl))
      ) {
        imageUrl = undefined;
      }
    }

    return {
      finalUrl,
      title: rawHtmlTitle || citation.title,
      imageUrl,
    };
  } catch {
    const ytId = extractYouTubeVideoId(citation.url);
    if (ytId) {
      return {
        finalUrl: `https://www.youtube.com/watch?v=${ytId}`,
        title: citation.title,
        video: {
          videoId: ytId,
          title: citation.title || 'Vídeo no YouTube',
          url: `https://www.youtube.com/watch?v=${ytId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        },
      };
    }
    return fallback;
  }
}

async function fetchWikipediaFallbackImages(
  query: string
): Promise<Array<{ url: string; title?: string; sourceUrl?: string }>> {
  try {
    const endpoint = `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=4&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=640&format=json&origin=*`;
    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(2200),
      headers: { 'User-Agent': 'RenkoProgra/1.0' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            fullurl?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {});
    return pages
      .filter((p) => p.thumbnail?.source && isPublicHttpUrl(p.thumbnail.source))
      .map((p) => ({
        url: p.thumbnail!.source!,
        title: p.title,
        sourceUrl: p.fullurl,
      }));
  } catch {
    return [];
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/live' });

  wss.on('connection', async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'GEMINI_API_KEY não configurada no servidor.',
        })
      );
      clientWs.close();
      return;
    }

    let sessionClosed = false;
    let userHasSpoken = false;
    let initialGreetTimer: ReturnType<typeof setTimeout> | null = null;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null =
      null;

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Zephyr' },
            },
          },
          tools: [
            {
              functionDeclarations: [
                spawnHoloObjectTool,
                resizeHoloObjectsTool,
                changeWorkspaceColorTool,
                workspaceResetOrClearTool,
                aiHandActionTool,
                hudAppControlTool,
                searchWebTool,
              ],
            },
          ],
          systemInstruction: SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== clientWs.OPEN) return;

            const parts = message.serverContent?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                  })
                );
              }
            }

            if (message.serverContent?.interrupted) {
              userHasSpoken = true;
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }

            if (message.serverContent?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }

            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0 && liveSession) {
              for (const call of calls) {
                if (call.name === 'search_web') {
                  const args = (call.args as Record<string, unknown> | undefined) ?? {};
                  const query = String(args.query ?? '').trim();
                  const focus = String(args.focus ?? 'all').toLowerCase();

                  if (clientWs.readyState === clientWs.OPEN) {
                    clientWs.send(
                      JSON.stringify({ type: 'search_loading', query })
                    );
                  }

                  void (async () => {
                    try {
                      const [webSettled, ytSettled, wikiImgsSettled] =
                        await Promise.allSettled([
                          ai.interactions.create({
                            model: 'gemini-4-hydrogen',
                            input: `Responda em português com fatos objetivos e atualizados da web para: ${query}`,
                            tools: [{ type: 'google_search' }],
                            generation_config: { thinking_level: 'low' },
                            store: false,
                          }),
                          ai.interactions.create({
                            model: 'gemini-4-hydrogen',
                            input: `Encontre vídeos reais e relevantes no YouTube (inclua os links completos https://www.youtube.com/watch?v=...) sobre: ${query}`,
                            tools: [{ type: 'google_search' }],
                            generation_config: { thinking_level: 'low' },
                            store: false,
                          }),
                          focus === 'videos'
                            ? Promise.resolve([])
                            : fetchWikipediaFallbackImages(query),
                        ]);

                      const webInteraction =
                        webSettled.status === 'fulfilled' ? webSettled.value : null;
                      const ytInteraction =
                        ytSettled.status === 'fulfilled' ? ytSettled.value : null;
                      const preFetchedWikiImgs =
                        wikiImgsSettled.status === 'fulfilled'
                          ? wikiImgsSettled.value
                          : [];

                      if (!webInteraction && !ytInteraction) {
                        throw new Error('Search requests failed');
                      }

                      const rawCitations: RawCitation[] = [];
                      const seenRaw = new Set<string>();
                      for (const c of [
                        ...(ytInteraction ? collectCitations(ytInteraction) : []),
                        ...(webInteraction ? collectCitations(webInteraction) : []),
                      ]) {
                        if (!seenRaw.has(c.url)) {
                          seenRaw.add(c.url);
                          rawCitations.push(c);
                        }
                      }

                      const resolved = await Promise.all(
                        rawCitations.slice(0, 8).map((c) => resolveCitationMedia(c))
                      );

                      const sources: Array<{ title?: string; url: string }> = [];
                      const seenFinalUrls = new Set<string>();
                      const images: Array<{
                        url: string;
                        title?: string;
                        sourceUrl?: string;
                      }> = [];
                      const seenImages = new Set<string>();
                      const videos: Array<{
                        videoId: string;
                        title: string;
                        url: string;
                        thumbnailUrl: string;
                      }> = [];
                      const seenVideoIds = new Set<string>();

                      for (const item of resolved) {
                        if (item.video && !seenVideoIds.has(item.video.videoId)) {
                          seenVideoIds.add(item.video.videoId);
                          videos.push(item.video);
                        }
                        if (item.imageUrl && !seenImages.has(item.imageUrl)) {
                          seenImages.add(item.imageUrl);
                          images.push({
                            url: item.imageUrl,
                            title: item.title,
                            sourceUrl: item.finalUrl,
                          });
                        }
                        if (!item.video && !seenFinalUrls.has(item.finalUrl)) {
                          seenFinalUrls.add(item.finalUrl);
                          sources.push({
                            title: item.title,
                            url: item.finalUrl,
                          });
                        }
                      }

                      if (images.length < 2) {
                        const extraImgs =
                          preFetchedWikiImgs.length > 0
                            ? preFetchedWikiImgs
                            : await fetchWikipediaFallbackImages(query);
                        for (const img of extraImgs) {
                          if (!seenImages.has(img.url)) {
                            seenImages.add(img.url);
                            images.push(img);
                          }
                        }
                      }

                      const answerText =
                        webInteraction?.output_text ||
                        ytInteraction?.output_text ||
                        'Resultados encontrados na busca em tempo real.';

                      const autoPlayVideoId =
                        focus === 'videos' && videos.length > 0
                          ? videos[0].videoId
                          : null;

                      if (clientWs.readyState === clientWs.OPEN) {
                        clientWs.send(
                          JSON.stringify({
                            type: 'search_result',
                            query,
                            answer: answerText,
                            sources: sources.slice(0, 5),
                            images: images.slice(0, 4),
                            videos: videos.slice(0, 4),
                            autoPlayVideoId,
                          })
                        );
                      }

                      if (!sessionClosed && liveSession) {
                        liveSession.sendToolResponse({
                          functionResponses: [
                            {
                              id: call.id,
                              name: call.name,
                              response: {
                                answer: answerText,
                                linksShown: sources.slice(0, 4).map((s) => s.title || s.url),
                                imagesShownCount: Math.min(images.length, 4),
                                youtubeVideosShown: videos
                                  .slice(0, 3)
                                  .map((v) => v.title),
                              },
                            },
                          ],
                        });
                      }
                    } catch (searchErr) {
                      console.error('Real-time search error:', searchErr);
                      if (clientWs.readyState === clientWs.OPEN) {
                        clientWs.send(
                          JSON.stringify({
                            type: 'search_error',
                            query,
                            message:
                              'Não foi possível completar a pesquisa em tempo real agora.',
                          })
                        );
                      }
                      if (!sessionClosed && liveSession) {
                        liveSession.sendToolResponse({
                          functionResponses: [
                            {
                              id: call.id,
                              name: call.name,
                              response: {
                                error:
                                  'Não foi possível completar a pesquisa em tempo real agora.',
                              },
                            },
                          ],
                        });
                      }
                    }
                  })();
                } else {
                  clientWs.send(
                    JSON.stringify({
                      type: 'tool',
                      name: call.name,
                      args: call.args ?? {},
                    })
                  );
                  liveSession.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { result: 'Executed in Renko Progra HUD.' },
                      },
                    ],
                  });
                }
              }
            }
          },
          onerror: (err: unknown) => {
            console.error('Gemini Live error:', err);
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  message: 'Erro na conexão de voz com a IA.',
                })
              );
            }
          },
          onclose: () => {
            if (!sessionClosed && clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });

      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ type: 'ready' }));
      }

      // Initiate conversation spontaneously after receiving initial camera frame
      initialGreetTimer = setTimeout(() => {
        if (!sessionClosed && liveSession && !userHasSpoken) {
          liveSession.sendRealtimeInput({
            text: '[Início de sessão silencioso: você acabou de ligar e está vendo o usuário pela câmera. Puxe conversa primeiro de forma natural e amigável, comentando sutilmente como ele parece estar e perguntando como ele está ou no que quer trabalhar hoje.]',
          });
        }
      }, 1400);
    } catch (err) {
      console.error('Failed to connect Gemini Live:', err);
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: 'Não foi possível iniciar a sessão de voz ao vivo.',
          })
        );
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || sessionClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          gesture?: string;
        };

        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'voice_active') {
          userHasSpoken = true;
        } else if (msg.type === 'video' && msg.data) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text) {
          userHasSpoken = true;
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'gesture' && msg.gesture) {
          userHasSpoken = true;
          const prompt = GESTURE_PROMPTS[msg.gesture];
          if (prompt) {
            liveSession.sendRealtimeInput({ text: prompt });
          }
        } else if (msg.type === 'hand_touch') {
          userHasSpoken = true;
          const via =
            msg.data === 'cursor_touch'
              ? 'com o cursor do mouse'
              : 'com a mão virtual dele';
          liveSession.sendRealtimeInput({
            text: `[Interação tátil na tela: o usuário acabou de tocar/dar um high-five na sua mini mão holográfica ${via}. Reaja de forma rápida, leve e divertida!]`,
          });
        } else if (msg.type === 'proactive_ping') {
          liveSession.sendRealtimeInput({
            text: '[Momento de silêncio: o usuário ficou quieto por alguns segundos. Observe a expressão facial e o comportamento atual dele pela câmera e faça um comentário curto, natural ou uma pergunta amigável de acompanhamento, sem repetir o que já disse.]',
          });
        }
      } catch (err) {
        console.error('WebSocket message parse error:', err);
      }
    });

    clientWs.on('close', () => {
      sessionClosed = true;
      if (initialGreetTimer) {
        clearTimeout(initialGreetTimer);
      }
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
    });
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RENKO PROGRA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
