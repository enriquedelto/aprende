---
name: aprende-operacion
description: Cómo ejecutar, probar, desplegar y mantener Aprende — modo local sin servidor, tests y E2E, despliegue en el NUC con Docker, token de IA de la suscripción, copias de seguridad, tareas en segundo plano y diagnóstico. Úsala cuando haya que arrancar la app, lanzar pruebas, desplegar, activar la IA, restaurar una copia, o cuando algo no funcione en producción (no se genera contenido, no llegan avisos, el worker falla).
---

# Operación de Aprende

En Git Bash, Node no está en el PATH: `export PATH="/c/Program Files/nodejs:/c/Users/tu-usuario/AppData/Roaming/npm:$PATH"`.
Para escribir archivos con comillas o barras invertidas usa la herramienta de escritura, no heredocs: el shell las altera.

## Comprobaciones

| Qué | Comando (raíz del repo) |
|---|---|
| Tests unitarios y de integración (BD en memoria, IA simulada) | `pnpm test` |
| Tipos de todos los paquetes | `pnpm typecheck` |
| Cada función enlaza a su evidencia | `pnpm check:evidence` (`--write` tras editar `docs/evidencia.md`) |
| E2E en el navegador | `pnpm --filter @aprende/web build && pnpm --filter @aprende/web e2e` |

El E2E levanta la app compilada sobre una base embebida (PGlite) con IA simulada en el puerto 8141; no necesita Docker ni toca nada compartido. Cada pasada empieza con la base vacía.

## Modo local (sin servidor)

```bash
cd apps/web
export DATABASE_URL="pglite:./.data/local" BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET=<aleatorio> AI_BACKEND=mock
pnpm --filter @aprende/db migrate && pnpm build && pnpm start
```

- La ruta de `pglite:` debe ser relativa o de Windows (`C:/…`); una ruta de Git Bash (`/c/…`) crea `C:\c\…`.
- Un solo proceso: sin worker ni cola. El contenido se genera con el botón «Generar ahora» y las respuestas abiertas con «Corregir ahora».
- Hacer copia = copiar la carpeta con la app parada.

## Despliegue en el NUC

Antes de desplegar, mira el disco: `ssh nuc 'df -h ~ | tail -1; docker system df'`. La imagen ocupa unos 3 GB y el build necesita margen; con menos de ~10 GB libres no despliegues sin acordarlo.

1. Primera vez: en el NUC, `~/aprende/docker/.env` a partir de `.env.example` (permisos 600). Los secretos solo viven ahí.
2. Desde el PC: `docker/deploy.sh` (copia `HEAD`, construye con `nohup`, log en `~/aprende/deploy.log`).
3. La web queda en `127.0.0.1:8140`. Publicarla en la tailnet: `sudo tailscale serve --bg --https=8440 http://127.0.0.1:8140`. `BETTER_AUTH_URL` debe ser exactamente esa URL: las llaves de acceso quedan atadas al dominio.
4. Crea la cuenta enseguida (o fija `ADMIN_EMAIL`): la primera cuenta es la única.

Servicios: `postgres` (imagen `pgvector/pgvector:pg16`), `migrate`, `web`, `worker`, `backup`.

Antes de desplegar, ejecuta `pnpm test:pg`. Levanta un Postgres desechable en el NUC (solo en `127.0.0.1:55432`), abre un túnel SSH, pasa toda la batería con postgres-js y lo borra al acabar. El 2026-11-11, un `Date` dentro de `sql\`\`` pasaba en PGlite y rompía las sesiones en producción.

`pnpm e2e:pg` hace lo mismo con la batería de Playwright: la web compilada (`pnpm build` antes) arranca contra ese Postgres desechable. Úsalo cuando cambies consultas que solo recorre la interfaz.

El disco del NUC va justo (unos 11 GB libres el 2026-11-11) y cada build deja 8–10 GB de caché. Si el log acaba en `no space left on device`:
1. `docker builder prune -af` (el usuario ya lo aprobó).
2. Comprueba si la imagen llegó a construirse, por ejemplo con `docker run --rm --entrypoint grep aprende-app:latest -n "<cambio>" /app/...`.
3. Si está, `cd ~/aprende/docker && APP_VERSION=<commit> docker compose up -d --remove-orphans`; si no, vuelve a desplegar.

El SSH de `deploy.sh` a veces se corta mientras espera. La build sigue con `nohup`, así que mira `~/aprende/deploy.log` antes de relanzarla.

## IA

