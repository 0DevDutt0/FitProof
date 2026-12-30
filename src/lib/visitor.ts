// Gemini's free tier may not be offered to people in the EEA, the UK or
// Switzerland. The last line is EU territories that have their own codes.
const NO_FREE_GEMINI = new Set(
  `AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE
   IS LI NO GB CH
   AX GF GP MF MQ RE YT`.split(/\s+/),
);

/**
 * Reads the headers set by our own Netlify edge function, which replaces any
 * that the visitor sends. Without them, everyone shares one daily limit and
 * only Groq is used.
 */
export function readVisitor(headers: Headers): {
  ip: string;
  geminiAllowed: boolean;
} {
  const country =
    headers.get("x-visitor-country") ?? process.env.DEV_COUNTRY ?? "";
  return {
    ip: headers.get("x-visitor-ip") ?? "unknown",
    geminiAllowed: /^[A-Z]{2}$/.test(country) && !NO_FREE_GEMINI.has(country),
  };
}
