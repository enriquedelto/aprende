---
name: ts-fsrs
description: Repaso espaciado con ts-fsrs v6 (FSRS-7) y el optimizador @open-spaced-repetition/binding. Úsala siempre que vayas a programar repasos, calcular intervalos o recuperabilidad, guardar o leer estado de tarjetas y registros de repaso, deshacer un repaso, reconstruir estado desde el historial u optimizar parámetros; también si ves código con la API antigua (createEmptyCard, f.next, f.repeat, due, last_review). La API v6 es distinta de la v5 que probablemente recuerdas.
---

# ts-fsrs v6 / FSRS-7

Fuente: README de `open-spaced-repetition/ts-fsrs`, `packages/fsrs`, `packages/binding` y guía de migración, leídos el 2026-11-11. Si algo no cuadra con los tipos instalados, mandan los tipos: consulta `node_modules/ts-fsrs` y https://open-spaced-repetition.github.io/ts-fsrs/ antes de improvisar.

## Lo esencial

- `ts-fsrs` v6 y el binding exigen **Node ≥ 24**. La versión de la librería (v6) y la del modelo (FSRS-7 por defecto) son independientes.
- `DefaultScheduler()` es **asíncrono**. Créalo una vez y reutilízalo.
- `review()` no muta: devuelve `{ card, revlog }`. Hay que **guardar los dos** en la misma transacción.

```ts
import { DefaultScheduler, Rating } from 'ts-fsrs'

const scheduler = await DefaultScheduler({ /* version: 'FSRS-7', desiredRetention, maximumInterval, enableFuzz, enableShortTerm, learningSteps, relearningSteps, weights */ })
const card = scheduler.newCard({ now })
for (const { grade, card: c, revlog } of scheduler.preview({ card, now })) { /* los 4 resultados posibles */ }
const { card: next, revlog } = scheduler.review({ card, grade: Rating.Good, now })
```

Nombres en camelCase (`desiredRetention`, no `request_retention`).

## Tipos

- **Card**: `cardId`, `stability`, `difficulty`, `dueAt: Date`, `lastReviewAt: Date | null`, `reps`, `learningStep`, `scheduledDays`, `lapses`, `state`, `scheduleStatus: "new" | "learning" | "review"`. En FSRS-7 el estado de memoria incluye además `stabilityFast`.
- **Revlog**: los mismos campos de planificación **antes** del repaso, más `reviewTime: Date` y `rating`.
- **Rating**: Manual 0, Again 1, Hard 2, Good 3, Easy 4. **State**: New 0, Learning 1, Review 2, Relearning 3.
- `cardId` debe ser estable entre la tarjeta y sus logs. En este proyecto la tarjeta es el **objetivo**, no el ítem: `cardId` = id del objetivo.

## Persistencia

- Guarda cada campo en su columna (fechas como `timestamptz`), no un JSON opaco: hace falta consultar `dueAt`.
- Al leer, convierte a `Date` y valida en la frontera (Zod). Un `dueAt` como string rompe los cálculos sin avisar.
- No existe `elapsed_days`: el tiempo transcurrido se calcula con `scheduler.chrono.difference(desde, hasta)`. FSRS-7 usa días fraccionarios.
- Guarda con cada revlog la versión del modelo y de los pesos usados; sin eso no se puede auditar ni reoptimizar.

## Recuperabilidad e intervalos

```ts
const elapsed = scheduler.chrono.difference(card.lastReviewAt, now)
const r = scheduler.model.forgettingCurve({ stability, stabilityFast, difficulty }, elapsed) // 0..1
scheduler.nextInterval(memoryState, desiredRetention, context) // aplica las políticas, no avanza la tarjeta
```

Pasa el estado completo: en FSRS-7 faltar `stabilityFast` da resultados erróneos.

## Deshacer, olvidar, reconstruir

- `scheduler.rollback({ card, revlog })` restaura el estado previo (necesita un revlog v6).
- `scheduler.forget({ card, now })` devuelve solo la tarjeta; registra tú la acción manual.
- `Reschedule.replay()` (de `ts-fsrs/reschedule`) reconstruye la memoria desde el historial. Es la base de `packages/learning/replay`: tras cambiar pesos o versión, se recalcula todo desde `review_logs`.
- FSRS-7 usa 34 pesos. No reutilices vectores de FSRS-6 (21) ni derives `stabilityFast` de `stability` con un factor: reconstruye desde el historial.

## Optimizar parámetros (`@open-spaced-repetition/binding`, beta pública)

```ts
import { computeParameters, convertCsvToFsrsItems } from '@open-spaced-repetition/binding'
const items = convertCsvToFsrsItems(csvBuffer, 4 /* hora de cambio de día */, 'Europe/Madrid', 'FSRS-7')
const parameters = await computeParameters(items, { enableShortTerm: true, modelVersion: 'FSRS-7', numRelearningSteps: 1, timeout: 500, progress: (c, t) => {} })
```

- Misma `modelVersion` en las dos llamadas. Zona horaria IANA para respetar el horario de verano.
- Se ejecuta en el **worker** (job), no en la web. En Next añade el paquete a `serverExternalPackages`.
- La documentación no fija un mínimo de repasos ni describe las columnas del CSV: léelas en el paquete instalado antes de escribir el exportador, y no reoptimices con pocos datos (el plan exige volumen suficiente y guardar cada resultado versionado en `fsrs_params`).

## Errores típicos

- Usar la API v5 (`createEmptyCard`, `f.next`, `f.repeat`, `{ card, log }`).
- Olvidar `await` en `DefaultScheduler()`.
- Calificar el repaso con la nota del ítem sin más: la conversión acierto/confianza/pistas → `Rating` vive en `packages/learning` y es única.
- Activar `enableFuzz` en tests: usa reloj fijo y fuzz desactivado para resultados deterministas.
