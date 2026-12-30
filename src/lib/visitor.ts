import { createHash, timingSafeEqual } from "node:crypto";
import { requireSecret } from "@/lib/env";

// Gemini's free tier may not be offered to people in the EEA, the UK or
// Switzerland. The last line is EU territories that have their own codes.
const NO_FREE_GEMINI = new Set(
  `AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE
   IS LI NO GB CH
   AX GF GP MF MQ RE YT`.split(/\s+/),
);

/**
 * Reads who is asking. Anyone can add a header, so the visitor headers count
 * only when our own proxy sent them. Without it, everyone shares one daily
 * limit and only Groq is used.
 */
export function readVisitor(headers: Headers): {
  ip: string;
  geminiAllowed: boolean;
} {
  const trusted = isFromOurProxy(headers);
  const country = (trusted && headers.get("x-visitor-country")) || devCountry();
  return {
    ip: (trusted && headers.get("x-visitor-ip")) || "unknown",
    geminiAllowed: /^[A-Z]{2}$/.test(country) && !NO_FREE_GEMINI.has(country),
  };
}

/** Our proxy proves itself with a secret that only it and this app know. */
function isFromOurProxy(headers: Headers): boolean {
  if (!process.env.PROXY_SECRET) return false;
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(
    hash(headers.get("x-proxy-secret") ?? ""),
    hash(requireSecret("PROXY_SECRET")),
  );
}

/** Only for a developer's own computer. The live site ignores it. */
function devCountry(): string {
  const isLive = process.env.NODE_ENV === "production";
  return (!isLive && process.env.DEV_COUNTRY) || "";
}
