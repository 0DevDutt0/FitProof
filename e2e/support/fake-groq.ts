/**
 * A stand-in for Groq that the app under test talks to. A test registers its own
 * replies under an id and puts that id in the text it pastes, so tests that run
 * at the same time never see each other's answers. Listens on this computer only.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { sendAnswer, sendJson } from "../../src/test/replies";
import { SAMPLE_ANSWER, SAMPLE_PERSON } from "./sample-answer";

export type Reply =
  /** Text from the model, the way Groq sends it. */
  | { answer: string }
  /** An error status, such as 429 or 500. */
  | { status: number }
  /** The connection is closed without a reply. */
  | { hangUp: true };

/** What the app sent to Groq. */
export type GroqRequest = { authorization: string; body: string };

/** Letters only, so the app's phone number removal can never take it for one. */
export const CASE_ID = /case-[a-p]{32}/;

export async function startFakeGroq(port: number) {
  const cases = new Map<string, { replies: Reply[]; requests: GroqRequest[] }>();

  const server = createServer(async (req, res) => {
    const body = await readBody(req);
    const url = req.url ?? "";

    // For the tests: register replies, then read what arrived.
    if (url.startsWith("/__cases/")) {
      const id = url.slice("/__cases/".length);
      if (req.method === "PUT") {
        cases.set(id, { replies: JSON.parse(body) as Reply[], requests: [] });
        return sendJson(res, 200, {});
      }
      return sendJson(res, 200, cases.get(id)?.requests ?? []);
    }
    // A page on another website, for the test that tries to use the API from it.
    if (url === "/other-website") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("<!doctype html><title>Another website</title>");
    }

    const found = cases.get(CASE_ID.exec(body)?.[0] ?? "");
    // The built-in sample has one fixed answer.
    if (!found && body.includes(SAMPLE_PERSON)) return sendAnswer(res, SAMPLE_ANSWER);
    if (!found) return sendJson(res, 599, { error: { message: "No replies registered" } });
    found.requests.push({ authorization: req.headers.authorization ?? "", body });
    // The last reply repeats.
    const reply = found.replies[Math.min(found.requests.length, found.replies.length) - 1]!;
    send(res, reply);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  return async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
}

function send(res: ServerResponse, reply: Reply) {
  if ("answer" in reply) return sendAnswer(res, reply.answer);
  if ("status" in reply) {
    return sendJson(res, reply.status, { error: { message: "Fake Groq error" } });
  }
  res.destroy();
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}
