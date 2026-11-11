"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/forms";
import { useSafeTransition } from "@/lib/use-safe-transition";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [pending, start] = useSafeTransition();
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (fd: FormData) =>
    start(async () => {
      setError(null);
      const { error } = await authClient.signIn.email({ email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? ""), rememberMe: true });
      if (error) return setError(error.status === 429 ? "Demasiados intentos. Espera un minuto." : "Correo o contraseña incorrectos.");
      router.replace(next);
      router.refresh();
    });

  const withPasskey = () =>
    start(async () => {
      setError(null);
      const res = await authClient.signIn.passkey();
      if (res?.error) return setError("No se pudo usar la llave de acceso.");
      router.replace(next);
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Entrar</h1>
      <form onSubmit={submitForm(onSubmit)} className="space-y-4">
        <Field label="Correo">
          <Input name="email" type="email" autoComplete="username webauthn" required autoFocus />
        </Field>
        <Field label="Contraseña">
          <Input name="password" type="password" autoComplete="current-password" required minLength={8} />
        </Field>
        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Entrar
        </Button>
      </form>
      <Button variant="outline" size="lg" className="w-full" onClick={withPasskey} disabled={pending}>
        <KeyRound /> Entrar con llave de acceso
      </Button>
    </div>
  );
}
