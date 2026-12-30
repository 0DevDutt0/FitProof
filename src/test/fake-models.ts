import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { vi } from "vitest";

export type FakeRequest = {
  url: string;
  headers: NodeJS.Dict<string | string[]>;
  body: string;
};
type Responder = (res: ServerResponse, request: FakeRequest) => void;

/**
 * A stand-in for Gemini and Groq on this machine. The real SDKs talk to it,
 * so tests never reach the internet or use up free quota.
 */
export async function startFakeModels() {
  const requests: FakeRequest[] = [];
  const fake = { requests, respond: (() => {}) as Responder, stop };

  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const request = { url: req.url ?? "", headers: req.headers, body };
      requests.push(request);
      fake.respond(res, request);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("GOOGLE_GEMINI_BASE_URL", url);
  vi.stubEnv("GROQ_BASE_URL", url);
  vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
  vi.stubEnv("GROQ_API_KEY", "test-groq-key");

  async function stop() {
    vi.unstubAllEnvs();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  return fake;
}

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export const isGemini = (request: FakeRequest) =>
  request.url.includes("generateContent");

/** Replies with `text` in the shape of whichever service was called. */
export function sendAnswer(
  res: ServerResponse,
  request: FakeRequest,
  text: string,
) {
  const message = { role: "assistant", content: text };
  const content = { role: "model", parts: [{ text }] };
  sendJson(
    res,
    200,
    isGemini(request)
      ? { candidates: [{ content, finishReason: "STOP" }] }
      : { choices: [{ index: 0, message, finish_reason: "stop" }] },
  );
}
