import { readRawBody } from "./read-json";

export const FORM_TYPE = "application/x-www-form-urlencoded";

/** Media type of the body without parameters, lower case; null when not sent. */
export const bodyType = (request: Request) => request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || null;

/** URL-encoded form body (also without a `Content-Type`: Android WebView posts may lack it); null when unusable. */
export async function readForm(request: Request, maxBytes: number): Promise<URLSearchParams | null> {
  const type = bodyType(request);
  if (type !== null && type !== FORM_TYPE) return null;
  try {
    return new URLSearchParams(Buffer.from(await readRawBody(request, maxBytes)).toString("utf8"));
  } catch {
    return null;
  }
}
