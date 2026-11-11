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
pnpm test               # 95 tests: núcleo, ítems, casos de uso, ingesta
pnpm typecheck
pnpm check:evidence
pnpm --filter @aprende/web build && pnpm --filter @aprende/web e2e   # 12 pruebas en navegador
```

Arrancar en local sin servidor, desplegar en el NUC, activar la IA y restaurar copias: ver `.claude/skills/aprende-operacion/SKILL.md`.

## Estado y límites conocidos

Lo que está comprobado con pruebas automáticas usa IA simulada. Queda por comprobar con uso real: la calidad del contenido generado con la suscripción, el despliegue en Docker, los avisos push, la ejecución de ejercicios de código en el navegador (Python con Pyodide) y los diagramas.
No se admiten archivos `.apkg` de Anki (sí su exportación en texto), ni se descargan transcripciones de vídeo (se pegan).
La aplicación no ha sido evaluada en ningún estudio; el informe «¿Está funcionando?» compara lo previsto con lo que ocurre con tus propios datos.
