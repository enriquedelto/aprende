/**
 * Push notifications end to end on the sending side: what the worker would put on the wire is
 * decrypted here with the subscription's private key, as the browser does (RFC 8291, aes128gcm),
 * and the VAPID signature is checked as the push service does (RFC 8292). Only the delivery by the
 * real push service to a phone is left to manual testing.
 */
import { createECDH, createPublicKey, createDecipheriv, hkdfSync, randomBytes, verify } from "node:crypto";
import * as webpush from "web-push";
import { listPushSubscriptions, savePushSubscription, type PushMessage } from "@aprende/core";
import type { Database } from "@aprende/db";
import { createTestDb } from "@aprende/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sendPush } from "../src/handlers";

const b64u = (b: Buffer) => b.toString("base64url");
let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Database;
  close = t.close;
});
afterAll(() => close());

/** A browser-side subscription: P-256 key pair and auth secret. */
function browserSubscription(endpoint: string) {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, sub: { endpoint, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}

/** RFC 8291 + RFC 8188 decryption, single record. */
function decrypt(body: Buffer, ecdh: ReturnType<typeof createECDH>, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const idlen = body[20]!;
  const serverPublic = body.subarray(21, 21 + idlen);
  const ciphertext = body.subarray(21 + idlen);
  const shared = ecdh.computeSecret(serverPublic);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), serverPublic]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(-16));
  const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  // The last record ends with the delimiter 0x02 followed by optional zero padding.
  const end = padded.lastIndexOf(2);
  return padded.subarray(0, end).toString("utf8");
}

describe("push", () => {
  it("encrypts for the browser, signs with VAPID and forgets subscriptions the browser dropped", async () => {
    const vapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.VAPID_SUBJECT = "mailto:prueba@example.com";

    const phone = browserSubscription("https://push.example.net/send/telefono");
    const gone = browserSubscription("https://push.example.net/send/caducada");
    await savePushSubscription(db, phone.sub);
    await savePushSubscription(db, gone.sub);

    const wire: { endpoint: string; headers: Record<string, string>; body: Buffer }[] = [];
    const send = async (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, options: { TTL: number }) => {
      if (sub.endpoint.endsWith("caducada")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      // Exactly what sendNotification would put on the wire, without the network.
      const req = webpush.generateRequestDetails(sub, payload, options) as { endpoint: string; headers: Record<string, string>; body: Buffer };
      wire.push(req);
    };

    const message: PushMessage = { title: "Toca repasar", body: "12 tarjetas · unos 8 min", url: "/", tag: "recordatorio" };
    expect(await sendPush(db, message, send)).toEqual({ sent: 1 });

    const [req] = wire;
    expect(req!.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(req!.headers.TTL).toBe(6 * 3600);
    // The payload is unreadable on the wire and readable with the browser's keys.
    expect(req!.body.toString("utf8")).not.toContain("Toca repasar");
    expect(JSON.parse(decrypt(req!.body, phone.ecdh, phone.auth))).toEqual(message);

    // VAPID: "vapid t=<JWT>, k=<public key>", ES256, audience = origin of the push service.
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(req!.headers.Authorization!);
    expect(m![2]).toBe(vapid.publicKey);
    const [h, p, s] = m![1]!.split(".");
    const claims = JSON.parse(Buffer.from(p!, "base64url").toString());
    expect(claims).toMatchObject({ aud: "https://push.example.net", sub: "mailto:prueba@example.com" });
    expect(claims.exp * 1000).toBeGreaterThan(Date.now());
    const pub = Buffer.from(vapid.publicKey, "base64url");
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url"))).toBe(true);

    // 410 Gone: the subscription is removed so it is not tried again.
    expect((await listPushSubscriptions(db)).map((x) => x.endpoint)).toEqual([phone.sub.endpoint]);
  });

  it("does nothing without a message or without VAPID keys", async () => {
    expect(await sendPush(db, null)).toEqual({ sent: 0 });
    delete process.env.VAPID_PRIVATE_KEY;
    expect(await sendPush(db, { title: "x", body: "y", url: "/", tag: "t" })).toMatchObject({ sent: 0, skipped: "sin claves VAPID" });
  });
});
