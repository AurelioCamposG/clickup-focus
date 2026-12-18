# SPEC: ClickUp Focus — App de Escritorio Personal

## 1. Objetivo
Construir una aplicación de escritorio minimalista y rápida diseñada **exclusivamente para gestionar mis propias tareas en ClickUp**, evitando el ruido del resto del equipo y ayudándome a no olvidar pendientes mediante bandeja del sistema, atajo global, modo compacto flotante y notificaciones nativas.

La app debe permitirme:
1. Ver **únicamente las tareas asignadas a mí** (filtradas estrictamente por mi `user_id`), excluyendo tareas de otros miembros del equipo.
2. Consultar estatus, fechas y **horas exactas de entrega**, prioridad, lista/espacio de origen, subtareas y **checklists internos**.
3. **Crear nuevas tareas** desde la app (auto-asignadas a mí por defecto) y **editar** las existentes (cambiar estatus, prioridad, fecha/hora límite, estimación de tiempo, título, descripción, checklists, comentarios y marcar como completada).
4. **Registrar y controlar tiempo trabajado (*time tracking*)** con cronómetro en vivo, entradas manuales y total acumulado del día.
5. Mantenerse presente sin estorbar: vivir en la bandeja del sistema (*System Tray*), abrirse con un atajo global y avisarme con notificaciones nativas cuando una tarea tenga hora próxima, venza hoy o me asignen una tarea nueva.

---

## 2. Stack Técnico y Arquitectura
- **Shell de escritorio:** Electron (con `contextIsolation: true`, `nodeIntegration: false` y puente seguro vía `preload.ts` + `contextBridge`).
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + `lucide-react` para íconos.
- **Almacenamiento local:** JSON persistente en `app.getPath('userData')` para configuración, caché de jerarquía/estatus, caché de tareas, estado del timer y registro de notificaciones enviadas.
- **Seguridad del token:** Guardar el Personal API Token (`pk_...`) en el proceso **Main** usando `safeStorage` de Electron cuando esté disponible (con fallback restringido solo al proceso Main). **Nunca** exponer el token al Renderer ni usar `localStorage` para él.
- **Red y CORS:** **Todas** las peticiones a la API de ClickUp se ejecutan exclusivamente desde el proceso Main de Electron mediante IPC (`ipcMain.handle` / `ipcRenderer.invoke`). Esto elimina problemas de CORS y centraliza caché y rate limits.
- **Empaquetado:** Configurar `electron-builder` en `package.json` para poder generar instalador/portable de Windows (`.exe`) o ejecutable local cuando se solicite.

---

## 3. Reglas Críticas de la API de ClickUp v2 (Leer con atención)
- **Base URL:** `https://api.clickup.com/api/v2`
- **Header de autenticación:** `Authorization: {token}` (el token personal empieza con `pk_` y **NO lleva** el prefijo `Bearer `).
- **Terminología:** En la API v2 de ClickUp, `/team` devuelve **Workspaces**.

### Endpoints de estructura y tareas
- `GET /user` → Obtener mi `user.id`, `username`, `email` y `profilePicture`.
- `GET /team` → Listar mis Workspaces (`teams[].id`, `teams[].name`).
- `GET /team/{team_id}/space?archived=false` → Listar Spaces.
- `GET /space/{space_id}/folder?archived=false` → Listar Folders (incluye sus `lists`).
- `GET /space/{space_id}/list?archived=false` → Listar Lists sin carpeta.
- `GET /folder/{folder_id}/list?archived=false` → Listar Lists dentro de una carpeta.
- `GET /list/{list_id}` → Obtener los `statuses` reales de esa lista (`status`, `color`, `type`, `orderindex`).
- `GET /team/{team_id}/task?assignees[]={my_user_id}&include_closed=false&subtasks=true&page={n}` → Obtener **solo mis tareas pendientes** (incluye `due_date`, `due_date_time`, `time_estimate`, `time_spent` y `checklists`). Paginar incrementando `page` desde `0` hasta que `last_page === true`.
- `POST /list/{list_id}/task` → Crear tarea (`name`, `description`, `assignees: [my_user_id]`, `status`, `priority`, `due_date`, `due_date_time`, `time_estimate`).
- `PUT /task/{task_id}` → Actualizar tarea (`name`, `description`, `status`, `priority`, `due_date`, `due_date_time`, `time_estimate`). Enviar `due_date: null` para quitar la fecha límite.
- `GET /task/{task_id}` → Consultar detalle completo actualizado (descripción, subtareas, `checklists`, tiempos y metadata).
- `GET /task/{task_id}/comment` y `POST /task/{task_id}/comment` → Leer y añadir comentarios rápidos (`comment_text`).

