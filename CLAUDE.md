# Aprende

App web personal (usuario único) de aprendizaje y evaluación adaptativos basados en evidencia. Plan completo en `docs/plan.md`; evidencia en `docs/evidencia.md`; decisiones en `docs/decisiones.md`.

## Reglas de trabajo
- **Antes de tocar una tecnología, carga su skill** (`.claude/skills/`, procedencia en `SOURCES.md`). Si no hay skill para ella, lee la documentación oficial y créala antes de escribir código.
- Antes de diseñar o cambiar algo que afecte a cómo se aprende o se evalúa, carga `pedagogia-evidencia`. Sus invariantes no se negocian.
- Next.js 16: lee `node_modules/next/dist/docs/` antes de escribir; la API difiere de la conocida.
- El esquema de datos está cerrado en el plan; un cambio de esquema se anota en `docs/decisiones.md`.
- La lógica vive en `packages/*` (pura y con tests); `apps/web` y `apps/worker` solo cablean.
- Antes de desplegar, `pnpm test:pg`: PGlite (el de `pnpm test`) acepta cosas que el driver de producción rechaza. Por ejemplo, un `Date` dentro de un fragmento `sql\`\`` rompió las sesiones de estudio el 2026-11-11. Compara fechas con `gte`/`lte` sobre la columna.
- El registro de intentos es append-only; el estado derivado se recalcula con `packages/learning/replay`.
- La IA usa la suscripción de Claude y comparte límite con Claude Code: caché, lotes y presupuesto. No buscar ni copiar credenciales de otras apps.

## Entorno
- En Windows, si Node no está en el PATH de Git Bash: `export PATH="/c/Program Files/nodejs:$(cygpath "$APPDATA")/npm:$PATH"`.
- Proyecto hermano con el mismo stack y patrones reutilizables: Nutria (`../nutria`).
- Despliegue en un servidor propio (`ssh nuc` en el original), Docker; acceso por Tailscale.
- Las skills de terceros de `SOURCES.md` no están en el repo: descárgalas de su origen antes de usarlas.
