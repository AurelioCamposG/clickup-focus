import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { AppState, FocusApi, NavigateEvent } from '../src/types';
import { IPC } from '../src/types/ipc';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const api: FocusApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  onStateChanged: (listener) => subscribe<AppState>(IPC.stateChanged, listener),
  onNavigate: (listener) => subscribe<NavigateEvent>(IPC.navigate, listener),

  updateSettings: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch),

  connect: (token) => ipcRenderer.invoke(IPC.authConnect, token),
  disconnect: () => ipcRenderer.invoke(IPC.authDisconnect),
  getHierarchy: (force) => ipcRenderer.invoke(IPC.hierarchyGet, Boolean(force)),
  getListStatuses: (listId, force) => ipcRenderer.invoke(IPC.listStatuses, listId, Boolean(force)),
  syncNow: () => ipcRenderer.invoke(IPC.syncNow),

  getTask: (taskId) => ipcRenderer.invoke(IPC.taskGet, taskId),
  createTask: (input) => ipcRenderer.invoke(IPC.taskCreate, input),
  updateTask: (taskId, patch) => ipcRenderer.invoke(IPC.taskUpdate, taskId, patch),
  completeTask: (taskId) => ipcRenderer.invoke(IPC.taskComplete, taskId),
  getComments: (taskId) => ipcRenderer.invoke(IPC.commentsList, taskId),
  addComment: (taskId, text) => ipcRenderer.invoke(IPC.commentsAdd, taskId, text),

  createChecklist: (taskId, name) => ipcRenderer.invoke(IPC.checklistCreate, taskId, name),
  renameChecklist: (taskId, checklistId, name) => ipcRenderer.invoke(IPC.checklistRename, taskId, checklistId, name),
  deleteChecklist: (taskId, checklistId) => ipcRenderer.invoke(IPC.checklistDelete, taskId, checklistId),
  createChecklistItem: (taskId, checklistId, name) => ipcRenderer.invoke(IPC.checklistItemCreate, taskId, checklistId, name),
  updateChecklistItem: (taskId, checklistId, itemId, patch) =>
    ipcRenderer.invoke(IPC.checklistItemUpdate, taskId, checklistId, itemId, patch),
  deleteChecklistItem: (taskId, checklistId, itemId) => ipcRenderer.invoke(IPC.checklistItemDelete, taskId, checklistId, itemId),

  refreshTimer: () => ipcRenderer.invoke(IPC.timeRefresh),
  startTimer: (taskId, description) => ipcRenderer.invoke(IPC.timeStart, taskId, description ?? ''),
  stopTimer: () => ipcRenderer.invoke(IPC.timeStop),
  getTaskTimeEntries: (taskId) => ipcRenderer.invoke(IPC.timeTaskEntries, taskId),
  addManualTime: (input) => ipcRenderer.invoke(IPC.timeAddManual, input),
  deleteTimeEntry: (entry) => ipcRenderer.invoke(IPC.timeDelete, entry),

  testNotification: () => ipcRenderer.invoke(IPC.notifyTest),

  toggleCompact: () => ipcRenderer.invoke(IPC.windowToggleCompact),
  setAlwaysOnTop: (value) => ipcRenderer.invoke(IPC.windowSetAlwaysOnTop, value),
  minimizeWindow: () => ipcRenderer.invoke(IPC.windowMinimize),
  hideWindow: () => ipcRenderer.invoke(IPC.windowHide),
  openExternal: (url) => ipcRenderer.invoke(IPC.shellOpenExternal, url),
};

contextBridge.exposeInMainWorld('api', api);
