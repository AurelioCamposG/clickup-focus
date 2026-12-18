import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastInput {
  message: string;
  tone?: 'info' | 'success' | 'error';
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: number;
  createdAt: number;
}

const ToastContext = createContext<(t: ToastInput) => void>(() => undefined);

export function useToast(): (t: ToastInput) => void {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback((t: ToastInput) => {
    const id = ++seq.current;
    setItems((list) => [...list.slice(-3), { ...t, id, createdAt: Date.now() }]);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-14 z-[100] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <ToastView key={t.id} item={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const duration = item.durationMs ?? (item.action ? 5000 : 3200);
  const [remaining, setRemaining] = useState(duration);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => {
      const left = duration - (Date.now() - started);
      setRemaining(left);
      if (left <= 0) closeRef.current();
    }, 100);
    return () => window.clearInterval(id);
  }, [duration]);

  const Icon = item.tone === 'error' ? AlertCircle : item.tone === 'success' ? CheckCircle2 : Info;
  const color = item.tone === 'error' ? 'text-danger' : item.tone === 'success' ? 'text-ok' : 'text-accent';

  return (
    <div className="pointer-events-auto relative flex max-w-[520px] items-center gap-2.5 overflow-hidden rounded-lg border border-line-strong bg-surface-3 py-2 pl-3 pr-1.5 shadow-2xl shadow-black/60 animate-pop-in">
      <Icon size={15} className={`shrink-0 ${color}`} />
      <span className="min-w-0 flex-1 text-[13px]">{item.message}</span>
      {item.action && (
        <button
          className="btn px-2 py-1 text-accent hover:bg-accent-soft"
          onClick={() => {
            item.action?.onClick();
            onClose();
          }}
        >
          {item.action.label}
          <span className="tabular-nums text-faint">{Math.max(0, Math.ceil(remaining / 1000))}s</span>
        </button>
      )}
      <button className="icon-btn h-6 w-6" onClick={onClose} title="Cerrar">
        <X size={13} />
      </button>
      {item.action && (
        <div
          className="absolute bottom-0 left-0 h-0.5 bg-accent/70 transition-[width] duration-100 ease-linear"
          style={{ width: `${Math.max(0, (remaining / duration) * 100)}%` }}
        />
      )}
    </div>
  );
}
