import { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, RefreshCw, Send } from 'lucide-react';
import type { TaskComment, TimeFormat } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { formatDateTime } from '../utils/dates';
import { Avatar } from './Onboarding';

export function CommentsSection({ taskId, timeFormat }: { taskId: string; timeFormat: TimeFormat }) {
  const [comments, setComments] = useState<TaskComment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setComments(await call(api().getComments(taskId)));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    setComments(null);
    setText('');
    void load();
  }, [load]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      setComments(await call(api().addComment(taskId, text)));
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <MessageSquare size={14} className="text-faint" />
        <h3 className="flex-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
          Comentarios {comments ? <span className="text-faint">({comments.length})</span> : null}
        </h3>
        <button className="icon-btn h-6 w-6" onClick={() => void load()} title="Recargar comentarios" disabled={loading}>
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>
      {loading && !comments && (
        <div className="flex items-center gap-2 py-2 text-muted">
          <Loader2 size={13} className="animate-spin" /> Cargando…
        </div>
      )}
      {comments && comments.length === 0 && <div className="py-1 text-[12px] text-faint">Sin comentarios todavía.</div>}
      <div className="space-y-2.5">
        {comments?.map((c) => (
          <div key={c.id} className="flex gap-2">
            <Avatar name={c.user.username} color={c.user.color} src={c.user.profilePicture} size={22} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="text-[12px] font-medium">{c.user.username}</span>
                <span className="text-[11px] text-faint">{formatDateTime(c.date, timeFormat)}</span>
              </div>
              <div className="whitespace-pre-wrap break-words text-[13px] text-fg/85 select-text">{c.text}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-end gap-2">
        <textarea
          className="input min-h-[36px] resize-y"
          rows={2}
          placeholder="Escribe un comentario… (Ctrl+Enter para enviar)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="btn-primary h-9" onClick={() => void send()} disabled={!text.trim() || sending} title="Publicar comentario">
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        </button>
      </div>
      {error && <div className="mt-1.5 text-[12px] text-danger">{error}</div>}
    </section>
  );
}
