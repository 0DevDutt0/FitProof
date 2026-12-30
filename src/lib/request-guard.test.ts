import { describe, expect, test } from "vitest";
import { isJson, isSameOrigin, readText } from "@/lib/request-guard";

describe("isSameOrigin", () => {
  const check = (headers: Record<string, string>) =>
    isSameOrigin(new Headers({ host: "fitproof.example", ...headers }));

  test.each([
    ["our own page", { origin: "https://fitproof.example" }],
    ["our own page, and the browser agrees", {
      origin: "https://fitproof.example",
      "sec-fetch-site": "same-origin",
    }],
    ["next dev", { host: "localhost:3000", origin: "http://localhost:3000" }],
    ["a phone on the same network", {
      host: "192.168.1.5:3000",
      origin: "http://192.168.1.5:3000",
    }],
    ["a proxy that replaced Host", {
      host: "10.0.0.7:8080",
      "x-forwarded-host": "fitproof.example",
      origin: "https://fitproof.example",
    }],
  ])("accepts %s", (_, headers) => {
    expect(check(headers)).toBe(true);
  });

  test.each([
    ["another website", { origin: "https://evil.example" }],
    ["a name that starts with ours", { origin: "https://fitproof.example.evil.example" }],
    ["a name that ends with ours", { origin: "https://evilfitproof.example" }],
    ["our name used as a user name", { origin: "https://fitproof.example@evil.example" }],
    ["a subdomain", { origin: "https://blog.fitproof.example" }],
    ["another port", { origin: "https://fitproof.example:8443" }],
    ["no Origin", {}],
    ["an empty Origin", { origin: "" }],
    ["a hidden Origin", { origin: "null" }],
    ["an Origin without a scheme", { origin: "fitproof.example" }],
    ["an Origin that is no address", { origin: "%%%" }],
    ["two Origins", { origin: "https://fitproof.example, https://evil.example" }],
    ["a browser that says cross-site", {
      origin: "https://fitproof.example",
      "sec-fetch-site": "cross-site",
    }],
    ["a browser that says same-site", {
      origin: "https://fitproof.example",
      "sec-fetch-site": "same-site",
    }],
  ])("refuses %s", (_, headers: Record<string, string>) => {
    expect(check(headers)).toBe(false);
  });

  test("refuses when our own address is unknown", () => {
    expect(isSameOrigin(new Headers({ origin: "https://fitproof.example" }))).toBe(false);
    expect(isSameOrigin(new Headers({ origin: "data:," }))).toBe(false);
  });
});

describe("isJson", () => {
  test.each(["application/json", "application/json; charset=utf-8", "Application/JSON"])(
    "accepts %s",
    (type) => {
      expect(isJson(new Headers({ "content-type": type }))).toBe(true);
    },
  );

  // The first three are the types a page may send to another website without
  // the browser asking that website first.
  test.each([
    "text/plain;charset=UTF-8",
    "application/x-www-form-urlencoded",
    "multipart/form-data; boundary=x",
    "text/plain; application/json",
    "application/jsonp",
    "application/json-patch+json",
    "",
  ])("refuses %j", (type) => {
    expect(isJson(new Headers({ "content-type": type }))).toBe(false);
  });

  test("refuses a request without a type", () => {
    expect(isJson(new Headers())).toBe(false);
  });
});

describe("readText", () => {
  /** A body that arrives in chunks, and counts how many were asked for. */
  function streamed(chunks: Uint8Array[], headers: Record<string, string> = {}) {
    const seen = { pulled: 0, cancelled: false };
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const chunk = chunks[seen.pulled++];
          if (chunk) controller.enqueue(chunk);
          else controller.close();
        },
        cancel() {
          seen.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    const request = new Request("http://localhost/", {
      method: "POST",
      headers,
      body,
      duplex: "half",
    } as RequestInit);
    return { request, seen };
  }
  const bytes = (text: string) => new TextEncoder().encode(text);

  test("puts the chunks together, even when one ends inside a letter", async () => {
    const text = bytes("Zürich €5");
    const { request } = streamed([text.slice(0, 2), text.slice(2, 9), text.slice(9)]);
    expect(await readText(request, 100)).toBe("Zürich €5");
  });

  test("accepts a body at the limit and refuses one byte more", async () => {
    expect(await readText(streamed([bytes("12345")]).request, 5)).toBe("12345");
    expect(await readText(streamed([bytes("123456")]).request, 5)).toBeNull();
  });

  test("counts bytes, not letters", async () => {
    expect(await readText(streamed([bytes("€€")]).request, 5)).toBeNull();
  });

  test("stops reading once the limit is passed", async () => {
    const endless = Array.from({ length: 1_000 }, () => new Uint8Array(1_000));
    const { request, seen } = streamed(endless);
    expect(await readText(request, 2_500)).toBeNull();
    expect(seen).toEqual({ pulled: 3, cancelled: true });
  });

  test("does not believe a Content-Length that is too small", async () => {
    const { request } = streamed([bytes("123456")], { "content-length": "1" });
    expect(await readText(request, 5)).toBeNull();
  });

  test("refuses a Content-Length over the limit without reading anything", async () => {
    const { request, seen } = streamed([bytes("1")], { "content-length": "6" });
    expect(await readText(request, 5)).toBeNull();
    expect(seen.pulled).toBe(0);
  });

  test("an empty body is empty text", async () => {
    const request = new Request("http://localhost/", { method: "POST" });
    expect(await readText(request, 5)).toBe("");
  });
});
