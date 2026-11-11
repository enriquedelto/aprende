import { redirect } from "next/navigation";
import { connection } from "next/server";
import { hasAccount } from "@/lib/auth";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Crear la cuenta" };

export default async function SignupPage() {
  await connection();
  if (await hasAccount()) redirect("/login");
  return <SignupForm />;
}
