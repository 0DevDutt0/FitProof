import { createHash, timingSafeEqual } from "node:crypto";
import { requireSecret } from "@/lib/env";

/**
 * Reads the visitor's IP address, which only the daily limit uses. Anyone can
 * add a header, so it counts only when our own proxy sent it. Without that,
 * everyone shares one daily limit.
 */
export function readVisitorIp(headers: Headers): string {
  return (isFromOurProxy(headers) && headers.get("x-visitor-ip")) || "unknown";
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