### Endpoints de Checklists internos
- `POST /task/{task_id}/checklist` → Crear checklist en una tarea (`{ name }`).
- `PUT /checklist/{checklist_id}` → Renombrar checklist (`{ name }`).
- `DELETE /checklist/{checklist_id}` → Eliminar checklist.
- `POST /checklist/{checklist_id}/checklist_item` → Crear ítem (`{ name, assignee? }`).
- `PUT /checklist/{checklist_id}/checklist_item/{checklist_item_id}` → Marcar/desmarcar o renombrar ítem (`{ name?, resolved?: boolean, assignee? }`).
- `DELETE /checklist/{checklist_id}/checklist_item/{checklist_item_id}` → Eliminar ítem.

### Endpoints de Time Tracking
- `GET /team/{team_id}/time_entries/current` → Obtener el cronómetro actualmente corriendo del usuario (o vacío si no hay ninguno).
- `POST /team/{team_id}/time_entries/start` → Iniciar cronómetro (`{ tid: task_id, description?, billable? }`). **Ojo:** el campo es `tid`, no `task_id`.
- `POST /team/{team_id}/time_entries/stop` → Detener el cronómetro activo del usuario.
- `GET /team/{team_id}/time_entries?start_date={ms}&end_date={ms}&assignee={my_user_id}` → Listar entradas de tiempo del usuario (para calcular el **total trabajado hoy** e historial). También acepta filtro por `task_id` para el historial de una tarea puntual.
- `POST /team/{team_id}/time_entries` → Crear entrada manual (`{ tid: task_id, start: ms, duration: ms, description?, billable? }`).
- `DELETE /team/{team_id}/time_entries/{timer_id}` → Eliminar una entrada de tiempo errónea.

### Edge cases obligatorios
1. **Estatus dinámicos:** No hardcodear `"to do"` ni `"complete"`. Consultar y cachear `statuses` de cada lista vía `GET /list/{list_id}`. Para "Completar/Cerrar tarea", detectar el estatus con `type === "closed"` (o `"done"` si no existe uno visible de cierre).
2. **Prioridades en API v2:** `1` = Urgente (rojo), `2` = Alta (naranja/ámbar), `3` = Normal (azul), `4` = Baja (gris), `null` = Sin prioridad.
3. **Fechas (`due_date`) y hora específica (`due_date_time`):**
   - ClickUp devuelve timestamps Unix en **milisegundos** (a veces como string numérico). Convertir siempre con `Number()`.
   - **`due_date_time === false` (solo fecha):** Tratar como fecha calendario en la zona horaria local del usuario y **no mostrar reloj**. Al guardar una fecha sin hora, enviar `due_date_time: false` con timestamp a las `12:00:00` hora local de ese día para evitar desfases de un día por conversión UTC.
   - **`due_date_time === true` (fecha + hora exacta):** Preservar y mostrar la hora local exacta (formato 12h o 24h según Ajustes). Al guardar, construir el timestamp con `new Date(year, month, day, hour, minute, 0, 0).getTime()` y `due_date_time: true`.
   - **Comparación de "Vencida" vs "Hoy":**
     - Si es solo fecha (`due_date_time === false`): es vencida cuando el día calendario local es menor al de hoy.
     - Si tiene hora (`due_date_time === true`): comparar contra `Date.now()`. Si es de hoy pero su hora ya pasó, mostrarla claramente como vencida con etiqueta tipo **"Vencida hoy • 11:00"** para no perderla de vista.
   - **Quitar hora o quitar fecha:** Pasar el toggle de hora a apagado envía `due_date_time: false` manteniendo la fecha (`12:00:00` local). Quitar toda la fecha envía `due_date: null`.
4. **Time Tracking y ClickApps:**
   - Un cronómetro en curso puede venir en `GET /time_entries/current` o en la lista con `duration` negativa; calcular el tiempo transcurrido en vivo con `Date.now() - Number(entry.start)`.
   - `time_estimate` y `time_spent` vienen en **milisegundos** (mostrar legibles como `1h 30m` o `45m`).
   - ClickUp solo permite un timer activo por usuario; si se inicia otro, el servidor detiene el anterior automáticamente, así que la UI debe sincronizar ambos estados.
   - Si el Workspace no tiene habilitada la ClickApp de Time Tracking (respuesta de error 400/403/404 específica), desactivar con elegancia los controles de timer con un aviso discreto en lugar de bloquear la app.
