import { hash, verify } from "@node-rs/argon2";
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Argon2id at OWASP's recommended cost (19 MiB, 2 passes), which is this library's default.
const CURRENT_PARAMS = "$argon2id$v=19$m=19456,t=2,p=1$";
const DUMMY_HASH = `${CURRENT_PARAMS}AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;

export const hashPassword = (password: string) => hash(password);

/** True for a hash made before the current settings; login replaces it. */
export const needsRehash = (stored: string) => !stored.startsWith(CURRENT_PARAMS);

/** Pass undefined for an unknown user: it costs the same time, so response timing reveals nothing. */
export async function verifyPassword(password: string, stored: string | undefined) {
  if (stored && !stored.startsWith("$")) return verifyScrypt(password, stored);
  const matches = await verify(stored ?? DUMMY_HASH, password);
  return stored !== undefined && matches;
}

/** Accounts created before the move to Argon2id. */
function verifyScrypt(password: string, stored: string) {
  const [saltHex, keyHex] = stored.split(":");
  const salt = Buffer.from(saltHex ?? "", "hex");
  const key = Buffer.from(keyHex ?? "", "hex");
  if (!salt.length || key.length !== 64) return Promise.resolve(false);
  return new Promise<boolean>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, derived) =>
      err ? reject(err) : resolve(timingSafeEqual(derived, key)),
    ),
  );
}

/** Random token for the user, plus the only form of it we store. */
export function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token) };
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export const hmacSha256 = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("hex");

export function safeEqual(a: string, b: string) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
