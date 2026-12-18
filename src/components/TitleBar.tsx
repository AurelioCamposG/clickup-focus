import type { ReactNode } from 'react';
import { Minus, Pin, PinOff, PictureInPicture2, Maximize2, X } from 'lucide-react';
import type { WindowState } from '../types';
import { api, call } from '../lib/api';

interface Props {
  windowState: WindowState;
  children?: ReactNode;
  title?: ReactNode;
  compact?: boolean;
}

/** Barra de título personalizada (ventana sin marco): arrastre, pin, modo compacto, minimizar y ocultar. */
export function TitleBar({ windowState, children, title, compact = false }: Props) {
  return (
    <div className="drag flex h-10 shrink-0 items-center gap-2 border-b border-line bg-surface/80 pl-3 pr-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <div className="h-3.5 w-3.5 shrink-0 rounded-[4px] bg-gradient-to-b from-[#7c5cff] to-[#583ce0] ring-1 ring-white/10" />
        <span className="truncate text-[12px] font-semibold tracking-tight text-fg/90">{title ?? 'ClickUp Focus'}</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center">{children}</div>
      <div className="no-drag flex items-center gap-0.5">
        <button
          className={`icon-btn ${windowState.alwaysOnTop ? 'text-accent hover:text-accent' : ''}`}
          title={windowState.alwaysOnTop ? 'Quitar "Siempre encima"' : 'Siempre encima'}
          onClick={() => void call(api().setAlwaysOnTop(!windowState.alwaysOnTop))}
        >
          {windowState.alwaysOnTop ? <Pin size={15} /> : <PinOff size={15} />}
        </button>
        <button
          className="icon-btn"
          title={compact ? 'Vista completa' : 'Modo compacto'}
          onClick={() => void call(api().toggleCompact())}
        >
          {compact ? <Maximize2 size={15} /> : <PictureInPicture2 size={15} />}
        </button>
        <button className="icon-btn" title="Minimizar" onClick={() => void call(api().minimizeWindow())}>
          <Minus size={15} />
        </button>
        <button
          className="icon-btn hover:bg-danger/80 hover:text-white"
          title="Ocultar en la bandeja"
          onClick={() => void call(api().hideWindow())}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
