---
name: pedagogia-evidencia
description: Reglas pedagógicas del proyecto Aprende y la evidencia que las respalda. Cárgala antes de diseñar o cambiar cualquier cosa que afecte a cómo se aprende o se evalúa — sesiones, selector, lecciones, tutor, pistas, feedback, tipos de ítem, criterios de dominio, exámenes, panel, recordatorios, prompts que generan contenido — y cuando alguien proponga una función nueva "para aprender mejor", aunque no mencione la pedagogía.
---

# Pedagogía basada en evidencia

La fuente de verdad es `docs/evidencia.md` (decisión → cita con DOI → confianza → dónde se implementa). Esta skill es su resumen operativo. Si una cita está marcada como pendiente de verificar, no la muestres en la app como hecho.

## Invariantes (los comprueban tests; romperlos rompe la razón de ser de la app)

1. **El modelo escribe, la app decide.** El LLM genera y explica; qué toca, qué cuenta como prueba y cuándo repasar lo decide `packages/learning`, de forma determinista y explicable.
2. **La IA no entrega la solución antes del esfuerzo.** Pistas escalonadas tras un intento. "Ver solución" es una acción explícita, queda registrada y ese intento no cuenta como prueba. Motivo: un asistente que da respuestas mejora la práctica y empeora el examen sin ayuda (Bastani 2025).
3. **Solo la evidencia verificada sube el dominio.** Cuenta el intento corregido; con pistas cuenta menos; el chat con el tutor nunca cuenta.
4. **Saltado no es sabido.** Es un estado propio.
5. **Dominio** = BKT alto + mastery check sin ayuda + al menos un repaso espaciado superado. "Profundo" exige además una sonda de transferencia.
6. **El registro de intentos es inmutable.** El estado (FSRS, BKT, Elo) es derivado y se recalcula.
7. **Los ítems reservados para examen no aparecen nunca en práctica**, o la medición deja de ser honesta.
8. **La tarjeta de repaso es el objetivo, no el enunciado**: rotan variantes para recordar la idea y no la pregunta.
9. **Toda función enlaza a una fila de `docs/evidencia.md` o se marca "experimental".**

## Qué hacer y qué no

| Hacer | Por qué | No hacer |
|---|---|---|
| Terminar cada unidad con recuperación activa | Utilidad alta (Dunlosky 2013) | Actividades de releer, subrayar o resumir |
| Espaciar con FSRS y retención objetivo | Espaciado, utilidad alta | Repasos en bloque el mismo día como sustituto |
| Recuperar hasta criterio y luego espaciar | Reaprendizaje sucesivo | Dar por aprendido tras un acierto |
| Intercalar conceptos confundibles ya vistos | Intercalado | Intercalar en la primera exposición |
| Ejemplo resuelto → completar → resolver, retirando ayuda | Carga cognitiva, inversión de la pericia | Ejemplos resueltos a quien ya domina |
| Pedir confianza antes de mostrar la solución | Calibración, hipercorrección | Mostrar solo un porcentaje de aciertos |
| Feedback con el porqué y el malentendido | Feedback explicativo | "Incorrecto" a secas |
| "¿Por qué?" tras parte de los aciertos | Autoexplicación | Dar por comprendido un acierto por descarte |
| Lecciones breves, texto y diagrama coordinados | Principios multimedia | Adornos, anécdotas que distraen |
| Adaptar por conocimiento previo y rendimiento | Evidencia sólida | Adaptar por "estilo de aprendizaje" (sin evidencia) |
| Plan cuándo/dónde y recordatorios | Intenciones de implementación | Rachas punitivas, puntos, mensajes de mentalidad |

## Honestidad

- Con un solo usuario, los parámetros de BKT y la dificultad parten de priors: dilo en la UI, no muestres precisión que no existe.
- La app en sí no ha sido evaluada en un estudio; el informe "¿está funcionando?" compara retención real y predicha con tus datos y no promete más.
- Efectos de laboratorio suelen ser menores en la práctica. Marca la confianza (A/B/C) tal cual figura en el registro.

## Al proponer una función nueva

1. ¿Qué principio la respalda y con qué confianza? Añade o enlaza la fila en `docs/evidencia.md`.
2. ¿Qué evidencia produce y cuánto pesa? ¿Respeta los invariantes?
3. ¿Nivel ICAP de la actividad (interactivo > constructivo > activo > pasivo)?
4. ¿Cómo se sabrá si funciona? Define la métrica o el experimento n=1.
