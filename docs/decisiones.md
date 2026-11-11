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
