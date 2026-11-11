# Registro de evidencia

Cada decisión de diseño que afecta a cómo se aprende o se evalúa tiene aquí una fila. Las funciones del catálogo (`docs/plan.md`, sección 6) referencian estos identificadores en `packages/core/src/evidence.ts`; `pnpm check:evidence` falla si una función no enlaza a una fila o no está marcada como experimental.

**Qué está verificado.** Los datos bibliográficos (autores, título, revista, año, DOI) se comprobaron en Crossref el 2026-11-11. Eso confirma que el trabajo existe y trata de lo que se dice; **no** se han leído los artículos completos, así que aquí no se citan tamaños de efecto. La app tampoco muestra cifras: solo el principio, la confianza y el enlace.

**Confianza.** A = metaanálisis o ensayos replicados · B = sólida con matices o dependiente del contexto · C = prometedora, se trata como experimental.

| ID | Principio | Decisión en la app | Fuentes | Conf. | Dónde |
|---|---|---|---|---|---|
| E01 | Recuperación activa (efecto test) | Toda unidad termina en recuperación; releer, subrayar y resumir no son actividades | Dunlosky 2013 [10.1177/1529100612453266]; Roediger & Karpicke 2006 [10.1111/j.1467-9280.2006.01693.x]; Adesope 2017 [10.3102/0034654316689306]; Weinstein 2018 [10.1186/s41235-017-0087-y] | A | sesión, lecciones |
| E02 | La recuperación también transfiere, con límites | Variantes distintas del mismo objetivo; sondas de transferencia aparte | Pan & Rickard 2018 [10.1037/bul0000151] | B | familias de ítems |
| E03 | Práctica espaciada | FSRS-7 con retención objetivo; fecha límite opcional | Cepeda 2006 [10.1037/0033-2909.132.3.354]; Cepeda 2008 [10.1111/j.1467-9280.2008.02209.x]; Latimier 2020 [10.1007/s10648-020-09572-8] | A | `learning/scheduler` |
| E04 | Reaprendizaje sucesivo | Recuperar hasta criterio en la sesión antes de programar el siguiente repaso | Rawson & Dunlosky 2011 [10.1037/a0023956] | B | `learning/session` |
| E05 | Intercalado | Mezclar conceptos confundibles ya vistos; nunca en la primera exposición | Brunmair & Richter 2019 [10.1037/bul0000209]; Kornell & Bjork 2008 [10.1111/j.1467-9280.2008.02127.x] | B | `learning/selector` |
| E06 | Autoexplicación | "¿Por qué?" tras parte de los aciertos; ítem de explicación libre (Feynman) | Bisra 2018 [10.1007/s10648-018-9434-x]; Dunlosky 2013 | B | sesión, tipo `explain` |
| E07 | Ejemplos resueltos y desvanecimiento | Ejemplo → completar → resolver | Renkl & Atkinson 2003 [10.1207/s15326985ep3801_3]; Sweller 2019 [10.1007/s10648-019-09465-5] | A | lecciones, tipo `worked` |
| E08 | Inversión de la pericia | El andamiaje baja al subir la maestría | Kalyuga 2003 [10.1207/s15326985ep3801_4] | B | `learning/selector` |
| E09 | Principios multimedia | Lecciones breves, sin adornos, texto y diagrama coordinados | Mayer 2008 [10.1037/0003-066x.63.8.760] | A | generador de lecciones |
| E10 | Feedback explicativo | Feedback con el porqué y el malentendido detectado | Wisniewski 2020 [10.3389/fpsyg.2019.03087]; Shute 2008 [10.3102/0034654307313795] | A | correctores, UI |
| E11 | Hipercorrección y calibración | Confianza antes de ver la solución; panel de calibración | Butterfield & Metcalfe 2001 [10.1037/0278-7393.27.6.1491] | B | intento, panel |
| E12 | Dificultades deseables | Dificultad objetivo ajustable; no optimizar la fluidez durante la práctica | Bjork & Bjork 2011 (capítulo de libro, sin DOI) | B | selector, ajustes |
| E13 | Pre-test | Diagnóstico inicial y pre-pregunta en cada lección | Richland 2009 [10.1037/a0016496] | B | diagnóstico, lecciones |
| E14 | Aprendizaje por maestría | Puertas de maestría sobre prerrequisitos | Kulik 1990 [10.2307/1170612] | B | `learning/mastery` |
| E15 | Tutoría por pasos | Tutor que guía paso a paso, no solo corrige el resultado | VanLehn 2011 [10.1080/00461520.2011.611369]; Kulik & Fletcher 2016 [10.3102/0034654315581420]; Ma 2014 [10.1037/a0037123] | A | tutor |
| E16 | La IA que da respuestas perjudica; con guía no | Pistas escalonadas; "ver solución" explícito, registrado y sin valor de prueba | Bastani 2025 [10.1073/pnas.2422633122] (tiene una corrección publicada: 10.1073/pnas.2518204122); Kestin 2025 [10.1038/s41598-025-97652-6] | A/B | tutor, intento |
| E17 | Marco ICAP | Cada actividad declara su nivel; se priorizan los altos | Chi & Wylie 2014 [10.1080/00461520.2014.965823] | B | registro de actividades |
| E18 | La transferencia lejana es difícil | Nivel "profundo" solo con sonda de transferencia | Barnett & Ceci 2002 [10.1037/0033-2909.128.4.612] | B | `learning/mastery` |
| E19 | Fallo productivo | Modo opcional "intenta antes de la lección" | Sinha & Kapur 2021 [10.3102/00346543211019105] | C | experimental |
| E20 | Intenciones de implementación | Plan cuándo/dónde y recordatorios | Gollwitzer & Sheeran 2006 [10.1016/s0065-2601(06)38002-1] | B | plan, recordatorios |
| E21 | Estilos de aprendizaje sin respaldo | No se personaliza por estilo | Pashler 2008 [10.1111/j.1539-6053.2009.01038.x] | A (en contra) | — |
| E22 | Mentalidad de crecimiento, efecto débil | No se construye nada sobre ella | Sisk 2018 [10.1177/0956797617739704] | A (débil) | — |
| E23 | Trazado bayesiano del conocimiento | BKT por concepto, con priors declarados | Corbett & Anderson 1995 [10.1007/bf01099821] | A | `learning/bkt` |
| E24 | Elo en sistemas educativos adaptativos | Dificultad de ítem y habilidad por materia | Pelánek 2016 [10.1016/j.compedu.2016.03.017] | B | `learning/elo` |
| E25 | Medición con ítems no vistos | Banco reservado para exámenes diferidos | Derivada de E01–E02 y de la práctica psicométrica; sin cita única | B | exámenes |
| E26 | Verificación del contenido generado | Doble resolución, cuarentena, reportes | Práctica de ingeniería (terramentor); sin estudio | C | generación |

## Cautelas
- Con un solo usuario los parámetros de BKT y Elo parten de valores por defecto; la interfaz lo dice.
- Los efectos medidos en laboratorio o en aulas no garantizan el mismo resultado aquí. El informe "¿está funcionando?" compara retención predicha y real con tus datos.
- La app no ha sido evaluada en ningún estudio.
- Los DOIs se pueden abrir como `https://doi.org/<DOI>`.
