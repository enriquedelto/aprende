# Plan: «Aprende» — sistema personal de aprendizaje y evaluación adaptativo basado en evidencia

(nombre provisional; usuario único; repo nuevo en `C:\Users\tu-usuario\proyectos\aprende`, despliegue en el NUC)

## 0. Contexto y objetivo
Una web app solo para ti que te permita aprender **cualquier tema** (conceptual y técnico) con el mejor método que respalde la ciencia, y que **mida de verdad** si lo has aprendido. Antes de construir se revisaron repos similares y la evidencia pedagógica; este plan fija el alcance completo, el modelo de datos final y la arquitectura para que las funciones futuras encajen sin rehacer nada.

**Tesis del producto** (lo que la distingue de los repos revisados):
1. *El modelo escribe, la app decide*: el LLM genera y explica; un motor determinista y auditable decide qué toca, qué cuenta como prueba y cuándo repasar.
2. *Evidencia inmutable, modelos recalculables*: cada intento se guarda en un registro append-only; BKT/FSRS/dificultad son estado derivado que se puede recalcular o sustituir por algoritmos mejores.
3. *Medición honesta*: banco de ítems reservado (nunca usado en práctica) para exámenes diferidos sin ayuda → retención y transferencia reales, no sensación de saber.
4. *La IA no te quita el esfuerzo*: pistas escalonadas, nunca la respuesta antes de intentar (Bastani 2025).
5. *Cada función enlaza a su evidencia* (`docs/evidencia.md`) o se marca como experimental.

---
## 1. Repos revisados → qué se adopta

