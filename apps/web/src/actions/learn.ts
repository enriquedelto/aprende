"use server";
/**
 * Server actions. Each one authenticates through aiCtx()/readCtx(), calls a use case from
 * @aprende/core and revalidates what changed. No learning logic lives here.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as core from "@aprende/core";
import { JOBS, UserError as CoreUserError, type SettingKey } from "@aprende/core";
import { AiError } from "@aprende/ai";
import { UserError } from "@/lib/errors";
import { enqueue } from "@/lib/jobs";
import { aiCtx, readCtx } from "@/lib/session";

/** Core and AI errors carry text for the learner; rethrow them so the client can show it. */
async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof CoreUserError) throw new UserError(e.message);
    if (e instanceof AiError) {
      const text: Record<string, string> = {
        rate_limit: "Se ha alcanzado el límite de la suscripción de Claude. Inténtalo más tarde.",
        quota: e.message,
        auth: "La IA no está configurada (falta el token de la suscripción).",
        overloaded: "El servicio de IA está saturado. Inténtalo en unos minutos.",
        invalid_output: "La IA devolvió algo que no se pudo usar. Inténtalo de nuevo.",
      };
      throw new UserError(text[e.code] ?? "La IA no ha podido completar la petición.");
    }
    throw e;
  }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/* -------------------------------- subjects -------------------------------- */

export async function createSubjectAction(fd: FormData) {
  const c = await aiCtx();
  const topic = str(fd, "topic");
  const depth = (str(fd, "depth") || "standard") as "simple" | "standard" | "deep";
  const subjectId = await run(async () => {
    if (str(fd, "mode") === "empty") return core.createEmptySubject(c.db, topic);
    return core.createSubjectFromTopic(c, { topic, depth, language: "es", notes: str(fd, "notes") || undefined, goal: str(fd, "goal") ? { statement: str(fd, "goal"), deadline: str(fd, "deadline") || null } : undefined });
  });
  // Content for the first concepts right away; the rest is filled in by the nightly batch.
  for (const conceptId of (await core.conceptsNeedingContent(c.db, subjectId)).slice(0, 3)) await enqueue(JOBS.generateConcept, { conceptId }, { singletonKey: conceptId });
  redirect(`/materias/${subjectId}`);
}

export async function archiveSubjectAction(subjectId: string, archived: boolean) {
  const c = await readCtx();
  await core.archiveSubject(c.db, subjectId, archived);
  revalidatePath("/");
}

export async function deleteSubjectAction(subjectId: string) {
  const c = await readCtx();
  await core.deleteSubject(c.db, subjectId);
  redirect("/");
}

/* --------------------------------- content -------------------------------- */

export async function generateConceptAction(conceptId: string, subjectId: string) {
  const c = await aiCtx();
  const r = await run(() => core.generateConceptContent(c, conceptId));
  revalidatePath(`/materias/${subjectId}`);
  return r;
}

export async function queueGenerationAction(subjectId: string) {
  const c = await readCtx();
  const pending = await core.conceptsNeedingContent(c.db, subjectId);
  for (const conceptId of pending.slice(0, 6)) await enqueue(JOBS.generateConcept, { conceptId }, { singletonKey: conceptId });
  return Math.min(6, pending.length);
}

export async function addFlashcardAction(conceptId: string, subjectId: string, fd: FormData) {
  const c = await readCtx();
  await run(() => core.addFlashcard(c.db, conceptId, str(fd, "front"), str(fd, "back")));
  revalidatePath(`/materias/${subjectId}/concepto/${conceptId}`);
}

export async function reportItemAction(itemId: string, note: string) {
  const c = await readCtx();
  await run(() => core.reportContent(c, { type: "item", id: itemId }, note));
  revalidatePath("/revision");
}

export async function resolveReportAction(reportId: string, action: "restore" | "retire" | "dismiss", resolution: string) {
  const c = await readCtx();
  await run(() => core.resolveReport(c, reportId, action, resolution));
  revalidatePath("/revision");
}

