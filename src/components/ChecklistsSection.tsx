import { useEffect, useRef, useState } from 'react';
import { Check, ListChecks, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Checklist, ChecklistItem } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { useToast } from './Toast';

interface Props {
  taskId: string;
  checklists: Checklist[];
}

function recount(c: Checklist): Checklist {
  const resolved = c.items.filter((i) => i.resolved).length;
  return { ...c, resolved, unresolved: c.items.length - resolved };
}

/** CRUD de checklists internos con actualización optimista y rollback si la API falla. */
export function ChecklistsSection({ taskId, checklists }: Props) {
  const toast = useToast();
  const [lists, setLists] = useState<Checklist[]>(checklists);
  const pending = useRef(0);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [busyCreate, setBusyCreate] = useState(false);

  // Re-sincroniza con la caché de Main cuando no hay operaciones en curso.
  useEffect(() => {
    if (pending.current === 0) setLists(checklists);
  }, [checklists]);

  /** Ejecuta una operación optimista: aplica `optimistic`, llama a la API y hace rollback si falla. */
  const run = async <T,>(optimistic: (prev: Checklist[]) => Checklist[], op: () => Promise<T>, onOk?: (res: T, prev: Checklist[]) => Checklist[]) => {
    const snapshot = lists;
    setLists(optimistic(snapshot));
    pending.current++;
    try {
      const res = await op();
      if (onOk) setLists((cur) => onOk(res, cur));
    } catch (err) {
      setLists(snapshot);
      toast({ message: `Checklist: ${errorMessage(err)}`, tone: 'error' });
    } finally {
      pending.current--;
    }
  };

  const replaceList = (cl: Checklist | null, id: string) => (cur: Checklist[]) =>
    cl ? cur.map((c) => (c.id === id ? cl : c)) : cur;

  const toggleItem = (cl: Checklist, item: ChecklistItem) =>
    run(
      (prev) => prev.map((c) => (c.id === cl.id ? recount({ ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, resolved: !i.resolved } : i)) }) : c)),
      () => call(api().updateChecklistItem(taskId, cl.id, item.id, { resolved: !item.resolved })),
      (res, cur) => replaceList(res, cl.id)(cur),
    );

  const renameItem = (cl: Checklist, item: ChecklistItem, name: string) =>
    run(
      (prev) => prev.map((c) => (c.id === cl.id ? { ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, name } : i)) } : c)),
      () => call(api().updateChecklistItem(taskId, cl.id, item.id, { name })),
      (res, cur) => replaceList(res, cl.id)(cur),
    );

  const deleteItem = (cl: Checklist, item: ChecklistItem) =>
    run(
      (prev) => prev.map((c) => (c.id === cl.id ? recount({ ...c, items: c.items.filter((i) => i.id !== item.id) }) : c)),
      () => call(api().deleteChecklistItem(taskId, cl.id, item.id)),
      (res, cur) => replaceList(res, cl.id)(cur),
    );

  const addItem = (cl: Checklist, name: string) => {
    const tempId = `tmp-${Date.now()}`;
    return run(
      (prev) =>
        prev.map((c) =>
          c.id === cl.id
            ? recount({
                ...c,
                items: [...c.items, { id: tempId, name, orderindex: c.items.length, resolved: false, assignee: null, parent: null }],
              })
            : c,
        ),
      () => call(api().createChecklistItem(taskId, cl.id, name)),
      (res, cur) => replaceList(res, cl.id)(cur),
    );
  };

  const renameChecklist = (cl: Checklist, name: string) =>
    run(
      (prev) => prev.map((c) => (c.id === cl.id ? { ...c, name } : c)),
      () => call(api().renameChecklist(taskId, cl.id, name)),
      (res, cur) => replaceList(res, cl.id)(cur),
    );

  const deleteChecklist = (cl: Checklist) => {
    if (!window.confirm(`¿Eliminar el checklist "${cl.name}" y sus ${cl.items.length} ítems?`)) return;
    void run(
      (prev) => prev.filter((c) => c.id !== cl.id),
      () => call(api().deleteChecklist(taskId, cl.id)),
    );
  };

  const createChecklist = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusyCreate(true);
    pending.current++;
    try {
      const cl = await call(api().createChecklist(taskId, name));
      setLists((cur) => [...cur, cl]);
      setNewName('');
      setCreating(false);
    } catch (err) {
      toast({ message: `Checklist: ${errorMessage(err)}`, tone: 'error' });
    } finally {
      pending.current--;
      setBusyCreate(false);
    }
  };

  const totals = lists.reduce((acc, c) => ({ done: acc.done + c.items.filter((i) => i.resolved).length, total: acc.total + c.items.length }), { done: 0, total: 0 });

  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <ListChecks size={14} className="text-faint" />
        <h3 className="flex-1 text-[12px] font-semibold uppercase tracking-wide text-muted">
          Checklists {totals.total > 0 && <span className="text-faint">({totals.done}/{totals.total})</span>}
        </h3>
        {!creating && (
          <button className="btn-ghost px-1.5 py-0.5 text-[12px]" onClick={() => setCreating(true)}>
            <Plus size={12} /> Nuevo checklist
          </button>
        )}
      </div>

      <div className="space-y-3">
        {lists.map((cl) => (
          <ChecklistCard
            key={cl.id}
            checklist={cl}
            onToggle={(i) => void toggleItem(cl, i)}
            onRenameItem={(i, n) => void renameItem(cl, i, n)}
            onDeleteItem={(i) => void deleteItem(cl, i)}
            onAddItem={(n) => void addItem(cl, n)}
            onRename={(n) => void renameChecklist(cl, n)}
            onDelete={() => deleteChecklist(cl)}
          />
        ))}
        {lists.length === 0 && !creating && <div className="text-[12px] text-faint">Sin checklists. Crea uno para dividir la tarea en pasos.</div>}
        {creating && (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              className="input h-8 py-1"
              placeholder="Nombre del checklist"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createChecklist();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setCreating(false);
                }
              }}
            />
            <button className="btn-primary h-8" disabled={!newName.trim() || busyCreate} onClick={() => void createChecklist()}>
              {busyCreate ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            </button>
            <button className="icon-btn" onClick={() => setCreating(false)}>
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function ChecklistCard({
  checklist,
  onToggle,
  onRenameItem,
  onDeleteItem,
  onAddItem,
  onRename,
  onDelete,
}: {
  checklist: Checklist;
  onToggle: (i: ChecklistItem) => void;
  onRenameItem: (i: ChecklistItem, name: string) => void;
  onDeleteItem: (i: ChecklistItem) => void;
  onAddItem: (name: string) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(checklist.name);
  const done = checklist.items.filter((i) => i.resolved).length;
  const total = checklist.items.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const commitName = () => {
    setEditingName(false);
    const clean = nameDraft.trim();
    if (clean && clean !== checklist.name) onRename(clean);
    else setNameDraft(checklist.name);
  };

  return (
    <div className="card overflow-hidden">
      <div className="group flex items-center gap-2 px-3 pb-1.5 pt-2.5">
        {editingName ? (
          <input
            autoFocus
            className="input h-7 py-0.5 text-[13px] font-medium"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                e.preventDefault();
                setNameDraft(checklist.name);
                setEditingName(false);
              }
            }}
          />
        ) : (
          <span className="flex-1 truncate font-medium" onDoubleClick={() => setEditingName(true)}>
            {checklist.name}
          </span>
        )}
        <span className={`text-[11px] tabular-nums ${total && done === total ? 'text-ok' : 'text-faint'}`}>
          {done}/{total}
        </span>
        <div className="hidden items-center group-hover:flex">
          <button className="icon-btn h-6 w-6" title="Renombrar" onClick={() => setEditingName(true)}>
            <Pencil size={12} />
          </button>
          <button className="icon-btn h-6 w-6 hover:text-danger" title="Eliminar checklist" onClick={onDelete}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>
      <div className="mx-3 mb-2 h-1 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-ok' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="pb-1">
        {checklist.items.map((item) => (
          <ItemRow key={item.id} item={item} onToggle={() => onToggle(item)} onRename={(n) => onRenameItem(item, n)} onDelete={() => onDeleteItem(item)} />
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-line/70 px-3 py-1.5">
        <Plus size={13} className="text-faint" />
        <input
          className="w-full bg-transparent py-0.5 text-[13px] outline-none placeholder:text-faint"
          placeholder="Añadir ítem y pulsar Enter"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              onAddItem(draft.trim());
              setDraft('');
            }
          }}
        />
      </div>
    </div>
  );
}

