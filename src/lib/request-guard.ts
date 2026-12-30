/**
 * True when our own page sent the request. Browsers set these headers
 * themselves, so another website cannot fake them. Leaving CORS closed is not
 * enough: it only hides the answer, after the check has been counted and run.
 */
export function isSameOrigin(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;

  // A proxy may replace Host, so x-forwarded-host comes first. Next.js finds
  // its own address the same way when it checks Server Actions.
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = (forwarded || headers.get("host"))?.toLowerCase();
  const origin = URL.parse(headers.get("origin") ?? "");
  return Boolean(host) && origin?.host === host;
}

/**
 * Browsers let any page send plain text and form data to another website, but
 * ask that website first before they send JSON. We never say yes.
 */
export function isJson(headers: Headers): boolean {
  return /^application\/json\s*(?:;|$)/i.test(headers.get("content-type") ?? "");
}

/** Reads the body, or stops and returns null once it passes `maxBytes`. */
export async function readText(
  request: Request,
  maxBytes: number,
): Promise<string | null> {
  // Only a shortcut: this header can be missing or wrong, so bytes are counted.
  if (Number(request.headers.get("content-length")) > maxBytes) return null;

  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of request.body ?? []) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) return null; // Leaving the loop cancels the stream.
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
