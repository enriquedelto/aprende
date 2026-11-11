/**
 * `pnpm --filter @aprende/worker ai:check`: one small real request to confirm that the configured
 * AI backend answers with valid structured output. Costs a single request and writes nothing.
 */
import { z } from "zod";
import { createProvider, modelFor } from "@aprende/ai";

const provider = createProvider();
console.log(`Backend: ${provider.backend}`);
if (provider.backend === "mock") {
  console.log("IA simulada: no hay nada real que comprobar.");
  process.exit(0);
}
const started = Date.now();
try {
  const { data, usage } = await provider.structured({
    feature: "check",
    system: "Responde solo con el JSON pedido.",
    content: [{ type: "text", text: "¿Cuánto es 2 + 3? Responde en el campo answer." }],
    schema: z.object({ answer: z.number() }),
    model: provider.backend === "mock" ? undefined : modelFor("verify_item"),
    effort: "low",
  });
  if (data.answer !== 5) throw new Error(`Respuesta inesperada: ${JSON.stringify(data)}`);
  console.log(`OK en ${Date.now() - started} ms · modelo ${provider.backend === "mock" ? "mock" : modelFor("verify_item")} · ${usage.inputTokens + usage.outputTokens} tokens`);
  process.exit(0);
} catch (e) {
  console.error(`FALLO: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
