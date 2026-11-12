# Aprende

Aplicación web personal (una sola cuenta) para aprender cualquier tema con un método respaldado por evidencia y comprobar de verdad si se ha aprendido.

- **El modelo escribe, la app decide.** La IA genera mapas de conceptos, lecciones y preguntas; un motor determinista decide qué toca, qué cuenta como prueba y cuándo repasar.
- **Evidencia inmutable.** Cada respuesta queda en un registro que no se modifica; memoria (FSRS-7), dominio (BKT) y dificultad (Elo) se recalculan a partir de él.
- **Medición honesta.** Un banco de preguntas reservado, nunca usado en práctica, alimenta los exámenes.
- **La IA no quita el esfuerzo.** Pistas escalonadas; ver la solución anula el intento como prueba; el tutor no la entrega.
- **Cada función enlaza a su evidencia** (`docs/evidencia.md`) o se declara experimental.

## Estructura

```
apps/web        Next.js 16: interfaz, acciones de servidor, API, PWA
apps/worker     pg-boss: generación nocturna, corrección, ingesta, avisos, ajuste de FSRS
packages/learning   núcleo puro: FSRS, BKT, Elo, dominio, selector, diagnóstico, planificador, replay
packages/items      registro de 13 tipos de pregunta: esquema, corrector, verificador
packages/ai         proveedores (suscripción de Claude, API, simulado), prompts versionados, caché
packages/core       casos de uso: materias, intentos, sesiones, exámenes, tutor, informes
packages/ingest     fuentes: PDF, web y texto → pasajes con embeddings locales (pgvector)
packages/db         esquema Drizzle y migraciones
docs/               plan, evidencia y decisiones
docker/             imagen, compose, copias y despliegue
```

## Uso rápido

```bash
pnpm install
pnpm test               # 102 tests sobre PGlite: núcleo, ítems, casos de uso, ingesta, Anki, push
pnpm test:pg            # los mismos contra Postgres real con el driver de producción (antes de desplegar)
pnpm e2e:pg             # el E2E (tras pnpm build) con la web sobre ese mismo Postgres real
pnpm typecheck
pnpm check:evidence
pnpm --filter @aprende/web build && pnpm --filter @aprende/web e2e   # 14 pruebas en navegador
```

Arrancar en local sin servidor, desplegar en el NUC, activar la IA y restaurar copias: ver `.claude/skills/aprende-operacion/SKILL.md`.

## Estado y límites conocidos

Pensada para una sola persona en un servidor propio: Docker Compose (`docker/`) y acceso privado por Tailscale. La IA usa una suscripción de Claude (Agent SDK) o una clave de API; sin ninguna, funciona en modo simulado.
Las pruebas automáticas usan IA simulada. Con la IA real (suscripción) se ha pasado `ai:smoke` una vez: genera el mapa, la lección y las preguntas, las verifica a ciegas, corrige con rúbrica y el tutor no da la solución. Con material real se han probado la ingesta de un PDF y de una web (`ingest:smoke`) y la importación de 8 paquetes `.apkg` públicos. Los diagramas se dibujan en el navegador (E2E). Del push se comprueban el cifrado y la firma VAPID; la entrega en el móvil se prueba a mano. La calidad del contenido generado a la larga solo se verá con el uso.
De Anki se importa `.apkg` (solo texto: sin multimedia ni historial) y texto plano; se exporta en texto plano. Las transcripciones de vídeo se pegan, no se descargan.
La aplicación no ha sido evaluada en ningún estudio; el informe «¿Está funcionando?» compara lo previsto con lo que ocurre con tus propios datos.

## Desarrollo con Claude Code

`CLAUDE.md` y `.claude/skills/` recogen las reglas y el conocimiento del proyecto. Las skills de terceros que se usaron (Next.js, React, better-auth, Drizzle, Tailwind…) no se incluyen: `.claude/skills/SOURCES.md` dice de qué repositorio sale cada una.

## Licencia

[MIT](LICENSE).