5. **Checklists vs Subtareas:** Los checklists internos viven dentro de `task.checklists[]` (pueden tener múltiples listas por tarea). Actualizar localmente el caché de esa tarea al crear/marcar/borrar ítems para respuesta instantánea sin recargar todas las tareas del Workspace.
6. **Rate limit y modo offline:** ClickUp limita peticiones por minuto (~100 req/min). Cachear jerarquía y `statuses` al menos 60 min (con botón "Recargar listas" en Ajustes). Si llega HTTP `429` o falla la red, aplicar backoff, conservar los datos cacheados y mostrar un indicador discreto de estado de conexión / hora de última sincronización.
7. **Privacidad "Solo lo mío":** Todas las vistas, contadores y métricas de tiempo deben mostrar únicamente datos vinculados a `my_user_id`. Nunca renderizar tareas asignadas solo a otras personas.

---

## 4. Funcionalidades Requeridas

### A. Onboarding (primer arranque)
Si no hay token guardado o la validación falla:
- Pantalla limpia que pide el **Personal API Token** (`pk_...`) con instrucciones breves (*Settings → Apps → API Token*).
- Botón **Conectar y verificar** que llama a `GET /user` y `GET /team`.
- Si hay más de un Workspace, selector de Workspace principal (cambiable en Ajustes).
- Selector de **Lista por defecto** para captura rápida de tareas.

### B. Vistas Inteligentes y Navegación Principal
Diseño **Dark Mode moderno** (estilo Linear / Raycast, alta legibilidad, contraste limpio):
- **Sidebar / Tabs superiores** con contadores en tiempo real:
  - **Vencidas** (incluye tareas vencidas por día y por hora exacta)
  - **Hoy** (ordenando primero las que tienen **hora específica** en orden cronológico y después las de solo fecha)
  - **Próximos 7 días**
  - **Sin fecha**
  - **Todas mis pendientes**
- **Resumen rápido del día** en el header/sidebar: total de **tiempo registrado hoy** (ej. `2h 15m hoy`) clicable para ver el desglose de entradas del día.
- **Barra persistente de cronómetro activo** (visible cuando hay un timer corriendo en cualquier vista o en Modo Compacto): nombre de tarea, reloj `HH:MM:SS` en vivo, botón **Detener** y clic para abrir la tarea.
- **Buscador instantáneo** por título o nombre de lista (`Ctrl+F` o `/`).
- **Filtros rápidos** combinables: Espacio/Lista, Estatus, Prioridad y toggle rápido **"Con hora"** / **"Timer activo"**.
- **Ordenamiento** configurable: Fecha y hora de entrega (más urgente primero), prioridad o última actualización.
- Cada fila/tarjeta de tarea muestra de un vistazo:
  - Píldora de **estatus** con color real de ClickUp (clic directo para cambiar estatus).
  - **Título** (e indicador sutil si es subtarea o tiene subtareas).
  - **Badge de fecha y hora:** rojo si está vencida (incluyendo hora si la tiene, ej. `Vencida hoy • 14:00`), destacado si es hoy (`Hoy • 16:30` o `Hoy`), relativo (`Mañana • 09:00`, `En 3 días`).
  - **Badge compacto de checklist** cuando la tarea tenga ítems (ej. `3/5` con barra/icono discreto).
  - **Indicador de tiempo** si tiene `time_spent`, `time_estimate` o timer activo corriendo (ej. `45m / 2h`).
  - **Icono de prioridad** y etiqueta compacta con el nombre de la lista.
  - Acciones rápidas al pasar el mouse: **Iniciar/Detener timer**, **Completar** (con toast y botón "Deshacer" durante 5 s) y **Abrir en ClickUp** (`shell.openExternal(task.url)`).

### C. Creación Rápida de Tareas (`+ Nueva tarea` o `Ctrl+N`)
Modal pensado para capturar tareas en segundos:
- **Título** con autofocus.
- **Lista destino** (preseleccionada con la Lista por defecto, buscable y agrupada por Space / Folder; opción para recordar la última usada).
- **Estatus inicial** (cargado dinámicamente de la lista elegida, preseleccionando el primero de tipo `open`).
- **Prioridad** (botones compactos: Urgente / Alta / Normal / Baja / Ninguna).
- **Fecha y hora de entrega:**
  - Atajos rápidos de fecha: `Hoy`, `Mañana`, `Próx. lunes`, `Sin fecha`.
  - Selector de calendario.
  - Toggle **"Hora específica"** (desactivado por defecto) + selector de hora y atajos rápidos (`09:00`, `12:00`, `15:00`, `18:00`, `+1h`, `+2h`).
