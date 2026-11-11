import { reviewQueue } from "@aprende/core";
import { PageHeader, Section } from "@/components/page-header";
import { Empty } from "@/components/ui/empty";
import { readCtx } from "@/lib/session";
import { ItemReview } from "./item-review";

export const metadata = { title: "Revisión de contenido" };

export default async function ReviewPage() {
  const c = await readCtx();
  const q = await reviewQueue(c.db);
  const nothing = !q.reports.length && !q.quarantined.length;
  return (
    <>
      <PageHeader title="Revisión de contenido" subtitle="Las preguntas las escribe un modelo y puede equivocarse. Aquí llega lo que no pasó la verificación, lo que señalaste y lo que fallas de forma sospechosa." />
      {nothing ? <Empty title="Nada que revisar">Las preguntas en uso han pasado la verificación y no hay avisos abiertos.</Empty> : null}
      {q.reports.length ? (
        <Section title="Avisos abiertos" className="mb-8">
          {q.reports.map((r) =>
            r.item ? (
              <ItemReview key={r.id} reportId={r.id} note={r.origin === "auto" ? `Aviso automático: ${r.note}` : `Señalaste: ${r.note || "sin comentario"}`} item={{ id: r.item.id, type: r.item.type, payload: r.item.payload, key: r.item.key, explanation: r.item.explanation, verifyNote: r.item.verifyNote }} />
            ) : (
              <p key={r.id} className="text-sm text-ink-2">
                Aviso sobre contenido que ya no existe.
              </p>
            ),
          )}
        </Section>
      ) : null}
      {q.quarantined.length ? (
        <Section title="En cuarentena">
          <p className="text-sm text-ink-2">No se preguntan hasta que las apruebes o corrijas. La mayoría falló la segunda pasada: otro modelo las resolvió sin ver la clave y no coincidió.</p>
          {q.quarantined.map(({ item, concept, subject }) => (
            <ItemReview key={item.id} reportId={null} note={`${subject} · ${concept}`} item={{ id: item.id, type: item.type, payload: item.payload, key: item.key, explanation: item.explanation, verifyNote: item.verifyNote }} />
          ))}
        </Section>
      ) : null}
    </>
  );
}
