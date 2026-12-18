import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ListChecks, Loader2, Plus } from 'lucide-react';
import type { PriorityLevel } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { useListStatuses } from '../lib/statuses';
import { useUi } from '../lib/ui';
import { buildDue, formatDuration, parseDuration } from '../utils/dates';
import { DueEditor, type DueDraft } from './DueEditor';
import { ListPicker } from './ListPicker';
import { Modal } from './Modal';
import { PriorityPicker } from './PriorityPicker';
import { useToast } from './Toast';

interface Props {
  open: boolean;
  onClose: () => void;
}

const EMPTY_DUE: DueDraft = { date: '', withTime: false, time: '09:00' };

export function QuickCreateModal({ open, onClose }: Props) {
  const ui = useUi();
  const toast = useToast();
  const { settings, hierarchy } = ui.state;
  const initialList = settings.rememberLastList && settings.lastUsedListId ? settings.lastUsedListId : settings.defaultListId;

  const [name, setName] = useState('');
  const [listId, setListId] = useState<string | null>(initialList);
  const [rememberList, setRememberList] = useState(settings.rememberLastList);
  const [status, setStatus] = useState<string>('');
  const [priority, setPriority] = useState<PriorityLevel | null>(null);
  const [due, setDue] = useState<DueDraft>(EMPTY_DUE);
  const [estimate, setEstimate] = useState('');
  const [description, setDescription] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [showChecklist, setShowChecklist] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [assignToMe, setAssignToMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const { statuses, loading: statusesLoading } = useListStatuses(listId, open);

  // Reinicia el formulario cada vez que se abre.
  useEffect(() => {
    if (!open) return;
    setName('');
    setListId(initialList);
    setRememberList(settings.rememberLastList);
    setStatus('');
    setPriority(null);
    setDue(EMPTY_DUE);
    setEstimate('');
    setDescription('');
    setChecklistText('');
    setShowChecklist(false);
    setShowOptions(false);
    setAssignToMe(true);
    setError(null);
    if (!hierarchy) void call(api().getHierarchy(false)).catch(() => undefined);
    window.setTimeout(() => titleRef.current?.focus(), 30);
  }, [open]);

  // Preselecciona el primer estatus de tipo "open" de la lista elegida.
  useEffect(() => {
    if (!statuses || statuses.length === 0) return;
    if (statuses.some((s) => s.status === status)) return;
    const first = statuses.find((s) => s.type === 'open') ?? statuses[0]!;
    setStatus(first.status);
  }, [statuses, status]);

  const estimateMs = useMemo(() => (estimate.trim() ? parseDuration(estimate) : null), [estimate]);
  const estimateInvalid = estimate.trim() !== '' && estimateMs === null;

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (!name.trim()) {
      setError('Escribe un título.');
      titleRef.current?.focus();
      return;
    }
    if (!listId) {
      setError('Elige una lista destino.');
      return;
    }
    if (estimateInvalid) {
      setError('Estimación no válida. Usa formatos como 30m, 1h o 2h 30m.');
      return;
    }
    if (due.withTime && !due.time) {
      setError('Indica la hora o desactiva "Hora específica".');
      return;
    }
    const d = buildDue(due.date || null, due.withTime ? due.time : null);
    setBusy(true);
    try {
      const task = await call(
        api().createTask({
          listId,
          name: name.trim(),
          description: description.trim() || undefined,
          status: status || undefined,
          priority,
          dueDate: d.dueDate,
          dueDateTime: d.dueDateTime,
          timeEstimate: estimateMs,
          assignToMe,
          checklistItems: showChecklist ? checklistText.split('\n') : [],
          rememberList,
        }),
      );
      toast({
        message: assignToMe ? `Tarea creada: ${task.name}` : 'Tarea creada sin asignarte (no aparecerá en tus vistas).',
        tone: 'success',
        action: { label: 'Abrir', onClick: () => ui.openTask(task.id) },
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva tarea"
      width={600}
      footer={
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-faint">
            <kbd className="rounded border border-line px-1">Ctrl</kbd> + <kbd className="rounded border border-line px-1">Enter</kbd> para guardar
          </span>
          <div className="flex-1" />
          <button className="btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Crear tarea
          </button>
        </div>
      }
    >
      <div className="space-y-4" onKeyDown={onKeyDown}>
        <input
          ref={titleRef}
          className="w-full bg-transparent text-[17px] font-medium outline-none placeholder:text-faint"
          placeholder="¿Qué necesitas hacer?"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.ctrlKey) e.preventDefault();
          }}
        />

        <div className="grid grid-cols-[1fr_190px] gap-3">
          <div>
            <span className="label">Lista destino</span>
            <ListPicker hierarchy={hierarchy} value={listId} onChange={(l) => setListId(l.id)} />
            <label className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
              <input type="checkbox" checked={rememberList} onChange={(e) => setRememberList(e.target.checked)} className="accent-[#7c5cff]" />
              Recordar la última lista usada
            </label>
          </div>
          <div>
            <span className="label">Estatus inicial</span>
            <div className="relative">
              <select
                className="input h-[34px] appearance-none pr-7 uppercase tracking-wide text-[11px]"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                disabled={!statuses || statuses.length === 0}
              >
                {!statuses && <option value="">{statusesLoading ? 'Cargando…' : '—'}</option>}
                {statuses?.map((s) => (
                  <option key={s.status} value={s.status}>
                    {s.status}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-faint" />
            </div>
            {statuses && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-faint">
                <span className="h-2 w-2 rounded-full" style={{ background: statuses.find((s) => s.status === status)?.color }} />
                Estatus reales de la lista
              </div>
            )}
          </div>
        </div>

        <div>
          <span className="label">Prioridad</span>
          <PriorityPicker value={priority} onChange={setPriority} />
        </div>

        <div>
          <span className="label">Fecha y hora de entrega</span>
          <DueEditor value={due} onChange={setDue} />
        </div>

        <div className="grid grid-cols-[190px_1fr] gap-3">
          <div>
            <span className="label">Estimación</span>
            <input
              className={`input ${estimateInvalid ? 'border-danger/70' : ''}`}
              placeholder="30m, 1h, 2h 30m"
              value={estimate}
              onChange={(e) => setEstimate(e.target.value)}
            />
            {estimateMs !== null && <div className="mt-1 text-[11px] text-faint">= {formatDuration(estimateMs)}</div>}
          </div>
          <div>
            <span className="label">Descripción breve</span>
            <textarea
              className="input min-h-[34px] resize-y"
              rows={2}
              placeholder="Opcional"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div>
          <button type="button" className="btn-ghost -ml-2 px-2 py-1 text-[12px]" onClick={() => setShowChecklist((s) => !s)}>
            <ListChecks size={13} /> {showChecklist ? 'Quitar checklist inicial' : 'Añadir checklist inicial'}
          </button>
          {showChecklist && (
            <textarea
              className="input mt-1 resize-y font-normal"
              rows={3}
              autoFocus
              placeholder={'Un ítem por línea\nRevisar borrador\nEnviar al cliente'}
              value={checklistText}
              onChange={(e) => setChecklistText(e.target.value)}
            />
          )}
        </div>

        <div>
          <button type="button" className="btn-ghost -ml-2 px-2 py-1 text-[12px]" onClick={() => setShowOptions((s) => !s)}>
            {showOptions ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Opciones
          </button>
          {showOptions && (
            <label className="mt-1 flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={assignToMe} onChange={(e) => setAssignToMe(e.target.checked)} className="accent-[#7c5cff]" />
              Asignarme a mí
              {!assignToMe && <span className="text-[11px] text-warn">La tarea no aparecerá en tus vistas.</span>}
            </label>
          )}
        </div>

        {error && <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">{error}</div>}
      </div>
    </Modal>
  );
}
