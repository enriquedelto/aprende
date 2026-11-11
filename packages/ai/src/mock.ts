/**
 * Deterministic fixtures so the whole app works with AI_BACKEND=mock (unit tests, E2E, demos).
 * The mock builds valid content from the request text itself, so flows can be asserted end to end.
 */
import type { AiContent } from "./types";

export type MockHandler = (req: { feature: string; system: string; content: AiContent[] }) => unknown;

const textOf = (content: AiContent[]) => content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("\n");
const tag = (text: string, name: string) => text.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]?.trim() ?? "";

export function defaultMockHandlers(): Record<string, MockHandler> {
  return {
    concept_map: (r) => {
      const topic = tag(textOf(r.content), "tema") || "Tema simulado";
      const concept = (key: string, title: string, prerequisites: string[], confusableWith: string[] = []) => ({
        key,
        title,
        summary: `Resumen simulado de ${title}.`,
        prerequisites,
        confusableWith,
        objectives: [
          { statement: `Define ${title}`, bloom: "remember" },
          { statement: `Aplica ${title} a un caso`, bloom: "apply" },
        ],
      });
      return {
        title: topic,
        description: `Curso simulado sobre ${topic}.`,
        modules: [
          { title: "Fundamentos", concepts: [concept("base", "Idea base", []), concept("partes", "Partes", ["base"], ["tipos"])] },
          { title: "Aplicación", concepts: [concept("tipos", "Tipos", ["base"], ["partes"]), concept("uso", "Uso práctico", ["partes", "tipos"])] },
        ],
      };
    },
    lesson: (r) => {
      const concept = tag(textOf(r.content), "concepto") || "Concepto";
      return {
        title: concept,
        prequestion: `Antes de leer: ¿qué crees que es ${concept}?`,
        blocks: [
          { type: "example", title: "Un caso concreto", body: `Ejemplo simulado de **${concept}**.`, steps: [] },
          { type: "text", title: "La idea", body: `Explicación simulada de ${concept}.`, steps: [] },
          { type: "worked", title: "Paso a paso", body: "", steps: ["Identifica los datos.", "Aplica la regla.", "Comprueba el resultado."] },
          // Fenced, as the real model sometimes writes it: the app must strip the fence.
          { type: "diagram", title: "Mapa de la idea", body: "```mermaid\nflowchart LR\n  A[Datos] --> B[Regla] --> C[Resultado]\n```", steps: [] },
          // A diagram that does not parse must be left out without breaking the lesson.
          { type: "diagram", title: "Diagrama roto", body: "esto no es mermaid -->", steps: [] },
        ],
      };
    },
    items: (r) => {
      const text = textOf(r.content);
      const objectives = [...text.matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => ({ index: Number(m[1]), statement: m[2]!.trim().replace(/ ((remember|understand|apply|analyze|evaluate|create))$/, "") }));
      const items = objectives.flatMap((o) => {
        const base = { objectiveIndex: o.index, hints: ["Piensa en la definición.", "Descarta lo que no encaja."], explanation: `Porque así se define: ${o.statement}.`, difficulty: 2 };
        const mcq = (n: number, transfer = false) => ({
          ...base,
          family: `f${o.index}-mcq`,
          type: "mcq",
          payloadJson: JSON.stringify({
            prompt: `(${n}) ${o.statement}: ¿cuál es correcta?`,
            options: [
              { id: "a", text: "La correcta" },
              { id: "b", text: "Un error frecuente" },
              { id: "c", text: "Otra confusión" },
            ],
          }),
          keyJson: JSON.stringify({ correct: "a", distractors: { b: "confunde la definición", c: "mezcla dos conceptos" } }),
          bloom: "understand",
          transfer,
        });
        return [
          mcq(1),
          mcq(2),
          mcq(3),
          mcq(4, true),
          { ...base, family: `f${o.index}-short`, type: "short", payloadJson: JSON.stringify({ prompt: `${o.statement}: escribe "correcto"` }), keyJson: JSON.stringify({ accepted: ["correcto"] }), bloom: "remember", transfer: false },
          {
            ...base,
            family: `f${o.index}-explain`,
            type: "explain",
            payloadJson: JSON.stringify({ prompt: `Explica con tus palabras: ${o.statement}` }),
            keyJson: JSON.stringify({ rubric: [{ id: "idea", criterion: "Enuncia la idea central" }, { id: "ejemplo", criterion: "Da un ejemplo propio" }], modelAnswer: "Respuesta modelo simulada." }),
            bloom: "understand",
            transfer: false,
          },
          // A deliberately wrong key: the blind verification must send it to quarantine.
          { ...base, family: `f${o.index}-bad`, type: "mcq", payloadJson: JSON.stringify({ prompt: `(mal) ${o.statement}`, options: [{ id: "a", text: "La correcta" }, { id: "b", text: "Falsa" }, { id: "c", text: "Otra falsa" }] }), keyJson: JSON.stringify({ correct: "b" }), bloom: "understand", transfer: false },
        ];
      });
      return { items };
    },
    verify_item: (r) => {
      const text = textOf(r.content);
      const type = tag(text, "tipo");
      // The mock "knows" the fixtures above: option "a" and the word "correcto".
      const response = type === "mcq" ? { choice: "a" } : type === "short" ? { text: "correcto" } : {};
      return { responseJson: JSON.stringify(response), sure: true, problem: "" };
    },
    grade_open: (r) => {
      const text = textOf(r.content);
      const answer = tag(text, "respuesta_alumno");
      const ids = [...text.matchAll(/^- \[([\w-]+)\]/gm)].map((m) => m[1]!);
      const good = answer.split(/\s+/).length >= 12;
      return {
        criteria: ids.map((id, i) => ({ id, met: good ? 1 : i === 0 ? 0.5 : 0, quote: answer.slice(0, 40), note: good ? "Cumple" : "Incompleto" })),
        feedback: good ? "Bien explicado (simulado)." : "Falta desarrollar la idea (simulado).",
        misconception: good ? "" : "explicación superficial",
      };
    },
    tutor: (r) => {
      const text = textOf(r.content);
      // Lets tests check the guard: asking for the leak makes the mock reveal the answer.
      const leak = /FILTRA/.test(text) ? tag(text, "solucion_oculta") : "";
      return { message: leak ? `La respuesta es ${leak}.` : "¿Qué has probado hasta ahora? Explícame tu razonamiento.", helpLevel: leak ? 3 : 0 };
    },
  };
}
