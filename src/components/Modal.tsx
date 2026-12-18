import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function Modal({ open, onClose, title, children, footer, width = 560 }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      data-modal-open
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/55 px-4 pb-6 pt-[8vh] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card flex max-h-[84vh] w-full flex-col shadow-2xl shadow-black/70 animate-pop-in" style={{ maxWidth: width }}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="flex-1 text-[14px] font-semibold">{title}</div>
          <button className="icon-btn" onClick={onClose} title="Cerrar (Esc)">
            <X size={15} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer && <div className="border-t border-line px-4 py-2.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
