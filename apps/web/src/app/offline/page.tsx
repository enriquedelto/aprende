export const metadata = { title: "Sin conexión" };

export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-3 px-5 text-center">
      <h1 className="text-3xl font-semibold">Sin conexión</h1>
      <p className="text-ink-2">Las respuestas que des en una sesión abierta se guardan en este dispositivo y se envían al volver la conexión.</p>
    </main>
  );
}
