import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppState, NavigateEvent, ViewId } from '../types';
import { api } from '../lib/api';
import { UiProvider, type UiActions } from '../lib/ui';
import { ChecklistsSection } from './ChecklistsSection';
import { CompactModeView } from './CompactModeView';
import { MainView } from './MainView';
import { QuickCreateModal } from './QuickCreateModal';
import { SettingsModal } from './SettingsModal';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { TimeTrackerSection } from './TimeTrackerSection';
import { TodayTimeModal } from './TodayTimeModal';

/**
 * Contenedor común a la vista completa y al modo compacto: mantiene la vista activa,
 * los modales, el panel de detalle y atiende la navegación que llega desde Main
 * (bandeja, notificaciones) y los atajos globales de la ventana.
 */
export function AppShell({ state }: { state: AppState }) {
  const [view, setView] = useState<ViewId>('today');
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [quickCreate, setQuickCreate] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [todayTimeOpen, setTodayTimeOpen] = useState(false);

  const actions = useMemo<UiActions>(
    () => ({
      openTask: (id) => setOpenTaskId(id),
      openQuickCreate: () => setQuickCreate(true),
      openSettings: () => setSettingsOpen(true),
      openTodayTime: () => setTodayTimeOpen(true),
    }),
    [],
  );

  const handleNavigate = useCallback((e: NavigateEvent) => {
    if (e.view) setView(e.view);
    if (e.taskId) setOpenTaskId(e.taskId);
    if (e.openQuickCreate) setQuickCreate(true);
    if (e.openSettings) setSettingsOpen(true);
  }, []);

  useEffect(() => api().onNavigate(handleNavigate), [handleNavigate]);

  // Ctrl+N: nueva tarea desde cualquier modo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickCreate(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const compact = state.window.mode === 'compact';

  return (
    <UiProvider state={state} actions={actions}>
      {compact ? (
        <CompactModeView />
      ) : (
        <MainView state={state} view={view} onViewChange={setView} selectedTaskId={openTaskId} />
      )}
      {openTaskId && (
        <TaskDetailDrawer
          key={openTaskId}
          taskId={openTaskId}
          onClose={() => setOpenTaskId(null)}
          renderSections={(task) => (
            <>
              <ChecklistsSection taskId={task.id} checklists={task.checklists} />
              <TimeTrackerSection task={task} />
            </>
          )}
        />
      )}
      <TodayTimeModal open={todayTimeOpen} onClose={() => setTodayTimeOpen(false)} />
      <QuickCreateModal open={quickCreate} onClose={() => setQuickCreate(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </UiProvider>
  );
}
