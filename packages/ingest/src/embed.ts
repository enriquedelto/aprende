/** Embeddings behind an interface: a local multilingual model in production, a hash in tests. */
import { EMBEDDING_DIMENSIONS } from "@aprende/db";

export interface Embedder {
  readonly name: string;
  /** Unit vectors of EMBEDDING_DIMENSIONS. `kind` matters for e5 models, which expect a prefix. */
  embed(texts: string[], kind: "query" | "passage"): Promise<number[][]>;
}

export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL ?? "Xenova/multilingual-e5-small";

type Extractor = (texts: string[], options: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;
let extractor: Promise<Extractor> | null = null;

/** Runs on the CPU of the server; the model is downloaded once and cached on disk. */
export function localEmbedder(): Embedder {
  return {
    name: EMBEDDING_MODEL,
    async embed(texts, kind) {
      if (!texts.length) return [];
      extractor ??= (async () => {
        const { pipeline, env } = await import("@huggingface/transformers");
        if (process.env.EMBEDDING_CACHE_DIR) env.cacheDir = process.env.EMBEDDING_CACHE_DIR;
        return (await pipeline("feature-extraction", EMBEDDING_MODEL)) as unknown as Extractor;
      })().catch((e: unknown) => {
        // Don't keep a failed load (no network, unwritable cache): the next job tries again.
        extractor = null;
        throw e;
      });
      const run = await extractor;
      const out: number[][] = [];
      // Small batches keep memory flat on a modest machine.
      for (let i = 0; i < texts.length; i += 16) {
        const batch = texts.slice(i, i + 16).map((t) => `${kind}: ${t.slice(0, 2000)}`);
        out.push(...(await run(batch, { pooling: "mean", normalize: true })).tolist());
      }
      if (out[0] && out[0].length !== EMBEDDING_DIMENSIONS) throw new Error(`El modelo devuelve ${out[0].length} dimensiones y la base de datos espera ${EMBEDDING_DIMENSIONS}`);
      return out;
    },
  };
}

/**
 * Deterministic bag-of-words vectors for tests: texts that share words end up close.
 * Not a semantic model; it only has to make retrieval testable without downloading one.
 */
export function hashEmbedder(): Embedder {
  return {
    name: "hash",
    async embed(texts) {
      return texts.map((t) => {
        const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
        for (const word of t.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").match(/[a-z0-9]{3,}/g) ?? []) {
          let h = 2166136261;
          for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
          v[(h >>> 0) % EMBEDDING_DIMENSIONS]! += 1;
        }
        const norm = Math.hypot(...v) || 1;
        return v.map((x) => x / norm);
      });
    },
  };
}