function ItemRow({ item, onToggle, onRename, onDelete }: { item: ChecklistItem; onToggle: () => void; onRename: (n: string) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const temp = item.id.startsWith('tmp-');

  useEffect(() => {
    if (!editing) setDraft(item.name);
  }, [item.name, editing]);

  const commit = () => {
    setEditing(false);
    const clean = draft.trim();
    if (clean && clean !== item.name) onRename(clean);
    else setDraft(item.name);
  };

  return (
    <div className="group flex items-center gap-2 px-3 py-1 hover:bg-surface-2">
      <button
        type="button"
        disabled={temp}
        onClick={onToggle}
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
          item.resolved ? 'border-ok bg-ok text-bg' : 'border-line-strong hover:border-accent'
        }`}
        title={item.resolved ? 'Desmarcar' : 'Marcar como hecho'}
      >
        {item.resolved && <Check size={11} strokeWidth={3} />}
      </button>
      {editing ? (
        <input
          autoFocus
          className="input h-6 py-0 text-[13px]"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              e.preventDefault();
              setDraft(item.name);
              setEditing(false);
            }
          }}
        />
      ) : (
        <span
          className={`flex-1 truncate text-[13px] ${item.resolved ? 'text-faint line-through' : 'text-fg/90'} ${temp ? 'opacity-60' : ''}`}
          onDoubleClick={() => !temp && setEditing(true)}
          title="Doble clic para renombrar"
        >
          {item.name}
        </span>
      )}
      {!editing && !temp && (
        <div className="hidden items-center group-hover:flex">
          <button className="icon-btn h-6 w-6" title="Renombrar" onClick={() => setEditing(true)}>
            <Pencil size={11} />
          </button>
          <button className="icon-btn h-6 w-6 hover:text-danger" title="Eliminar ítem" onClick={onDelete}>
            <X size={12} />
          </button>
        </div>
      )}
      {temp && <Loader2 size={11} className="animate-spin text-faint" />}
    </div>
  );
}
