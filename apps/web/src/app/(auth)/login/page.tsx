import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { hasAccount } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar" };

export default async function LoginPage() {
  await connection();
  if (!(await hasAccount())) redirect("/registro");
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