- **Estimación de tiempo** (opcional, ej. `30m`, `1h`, `2h 30m` convertido a ms).
- **Descripción breve** (opcional) y opción para añadir **ítems de checklist inicial** tras crear la tarea.
- Checkbox **"Asignarme a mí"** marcado por defecto y ocultable bajo "Opciones".
- `Ctrl+Enter` guarda inmediatamente y actualiza la lista.

### D. Panel de Detalle de Tarea (Slide-over)
Permite gestionar la tarea completa sin salir de la app:
- Editar título y descripción (con indicador de estado guardado).
- Cambiar estatus, prioridad, **fecha + hora específica** (con botón para quitar solo la hora o quitar toda la fecha) y **tiempo estimado**.
- Ver ruta completa (`Workspace > Space > Folder > List`) y subtareas si existen.
- **Sección de Checklists internos:**
  - Ver todos los checklists de la tarea con barra de progreso (`completados / totales`).
  - Marcar/desmarcar ítems con clic (actualización optimista con rollback si falla la API).
  - Añadir ítems nuevos pulsando `Enter`, renombrar ítems o eliminarlos.
  - Crear nuevo checklist, renombrarlo o eliminarlo.
- **Sección de Tiempo trabajado (*Time Tracking*):**
  - Botón grande **Iniciar / Detener cronómetro** con reloj en vivo y campo opcional de nota/descripción para la sesión.
  - Comparativa visual **registrado vs. estimado** (si existe `time_estimate`).
  - Formulario compacto **"Añadir tiempo manual"** (fecha, duración ej. `45m` o `1h 30m`, descripción opcional, toggle `billable`).
  - Lista de entradas recientes de la tarea con opción de eliminar una entrada equivocada.
- **Comentarios:** ver historial existente y publicar un comentario nuevo.
- Botón **"Abrir en ClickUp"** para adjuntos o menciones al equipo.

### E. Funciones "Anti-Olvido" y Sincronización Local
1. **System Tray (Bandeja del sistema):**
   - Cerrar ventana (`X`) minimiza a la bandeja (opción real "Salir" en el menú contextual).
   - Menú del tray con resumen rápido (`X vencidas • Y para hoy`), estado del **timer activo** con opción de **Detener cronómetro** directamente, **Abrir**, **Nueva tarea rápida**, **Sincronizar ahora** y **Salir**.
   - Tooltip del ícono actualizado con los conteos y si hay un cronómetro en curso. Badge/punto visual cuando existan tareas vencidas o de hoy.
2. **Atajo global de teclado:** Configurable en Ajustes (por defecto `Ctrl+Shift+Space`) para mostrar/ocultar la ventana al instante desde cualquier programa.
3. **Modo Compacto / Widget y "Siempre encima" (Pin):**
   - Botón chincheta para alternar `alwaysOnTop`.
   - Vista compacta flotante enfocada en *Vencidas + Hoy* (mostrando horas exactas, mini barra del timer activo, botón rápido de play/stop y botón `+` para añadir tarea). Recordar tamaño, posición y último modo entre reinicios.
4. **Notificaciones nativas del sistema operativo (gestionadas en Electron Main):**
   - **Scheduler local cada 60 segundos** (sin llamadas extra a la API): evalúa las tareas cacheadas con `due_date_time === true` y dispara:
     - **Recordatorio previo configurable** (ej. 15 min antes; opciones: desactivado, 10, 15, 30 o 60 min).
     - **Alerta a la hora exacta** cuando llega el vencimiento y la tarea sigue abierta.
   - **Resumen diario programable** (ej. 09:00 AM, configurable): cuántas vencidas y cuántas para hoy (destacando cuántas tienen hora fija). Al hacer clic, abre la app en la vista correspondiente.
   - **Alertas de nuevas tareas asignadas:** si en un sync aparece un `task_id` mío que no estaba en caché (y no fue creado desde la app).
   - **Control estricto anti-spam:** persistir en disco `lastDailyDigestDate`, `seenTaskIds` y llaves con timestamp (`upcoming:{task_id}:{due_date}` y `dueNow:{task_id}:{due_date}`). Si se reprograma la hora de una tarea, cambia `due_date` y el recordatorio se reactiva automáticamente sin repetir alertas viejas.