export async function itemStatusAction(itemId: string, status: "verified" | "retired") {
  const c = await readCtx();
  await core.setItemStatus(c.db, itemId, status, status === "verified" ? "Aprobada tras revisarla" : "Retirada en revisión");
  revalidatePath("/revision");
}

export async function editItemAction(itemId: string, fd: FormData) {
  const c = await readCtx();
  await run(async () => {
    let payload: unknown, key: unknown;
    try {
      payload = JSON.parse(str(fd, "payload"));
      key = JSON.parse(str(fd, "key"));
    } catch {
      throw new CoreUserError("El JSON no es válido");
    }
    await core.editItem(c.db, itemId, { payload, key, explanation: str(fd, "explanation") });
  });
  revalidatePath("/revision");
}

/* ----------------------------------- map ---------------------------------- */

export async function addConceptAction(subjectId: string, fd: FormData) {
  const c = await readCtx();
  await run(() => core.addConcept(c.db, subjectId, { title: str(fd, "title"), summary: str(fd, "summary"), objectives: str(fd, "objectives").split("\n") }));
  revalidatePath(`/materias/${subjectId}/mapa`);
}

export async function updateConceptAction(subjectId: string, conceptId: string, fd: FormData) {
  const c = await readCtx();
  await run(() => core.updateConcept(c.db, conceptId, { title: str(fd, "title"), summary: str(fd, "summary") }));
  revalidatePath(`/materias/${subjectId}/mapa`);
}

export async function deleteConceptAction(subjectId: string, conceptId: string) {
  const c = await readCtx();
  await core.deleteConcept(c.db, conceptId);
  revalidatePath(`/materias/${subjectId}/mapa`);
}

export async function prerequisiteAction(subjectId: string, prerequisiteId: string, conceptId: string, add: boolean) {
  const c = await readCtx();
  await run(() => (add ? core.addPrerequisite(c.db, subjectId, prerequisiteId, conceptId) : core.removePrerequisite(c.db, prerequisiteId, conceptId)));
  revalidatePath(`/materias/${subjectId}/mapa`);
}

export async function addObjectiveAction(subjectId: string, conceptId: string, fd: FormData) {
  const c = await readCtx();
  await run(() => core.addObjective(c.db, conceptId, str(fd, "statement")));
  revalidatePath(`/materias/${subjectId}/mapa`);
}

export async function skipConceptAction(subjectId: string, conceptId: string, skipped: boolean) {
  const c = await readCtx();
  await run(() => core.recordEvent(c, { type: skipped ? "concept_skipped" : "concept_unskipped", conceptId }));
  revalidatePath(`/materias/${subjectId}`);
}

/* --------------------------------- studying -------------------------------- */

/** Without a length it goes back to the session left halfway; asking for a length always starts a new one. */
export async function startSessionAction(subjectId: string, budgetMinutes?: number) {
  const c = await readCtx();
  const open = budgetMinutes == null ? await core.resumableSession(c, subjectId) : null;
  if (open) redirect(`/estudiar/${open.sessionId}`);
  const s = await run(() => core.startSession(c, { subjectId, budgetMinutes }));
  if (!s.sessionId) return { sessionId: null, waitingForContent: s.waitingForContent };
  redirect(`/estudiar/${s.sessionId}`);
}

export async function sessionQueueAction(sessionId: string) {
  const c = await readCtx();
  return core.sessionQueue(c, sessionId);
}

export async function hintAction(sessionItemId: string, index: number) {
  const c = await readCtx();
  return run(() => core.requestHint(c, sessionItemId, index));
}

export async function lessonSeenAction(conceptId: string, sessionId: string) {
  const c = await readCtx();
  await run(() => core.markLessonSeen(c, conceptId, sessionId));
}

export async function skipStepAction(sessionItemId: string) {
  const c = await readCtx();
  await core.skipStep(c, sessionItemId);
}

