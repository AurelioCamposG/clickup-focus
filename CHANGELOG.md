# Changelog

Todos los cambios relevantes de ClickUp Focus. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado [SemVer](https://semver.org/lang/es/):

- **MAJOR** (2.0.0): cambios incompatibles (p. ej. datos locales que requieren reconfigurar).
- **MINOR** (1.1.0): funcionalidades nuevas compatibles.
- **PATCH** (1.0.1): correcciones de errores.

## [Sin publicar]

### Cambiado
- `npm run dist` vacía `release/` tras compilar y antes de empaquetar, para que solo quede el instalador de la versión actual.

## [1.2.0] - 2026-12-18

### Añadido
- Etiquetas de conversación en cada tarea pendiente: **Esperando** (el último comentario es tuyo) y **Te respondieron** (comentaste y alguien escribió después), con el autor y la fecha en el tooltip. Tienen en cuenta las respuestas en el hilo del último comentario.
- Filtro **Conversación**: Todas / Esperando respuesta / Te respondieron.

### Cambiado
- Tras cada sincronización se revisan los comentarios en segundo plano, en tandas de hasta 30 tareas por minuto (primero las nuevas o modificadas; el resto cada 30 min), sin bloquear la carga de tareas.
- El botón "Limpiar filtros" restablece todos los filtros, incluido el nuevo.

## [1.1.0] - 2026-12-18

### Añadido
- Pestaña **Cerradas (7 días)**: tus tareas cerradas (estatus `closed` o `done`) en los últimos 7 días, separadas de las pendientes, ordenadas por fecha de cierre ("Cerrada hoy • 14:20", "Cerrada ayer", "Cerrada 12 dic").
- Al completar una tarea pasa al instante a "Cerradas"; al reabrirla (o deshacer) vuelve a pendientes.

### Cambiado
- La sincronización hace una consulta adicional de tareas cerradas actualizadas en los últimos 7 días; si falla, se conservan las cerradas en caché sin afectar a las pendientes.

## [1.0.0] - 2026-12-18

### Añadido
- Onboarding con Personal API Token (`pk_...`), selección de Workspace y lista por defecto.
- Vistas inteligentes: Vencidas, Hoy, Próximos 7 días, Sin fecha y Todas, con contadores en tiempo real.
- Buscador instantáneo (`Ctrl+F` / `/`), filtros combinables (Espacio/Lista, Estatus, Prioridad, Con hora, Timer activo) y ordenamiento configurable.
- Creación rápida (`Ctrl+N`) con estatus dinámicos, prioridad, fecha y hora específica, estimación, descripción y checklist inicial.
- Panel de detalle: edición de título, descripción, estatus, prioridad, fecha/hora y estimación; ruta completa, subtareas y comentarios.
- Checklists internos: crear, renombrar y eliminar checklists e ítems, con actualización optimista.
- Time tracking: cronómetro en vivo, barra persistente del timer activo, entradas manuales, historial y total de hoy; degradación si la ClickApp no está habilitada.
- Bandeja del sistema con conteos y control del timer, atajo global (`Ctrl+Shift+Space`), modo compacto flotante y "Siempre encima".
- Notificaciones nativas: resumen diario, nuevas tareas asignadas, recordatorio previo y alerta a la hora exacta, con anti-spam persistente.
- Sincronización automática configurable, indicador de conexión y modo offline con caché.
- Instalador NSIS y ejecutable portable para Windows.

[1.2.0]: https://github.com/AurelioCamposG/clickup-focus/releases/tag/v1.2.0
[1.1.0]: https://github.com/AurelioCamposG/clickup-focus/releases/tag/v1.1.0
[1.0.0]: https://github.com/AurelioCamposG/clickup-focus/releases/tag/v1.0.0
