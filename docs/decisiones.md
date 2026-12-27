# Decisiones

Registro breve de decisiones de arquitectura. Un cambio de esquema o de política se añade aquí.

| N.º | Fecha | Decisión | Motivo |
|---|---|---|---|
| D01 | 2026-11-11 | Construir desde cero, sin fork | Código propio; se toman ideas de terramentor, tutor-mcp, OATutor, OpenTutor, Bloom, claude-teacher-plugin |
| D02 | 2026-11-11 | Mismo stack que Nutria (Next.js 16, pnpm, Postgres, Drizzle, pg-boss, better-auth) | Probado en producción en el NUC; skills y patrones reutilizables |
| D03 | 2026-11-11 | El modelo escribe, la app decide | Decisiones auditables y reproducibles; el LLM no registra evidencia |
| D04 | 2026-11-11 | Intentos append-only; FSRS/BKT/Elo son estado derivado recalculable | Permite cambiar de algoritmo sin perder historia |
| D05 | 2026-11-11 | La tarjeta FSRS es el objetivo, con variantes rotatorias | Se recuerda la idea y no el enunciado |
| D06 | 2026-11-11 | Banco de ítems reservado, nunca usado en práctica | Medición honesta de retención y transferencia |
| D07 | 2026-11-11 | IA con la suscripción de Claude, contenido pregenerado en lote | El límite se comparte con Claude Code; la sesión no depende del LLM en vivo |
| D08 | 2026-11-11 | Tipos de ítem y actividades como registros | Añadir tipos sin migraciones |
| D09 | 2026-11-11 | Acceso por Tailscale, con cuenta única | Privado; publicar por Caddy es opcional |
| D10 | 2026-11-11 | Código de ejercicios ejecutado en el navegador | Sin riesgo para el servidor |
| D11 | 2026-11-11 | No se citan tamaños de efecto en la app | Solo se verificó la bibliografía, no el contenido de cada artículo |
| D12 | 2026-11-11 | Las tarjetas propias son ítems con origen `user`, sin tabla aparte | Se programan y miden igual que el resto |
| D13 | 2026-11-11 | El registro de evidencia se genera de `docs/evidencia.md` a código (`evidence-rows.ts`), sin tabla | Una sola fuente de verdad, comprobada por `pnpm check:evidence` |
| D14 | 2026-11-11 | El servidor MCP es una ruta de la web (`/api/mcp`) con token, no un paquete | Menos piezas; no puede registrar respuestas ni ver el banco reservado |
| D15 | 2026-11-11 | Anki: se importa `.apkg` y texto plano; se exporta en texto plano | El paquete se lee con `node:sqlite`, `zlib` (zstd) y `fflate`, sin dependencias nativas. Solo texto: ni multimedia ni historial de repasos (la memoria se mide desde cero con los intentos propios). Exportar `.apkg` exigiría escribir el esquema interno de Anki; el texto plano lo importa Anki sin pérdida para lo que se exporta |
| D16 | 2026-11-11 | Modo local con PGlite (`DATABASE_URL=pglite:…`) | Probar y ejecutar E2E sin servidor ni Docker |
| D17 | 2026-11-11 | «Retenido» exige un repaso espaciado superado después de demostrar | Que la práctica caiga en días distintos no es retención |
| D18 | 2026-11-11 | Práctica de consolidación y comprobación en la misma sesión al cruzar el umbral | Esperar a que venzan los repasos retrasaba semanas el desbloqueo |
| D19 | 2026-11-11 | Las URL de fuentes no pueden apuntar a la red interna, ni por redirección | El servidor vive en la red de casa |
| D20 | 2026-11-11 | Transcripciones de vídeo pegadas a mano | La descarga automática es frágil; no se promete lo que no se hace |
| D21 | 2026-11-11 | Las subidas van por route handlers y `proxyClientMaxBodySize` = 105 MB | Las server actions cortan en 1 MB y, con `proxy.ts`, Next trunca sin avisar los cuerpos de más de 10 MB |
| D22 | 2026-11-11 | `AI_LOCAL_LOGIN=1` usa la sesión de Claude Code ya iniciada en la máquina, solo en desarrollo | Probar con IA real (`ai:check`, `ai:smoke`) sin leer ni copiar ningún token |
| D23 | 2026-12-27 | «Estudiar» retoma la última sesión a medias de la materia si empezó hace menos de 12 horas; pedir «Solo 5 minutos» empieza otra. Una sesión sin preguntas no se guarda | Cada pulsación creaba una sesión nueva. Pasadas 12 horas lo que toca ha cambiado y conviene rehacer la cola; las antiguas quedan como estaban |
