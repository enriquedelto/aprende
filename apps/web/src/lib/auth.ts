import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { passkey } from "@better-auth/passkey";
import { count, schema } from "@aprende/db";
import { db } from "./db";

/** Single-user app: the first account is the only one. */
export async function hasAccount() {
  const [c] = await db().select({ n: count() }).from(schema.user);
  return (c?.n ?? 0) > 0;
}

function createAuth() {
  const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const rpID = new URL(baseURL).hostname;
  return betterAuth({
    appName: "Aprende",
    baseURL,
    database: drizzleAdapter(db(), {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, passkey: schema.passkey },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    user: {
      additionalFields: {
        role: { type: "string", input: false, defaultValue: "admin" },
        locale: { type: "string", input: false, defaultValue: "es" },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 5 * 60 } },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 8 }, "/sign-up/email": { window: 60, max: 3 } },
    },
    advanced: {
      useSecureCookies: baseURL.startsWith("https://"),
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },
    trustedOrigins: [baseURL],
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            if (await hasAccount()) throw new APIError("FORBIDDEN", { message: "Esta instalación ya tiene su cuenta." });
            const owner = process.env.ADMIN_EMAIL?.trim().toLowerCase();
            if (owner && u.email.trim().toLowerCase() !== owner) throw new APIError("FORBIDDEN", { message: "Este registro está reservado para el propietario." });
          },
        },
      },
    },
    plugins: [passkey({ rpID, rpName: "Aprende", origin: baseURL }), nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
declare global {
  // eslint-disable-next-line no-var
  var __aprendeAuth: Auth | undefined;
}

/** Lazy so `next build` never needs DATABASE_URL. */
export function auth(): Auth {
  globalThis.__aprendeAuth ??= createAuth();
  return globalThis.__aprendeAuth;
}
