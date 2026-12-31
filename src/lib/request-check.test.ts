import { afterEach, describe, expect, test, vi } from "vitest";
import { requestCheck } from "@/lib/request-check";

afterEach(() => vi.unstubAllGlobals());

const input = { resume: "Built APIs in Go", jobPost: "Go", confirmed: true } as const;
const result = {
  mustHaves: [{ jobQuote: "Go", status: "covered", resumeQuote: "Built APIs in Go" }],
  rejected: 0,
};
function serverReplies(reply: () => Response | Promise<Response>) {
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    void url;
    void init;
    return Promise.resolve().then(reply);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("requestCheck", () => {
  test("sends the input and returns the result", async () => {
    const fetchMock = serverReplies(() => Response.json(result));
    expect(await requestCheck(input)).toEqual({ result });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/check");
    expect(JSON.parse(init.body as string)).toEqual(input);
  });

  test("passes on the server's own message", async () => {
    serverReplies(() =>
      Response.json(
        { error: { code: "free_limit", message: "Free limit reached." } },
        { status: 503 },
      ),
    );
    expect(await requestCheck(input)).toEqual({ problem: "Free limit reached." });
  });

  test.each([
    ["an HTML error page", () => new Response("<h1>504</h1>", { status: 504 })],
    ["a result without proof", () =>
      Response.json({
        mustHaves: [{ jobQuote: "Go", status: "covered", resumeQuote: null }],
        rejected: 0,
      })],
    ["an empty result that hides rejected must-haves", () =>
      Response.json({ mustHaves: [], rejected: 3 })],
  ])("explains %s", async (_, reply) => {
    serverReplies(reply);
    expect(await requestCheck(input)).toEqual({
      problem: expect.stringMatching(/try again/i),
    });
  });

  // Safari's engine throws its own kind of error, which is not a SyntaxError object.
  test("explains an HTML error page the same way in Safari's engine", async () => {
    serverReplies(() => {
      const response = new Response("<h1>504</h1>", { status: 504 });
      response.json = () =>
        Promise.reject(
          new DOMException("The string did not match the expected pattern.", "SyntaxError"),
        );
      return response;
    });
    expect(await requestCheck(input)).toEqual({
      problem: "Something went wrong. Please try again.",
    });
  });

  test("explains a lost connection", async () => {
    serverReplies(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await requestCheck(input)).toEqual({
      problem: expect.stringMatching(/connection/i),
    });
  });

  test("explains a check that takes too long", async () => {
    serverReplies(() => {
      throw new DOMException("signal timed out", "TimeoutError");
    });
    expect(await requestCheck(input)).toEqual({
      problem: expect.stringMatching(/too long/i),
    });
  });
});
