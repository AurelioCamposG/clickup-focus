# ClickUp Focus: instrucciones para el agente

- `SPEC.md` es la fuente de verdad funcional; respeta sus reglas de la API de ClickUp v2 (auth sin `Bearer`, red solo en Main vía IPC, `tid` en time tracking, estatus dinámicos, filtro por `user_id`).
- Antes de dar un cambio por terminado: `npx tsc --noEmit` y `npm run build` sin errores.

## Cada nueva versión (obligatorio)

Siempre que se publique una versión nueva, haz todo esto sin que haga falta pedirlo:

1. Subir la versión en `package.json` según SemVer (patch = correcciones, minor = funcionalidades, major = incompatibles).
2. Documentarla: entrada nueva en `CHANGELOG.md` (Añadido / Cambiado / Corregido) con la fecha, más el enlace de la etiqueta al pie; actualizar `README.md` si cambian el uso, los comandos o la arquitectura.
3. Verificar con `npm run build` (y `npm run dist` si se va a instalar).
4. Commit `Release vX.Y.Z`, etiqueta anotada `vX.Y.Z` y `git push origin main --follow-tags` a https://github.com/AurelioCamposG/clickup-focus (repo privado).

Los instaladores de `release/` no se suben al repositorio (están en `.gitignore`).
