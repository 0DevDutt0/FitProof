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
 * A stand-in for Groq on this machine. The real SDK talks to it, so tests never
 * reach the internet or use up free quota.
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
  vi.stubEnv("GROQ_BASE_URL", url);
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

/** Replies with `text` the way Groq does. */
export function sendAnswer(res: ServerResponse, text: string) {
  const message = { role: "assistant", content: text };
  sendJson(res, 200, { choices: [{ index: 0, message, finish_reason: "stop" }] });
}
