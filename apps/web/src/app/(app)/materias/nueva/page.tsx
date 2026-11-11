import { PageHeader } from "@/components/page-header";
import { NewSubjectForm } from "./form";

export const metadata = { title: "Nueva materia" };

export default function NewSubject() {
  return (
    <>
      <PageHeader title="¿Qué quieres aprender?" subtitle="Se prepara un mapa de conceptos con prerrequisitos; podrás editarlo antes de empezar." />
      <NewSubjectForm />
    </>
  );
}
