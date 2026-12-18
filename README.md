# ClickUp Focus

App de escritorio (Electron + React + TypeScript + Vite + Tailwind CSS) para gestionar **solo tus tareas de ClickUp**: vistas inteligentes, creación y edición rápidas, checklists, time tracking, bandeja del sistema, atajo global, modo compacto flotante y notificaciones nativas.

## Requisitos

- Node.js 20 o superior (probado con Node 26) y npm.
- Windows 10/11 para generar el instalador `.exe` (el código también corre en macOS/Linux en modo desarrollo).
- Un **Personal API Token** de ClickUp (`pk_...`): avatar → *Settings → Apps → API Token*.

## Comandos

```bash
npm install        # instalar dependencias
npm run dev        # desarrollo: Vite (HMR) + Electron con reinicio automático de Main/Preload
npm run build      # tsc --noEmit + build de Vite (dist/) + Main/Preload (dist-electron/) + ícono
npm run dist       # build + instalador NSIS y ejecutable portable de Windows en release/
```

Otros:

```bash
npm run typecheck  # solo verificación de tipos (tsc --noEmit)
npm start          # ejecuta Electron sobre el último build (sin servidor de desarrollo)
```

## Primer arranque

1. Pega tu token `pk_...` y pulsa **Conectar y verificar** (se valida con `GET /user` y `GET /team`).
2. Si tienes varios Workspaces, elige el principal.
3. Elige la **Lista por defecto** para la captura rápida.

Todo se puede cambiar después en **Ajustes**.

## Atajos

| Atajo | Acción |
| --- | --- |
| `Ctrl+Shift+Space` (configurable) | Mostrar/ocultar la ventana desde cualquier programa |
| `Ctrl+N` | Nueva tarea |
| `Ctrl+Enter` | Guardar la nueva tarea / enviar comentario |
| `Ctrl+F` o `/` | Buscar por título o lista |
| `Esc` | Cerrar panel o modal |

Cerrar la ventana (`X`) la oculta en la bandeja; para salir usa **Salir** en el menú del ícono de bandeja.

## Arquitectura

```
electron/
  main.ts           Ciclo de vida, IPC, tray, atajo global, notificaciones, inicio con el sistema
  preload.ts        Puente IPC tipado (window.api) vía contextBridge
  clickupClient.ts  Cliente HTTP ClickUp API v2 (auth sin "Bearer", paginación, 429/backoff, checklists, time tracking)
  dataService.ts    Estado autoritativo: sync, caché, filtro "solo lo mío", operaciones sobre tareas/checklists/tiempo
  scheduler.ts      Polling, ticker local de 60 s, resumen diario, deduplicación de notificaciones
  store.ts          Persistencia JSON en userData + token cifrado con safeStorage
  tray.ts           Ícono de bandeja con conteos, timer activo y menú
  windowManager.ts  Ventana sin marco, modo compacto, "siempre encima", tamaño/posición persistentes
  icons.ts          Generador de íconos PNG (app, bandeja con badge)
src/
  types/            Tipos compartidos (tareas, checklists, time entries, ajustes, contrato IPC)
  components/       Onboarding, Sidebar, ActiveTimerBar, TaskList, TaskRow, TaskDetailDrawer,
                    ChecklistsSection, TimeTrackerSection, TodayTimeModal, QuickCreateModal,
                    CompactModeView, SettingsModal, Toast, …
  utils/dates.ts    Fechas locales (due_date_time true/false), "Vencida hoy • HH:mm", duraciones ↔ ms
  utils/tasks.ts    Vistas inteligentes, filtros, orden, progreso de checklists
```

### Seguridad y red

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` y CSP estricta en producción.
- **Todas** las llamadas a ClickUp salen del proceso Main por IPC. El token nunca llega al Renderer ni a `localStorage`; se guarda cifrado con `safeStorage` (con un respaldo restringido al proceso Main y permisos `0600` si el cifrado del sistema no está disponible).
- Cabecera `Authorization: pk_...` **sin** prefijo `Bearer`.
- Límite de ~90 peticiones/min en el cliente, reintentos con espera ante `429`, errores de red o `5xx`; si falla la sincronización se conservan los datos cacheados y se muestra el estado de conexión.

### Reglas de datos

- Solo se muestran tareas asignadas a tu `user_id` y abiertas (estatus que no son `closed` ni `done`).
- Los estatus se leen de cada lista (`GET /list/{id}`) y se cachean 60 min; "Completar" usa el estatus `closed` de la lista (o `done` si no existe).
- Fechas: sin hora se guardan a las 12:00:00 locales con `due_date_time: false`; con hora, el timestamp local exacto con `due_date_time: true`.
- Time tracking con `tid`; si la ClickApp no está habilitada en el Workspace, los controles se desactivan con un aviso.
- Anti-spam de notificaciones persistido en `notifications.json` (`lastDailyDigestDate`, `seenTaskIds`, llaves `upcoming:{id}:{due}` y `dueNow:{id}:{due}`).

## Datos locales

Se guardan en la carpeta `userData` de Electron (en Windows: `%APPDATA%\ClickUp Focus`): `settings.json`, `session.json`, `cache.json`, `notifications.json`, `window.json` y `token.bin` (cifrado). **Ajustes → Desconectar** borra el token y la caché.
