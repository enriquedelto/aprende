"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function SignupForm() {
  const router = useRouter();
  const [pending, start] = useSafeTransition();
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (fd: FormData) =>
    start(async () => {
      setError(null);
      const { error } = await authClient.signUp.email({ name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? "") });
      if (error) return setError(error.message ?? "No se pudo crear la cuenta.");
      router.replace("/");
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Crear la cuenta</h1>
        <p className="mt-1 text-sm text-ink-2">Esta instalación es para una sola persona: la primera cuenta es la única.</p>
      </div>
      <form onSubmit={submitForm(onSubmit)} className="space-y-4">
        <Field label="Nombre">
          <Input name="name" autoComplete="name" required autoFocus />
        </Field>
        <Field label="Correo">
          <Input name="email" type="email" autoComplete="username" required />
        </Field>
        <Field label="Contraseña" hint="Al menos 10 caracteres.">
          <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
        </Field>
        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Crear cuenta
        </Button>
      </form>
    </div>
  );
}
