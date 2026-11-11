---
name: navegador-codigo-mates
description: Piezas de Aprende que se ejecutan en el navegador o tratan matemáticas — ejercicios de código en un Web Worker (JavaScript y Python con Pyodide), comparación de expresiones con mathjs, fórmulas con KaTeX, diagramas con Mermaid y el service worker con Serwist. Úsala al tocar apps/web/src/lib/code-runner.ts, el tipo de ítem «code» o «math», el componente Markdown, lesson-view, src/sw/sw.ts o la cola offline; al cambiar la versión de Pyodide; o si un ejercicio de código no carga, se cuelga o una expresión correcta se marca como incorrecta.
---

# Código, matemáticas y service worker

Fuentes leídas el 2026-11-11: guía de Pyodide para web workers, página de seguridad de mathjs y documentación de la clase `Serwist`. KaTeX y Mermaid se usan con su API básica, sin haber leído su documentación en esa fecha: si se amplía su uso, léela antes.

## Ejercicios de código (`src/lib/code-runner.ts`)

El código del alumno nunca se ejecuta en el servidor ni en el hilo principal (D10).

- **Pyodide exige un worker de módulo.** Su cargador es un módulo ES; los workers clásicos con `importScripts()` no están soportados. Se crea con `new Worker(url, { type: "module" })` y dentro `import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v<versión>/full/pyodide.mjs"`.
- `loadPyodide()` se llama una vez al arrancar el worker y se guarda la promesa.
- Cada test corre en su propio espacio de nombres: `const ns = pyodide.globals.get("dict")()` y `runPythonAsync(codigo, { globals: ns })`, con `ns.destroy()` al terminar. Así un test no ve lo que dejó otro.
- **Límite de tiempo fuera del worker**: Pyodide no ofrece aquí una forma de interrumpir; se hace `worker.terminate()` desde la página (45 s en Python, que incluye la descarga inicial; 5 s en JavaScript).
- JavaScript: `new Function("assert", codigo + "\n" + test)(assert)` dentro de un worker clásico.
- Convención de tests (la conoce el prompt de generación): sentencias con `assert`. En Python, `assert f(2) == 4`; en JavaScript, `assert(f(2) === 4)`.
- La versión de Pyodide está fijada en `PYODIDE_VERSION`. Al subirla, ejecuta `e2e/navegador.spec.ts`, que usa las mismas fuentes de worker que la app.
- Necesita red la primera vez (CDN). Sin conexión el ejercicio falla con un mensaje claro; el resto de la sesión sigue.
- Los resultados los informa el navegador y el servidor puntúa con ellos. Vale porque la app es de un solo usuario; no serviría para examinar a terceros.

## Expresiones matemáticas (`packages/items/src/types/text.ts`)

- Equivalencia por muestreo numérico: se evalúan las dos expresiones en puntos aleatorios (semilla fija) del dominio declarado. `null` significa «no se puede evaluar», no «incorrecta».
- mathjs se instancia con `create(all)` y se desactivan, como recomienda su documentación, `import`, `createUnit`, `reviver` y también `evaluate`, `parse`, `simplify`, `derivative`, `resolve`. Se guarda antes una referencia a `parse` para uso propio.
- Eso reduce la superficie, pero **no impide agotar CPU o memoria** con una expresión enorme. Aquí la entrada es del único usuario; si alguna vez llegara de fuera, habría que evaluarla en un proceso o worker que se pueda matar.
- `normalizeExpression` acepta lo que la gente escribe: `2x`, `x²`, `sen(x)`, coma decimal.
- El dominio por defecto es `[0.5, 3]` para evitar ceros y negativos; un ítem con logaritmos o raíces debe declarar el suyo.

## Fórmulas y diagramas

- `components/markdown.tsx` no inyecta HTML del contenido. La única excepción es la salida de KaTeX (`renderToString` con `throwOnError: false`, `trust: false`), que es marcado generado por la librería, no texto del modelo.
- Sintaxis: `$…$` en línea y `$$…$$` en bloque.
- Mermaid se importa bajo demanda en `lesson-view.tsx` con `securityLevel: "strict"`; un diagrama que no compila se omite en vez de romper la lección. La lección simulada trae uno válido y uno roto, y `e2e/flujo.spec.ts` comprueba que el primero se dibuja como SVG y el segundo no aparece.

## Service worker (`src/sw/sw.ts`, Serwist)

- Se empaqueta con esbuild a `public/sw.js` (`scripts/build-sw.mjs`) y solo se registra en producción.
- `new Serwist({ precacheEntries, skipWaiting, clientsClaim, navigationPreload, runtimeCaching, fallbacks })` y `serwist.addEventListeners()`. Los listeners propios (push, notificationclick) se añaden aparte.
- Estrategias: estáticos `CacheFirst`, iconos `StaleWhileRevalidate`, navegación `NetworkFirst` con `/offline` de respaldo.
- Las respuestas dadas sin conexión no pasan por el service worker: `lib/offline-queue.ts` las guarda en IndexedDB con `clientId` y hora propia y las reenvía a `/api/answer` al volver la red. El servidor las acepta una sola vez por `clientId`.
- Sin conexión el reproductor sigue con la cola ya cargada; la corrección y los pasos que añade el servidor (repetir un fallo, comprobación) llegan al reconectar.
