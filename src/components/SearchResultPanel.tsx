import React, { useEffect, useState } from 'react';
import {
  FloatingPanelPosition,
  LiveSearchResult,
  SearchImage,
} from '../types/hud';

interface SearchResultPanelProps {
  position: FloatingPanelPosition;
  result: LiveSearchResult;
  hoveredControlId: string | null;
  isDragging: boolean;
  panelSize: 'compact' | 'expanded';
  onToggleSize: () => void;
  onClose: () => void;
  onMouseDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const SearchResultPanel: React.FC<SearchResultPanelProps> = ({
  position,
  result,
  hoveredControlId,
  isDragging,
  panelSize,
  onToggleSize,
  onClose,
  onMouseDragStart,
}) => {
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [zoomedImage, setZoomedImage] = useState<SearchImage | null>(null);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());

  useEffect(() => {
    setZoomedImage(null);
    setBrokenImages(new Set());
    setActiveVideoId(result.autoPlayVideoId ?? null);
  }, [result]);

  const dragHovered = hoveredControlId === 'drag-search_result';
  const sizeHovered = hoveredControlId === 'resize-search-result';
  const closeHovered = hoveredControlId === 'close-search-result';

  const visibleImages = result.images.filter((img) => !brokenImages.has(img.url));
  const isExpanded = panelSize === 'expanded' || Boolean(activeVideoId) || Boolean(zoomedImage);

