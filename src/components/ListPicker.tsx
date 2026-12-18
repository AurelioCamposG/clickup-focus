import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Folder, List as ListIcon, Search } from 'lucide-react';
import type { Hierarchy, ListOption } from '../types';
import { flattenLists, normalizeText } from '../utils/hierarchy';

interface Props {
  hierarchy: Hierarchy | null;
  value: string | null;
  onChange: (list: ListOption) => void;
  placeholder?: string;
  /** Muestra la lista desplegada siempre (modo inline, p. ej. onboarding). */
  inline?: boolean;
  autoFocus?: boolean;
}

interface Group {
  key: string;
  spaceName: string;
  folderName: string | null;
  lists: ListOption[];
}

function groupLists(lists: ListOption[]): Group[] {
  const map = new Map<string, Group>();
  for (const l of lists) {
    const key = `${l.spaceId}/${l.folderId ?? ''}`;
    let g = map.get(key);
    if (!g) {
      g = { key, spaceName: l.spaceName, folderName: l.folderName, lists: [] };
      map.set(key, g);
    }
    g.lists.push(l);
  }
  return [...map.values()];
}

/** Selector buscable de listas agrupado por Space / Folder. */
export function ListPicker({ hierarchy, value, onChange, placeholder = 'Elegir lista…', inline = false, autoFocus }: Props) {
  const [open, setOpen] = useState(inline);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => flattenLists(hierarchy), [hierarchy]);
  const selected = all.find((l) => l.id === value) ?? null;
  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return all;
    return all.filter((l) => normalizeText(`${l.name} ${l.folderName ?? ''} ${l.spaceName}`).includes(q));
  }, [all, query]);
  const groups = useMemo(() => groupLists(filtered), [filtered]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  useEffect(() => {
    if (inline || !open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    inputRef.current?.focus();
    return () => window.removeEventListener('mousedown', onDown);
  }, [open, inline]);

  const choose = (l: ListOption) => {
    onChange(l);
    if (!inline) {
      setOpen(false);
      setQuery('');
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      const l = filtered[highlight];
      if (l) {
        e.preventDefault();
        e.stopPropagation();
        choose(l);
      }
    } else if (e.key === 'Escape' && !inline) {
      e.stopPropagation();
      setOpen(false);
    }
  };

  const panel = (
    <div className={inline ? 'card overflow-hidden' : 'card absolute z-50 mt-1 w-full overflow-hidden shadow-2xl shadow-black/50 animate-pop-in'}>
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
        <Search size={14} className="text-faint" />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          className="w-full bg-transparent text-[13px] outline-none placeholder:text-faint"
          placeholder="Buscar lista, carpeta o espacio…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className={`${inline ? 'max-h-72' : 'max-h-64'} overflow-y-auto py-1`}>
        {!hierarchy && <div className="px-3 py-3 text-muted">Cargando listas…</div>}
        {hierarchy && filtered.length === 0 && <div className="px-3 py-3 text-muted">Sin resultados.</div>}
        {groups.map((g) => (
          <div key={g.key} className="py-0.5">
            <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-[11px] font-medium text-faint">
              <span className="truncate">{g.spaceName}</span>
              {g.folderName && (
                <>
                  <span>/</span>
                  <Folder size={11} />
                  <span className="truncate">{g.folderName}</span>
                </>
              )}
            </div>
            {g.lists.map((l) => {
              const idx = filtered.indexOf(l);
              const active = idx === highlight;
              return (
                <button
                  key={l.id}
                  type="button"
                  onMouseEnter={() => setHighlight(idx)}
                  onClick={() => choose(l)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${active ? 'bg-surface-3 text-fg' : 'text-fg/85'}`}
                >
                  <ListIcon size={13} className="shrink-0 text-faint" />
                  <span className="flex-1 truncate">{l.name}</span>
                  {l.id === value && <Check size={14} className="text-accent" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  if (inline) return panel;

  return (
    <div ref={rootRef} className="relative">
      <button type="button" className="input flex items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <ListIcon size={14} className="shrink-0 text-faint" />
        <span className={`flex-1 truncate ${selected ? '' : 'text-faint'}`}>
          {selected ? (
            <>
              {selected.name}
              <span className="ml-1.5 text-faint">
                · {selected.spaceName}
                {selected.folderName ? ` / ${selected.folderName}` : ''}
              </span>
            </>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown size={14} className="text-faint" />
      </button>
      {open && panel}
    </div>
  );
}
