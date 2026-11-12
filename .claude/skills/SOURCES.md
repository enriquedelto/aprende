# Procedencia de las skills

> En el repositorio público solo están las propias. Las de terceros se descargan de su origen (tabla siguiente) en `.claude/skills/<nombre>/`; `.gitignore` las deja fuera.

## Copiadas de `proyectos/nutria/.claude/skills` el 2026-11-11 (descargadas y revisadas allí el 2026-11-08)

| Skill(s) | Origen | Tipo |
|---|---|---|
| next-dev-loop, next-cache-components-adoption, next-bundle-optimizer | vercel/next.js `canary/skills` | oficial |
| react-best-practices, composition-patterns, web-design-guidelines | vercel-labs/agent-skills | oficial (Vercel) |
| better-auth-best-practices, better-auth-create-auth, better-auth-security | better-auth/skills | oficial |
| shadcn | shadcn-ui/ui `skills/shadcn` | oficial |
| postgres-best-practices | supabase/agent-skills | oficial (Supabase, Postgres genérico; cubre pgvector) |
| frontend-design, webapp-testing, mcp-builder | anthropics/skills | oficial (Anthropic) |
| playwright-cli | microsoft/playwright-cli | oficial |
| drizzle-orm, tailwind, vitest-testing, zod-validation | oakoss/agent-skills | comunitaria (revisada) |

Conservan los cambios locales de Nutria (`web-design-guidelines` con `guidelines.md` local; `drizzle-orm` sin recomendaciones de instalar otras skills). Pendiente: comparar con el origen por si hay versión nueva.

## Propias (escritas el 2026-11-11)

| Skill | Basada en |
|---|---|
| ts-fsrs | README de open-spaced-repetition/ts-fsrs, `packages/fsrs`, `packages/binding` y guía de migración v5→v6, leídos ese día |
| pg-boss | Uso real en `nutria/apps/worker/src/main.ts` |
| pedagogia-evidencia | Plan aprobado y `docs/evidencia.md` |
| nuevo-tipo-de-item | Arquitectura del plan (registro de tipos) |
| prompts-de-generacion | `nutria/packages/ai/src` y plan |

Son borradores sin pasar por pruebas de evaluación de skills; se afinan con el uso.

| ingesta-embeddings | Documentación de Transformers.js (API de pipelines) y README de unpdf, leídos el 2026-11-11; comprobado con el modelo real en local |
| aprende-operacion | Scripts de `docker/` (adaptados de Nutria) y lo aprendido al montar el proyecto |

| anki-apkg | Formato leído en ankitects/anki (`package/meta.rs`, `schema11.sql`, `schema15_upgrade.sql`) y documentación de Node `node:sqlite` y `zlib`, el 2026-11-11; probado con paquetes sintéticos y con 8 `.apkg` reales de GitHub (formatos anki2, anki21 y anki21b) |
| navegador-codigo-mates | Guía de Pyodide para web workers, seguridad de mathjs y clase Serwist, leídas el 2026-11-11; ejecutores comprobados en navegador (`e2e/navegador.spec.ts`). KaTeX y Mermaid: solo API básica, sin leer su documentación |

## Integradas en Claude Code (no se copian)
`claude-api` (Agent SDK y API), `dataviz`, `skill-creator`, `code-review`, `security-review`.

Next.js genera además `AGENTS.md` con la documentación empaquetada (`next/dist/docs/`) al ejecutar `next dev`.
Actualizar: volver a descargar del origen y revisar el diff antes de sustituir.