  return (
    <aside
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
      }}
      className={`fixed top-0 left-0 z-30 flex flex-col border border-[rgba(var(--hud-accent-rgb),0.75)] bg-black/85 p-3.5 transition-[width,box-shadow] duration-150 ${
        isExpanded
          ? 'w-[min(92vw,440px)] max-h-[76vh]'
          : 'w-[min(88vw,340px)] max-h-[64vh]'
      } ${
        isDragging
          ? 'ring-1 ring-[var(--hud-accent)] shadow-[0_0_24px_rgba(var(--hud-accent-rgb),0.45)]'
          : ''
      }`}
    >
      {/* Header / Grab Handle + Size + Close */}
      <div className="flex items-center justify-between gap-1.5 border-b border-[rgba(var(--hud-accent-rgb),0.4)] pb-2 mb-2.5">
        <div
          data-glove-drag="search_result"
          data-glove-target="drag-search_result"
          onPointerDown={onMouseDragStart}
          className={`flex-1 min-w-0 font-terminal text-xs text-[var(--hud-accent)] truncate pr-2 select-none cursor-grab active:cursor-grabbing ${
            dragHovered || isDragging ? 'bg-[rgba(var(--hud-accent-rgb),0.16)]' : ''
          }`}
        >
          <span className="font-semibold tracking-[0.1em]">PESQUISA & MÍDIA</span>
          <span className="ml-2 text-[10px] opacity-75">
            {isDragging ? '[MOVING]' : '[GRAB]'}
          </span>
        </div>

        <button
          type="button"
          data-glove-target="resize-search-result"
          onClick={onToggleSize}
          className={`px-2 py-0.5 font-terminal text-[11px] border transition-colors shrink-0 ${
            sizeHovered
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.5)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          {panelSize === 'expanded' ? 'MENOR' : 'MAIOR'}
        </button>

        <button
          type="button"
          data-glove-target="close-search-result"
          onClick={onClose}
          className={`px-2 py-0.5 font-terminal text-[11px] border transition-colors shrink-0 ${
            closeHovered
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.5)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          FECHAR
        </button>
      </div>

      {/* Query */}
      {result.query && (
        <div className="font-terminal text-[11px] text-cyan-200 mb-2 leading-snug">
          {result.query}
        </div>
      )}

      {/* Body */}
      <div className="cyber-scroll overflow-y-auto pr-1.5 space-y-3 text-xs leading-relaxed text-cyan-50 font-hud">
        {result.loading ? (
          <div className="font-terminal text-xs text-[var(--hud-accent)] py-2">
            BUSCANDO LINKS, IMAGENS E VÍDEOS NO YOUTUBE...
          </div>
        ) : result.error ? (
          <div className="font-terminal text-xs text-rose-300 py-1">
            {result.error}
          </div>
        ) : (
          <>
            {/* Active Embedded YouTube Player */}
            {activeVideoId && (
              <div className="border border-[rgba(var(--hud-accent-rgb),0.65)] bg-black">
                <div className="flex items-center justify-between px-2 py-1 border-b border-[rgba(var(--hud-accent-rgb),0.35)]">
                  <span className="font-terminal text-[10px] text-[var(--hud-accent)] tracking-wider">
                    YOUTUBE PLAYER
                  </span>
                  <button
                    type="button"
                    data-glove-target="yt-close-player"
                    onClick={() => setActiveVideoId(null)}
                    className={`px-1.5 py-0.5 font-terminal text-[10px] border ${
                      hoveredControlId === 'yt-close-player'
                        ? 'bg-[var(--hud-accent)] text-black border-white'
                        : 'text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.45)]'
                    }`}
                  >
                    PARAR
                  </button>
                </div>
                <div className="relative w-full aspect-video bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${activeVideoId}?autoplay=1&rel=0`}
                    title="YouTube video player"
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            )}

            {/* Zoomed Image Preview */}
            {zoomedImage && (
              <div className="border border-[rgba(var(--hud-accent-rgb),0.65)] bg-black/90 p-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-terminal text-[10px] text-[var(--hud-accent)] truncate">
                    {zoomedImage.title || 'IMAGEM'}
                  </span>
                  <button
                    type="button"
                    data-glove-target="img-close-zoom"
                    onClick={() => setZoomedImage(null)}
                    className={`px-1.5 py-0.5 font-terminal text-[10px] border shrink-0 ${
                      hoveredControlId === 'img-close-zoom'
                        ? 'bg-[var(--hud-accent)] text-black border-white'
                        : 'text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.45)]'
                    }`}
                  >
                    VOLTAR
                  </button>
                </div>
                <img
                  src={zoomedImage.url}
                  alt={zoomedImage.title || result.query}
                  className="w-full max-h-56 object-contain bg-black"
                />
                {zoomedImage.sourceUrl && (
                  <a
                    href={zoomedImage.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-glove-target="img-zoom-source"
                    className={`block text-center font-terminal text-[10px] py-1 border ${
                      hoveredControlId === 'img-zoom-source'
                        ? 'bg-[var(--hud-accent)] text-black border-white'
                        : 'text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.35)]'
                    }`}
                  >
                    ABRIR PÁGINA ORIGINAL
                  </a>
                )}
              </div>
            )}

            {/* Answer text */}
            <p className="whitespace-pre-wrap">{result.answer}</p>

            {/* YouTube Videos List */}
            {result.videos.length > 0 && (
              <div className="pt-2 border-t border-[rgba(var(--hud-accent-rgb),0.3)] space-y-1.5">
                <div className="font-terminal text-[10px] text-[var(--hud-accent)] tracking-wider">
                  VÍDEOS DO YOUTUBE
                </div>
                <div className="space-y-1.5">
                  {result.videos.map((vid) => {
                    const playId = `yt-play-${vid.videoId}`;
                    const openId = `yt-open-${vid.videoId}`;
                    const isPlaying = activeVideoId === vid.videoId;

                    return (
                      <div
                        key={vid.videoId}
                        className={`flex gap-2 p-1.5 border ${
                          isPlaying
                            ? 'border-[var(--hud-accent)] bg-[rgba(var(--hud-accent-rgb),0.12)]'
                            : 'border-[rgba(var(--hud-accent-rgb),0.3)] bg-black/55'
                        }`}
                      >
                        <img
                          src={vid.thumbnailUrl}
                          alt={vid.title}
                          className="w-20 h-12 object-cover shrink-0 border border-[rgba(var(--hud-accent-rgb),0.3)]"
                        />
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div className="font-terminal text-[10px] text-cyan-100 line-clamp-2 leading-tight">
                            {vid.title}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <button
                              type="button"
                              data-glove-target={playId}
                              onClick={() =>
                                setActiveVideoId(isPlaying ? null : vid.videoId)
                              }
                              className={`px-2 py-0.5 font-terminal text-[10px] border transition-colors ${
                                hoveredControlId === playId
                                  ? 'bg-[var(--hud-accent)] text-black border-white'
                                  : isPlaying
                                    ? 'bg-[rgba(var(--hud-accent-rgb),0.25)] text-[var(--hud-accent)] border-[var(--hud-accent)]'
                                    : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.45)]'
                              }`}
                            >
                              {isPlaying ? 'PAUSAR' : 'ASSISTIR'}
                            </button>
                            <a
                              href={vid.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-glove-target={openId}
                              className={`px-2 py-0.5 font-terminal text-[10px] border transition-colors ${
                                hoveredControlId === openId
                                  ? 'bg-[var(--hud-accent)] text-black border-white'
                                  : 'bg-black/70 text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.35)]'
                              }`}
                            >
                              YOUTUBE
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Images Gallery */}
            {visibleImages.length > 0 && (
              <div className="pt-2 border-t border-[rgba(var(--hud-accent-rgb),0.3)] space-y-1.5">
                <div className="font-terminal text-[10px] text-[var(--hud-accent)] tracking-wider">
                  IMAGENS
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {visibleImages.map((img, idx) => {
                    const imgId = `img-view-${idx}`;
                    return (
                      <button
                        key={img.url}
                        type="button"
                        data-glove-target={imgId}
                        onClick={() => setZoomedImage(img)}
                        className={`group relative overflow-hidden border bg-black/60 text-left ${
                          hoveredControlId === imgId
                            ? 'border-white ring-1 ring-white'
                            : 'border-[rgba(var(--hud-accent-rgb),0.35)]'
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.title || result.query}
                          onError={() =>
                            setBrokenImages((prev) => new Set(prev).add(img.url))
                          }
                          className="w-full h-20 object-cover"
                        />
                        {img.title && (
                          <div className="px-1.5 py-0.5 font-terminal text-[9px] text-cyan-100 truncate bg-black/75">
                            {img.title}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Web Links / Sources */}
            {result.sources.length > 0 && (
              <div className="pt-2 border-t border-[rgba(var(--hud-accent-rgb),0.3)] space-y-1">
                <div className="font-terminal text-[10px] text-[var(--hud-accent)] tracking-wider">
                  LINKS E FONTES
                </div>
                <div className="flex flex-col gap-1">
                  {result.sources.map((src) => {
                    const linkId = `src-${src.url}`;
                    const linkHovered = hoveredControlId === linkId;
                    let host = src.url;
                    try {
                      host = new URL(src.url).hostname.replace(/^www\./, '');
                    } catch {
                      // keep raw url
                    }
                    return (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-glove-target={linkId}
                        className={`block truncate font-terminal text-[11px] px-2 py-1 border transition-colors ${
                          linkHovered
                            ? 'bg-[var(--hud-accent)] text-black border-white'
                            : 'bg-black/50 text-cyan-200 border-[rgba(var(--hud-accent-rgb),0.3)] hover:border-[var(--hud-accent)]'
                        }`}
                      >
                        {src.title ? `${src.title} · ${host}` : host}
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