export async function finishSessionAction(sessionId: string) {
  const c = await readCtx();
  const summary = await core.finishSession(c, sessionId);
  await enqueue(JOBS.gradePending, {});
  revalidatePath("/");
  return summary;
}

/* -------------------------------- assessment ------------------------------- */

export async function startPlacementAction(subjectId: string) {
  const c = await readCtx();
  const id = await run(() => core.startPlacement(c, subjectId));
  redirect(`/materias/${subjectId}/diagnostico/${id}`);
}

export async function placementStepAction(sessionId: string) {
  const c = await readCtx();
  return run(() => core.nextPlacementStep(c, sessionId));
}

export async function placementAnswerAction(sessionId: string, sessionItemId: string, response: unknown, confidence: number | null) {
  const c = await readCtx();
  const fb = await run(() => core.answerPlacement(c, sessionId, { sessionItemId, response, confidence }));
  return { correct: fb.grade.status === "graded" && fb.grade.correct };
}

export async function finishPlacementAction(sessionId: string, subjectId: string) {
  const c = await readCtx();
  const r = await run(() => core.finishPlacement(c, sessionId));
  revalidatePath(`/materias/${subjectId}`);
  return { known: r.likelyKnown.length, unknown: r.likelyUnknown.length, questions: r.questions };
}

export async function createExamAction(subjectId: string, size: number) {
  const c = await readCtx();
  const e = await run(() => core.createExam(c, subjectId, { size }));
  redirect(`/materias/${subjectId}/examen/${e.examId}`);
}

export async function finishExamAction(examId: string, subjectId: string) {
  const c = await aiCtx();
  // Open answers are graded before the report so the score is complete when the model is available.
  await core.gradeAllPending(c).catch(() => undefined);
  await run(() => core.finishExam(c, examId));
  revalidatePath(`/materias/${subjectId}/examen/${examId}`);
}

export async function gradePendingAction() {
  const c = await aiCtx();
  const r = await run(() => core.gradeAllPending(c));
  revalidatePath("/pendientes");
  return r;
}

/* ----------------------------------- tutor --------------------------------- */

export async function startConversationAction(conceptId: string, itemId?: string | null, quote?: string | null) {
  const c = await readCtx();
  return run(() => core.startConversation(c.db, { conceptId, itemId, quote }));
}

export async function sendMessageAction(conversationId: string, text: string) {
  const c = await aiCtx();
  const r = await run(() => core.sendMessage(c, conversationId, text));
  return { content: r.message.content, helpLevel: r.message.helpLevel, guarded: r.guarded };
}

/* --------------------------------- settings -------------------------------- */

export async function setSettingAction(key: SettingKey, value: string | number) {
  const c = await readCtx();
  await run(() => core.setSetting(c.db, key, value as never));
  revalidatePath("/ajustes");
}

export async function updatePlanAction(subjectId: string, fd: FormData) {
  const c = await readCtx();
  const weekdays = fd.getAll("weekday").map(Number);
  await core.updateStudyPlan(c.db, subjectId, {
    dailyMinutes: Math.min(240, Math.max(5, Number(str(fd, "dailyMinutes")) || 20)),
    maxNewPerDay: Math.min(50, Math.max(0, Number(str(fd, "maxNewPerDay")) || 8)),
    deadline: str(fd, "deadline") || null,
    weekdays,
    whenWhere: str(fd, "whenWhere"),
  });
  revalidatePath(`/materias/${subjectId}`);
}

export async function optimizeNowAction() {
  await readCtx();
  await enqueue(JOBS.optimizeFsrs, {});
}

export async function resetFsrsAction() {
  const c = await readCtx();
  await core.resetFsrsParams(c.db);
  // Every interval depends on the parameters: recompute the state of each subject.
  for (const s of await core.listSubjects(c.db)) await core.rebuild(c.db, s.id);
  revalidatePath("/ajustes");
}

export async function rebuildAction(subjectId: string) {
  const c = await readCtx();
  const r = await core.rebuild(c.db, subjectId);
  revalidatePath(`/materias/${subjectId}`);
  return r;
}
