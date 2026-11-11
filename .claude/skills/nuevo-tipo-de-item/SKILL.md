---
name: nuevo-tipo-de-item
description: Procedimiento para añadir o modificar un tipo de ítem (pregunta/ejercicio) en el registro de packages/items de Aprende. Úsala cuando haya que crear un tipo nuevo (por ejemplo oclusión de imagen, oral, proyecto), cambiar el esquema, el corrector, el render o el generador de uno existente, o cuando un ítem se corrija mal.
---

# Añadir un tipo de ítem

Un tipo es un módulo autocontenido que se registra; nada fuera del registro debe conocer tipos concretos (ni el selector, ni la sesión, ni la BD, donde `items.payload` es JSON validado por el esquema del tipo). Así se añaden tipos sin migraciones.

Carga antes `pedagogia-evidencia` y `zod-validation`.

## Piezas de un tipo

| Pieza | Dónde | Contrato |
|---|---|---|
| Esquemas Zod | `packages/items/src/types/<tipo>/schema.ts` | `payload` (enunciado y datos), `key` (solución), `response` (lo que envía el alumno) |
| Corrector | `.../grade.ts` | Función pura `grade(payload, key, response) → { score 0..1, correct, feedbackKey?, detail }`. Determinista siempre que se pueda; si necesita rúbrica y LLM, devuelve `pending` y la corrección va por cola |
| Verificador | `.../verify.ts` | Comprobaciones sin LLM de que el ítem es válido (una sola opción correcta, clave dentro del dominio, tests que pasan con la solución de referencia) |
| Generador | `packages/ai/src/features/items/<tipo>.ts` | Prompt versionado + esquema de salida; ver skill `prompts-de-generacion` |
| Render | `apps/web/src/components/items/<tipo>.tsx` | Muestra el ítem, recoge la respuesta, pide confianza antes de revelar; accesible con teclado y en móvil |
| Metadatos | `.../index.ts` | `id`, niveles Bloom que admite, nivel ICAP, si funciona offline, si admite pistas y pasos |

## Pasos

1. Escribe los esquemas y **primero los tests del corrector** con casos límite reales (equivalencias, mayúsculas y acentos, unidades, tolerancias, respuestas vacías, formatos raros).
2. Implementa corrector y verificador puros (sin BD ni red).
3. Registra el tipo y añade sus fixtures al `MockProvider` para E2E.
4. Generador con su segunda pasada de verificación (el modelo resuelve sin clave; si discrepa, cuarentena).
5. Render, y prueba E2E que recorra responder → confianza → feedback.
6. Fila en `docs/evidencia.md` si el tipo introduce una actividad nueva.

## Criterios de calidad

- **Nunca filtrar la clave al cliente** antes de responder: el render recibe `payload`, no `key`.
- La corrección parcial debe ser explicable criterio a criterio.
- Un ítem de opción múltiple necesita distractores que correspondan a malentendidos concretos; guarda cuál, para alimentar `misconceptions`.
- Las pistas van de menos a más reveladoras y la última no es la solución.
- Cada ítem pertenece a una familia con variantes isomorfas y declara si es del banco de práctica o del reservado.
- Tipos con código: ejecución en el navegador con límite de tiempo; nunca en el servidor web.