| Repo | Se adopta | Se evita |
|---|---|---|
| ValeraZSD/terramentor | Modelo escribe/app decide; solo el mastery check es prueba; saltado ≠ sabido; doble resolución de claves; plan por fecha límite; FSRS ajustado al historial; servidor MCP | Proyecto de un autor, sin pruebas de eficacia |
| ArnaudGuiovanna/tutor-mcp | Motor determinista (BKT+FSRS+prerrequisitos); separar conocimiento *estimado / demostrado / retenido*; sondas de transferencia; rúbricas congeladas; "por qué te propongo esto" | Que el LLM registre la evidencia (aquí lo hace el backend) |
| CAHLR/OATutor (CHI'23, PLOS ONE) | BKT por componente de conocimiento; ítem con pasos, pistas y scaffolds; A/B de heurísticas | Contenido curado a mano |
| zijinz456/OpenTutor | Catálogo de tipos de pregunta; ingesta de material con respuestas citadas; grafo de conceptos | Peso y funciones experimentales |
| Li-Evan/Bloom | Bucle sílabo→lección→evaluación; puertas de maestría; Feynman; preguntas sobre texto subrayado | Sin modelo del alumno |
| yarikleto/claude-teacher-plugin | Registro de **malentendidos** y quiz dirigidos a ellos; niveles surface/working/deep; "¿por qué?" tras acertar | Intervalos ×2 (se usa FSRS) |
| open-spaced-repetition/ts-fsrs (MIT, FSRS-7) + `binding` + srs-benchmark | Dependencia directa y optimización de parámetros | — |
| kirill-markin/flashcards-open-source-app, skillcoco, codementor-ai-platform | Referencias para offline/sync, labs de terminal y ejecución de código | — |

---
## 2. Base de evidencia → decisiones de diseño

Confianza: **A** metaanálisis/RCT replicados · **B** sólida con matices · **C** prometedora. ✔ = comprobada en esta sesión; ◻ = literatura conocida que se verifica con DOI en la Fase 0 antes de darla por cerrada (las cifras de memoria no se citan en la app hasta verificarlas).

| Principio | Fuentes | Conf. | Decisión |
|---|---|---|---|
| Recuperación activa | ✔ Dunlosky 2013; ✔ Weinstein 2018; ◻ Roediger & Karpicke 2006; ◻ Adesope 2017 (meta); ◻ Pan & Rickard 2018 (transferencia) | A | Toda unidad termina en recuperación; releer/subrayar/resumir no son actividades |
| Espaciado | ✔ Cepeda 2008; ◻ Cepeda 2006 (meta); ◻ Latimier 2021 | A | FSRS-7, retención objetivo configurable, fecha límite opcional |
| Reaprendizaje sucesivo (recuperar hasta criterio + espaciar) | ◻ Rawson & Dunlosky 2011/2013 | B | Criterio de acierto por sesión antes de programar el siguiente repaso |
| Intercalado | ◻ Brunmair & Richter 2019 (meta); Rohrer | B | Mezcla entre conceptos confundibles; nunca en la primera exposición |
| Autoexplicación / interrogación elaborativa | ✔ Dunlosky (moderada); ◻ Chi; ◻ Bisra 2018 | B | "¿Por qué?" tras una parte de los aciertos; ítem tipo Feynman |
| Ejemplos resueltos, desvanecimiento, inversión de pericia | ◻ Sweller; ◻ Renkl; ◻ Kalyuga 2003 | A/B | Novato: ejemplo → completar → resolver; el andamiaje baja al subir la maestría |
| Diseño multimedia (coherencia, señalización, segmentación) | ◻ Mayer | A/B | Lecciones cortas, sin adornos, texto+diagrama coordinados |
| Feedback explicativo | ◻ Wisniewski, Zierer & Hattie 2020; ◻ Shute 2008 | A/B | Feedback con el porqué y el malentendido detectado |
| Dificultades deseables; hipercorrección; ilusiones de competencia | ◻ Bjork; ◻ Butterfield & Metcalfe; ◻ Kornell & Bjork | B | Confianza antes de ver la solución; panel de calibración; dificultad objetivo ajustable |
| Pre-test | ◻ Richland 2009; Kornell | B | Diagnóstico inicial y pregunta previa a cada lección |
| Aprendizaje por maestría | ◻ Kulik 1990 (meta); Bloom | B | Puertas de maestría por prerrequisitos |
| Tutoría / ITS | ✔ VanLehn 2011 (cifras a verificar en el original); ◻ Kulik & Fletcher 2016; ◻ Ma 2014 | A | Tutor por pasos, no solo corrección de la respuesta final |
| IA que da respuestas daña; IA con guía no | ✔ Bastani 2025 PNAS; ✔ Kestin 2025 Sci Reports | A/B | Pistas escalonadas; "ver solución" explícito, registrado y que invalida el intento como prueba |
| Marco ICAP (interactivo > constructivo > activo > pasivo) | ◻ Chi & Wylie 2014 | B | Cada actividad declara su nivel ICAP; el selector prioriza los altos |
| Transferencia es difícil | ◻ Barnett & Ceci 2002 | B | Sondas de transferencia para el nivel "profundo" |
| Fallo productivo | ◻ Kapur; Sinha & Kapur 2021 | C | Modo opcional "intenta antes de la lección", experimental |
| Intenciones de implementación, metas | ◻ Gollwitzer & Sheeran 2006 | B | Plan "cuándo/dónde estudio" + recordatorios; sin gamificación invasiva |
| Estilos de aprendizaje | ◻ Pashler 2008 | A (en contra) | No se personaliza por estilo, sí por conocimiento previo y rendimiento |
| Mentalidad de crecimiento | ◻ Sisk 2018 (efecto débil) | A (débil) | No se construye nada sobre ella |
| Trazado del conocimiento | ◻ Corbett & Anderson 1995 (BKT); IRT/Elo (Pelánek 2016) | A/B | BKT por concepto + Elo para dificultad de ítems; con un solo usuario los parámetros parten de priors y se dice así en la UI |

**Entregable Fase 0**: `docs/evidencia.md` (fila = decisión → cita con DOI → confianza → dónde se implementa) y tabla `evidence_links` para mostrar "por qué funciona así" dentro de la app.

---
## 3. Decisiones de tecnología (y por qué)

Se reutiliza el stack ya probado en **Nutria** (`C:\Users\tu-usuario\proyectos\nutria`): menos riesgo, código y skills reaprovechables.

| Capa | Elección | Motivo |
|---|---|---|
| Monorepo | pnpm workspaces, TypeScript | Igual que Nutria |
| Web | Next.js 16.4 + React 19, Tailwind 4, shadcn/radix, PWA con serwist | Móvil + escritorio, offline para repasar. Ojo: leer `node_modules/next/dist/docs/` antes de escribir (API distinta a la conocida) |
| BD | **PostgreSQL + pgvector** con Drizzle | Búsqueda semántica sobre tus fuentes, detección de ítems duplicados, jobs; en tests pglite (como Nutria) |
| Jobs | pg-boss en `apps/worker` | Generación en lote, optimización FSRS, recordatorios, backups |
| IA | Claude Agent SDK con `CLAUDE_CODE_OAUTH_TOKEN` (tu suscripción); intercambiable por API key; mock para tests | Copiar y adaptar `nutria/packages/ai/src/provider.ts` (`SubscriptionProvider`, `ApiProvider`, `MockProvider`, `withRetry`, `extractJson`) y `quota.ts` |
| Embeddings | Modelo local multilingüe en el worker (transformers.js) | Claude no ofrece embeddings; sin coste ni dependencia externa |
| Repasos | `ts-fsrs` v6 (FSRS-7) + `@open-spaced-repetition/binding` | Estado del arte abierto; Node ≥ 24 |
| Matemáticas | KaTeX para mostrar; comprobación numérica/algebraica con mathjs y, si hace falta, SymPy en Pyodide | Corrección determinista de respuestas matemáticas |
| Código | Ejecución en el navegador (Pyodide y worker JS aislado) contra tests | Seguro, sin infraestructura; runner en contenedor queda como extensión |
| Diagramas | Mermaid + SVG validados antes de mostrarse | Doble codificación sin riesgo |
| Auth | better-auth, una sola cuenta con passkey (`ADMIN_EMAIL`) | Usuario único pero con datos y token de IA protegidos |
| Acceso | Tailscale (`tailscale serve`) por defecto; publicar por Caddy es añadir un bloque | Privado desde PC, portátil y móvil |
| Pruebas | Vitest + Playwright (compose e2e con IA mock) | Patrón de Nutria |
| Despliegue | Docker en NUC; adaptar `nutria/docker/{Dockerfile,compose.yml,deploy.sh,backup.sh,restore-test.sh,set-ai-token.sh}` | Ya funciona |

**Uso de la suscripción (restricción real: comparte límite con tu Claude Code)**
- Sesiones de estudio **sin depender del LLM en vivo**: lecciones, ítems, claves, pistas y explicaciones se generan antes, en lote, y se guardan. Corrección determinista para tipos cerrados.
- LLM en vivo solo para: corregir respuestas abiertas y el tutor. Si se alcanza el límite, la corrección queda en cola y la sesión continúa.
- Jobs de generación de madrugada, con presupuesto diario configurable y contabilidad en `ai_usage`.
- Modelo por tarea configurable (diseño de curso → modelo más capaz; corrección y variantes → modelo rápido).
- Riesgo: condiciones de uso de la suscripción en apps propias → proveedor intercambiable por API key sin tocar el resto.

---
## 3b. Skills por tecnología (se instalan antes de escribir código)

Destino: `proyectos/aprende/.claude/skills/` con su `SOURCES.md` (procedencia, fecha, cambios locales), igual que en Nutria. Regla de trabajo: **antes de tocar una tecnología se carga su skill**.

**Se copian de `nutria/.claude/skills` (ya revisadas el 2026-11-08; se comprueba si el origen tiene versión nueva y se revisa el diff):**
| Tecnología | Skills |
|---|---|
| Next.js 16 | `next-dev-loop`, `next-cache-components-adoption`, `next-bundle-optimizer` + `AGENTS.md` que genera `next dev` |
| React 19 | `react-best-practices`, `composition-patterns` |
| UI | `shadcn`, `tailwind`, `frontend-design`, `web-design-guidelines` |
| Postgres / pgvector | `postgres-best-practices` |
| Drizzle | `drizzle-orm` |
| Zod | `zod-validation` |
| Auth | `better-auth-best-practices`, `better-auth-create-auth`, `better-auth-security` (no hacen falta organization, twoFactor ni emailAndPassword) |
| Pruebas | `vitest-testing`, `playwright-cli`, `webapp-testing` |
| MCP | `mcp-builder` |

**Integradas (no se copian):** `claude-api` (Agent SDK, modelos, salidas estructuradas), `dataviz` (gráficas del panel), `skill-creator` (para crear las propias), `security-review` y `code-review` al cerrar cada fase.

**Nuevas: primero se busca una oficial en el repo de cada proyecto; si no existe, se crea una propia con `skill-creator` a partir de la documentación oficial leída en ese momento:**
| Tecnología | Contenido de la skill |
|---|---|
| ts-fsrs v6 / FSRS-7 | API del planificador, persistencia del estado de tarjeta, `binding` para optimizar, errores típicos |
| pg-boss | Colas, reintentos, cron, patrón del worker (basado en el uso real de Nutria) |
| PWA con serwist | Service worker, caché, cola offline, push |
| Pyodide + worker JS aislado | Carga, límites de tiempo/memoria, ejecución de tests |
| KaTeX + mathjs | Render y comparación numérica/algebraica |
| Embeddings locales (transformers.js) + pgvector | Modelo, dimensiones, índices, consultas |
| Ingesta (PDF, URL, transcripciones) | Extracción y troceado |

**Skills propias del dominio (lo que hace que el desarrollo futuro no se desvíe):**
- `pedagogia-evidencia`: resumen operativo de `docs/evidencia.md` y reglas duras (la IA no revela soluciones, qué cuenta como prueba, saltado ≠ sabido). Se carga al diseñar cualquier función de aprendizaje.
- `nuevo-tipo-de-item`: pasos y lista de comprobación para añadir un tipo al registro (esquema, corrector, render, generador, verificador, tests).
- `prompts-de-generacion`: convenciones de prompts versionados, salidas Zod, verificación y caché.
- `aprende-operacion`: deploy, backup, token de IA, depuración en el NUC.

Todo lo descargado se lee entero antes de instalarlo y se anota en `SOURCES.md`.

---
## 4. Arquitectura

```
apps/web      Next.js (UI, server actions, API, PWA, cola offline)
apps/worker   pg-boss: generación, verificación, embeddings, FSRS-optimize, recordatorios, backups
packages/db         esquema Drizzle + migraciones
packages/learning   núcleo puro: scheduler (FSRS), bkt, elo, mastery, selector, diagnostic, planner, replay
packages/items      registro de tipos de ítem: esquema Zod + corrector + reglas de verificación
packages/ai         proveedores + features (prompts versionados, salidas Zod)
packages/ingest     PDF/URL/vídeo/notas → texto → fragmentos → embeddings
packages/core       casos de uso que unen todo (sesión, intento, curso, examen)
packages/mcp        servidor MCP (leer progreso / añadir material desde Claude Code)
```

**Puntos de extensión (lo que cubre el futuro sin migraciones dolorosas)**
- **Registro de tipos de ítem**: cada tipo = esquema del payload + render + corrector (determinista o rúbrica) + prompt generador + verificador. Añadir "oclusión de imagen", "oral" o "proyecto" es añadir un módulo.
- **Registro de actividades** (lección, ejemplo resuelto, práctica, repaso, examen, Feynman, tutor), cada una con nivel ICAP y regla de qué evidencia produce.
- **Registro de evidencia append-only** (`attempts`, `events`) con versión de algoritmo; `packages/learning/replay` reconstruye todo el estado derivado → cambiar BKT por otro modelo o reoptimizar FSRS no pierde nada.
- **Proveedor de IA** e **ingesta** detrás de interfaces.
- **Experimentos n=1**: tabla `experiments` para comparar variantes de política (p. ej. retención objetivo 0,85 vs 0,9) con tus propios datos.

**Modelo del alumno**
- Jerarquía: Materia → Módulo → **Concepto** (componente de conocimiento, con prerrequisitos) → **Objetivo** (enunciado + nivel Bloom) → **Familia de ítems** → variantes.
- La tarjeta FSRS es el **objetivo**, no la pregunta concreta: en cada repaso rota una variante distinta, así se memoriza la idea y no el enunciado.
- Por concepto: probabilidad BKT + etapa `no visto → visto → practicado → demostrado → retenido → profundo (transferencia)`. *Saltado* es un estado aparte.
- Por ítem: dificultad Elo (prior del generador + ajuste con tus respuestas) y alertas de ítem defectuoso.
- **Dominio** = BKT alto **y** mastery check sin ayuda **y** al menos un repaso espaciado superado.
- Evidencia ponderada: con pistas cuenta menos; con solución vista no cuenta; el chat nunca cuenta.

**Calidad del contenido generado**
- Generación anclada a fuentes (tus documentos o búsqueda web) con citas guardadas.
- Segunda pasada: el modelo resuelve sin la clave; discrepancia → cuarentena.
- Botón "esto está mal" → `content_reports` → revisión y corrección con trazabilidad.
- Detección estadística: ítems que fallas siempre con alta confianza se marcan para revisar.
- Duplicados por similitud de embeddings.

---
## 5. Modelo de datos completo (se crea entero en la Fase 0)

- **Cuenta**: tablas de better-auth, `settings`, `push_subscriptions`.
- **Contenido**: `subjects`, `goals` (meta, nivel, fecha límite), `modules`, `concepts`, `concept_edges` (prerrequisito / relacionado / confundible), `objectives`, `lessons` + `lesson_versions` (bloques JSON), `item_families`, `items` (tipo, payload, clave, rúbrica, pistas[], bloom, dificultad prior, estado `borrador|verificado|cuarentena|retirado`, banco `práctica|reservado`, citas, versión de prompt), `item_objectives`.
- **Fuentes**: `sources` (pdf, url, vídeo, nota, deck Anki), `source_chunks` (texto + vector), `citations`.
- **Evidencia (append-only)**: `attempts` (ítem, respuesta, puntuación, correcto, latencia, confianza previa, pistas usadas, nivel de ayuda, contexto: práctica/repaso/diagnóstico/examen, versiones de algoritmo), `grading_results` (rúbrica, criterio a criterio, modelo), `events` (telemetría de sesión).
- **Estado derivado**: `memory_states` (FSRS por objetivo), `review_logs`, `mastery_states` (BKT + etapa), `item_stats` (Elo, alertas), `ability_estimates`, `fsrs_params` (versionados), `misconceptions` + `misconception_attempts`.
- **Estudio**: `sessions`, `session_items`, `study_plans` (presupuesto diario, días, fecha límite), `exams` + `exam_items`, `reminders`.
- **Tutor y notas**: `conversations`, `messages` (concepto/ítem, nivel de ayuda), `notes`, `highlights`, `user_cards` (tarjetas propias).
- **Sistema**: `ai_usage`, `generation_runs` (hash de entrada → caché), `content_reports`, `experiments`, `evidence_links`, `job_runs`, `backups`.

---
## 6. Catálogo de funciones (alcance completo)

**A. Crear y organizar**
1. Materia desde un tema, desde tus fuentes (PDF, URL, vídeo con transcripción, notas) o importando un deck Anki.
2. Mapa de conceptos con prerrequisitos, editable (grafo visual).
3. Metas con nivel deseado y fecha límite; plan que reparte la carga y se replanifica.

**B. Aprender**
4. Diagnóstico adaptativo inicial (marca lo ya sabido, fija priors).
5. Lecciones cortas con pre-pregunta, ejemplo concreto, diagrama y recuperación final.
6. Ejemplos resueltos con desvanecimiento.
7. Tutor socrático por pasos con pistas escalonadas; preguntas sobre texto subrayado.
8. Modo Feynman (explica con tus palabras, rúbrica congelada).

**C. Practicar y repasar**
9. Sesión diaria con presupuesto de tiempo: repasos vencidos + nuevo + intercalado, con el "porqué" de cada elemento.
10. Tipos de ítem v1: opción múltiple, selección múltiple, verdadero/falso justificado, hueco, respuesta corta, numérica con unidades, expresión matemática, ordenar, emparejar, explicación libre, completar ejemplo, encontrar el error, código con tests.
11. Confianza antes de responder; feedback explicativo; registro de malentendidos y práctica dirigida.
12. Tarjetas propias y notas enlazadas a conceptos.
13. Modo offline para repasos (cola que sincroniza).

**D. Evaluar**
14. Mastery checks sin ayuda como única vía a "demostrado".
15. Exámenes acumulativos diferidos con ítems reservados; sondas de transferencia.
16. Informe "¿está funcionando?": retención real vs predicha, calibración, tiempo hasta dominio, ítems defectuosos.

**E. Entender tu progreso**
17. Panel: mapa de dominio, carga de repasos prevista, puntos débiles, malentendidos abiertos, historial.
18. Explicación de cada decisión del sistema con su evidencia.

**F. Sistema**
19. Recordatorios push según tu plan; resumen semanal.
20. Import/export (Anki `.apkg`, JSON completo), backups probados.
21. Servidor MCP para usar la biblioteca desde Claude Code.
22. Ajustes de política (retención objetivo, límite de nuevos, presupuesto de IA) y experimentos n=1.

**Preparado en el diseño, fuera del alcance inicial**: voz (dictado/TTS), oclusión de imagen, idiomas (vocabulario y audio), proyectos largos con rúbrica, runner de código en contenedor para más lenguajes, proveedor local (Ollama). Todos entran por los registros de la sección 4 sin cambiar el esquema base.

---
## 7. Fases

0. **Cimientos** (en este orden): (a) repo y **skills** de la sección 3b instaladas y registradas en `SOURCES.md`; (b) `docs/evidencia.md` verificado con DOIs y skill `pedagogia-evidencia`; (c) `docs/decisiones.md`; (d) monorepo, esquema completo y migraciones; (e) Docker, deploy y backup; (f) auth.
1. **Núcleo de aprendizaje** (`packages/learning`, puro y con tests): FSRS, BKT, Elo, dominio, selector, planificador, replay, alumno sintético.
2. **Ítems** (`packages/items`): registro, correctores deterministas, render y sesión de repaso con tarjetas propias → ya utilizable.
3. **IA**: proveedores, contabilidad y presupuesto, generación de mapa/objetivos/ítems/lecciones con Zod, verificación de claves, jobs nocturnos.
4. **Adaptación**: diagnóstico, sesión diaria, puertas de maestría, malentendidos, corrección abierta con rúbrica y cola.
5. **Enseñanza**: lecciones, ejemplos con desvanecimiento, tutor por pasos, Feynman, subrayado.
6. **Fuentes**: ingesta, embeddings, generación anclada con citas, duplicados, reportes de error.
7. **Evaluación y analítica**: banco reservado, exámenes, transferencia, panel, informe de eficacia, calibración.
8. **Plan y hábitos**: metas con fecha, recordatorios push, resumen semanal, PWA offline.
9. **Interoperabilidad**: Anki, export JSON, servidor MCP, optimización de FSRS, experimentos.

Cada fase termina desplegada en el NUC y con sus pruebas en verde.

---
## 8. Verificación
- **Unitarias (Vitest)**: FSRS wrapper, BKT, Elo, selector, planificador; `replay` reproduce el estado exacto desde `attempts`.
- **Simulación**: alumno sintético con olvido conocido → la retención medida converge al objetivo; el selector no propone conceptos con prerrequisitos sin dominar.
- **Correctores**: batería de casos por tipo de ítem (equivalencias matemáticas, unidades, tolerancias, tests de código).
- **IA**: tests de contrato con `MockProvider`; `ai:check` y `ai:smoke` reales (patrón de Nutria); test de que la verificación descarta claves erróneas sembradas.
- **Seguridad pedagógica**: test automático de que el tutor no revela la solución antes de intento y pistas, y de que un intento con solución vista no sube el dominio.
- **E2E (Playwright, IA mock, reloj simulado)**: crear materia → diagnóstico → sesión → repaso días después → examen; pasada móvil; modo offline.
- **Operación**: deploy en NUC, acceso por Tailscale desde móvil, backup y restauración probada.
- **Trazabilidad**: script que falla si una función del catálogo no tiene fila en `docs/evidencia.md` o la marca "experimental".

## 9. Riesgos
- Límite compartido de la suscripción → pregeneración, colas y presupuesto (sección 3).
- Errores del LLM en contenido → citas, doble resolución, cuarentena, reportes.
- Pocos datos de un solo usuario → priors explícitos, sin fingir precisión; reoptimizar solo con volumen suficiente.
- Alcance grande → esquema cerrado desde el inicio y fases que entregan valor desde la 2.
