# ClickUp Focus

App de escritorio (Electron + React + TypeScript + Vite + Tailwind CSS) para gestionar **solo tus tareas de ClickUp**: vistas inteligentes (incluida una pestaña de cerradas en los últimos 7 días), etiquetas de conversación ("Esperando" / "Te respondieron"), creación y edición rápidas, checklists, time tracking, bandeja del sistema, atajo global, modo compacto flotante y notificaciones nativas.

## Requisitos

- Node.js 20 o superior (probado con Node 26) y npm.
- Windows 10/11 para generar el instalador `.exe` (el código también corre en macOS/Linux en modo desarrollo).
- Un **Personal API Token** de ClickUp (`pk_...`): avatar → *Settings → Apps → API Token*.

## Comandos

```bash
npm install        # instalar dependencias
npm run dev        # desarrollo: Vite (HMR) + Electron con reinicio automático de Main/Preload
npm run build      # tsc --noEmit + build de Vite (dist/) + Main/Preload (dist-electron/) + ícono
npm run dist       # build, vacía release/ y genera el instalador NSIS y el portable de Windows
```

Otros:

```bash
npm run typecheck  # solo verificación de tipos (tsc --noEmit)
npm start          # ejecuta Electron sobre el último build (sin servidor de desarrollo)
```

## Instalar y actualizar

- **Instalador** (`release/ClickUp Focus Setup X.Y.Z.exe`): para actualizar, cierra la app (menú de la bandeja → **Salir**) y ejecuta el instalador de la nueva versión. Reemplaza la anterior en la misma carpeta, sin necesidad de desinstalar.
- **Portable** (`release/ClickUp-Focus-X.Y.Z-portable.exe`): basta con reemplazar el `.exe` anterior por el nuevo.
- En ambos casos se **conservan** el token, los ajustes, la caché y el historial de notificaciones, porque viven en `%APPDATA%\ClickUp Focus` y no en la carpeta de instalación.

La versión instalada aparece al pie de **Ajustes**. Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

## Publicar una nueva versión

Cada versión debe quedar documentada y subida a GitHub:

1. Sube la versión en `package.json` siguiendo SemVer (`npm version patch|minor|major --no-git-tag-version`).
2. Añade la entrada en `CHANGELOG.md` (Añadido / Cambiado / Corregido) y actualiza este README si cambia el uso, los comandos o la arquitectura.
3. Verifica: `npm run build` (incluye `tsc --noEmit`) y, si hay que distribuirla, `npm run dist`. Este vacía `release/` antes de empaquetar, así que solo queda el instalador de la versión actual. Las anteriores se regeneran desde su etiqueta: `git checkout vX.Y.Z`, `npm install` y `npm run dist`. Si la app portable está abierta desde `release/`, ciérrala antes.
4. Haz commit, crea la etiqueta y súbelo todo:

   ```bash
   git add -A
   git commit -m "Release vX.Y.Z"
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin main --follow-tags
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
- La pestaña **Cerradas (7 días)** es aparte: muestra tus tareas en estatus `closed` o `done` cerradas en los últimos 7 días (según `date_closed`/`date_done`), de la más reciente a la más antigua. No cuenta en los demás contadores ni en la bandeja. Puedes reabrir una tarea desde su estatus.
- **Etiquetas de conversación** según el último comentario de cada tarea pendiente (incluidas las respuestas del hilo de ese comentario):
  - **Esperando**: el último comentario es tuyo; estás a la espera del cliente o de un compañero.
  - **Te respondieron**: comentaste antes y alguien escribió después.
  - El filtro **Conversación** muestra solo unas u otras.
  - Los comentarios se revisan en segundo plano tras cada sincronización, en tandas de hasta 30 tareas por minuto: primero las nuevas o modificadas, y el resto cada 30 minutos. También se actualizan al abrir el detalle o al comentar desde la app.
- Los estatus se leen de cada lista (`GET /list/{id}`) y se cachean 60 min; "Completar" usa el estatus `closed` de la lista (o `done` si no existe).
- Fechas: sin hora se guardan a las 12:00:00 locales con `due_date_time: false`; con hora, el timestamp local exacto con `due_date_time: true`.
- Time tracking con `tid`; si la ClickApp no está habilitada en el Workspace, los controles se desactivan con un aviso.
- Anti-spam de notificaciones persistido en `notifications.json` (`lastDailyDigestDate`, `seenTaskIds`, llaves `upcoming:{id}:{due}` y `dueNow:{id}:{due}`).

## Datos locales

Se guardan en la carpeta `userData` de Electron (en Windows: `%APPDATA%\ClickUp Focus`): `settings.json`, `session.json`, `cache.json`, `notifications.json`, `window.json` y `token.bin` (cifrado). **Ajustes → Desconectar** borra el token y la caché.