- `bash docker/set-ai-token.sh` guarda el token de `claude setup-token` en el `.env` del NUC y lanza `ai:check`. Nunca busques ni copies credenciales de otras apps.
- `pnpm --filter @aprende/worker ai:smoke`: el flujo completo una vez con la IA real sobre una base en memoria (mapa → lección y preguntas → verificación a ciegas → rúbrica buena/mala → tutor al que se le pide la respuesta). Son ~11 peticiones, ~30k tokens y unos 3 minutos. Pasó el 2026-11-11.
- `pnpm --filter @aprende/worker ingest:smoke <archivo.pdf | https://…> "<consulta>"`: ingiere una fuente real con el modelo de embeddings real sobre una base en memoria y busca en ella. El 2026-11-11, un PDF de arXiv de 15 páginas dio 57 pasajes en 10 s, y una consulta en español encontró el pasaje exacto en inglés.
- Push: `apps/worker/test/push.test.ts` descifra lo que enviaría el worker con las claves del navegador y verifica la firma VAPID. Lo único que no cubre es la entrega del servicio push real al móvil: se prueba con Ajustes → recordatorios en el teléfono.
- En desarrollo, `AI_LOCAL_LOGIN=1` usa la sesión de Claude Code ya iniciada en la máquina (D22). Pon `AI_SANDBOX_DIR` en una carpeta vacía y `AI_DEBUG=1` para ver herramientas y tokens de cada llamada. La primera llamada de un arranque en frío llegó a contar ~56k tokens; las siguientes, ~1,2k.
- Cada llamada a la suscripción tiene un límite de 6 minutos (`AI_TIMEOUT_MS`) y hasta 6 turnos. Una llamada buena usa 2 turnos, y cada salida que no cumple el esquema gasta uno más. Con 3 turnos, un reintento ocasional en la generación de preguntas acababa en `error_max_turns`; pasó una vez en el NUC el 2026-11-11. Sin límite de tiempo, una llamada colgada retenía un job o una petición: un smoke local se quedó 53 minutos parado.
- `AI_BACKEND`: `subscription` | `api` | `mock`. Modelos: `AI_MODEL_DESIGN` (mapa, lecciones, preguntas) y `AI_MODEL_FAST` (verificación, corrección, tutor).
- La suscripción comparte límite con Claude Code. Por eso: generación de madrugada (03:30), caché por hash en `generation_runs`, tope diario en Ajustes. Un `rate_limit` no se reintenta: el job queda «aplazado» y lo retoma la siguiente pasada.

## Tareas del worker (hora de Madrid)

| Job | Cuándo | Qué hace |
|---|---|---|
| `content.nightly` | 03:30 | Lección y preguntas de los conceptos más próximos sin contenido |
| `content.concept` | al crear materia o pedirlo | Lo mismo para un concepto |
| `grade.pending` | cada 10 min | Corrige respuestas abiertas con su rúbrica |
| `source.ingest` | al añadir una fuente | Extrae, trocea y vectoriza |
| `fsrs.optimize` | día 1, 05:00 | Ajusta FSRS si hay ≥ 400 repasos |
| `reminders.tick` | cada 15 min | Aviso push de estudio |
| `summary.weekly` | domingo 20:00 | Resumen semanal |
| `backup.check` | 06:00 | Anota la última copia |

Estado: Ajustes → «Tareas en segundo plano», o `docker compose logs -f worker`.

## Copias

Diaria en `data/backups/aprende-AAAA-MM-DD.dump` (14 días) más `uploads-*.tar`; snapshot `premigrate-*.dump` antes de cada migración; prueba de restauración los domingos (`restore-test.json`).
Restaurar: `docker compose stop web worker && docker compose exec -T postgres pg_restore -U aprende -d aprende --clean --if-exists < data/backups/<fichero>.dump && docker compose start web worker`.
Tras restaurar o cambiar parámetros, el estado derivado se puede recalcular desde el registro: botón «Recalcular» en el informe de cada materia.

## Diagnóstico

| Síntoma | Mirar |
|---|---|
| No aparece contenido | Ajustes → peticiones de IA de hoy y tareas; `ai:check`; ¿límite de la suscripción? |
| Sesión vacía («nada pendiente») | Conceptos sin contenido, o prerrequisitos sin demostrar |
| Pregunta dudosa | Revisión: cuarentena y avisos |
| No llegan avisos | Claves VAPID en `.env`, permiso del navegador, recordatorio activado, app servida por HTTPS |
| Fuente en «Error» | El mensaje lo dice: PDF escaneado, página sin texto o dirección de la red interna (bloqueada a propósito) |
| Una consulta se queda colgada en modo local | Dentro de `db.transaction` solo se usa `tx`; leer con `db` ahí bloquea PGlite |
