/**
 * Socratic tutor (E15, E16). A conversation never produces evidence of mastery: nothing here
 * writes attempts. The reply is checked against the item's solution before it is stored.
 */
import { solutionFingerprints, tutorReply } from "@aprende/ai";
import { asc, concepts, conversations, eq, items, messages, subjects, type Database } from "@aprende/db";
import { UserError, type Ctx } from "./context";
import { logEvent } from "./state";

export interface NewConversation {
  conceptId: string;
  itemId?: string | null;
  mode?: "tutor" | "highlight" | "feynman";
  /** Text selected in a lesson. */
  quote?: string | null;
}

export async function startConversation(db: Database, input: NewConversation): Promise<string> {
  const [concept] = await db.select().from(concepts).where(eq(concepts.id, input.conceptId)).limit(1);
  if (!concept) throw new UserError("Concepto desconocido");
  const [conv] = await db.insert(conversations).values({ subjectId: concept.subjectId, conceptId: concept.id, itemId: input.itemId ?? null, mode: input.mode ?? (input.quote ? "highlight" : "tutor"), title: concept.title, quote: input.quote ?? null }).returning({ id: conversations.id });
  return conv!.id;
}

export async function sendMessage(c: Ctx, conversationId: string, text: string) {
  if (!text.trim()) throw new UserError("Escribe algo");
  const [conv] = await c.db.select().from(conversations).where(eq(conversations.id, conversationId)).limit(1);
  if (!conv) throw new UserError("Conversación desconocida");
  const [[concept], [subject], history] = await Promise.all([
    c.db.select().from(concepts).where(eq(concepts.id, conv.conceptId!)).limit(1),
    c.db.select().from(subjects).where(eq(subjects.id, conv.subjectId)).limit(1),
    c.db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(asc(messages.createdAt)),
  ]);
  const item = conv.itemId ? (await c.db.select().from(items).where(eq(items.id, conv.itemId)).limit(1))[0] : undefined;
  const helpLevel = history.reduce((m, h) => Math.max(m, h.helpLevel), 0);
  const fingerprints = item ? solutionFingerprints(item.type, item.payload, item.key) : [];

  const reply = await tutorReply(
    c,
    {
      language: subject?.language ?? "es",
      concept: `${concept?.title ?? ""}: ${concept?.summary ?? ""}`,
      exercise: item ? { prompt: JSON.stringify(item.payload), solution: `${JSON.stringify(item.key)} — ${item.explanation}`, hints: item.hints } : undefined,
      quote: conv.quote ?? undefined,
      history: history.slice(-12).map((h) => ({ role: h.role, content: h.content })),
      message: text.trim(),
      helpLevel,
    },
    fingerprints,
  );

  await c.db.insert(messages).values({ conversationId, role: "user", content: text.trim(), helpLevel: 0 });
  const [m] = await c.db.insert(messages).values({ conversationId, role: "assistant", content: reply.message, helpLevel: reply.helpLevel }).returning();
  if (reply.guarded) await logEvent(c, { type: "tutor_guarded", subjectId: conv.subjectId, conceptId: conv.conceptId, payload: { conversationId } });
  return { message: m!, guarded: reply.guarded };
}

export async function getConversation(db: Database, conversationId: string) {
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, conversationId)).limit(1);
  if (!conv) return null;
  return { ...conv, messages: await db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(asc(messages.createdAt)) };
}
