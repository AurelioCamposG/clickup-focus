import { useEffect, useMemo, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import type { AppState, SortBy, ViewId } from '../types';
import { api, call } from '../lib/api';
import { useUi } from '../lib/ui';
import { useNow } from '../lib/useAppState';
import { formatDuration, startOfDay } from '../utils/dates';
import {
  EMPTY_FILTERS,
  VIEWS,
  applyFilters,
  hasActiveFilters,
  matchesView,
  sortTasks,
  todayTrackedMs,
  viewCounts,
  type TaskFilters,
} from '../utils/tasks';
import { ActiveTimerBar } from './ActiveTimerBar';
import { FilterBar } from './FilterBar';
import { Sidebar } from './Sidebar';
import { SyncIndicator } from './SyncIndicator';
import { TaskList } from './TaskList';
import { TitleBar } from './TitleBar';

interface Props {
  state: AppState;
  view: ViewId;
  onViewChange: (v: ViewId) => void;
  selectedTaskId: string | null;
}

export function MainView({ state, view, onViewChange, selectedTaskId }: Props) {
  const ui = useUi();
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  const searchRef = useRef<HTMLInputElement>(null);
  const now = useNow(30_000);
  const liveNow = useNow(state.timer.current ? 1000 : 30_000);

  // Buscador instantáneo: Ctrl+F o "/".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === '/' && !typing && !document.querySelector('[data-modal-open]')) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const timerTaskId = state.timer.current?.taskId ?? null;
  // La pestaña "Cerradas" usa su propia lista (cerradas en los últimos 7 días).
  const source = view === 'closed' ? state.closedTasks : state.tasks;
  const counts = useMemo(() => viewCounts(state.tasks, now, state.closedTasks.length), [state.tasks, state.closedTasks.length, now]);
  const visible = useMemo(() => {
    const inView = source.filter((t) => matchesView(t, view, now));
    return sortTasks(applyFilters(inView, filters, timerTaskId, state.commentSummaries), state.settings.sortBy, view);
  }, [source, view, now, filters, timerTaskId, state.settings.sortBy, state.commentSummaries]);

  const setSort = (sortBy: SortBy) => void call(api().updateSettings({ sortBy })).catch(() => undefined);
  const viewLabel = VIEWS.find((v) => v.id === view)?.label ?? '';

  return (
    <div className="flex h-full flex-col">
      <TitleBar windowState={state.window}>
        <SyncIndicator sync={state.sync} now={now} />
      </TitleBar>
      <div className="flex min-h-0 flex-1">
        <Sidebar
          view={view}
          onViewChange={onViewChange}
          counts={counts}
          extra={
            state.settings.timeTrackingEnabled ? (
              <button
                className="flex w-full items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-2 text-left transition-colors hover:border-line-strong"
                onClick={ui.openTodayTime}
                title={state.timer.available ? 'Ver desglose de hoy' : (state.timer.unavailableReason ?? '')}
              >
                <Timer size={15} className={state.timer.current ? 'text-ok' : 'text-faint'} />
                <span className="flex-1">
                  {state.timer.available ? (
                    <>
                      <b className="font-semibold tabular-nums">{formatDuration(todayTrackedMs(state.timer, liveNow, startOfDay(liveNow)))}</b>{' '}
                      <span className="text-muted">hoy</span>
                    </>
                  ) : (
                    <span className="text-[12px] text-faint">Time Tracking no disponible</span>
                  )}
                </span>
              </button>
            ) : undefined
          }
        />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-baseline gap-2 px-4 pb-1 pt-3">
            <h1 className="text-[16px] font-semibold tracking-tight">{viewLabel}</h1>
            <span className="text-[12px] text-faint">
              {visible.length}
              {hasActiveFilters(filters) ? ` de ${counts[view]}` : ''} {visible.length === 1 ? 'tarea' : 'tareas'}
            </span>
          </div>
          <FilterBar
            ref={searchRef}
            filters={filters}
            onChange={setFilters}
            tasks={source}
            sortBy={state.settings.sortBy}
            onSortChange={setSort}
            timerAvailable={ui.timeTracking}
            hideSort={view === 'closed'}
          />
          <TaskList
            tasks={visible}
            allTasks={source}
            view={view}
            now={now}
            timeFormat={state.settings.timeFormat}
            filtered={hasActiveFilters(filters)}
            selectedId={selectedTaskId}
            loading={state.sync.status === 'syncing' && state.sync.lastSyncAt === null}
            timerTaskId={timerTaskId}
            timerStart={state.timer.current?.start ?? null}
            liveNow={liveNow}
            commentSummaries={state.commentSummaries}
          />
        </main>
      </div>
      <ActiveTimerBar />
    </div>
  );
}
