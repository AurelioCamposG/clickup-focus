import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { AppState, Task, TaskStatus } from '../types';
import { api, call, errorMessage } from './api';
import { useToast } from '../components/Toast';

export interface UiActions {
  openTask: (taskId: string) => void;
  openQuickCreate: () => void;
  openSettings: () => void;
  openTodayTime: () => void;
}

interface UiContextValue extends UiActions {
  state: AppState;
  completeTask: (task: Pick<Task, 'id' | 'name'>) => Promise<boolean>;
  changeStatus: (task: Pick<Task, 'id' | 'name' | 'status'>, status: TaskStatus) => Promise<boolean>;
  openExternal: (url: string) => void;
  /** true si los controles de Time Tracking deben mostrarse (ajuste activo y ClickApp disponible). */
  timeTracking: boolean;
  startTimer: (task: Pick<Task, 'id' | 'name'>, description?: string) => Promise<boolean>;
  stopTimer: () => Promise<boolean>;
}

const UiContext = createContext<UiContextValue | null>(null);

export function useUi(): UiContextValue {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('useUi debe usarse dentro de UiProvider');
  return ctx;
}

export function UiProvider({ state, actions, children }: { state: AppState; actions: UiActions; children: ReactNode }) {
  const toast = useToast();

  const undoTo = useCallback(
    async (taskId: string, previousStatus: string) => {
      try {
        await call(api().updateTask(taskId, { status: previousStatus }));
        toast({ message: 'Cambio deshecho.', tone: 'info' });
      } catch (err) {
        toast({ message: `No se pudo deshacer: ${errorMessage(err)}`, tone: 'error' });
      }
    },
    [toast],
  );

  const completeTask = useCallback(
    async (task: Pick<Task, 'id' | 'name'>) => {
      try {
        const res = await call(api().completeTask(task.id));
        toast({
          message: `Completada: ${task.name}`,
          tone: 'success',
          action: { label: 'Deshacer', onClick: () => void undoTo(task.id, res.previousStatus) },
          durationMs: 5000,
        });
        return true;
      } catch (err) {
        toast({ message: `No se pudo completar: ${errorMessage(err)}`, tone: 'error' });
        return false;
      }
    },
    [toast, undoTo],
  );

  const changeStatus = useCallback(
    async (task: Pick<Task, 'id' | 'name' | 'status'>, status: TaskStatus) => {
      if (status.status === task.status.status) return true;
      const previous = task.status.status;
      try {
        await call(api().updateTask(task.id, { status: status.status }));
        const closing = status.type === 'closed' || status.type === 'done';
        toast({
          message: closing ? `Completada: ${task.name}` : `Estatus: ${status.status}`,
          tone: closing ? 'success' : 'info',
          action: { label: 'Deshacer', onClick: () => void undoTo(task.id, previous) },
          durationMs: 5000,
        });
        return true;
      } catch (err) {
        toast({ message: `No se pudo cambiar el estatus: ${errorMessage(err)}`, tone: 'error' });
        return false;
      }
    },
    [toast, undoTo],
  );

  const openExternal = useCallback(
    (url: string) => {
      call(api().openExternal(url)).catch((err: unknown) => toast({ message: errorMessage(err), tone: 'error' }));
    },
    [toast],
  );

  const startTimer = useCallback(
    async (task: Pick<Task, 'id' | 'name'>, description?: string) => {
      try {
        await call(api().startTimer(task.id, description));
        toast({ message: `Cronómetro iniciado: ${task.name}`, tone: 'success' });
        return true;
      } catch (err) {
        toast({ message: errorMessage(err), tone: 'error' });
        return false;
      }
    },
    [toast],
  );

  const stopTimer = useCallback(async () => {
    try {
      await call(api().stopTimer());
      toast({ message: 'Cronómetro detenido.', tone: 'info' });
      return true;
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
      return false;
    }
  }, [toast]);

  const timeTracking = state.settings.timeTrackingEnabled && state.timer.available;

  const value = useMemo<UiContextValue>(
    () => ({ state, ...actions, completeTask, changeStatus, openExternal, timeTracking, startTimer, stopTimer }),
    [state, actions, completeTask, changeStatus, openExternal, timeTracking, startTimer, stopTimer],
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}