5. **Sincronización automática + Inicio con el sistema:**
   - Polling configurable (5, 10, 15 o 30 min; por defecto 10 min) que actualiza tareas + estado de `time_entries/current` + tiempo trabajado hoy, más botón de refresco manual.
   - Toggle **"Iniciar con el sistema"** vía `app.setLoginItemSettings`.

### F. Pantalla de Ajustes
- Cuenta conectada (nombre, email, avatar) y botón **Desconectar / Cambiar token**.
- Workspace activo y Lista por defecto.
- Frecuencia de sincronización y botón **Recargar estructura de listas y estatus**.
- **Tiempo y formato:** formato de hora (`24h` / `12h`), habilitar/ocultar controles de *Time Tracking*, valor por defecto de `billable` para entradas nuevas.
- **Notificaciones:** resumen diario (toggle + hora), alertas de nuevas tareas, **recordatorio previo para tareas con hora** (off/10/15/30/60 min), alerta a la hora exacta y botón **Probar notificación**.
- Atajo global configurable, toggle **Iniciar con el sistema** y opción **Abrir siempre en modo compacto**.

---

## 5. Calidad de Código y Estructura Recomendada
Organizar de forma modular y tipada (TypeScript estricto):
- `electron/main.ts` — Ciclo de vida, ventana, System Tray, atajo global, IPC handlers y coordinación.
- `electron/preload.ts` — Puente IPC tipado (`window.api.*`).
- `electron/clickupClient.ts` — Cliente HTTP ClickUp API v2 (auth sin `Bearer`, paginación, jerarquía cacheada, checklists, time tracking, retry `429`).
- `electron/scheduler.ts` — Polling periódico, ticker local cada 60 s para alertas de tareas con hora exacta, resumen diario y deduplicación de notificaciones.
- `electron/store.ts` — Persistencia local segura (config, caché de tareas/listas, `seenTaskIds`, alertas enviadas, token con `safeStorage`).
- `src/types/` — Tipos compartidos para tareas, checklists, time entries, listas, estatus, filtros y configuración.
- `src/components/` — `Onboarding`, `Sidebar`, `ActiveTimerBar`, `TaskList`, `TaskRow`, `TaskDetailDrawer`, `ChecklistsSection`, `TimeTrackerSection`, `TodayTimeModal`, `QuickCreateModal`, `CompactModeView`, `SettingsModal`, `Toast`.
- `src/utils/dates.ts` — Lógica local de fechas y horas (`due_date_time` true vs false, `Vencida hoy • HH:mm`, parseo/formateo de duraciones como `1h 30m` ↔ ms, sin desfases UTC).
- Incluir `.gitignore` ignorando `node_modules`, `dist`, `release`, `.env` y archivos temporales locales.

---

## 6. Plan de Ejecución Paso a Paso
Construye la aplicación de forma incremental y verifica que no haya errores de TypeScript (`tsc --noEmit`) ni de build al cerrar cada fase:
1. **Fase 1:** Inicializar Electron + React + TypeScript + Vite + Tailwind CSS + `electron-builder` + puente IPC seguro y `store.ts`.
2. **Fase 2:** Implementar `clickupClient.ts` (auth sin `Bearer`, paginación, jerarquía cacheada, estatus dinámicos, `due_date_time`, retry `429`, endpoints de checklists y time tracking) y onboarding funcional.
3. **Fase 3:** Construir la UI principal en dark mode, vistas inteligentes (*Vencidas / Hoy / Próximas / Sin fecha / Todas*), orden cronológico para tareas con hora, filtros, buscador, creación rápida con selector de hora y estimación, panel de detalle, cambio rápido de estatus, completar con deshacer y comentarios.
4. **Fase 4:** Implementar **Checklists internos** (CRUD + barra de progreso en fila y detalle) y **Time Tracking completo** (barra persistente de timer activo, play/stop en filas y detalle, sincronización de timer externo, entrada manual, total de hoy y fallback si la ClickApp está deshabilitada).
5. **Fase 5:** Implementar funciones anti-olvido y `scheduler.ts`: System Tray con conteos y stop de timer, atajo global, modo compacto + `alwaysOnTop`, persistencia de ventana, inicio con el sistema, polling automático y notificaciones nativas (resumen diario, nuevas tareas, recordatorio previo y alerta a la hora exacta).
6. **Fase 6:** Revisión final: comprobar manejo de errores de red/token inválido, build de producción limpio y generar un `README.md` corto con comandos exactos (`npm run dev`, `npm run build`, `npm run dist`).

Comienza revisando el entorno de la carpeta actual y ejecutando la Fase 1.