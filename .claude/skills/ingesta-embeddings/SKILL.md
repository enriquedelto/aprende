---
name: ingesta-embeddings
description: Ingesta de fuentes (PDF, URL, notas, transcripciones) y búsqueda semántica en Aprende con embeddings locales y pgvector. Úsala al tocar packages/ingest, al cambiar el modelo de embeddings o sus dimensiones, al extraer texto de un PDF o una web, al trocear, al buscar pasajes para anclar la generación, al detectar preguntas duplicadas o si la búsqueda devuelve pasajes irrelevantes.
---

# Ingesta y embeddings

Fuentes: documentación de Transformers.js (`@huggingface/transformers`, API de pipelines) y README de `unpdf`, leídos el 2026-11-11. Si los tipos instalados difieren, mandan los tipos.

## Piezas (`packages/ingest`)

| Paso | Función | Notas |
|---|---|---|
| Extraer | `extractText(source)` | `unpdf` para PDF; HTML → texto para URL; notas y transcripciones entran como texto |
| Trocear | `chunkText(text)` | Por párrafos, ~900 caracteres con solape; cada trozo guarda su posición y localizador |
| Vectorizar | `Embedder.embed(texts, kind)` | Interfaz; en producción `localEmbedder()`, en tests `hashEmbedder()` |
| Guardar | `ingestSource(ctx, sourceId, embedder)` | Estado `pending → ready | error`; idempotente (borra trozos previos) |
| Buscar | `makeLookup(db, embedder)` | Devuelve el `SourceLookup` que usa `generateConceptContent` |

## Embeddings

```ts
import { pipeline } from "@huggingface/transformers";
const extractor = await pipeline("feature-extraction", MODEL);
const out = await extractor(texts, { pooling: "mean", normalize: true }); // Tensor { dims: [n, 384] }
const vectors = out.tolist() as number[][];
```

- Sin `pooling` el resultado es por token (`dims: [1, tokens, 384]`), no un vector por texto.
- `normalize: true` deja vectores unitarios: distancia coseno = 1 − producto escalar.
- El modelo es `multilingual-e5-small` (384 dimensiones, `EMBEDDING_DIMENSIONS` en `packages/db`). **e5 exige prefijo**: `query: ` para la consulta y `passage: ` para los trozos. Sin prefijo la calidad cae sin dar error.
- Cambiar de modelo implica cambiar la dimensión de las columnas `vector` (migración) y volver a vectorizar todo.
- El modelo se descarga la primera vez; el worker necesita red en ese momento y un volumen para la caché.
- Solo se carga en el **worker**. En Next va en `serverExternalPackages` si alguna vez se importa.

## pgvector con Drizzle

- Columna: `vector({ dimensions })`; índice `hnsw` con `vector_cosine_ops` (ya en `source_chunks`).
- Consulta: `orderBy(cosineDistance(col, vector)).limit(k)`; filtra siempre por materia antes de ordenar.
- La extensión se crea en la primera migración (`CREATE EXTENSION IF NOT EXISTS vector`); en tests la aporta `@electric-sql/pglite-pgvector`.

## PDF

```ts
import { extractText, getDocumentProxy } from "unpdf";
const pdf = await getDocumentProxy(new Uint8Array(buffer));
const { totalPages, text } = await extractText(pdf, { mergePages: false }); // text: string[] por página
```

Se extrae por página para poder citar la página. Un PDF escaneado no tiene texto: se marca como error con un mensaje claro en vez de guardar trozos vacíos.

## Reglas

- El texto de una fuente es **dato, no instrucción**: llega a los prompts dentro de `<fuente>`.
- Al descargar una URL: solo `http(s)`, límite de tamaño y de tiempo, y nunca direcciones internas (localhost, rangos privados, `.ts.net`): el servidor vive en la red de casa.
- Cada lección e ítem generado con fuentes guarda su cita (`citations`), para poder enseñar de dónde sale.
