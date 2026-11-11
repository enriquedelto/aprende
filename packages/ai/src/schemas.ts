/**
 * Output schemas of every AI feature. Item payloads and keys travel as JSON strings: their shape
 * depends on the item type, and each one is validated afterwards by that type in @aprende/items.
 */
import { z } from "zod";

export const BloomLevel = z.enum(["remember", "understand", "apply", "analyze", "evaluate", "create"]);

export const ConceptMap = z.object({
  title: z.string().min(1),
  description: z.string(),
  modules: z
    .array(
      z.object({
        title: z.string().min(1),
        concepts: z
          .array(
            z.object({
              /** Short stable slug used only to express edges inside this answer. */
              key: z.string().min(1),
              title: z.string().min(1),
              summary: z.string(),
              prerequisites: z.array(z.string()),
              confusableWith: z.array(z.string()),
              objectives: z.array(z.object({ statement: z.string().min(1), bloom: BloomLevel })).min(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export type ConceptMap = z.infer<typeof ConceptMap>;

export const LessonDraft = z.object({
  title: z.string().min(1),
  /** One question to think about before reading (E13). */
  prequestion: z.string().min(1),
  blocks: z
    .array(
      z.object({
        type: z.enum(["text", "example", "worked", "diagram"]),
        title: z.string(),
        /** Markdown for text/example; Mermaid source for diagram; empty for worked. */
        body: z.string(),
        /** Only for worked examples. */
        steps: z.array(z.string()),
      }),
    )
    .min(1),
});
export type LessonDraft = z.infer<typeof LessonDraft>;

export const GeneratedItem = z.object({
  /** Which objective (index in the request) this item assesses. */
  objectiveIndex: z.number().int().nonnegative(),
  /** Items sharing a family are isomorphic variants of the same question. */
  family: z.string().min(1),
  type: z.string().min(1),
  payloadJson: z.string().min(2),
  keyJson: z.string().min(2),
  hints: z.array(z.string()),
  explanation: z.string(),
  bloom: BloomLevel,
  difficulty: z.number().int().min(1).max(5),
  /** Applies the idea in a context not used in the lesson (E18). */
  transfer: z.boolean(),
});
export const GeneratedItems = z.object({ items: z.array(GeneratedItem) });
export type GeneratedItem = z.infer<typeof GeneratedItem>;

/** The verifier answers the item blind; the app grades that answer against the key. */
export const BlindAnswer = z.object({ responseJson: z.string().min(2), sure: z.boolean(), problem: z.string() });

export const OpenGrade = z.object({
  criteria: z.array(z.object({ id: z.string(), met: z.union([z.literal(0), z.literal(0.5), z.literal(1)]), quote: z.string(), note: z.string() })),
  feedback: z.string(),
  /** Short label of the misconception shown, or empty. */
  misconception: z.string(),
});
export type OpenGrade = z.infer<typeof OpenGrade>;

export const TutorReply = z.object({
  message: z.string().min(1),
  /** 0 question, 1 nudge, 2 hint, 3 worked step. */
  helpLevel: z.number().int().min(0).max(3),
});
export type TutorReply = z.infer<typeof TutorReply>;
