import { createHmac } from "node:crypto";
import { getConfig } from "@/server/config/env";

const DEV_SECRET = "niceideas-development-only-interaction-secret";

/** HMAC of a value under this deployment's secret, separate per `kind` (192 bits, base64url). */
export function keyedHash(kind: string, value: string): string {
  const secret = getConfig().INTERACTION_SECRET ?? DEV_SECRET;
  return createHmac("sha256", secret).update(`${kind}:${value}`).digest("base64url").slice(0, 32);
}
