import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ImportForm } from "./form";

export const metadata = { title: "Importar de Anki" };

export default function ImportPage() {
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/ajustes" className="text-accent hover:underline">
          ← Ajustes
        </Link>
      </p>
      <PageHeader title="Importar de Anki" subtitle="Se crea una materia con tus tarjetas, un concepto por mazo o etiqueta." />
      <div className="mb-4 max-w-prose space-y-2 text-sm text-ink-2">
        <p>
          En Anki: <strong>Archivo → Exportar → Paquete de mazo de Anki (.apkg)</strong>, mejor sin «Incluir multimedia» para que pese menos. También vale <strong>Notas en texto plano (.txt)</strong> con «incluir nombre del mazo» o «incluir etiquetas».
        </p>
        <p>
          Se importan el anverso y el reverso de cada nota; las notas de huecos (cloze) dan una tarjeta por hueco. No se importan imágenes, audio ni el historial de repasos: aquí empiezan como tarjetas nuevas y tu memoria se mide desde cero. Una nota que solo tenga una imagen se omite.
        </p>
      </div>
      <ImportForm />
    </>
  );
}
