/** How the fake Groq answers. The unit tests and the browser tests share these. */
import type { ServerResponse } from "node:http";

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

/** Replies with `text` the way Groq does. */
export function sendAnswer(res: ServerResponse, text: string) {
  const message = { role: "assistant", content: text };
  sendJson(res, 200, { choices: [{ index: 0, message, finish_reason: "stop" }] });
}
