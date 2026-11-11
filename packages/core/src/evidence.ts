/**
 * The feature catalogue (docs/plan.md, section 6) and the evidence behind each feature
 * (docs/evidencia.md). `pnpm check:evidence` fails when a feature points at a row that does not
 * exist, or has no row and is not declared experimental. The app shows this as "why it works this way".
 */
export interface FeatureEvidence {
  id: string;
  title: string;
  /** Rows of docs/evidencia.md. */
  evidence: string[];
  /** No direct evidence: an engineering or product decision, said openly. */
  experimental?: string;
}

export const FEATURES: FeatureEvidence[] = [
  { id: "F01", title: "Crear materia desde un tema, tus fuentes o Anki", evidence: [], experimental: "Función de producto; la calidad se controla con E26" },
  { id: "F02", title: "Mapa de conceptos con prerrequisitos", evidence: ["E14"] },
  { id: "F03", title: "Metas con fecha y plan de carga", evidence: ["E20"] },
  { id: "F04", title: "Diagnóstico adaptativo inicial", evidence: ["E13", "E23"] },
  { id: "F05", title: "Lecciones cortas con pre-pregunta y recuperación final", evidence: ["E01", "E09", "E13"] },
  { id: "F06", title: "Ejemplos resueltos con desvanecimiento", evidence: ["E07", "E08"] },
  { id: "F07", title: "Tutor socrático con pistas escalonadas", evidence: ["E15", "E16"] },
  { id: "F08", title: "Modo Feynman con rúbrica congelada", evidence: ["E06"] },
  { id: "F09", title: "Sesión diaria: repasos, material nuevo e intercalado", evidence: ["E01", "E03", "E04", "E05"] },
  { id: "F10", title: "Trece tipos de pregunta", evidence: ["E01", "E17"] },
  { id: "F11", title: "Confianza antes de responder, feedback y malentendidos", evidence: ["E10", "E11"] },
  { id: "F12", title: "Tarjetas propias y notas", evidence: ["E01"] },
  { id: "F13", title: "Repasos sin conexión", evidence: [], experimental: "Comodidad; no cambia el método" },
  { id: "F14", title: "Comprobaciones de dominio sin ayuda", evidence: ["E14", "E16"] },
  { id: "F15", title: "Exámenes con preguntas reservadas y sondas de transferencia", evidence: ["E02", "E18", "E25"] },
  { id: "F16", title: "Informe «¿está funcionando?»", evidence: ["E11", "E25"] },
  { id: "F17", title: "Panel de progreso", evidence: ["E11"] },
  { id: "F18", title: "Explicación de cada decisión del sistema", evidence: [], experimental: "Transparencia; sin estudio propio" },
  { id: "F19", title: "Recordatorios según tu plan", evidence: ["E20"] },
  { id: "F20", title: "Importar, exportar y copias de seguridad", evidence: [], experimental: "Función de sistema" },
  { id: "F21", title: "Servidor MCP", evidence: [], experimental: "Función de sistema" },
  { id: "F22", title: "Ajustes de política y experimentos n=1", evidence: ["E03", "E12"] },
  { id: "F23", title: "Intenta antes de la lección (fallo productivo)", evidence: ["E19"], experimental: "Evidencia de confianza C" },
];

export const REASON_TEXT: Record<string, string> = {
  consolidate: "Ya lo has empezado; un poco más de práctica antes de demostrarlo sin ayuda.",
  due: "Toca repasarlo: es el momento en que recordarlo cuesta lo justo para que el repaso sirva.",
  unlocked: "Material nuevo: ya dominas lo que hace falta para empezarlo.",
  ready_for_check: "Tu práctica va bien; demuéstralo sin ayuda para darlo por dominado.",
  transfer_probe: "Lo recuerdas; ahora en un contexto distinto, para comprobar que lo sabes usar.",
  relearn: "Antes no salió: otro intento, con otra pregunta.",
  diagnostic: "Pregunta de diagnóstico para saber por dónde empezar.",
  exam: "Pregunta de examen: no la has visto nunca.",
};
