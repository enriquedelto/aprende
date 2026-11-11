# Procedencia de las skills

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

## Pendientes: se escriben al empezar su fase, con la documentación oficial leída en ese momento

| Skill | Fase |
|---|---|
| Pyodide + worker JS aislado; KaTeX + mathjs | 2 |
| Embeddings locales (transformers.js) + pgvector; ingesta (PDF, URL, transcripciones) | 6 |
| PWA con serwist (service worker, cola offline, push) | 2 y 8 |
| aprende-operacion (deploy, backup, token de IA, depuración en el NUC) | 0(e) |

## Integradas en Claude Code (no se copian)
`claude-api` (Agent SDK y API), `dataviz`, `skill-creator`, `code-review`, `security-review`.

Next.js genera además `AGENTS.md` con la documentación empaquetada (`next/dist/docs/`) al ejecutar `next dev`.
Actualizar: volver a descargar del origen y revisar el diff antes de sustituir.
