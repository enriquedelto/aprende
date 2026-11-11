---
name: pg-boss
description: Colas y tareas programadas con pg-boss sobre PostgreSQL en apps/worker. Úsala al crear o cambiar un job, una cola, un cron, reintentos o la concurrencia, al lanzar trabajos a mano en producción o al depurar un job que no corre, falla o se repite.
---

# pg-boss en este proyecto

Patrón tomado del worker de Nutria (`C:\Users\tu-usuario\proyectos\nutria\apps\worker\src\main.ts`), que lleva en producción desde 2026-11-08. La versión instalada puede diferir: comprueba los tipos de `node_modules/pg-boss` antes de usar una opción que no aparezca aquí.

## Estructura

- `packages/core` declara `JOBS` (nombres), `JobPayloads` (tipos por job) y `SCHEDULES` (`{ name, cron }`).
- `apps/worker/src/handlers.ts` asocia cada job a su función. **La lógica vive en los paquetes**, el worker solo cablea, registra y reparte.
- `apps/worker/src/main.ts` arranca: `boss.start()` → `createQueue` por cada job → `schedule` por cada cron → `work` por cada handler.

```ts
const boss = new PgBoss({ connectionString: url, schema: 'pgboss', application_name: 'aprende-worker' })
boss.on('error', (e) => log.error('pg-boss', { error: e.message }))
await boss.start()
await boss.createQueue(name, { retryLimit: 2, retryDelay: 30, retryBackoff: true, expireInSeconds: 15 * 60 })
await boss.schedule(name, cron, {}, { tz: 'Europe/Madrid' })
await boss.work(name, { localConcurrency: 4 }, async (jobs) => { for (const job of jobs) await handler(job.data, { db, boss, signal: job.signal }) })
```

## Reglas y porqués

- **Las colas hay que crearlas** antes de enviar o trabajar; un `send` a una cola inexistente falla.
- **El handler recibe un array** de jobs.
- **Idempotencia**: un job puede ejecutarse más de una vez (reintento, reinicio). Los jobs de generación comprueban `generation_runs` por hash de entrada antes de llamar al LLM, porque repetir una llamada gasta cuota de la suscripción.
- **Trabajos de IA**: concurrencia 1 y `expireInSeconds` largo. El límite de la suscripción dura horas, así que un error `rate_limit` **no se reintenta**: el job se reprograma para más tarde y se anota en `ai_usage`.
- **Presupuesto**: antes de cada llamada, el job consulta el presupuesto diario de IA y se detiene si está agotado.
- **Cron en `Europe/Madrid`**; la generación en lote va de madrugada.
- **Logs sin datos personales**: resume el error (causa raíz, sin SQL ni parámetros).
- **Apagado limpio**: `boss.stop({ graceful: true, timeout: 30_000 })` en SIGTERM/SIGINT, luego cerrar la BD.
- Usa `job.signal` para cancelar llamadas largas.

## Lanzar un job a mano en producción

Copia un script `tsx` temporal al contenedor del worker con `docker compose cp` y ejecútalo con `./node_modules/.bin/tsx` (con `npx tsx` la salida se pierde entre avisos de npm); dentro, `PgBoss.send(nombre, payload)`.

## Depuración

- No corre: ¿existe la cola?, ¿está el worker levantado?, ¿el cron tiene `tz`?
- Se repite: falta idempotencia o `expireInSeconds` es menor que la duración real.
- Estado de los jobs: tablas del esquema `pgboss`.
