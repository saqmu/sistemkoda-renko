import React from 'react';

interface NotesAppProps {
  notes: string;
  hoveredControlId: string | null;
  onChange: (next: string) => void;
}

export const NotesApp: React.FC<NotesAppProps> = ({
  notes,
  hoveredControlId,
  onChange,
}) => {
  const clearHovered = hoveredControlId === 'app-notes-clear';
  const inputHovered = hoveredControlId === 'app-notes-textarea';

  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        data-glove-target="app-notes-textarea"
        placeholder="Escreva notas rápidas aqui ou peça para a IA anotar por voz..."
        rows={7}
        className={`cyber-scroll w-full resize-none bg-black/70 border p-2 font-hud text-xs leading-relaxed text-cyan-50 placeholder-[rgba(var(--hud-accent-rgb),0.45)] focus:outline-none ${
          inputHovered
            ? 'border-white'
            : 'border-[rgba(var(--hud-accent-rgb),0.4)] focus:border-[var(--hud-accent)]'
        }`}
      />
      <div className="flex items-center justify-between gap-2 font-terminal text-[10px] text-[rgba(var(--hud-accent-rgb),0.78)] tabular-nums">
        <span>{notes.length} CARACTERES · SALVO LOCAL</span>
        <button
          type="button"
          data-glove-target="app-notes-clear"
          onClick={() => onChange('')}
          className={`px-2 py-0.5 border transition-colors whitespace-nowrap shrink-0 ${
            clearHovered
              ? 'bg-[var(--hud-accent)] text-black border-white'
              : 'bg-black/70 text-[var(--hud-accent)] border-[rgba(var(--hud-accent-rgb),0.45)] hover:bg-[rgba(var(--hud-accent-rgb),0.2)]'
          }`}
        >
          LIMPAR
        </button>
      </div>
    </div>
  );
};
