/**
 * When the browser tests' setup fails, nothing it started may keep running.
 * MongoDB and the app are stand-ins here. The fake Groq is the real one.
 */
import { EventEmitter } from "node:events";
import { createServer } from "node:net";
import { PassThrough } from "node:stream";
import { beforeEach, expect, it, vi } from "vitest";
import startStack from "../../e2e/support/stack";

const mocks = vi.hoisted(() => ({ createMongo: vi.fn(), spawn: vi.fn() }));
vi.mock("mongodb-memory-server", () => ({ MongoMemoryServer: { create: mocks.createMongo } }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
// No build is needed, and no log is written.
vi.mock("node:fs", async (importOriginal) => {
  const { PassThrough } = await import("node:stream");
  return {
    ...(await importOriginal<typeof import("node:fs")>()),
    existsSync: () => true,
    mkdirSync: () => {},
    createWriteStream: () => new PassThrough(),
  };
});
// Other ports, so that this can run beside the browser tests.
vi.mock("../../e2e/support/settings", () => ({
  APP_PORT: 3110,
  GROQ_PORT: 3111,
  MONGO_PORT: 3112,
  MONGO_URI: "mongodb://127.0.0.1:3112/",
  SERVER_LOG: "unused",
}));

beforeEach(() => {
  vi.resetAllMocks();
});

const mongoThatStarts = () => {
  const mongo = { stop: vi.fn(async () => true) };
  mocks.createMongo.mockResolvedValue(mongo);
  return mongo;
};

function isFree(port: number) {
  const probe = createServer();
  return new Promise<boolean>((resolve) => {
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

it("stops the fake Groq when MongoDB cannot start", async () => {
  mocks.createMongo.mockRejectedValue(new Error("MongoDB cannot start"));

  await expect(startStack()).rejects.toThrow("MongoDB cannot start");

  expect(mocks.spawn).not.toHaveBeenCalled();
  expect(await isFree(3111)).toBe(true);
});

it("stops MongoDB and the fake Groq when the app cannot be spawned", async () => {
  const mongo = mongoThatStarts();
  mocks.spawn.mockImplementation(() => {
    throw new Error("spawn failed");
  });

  await expect(startStack()).rejects.toThrow("spawn failed");

  expect(mongo.stop).toHaveBeenCalledOnce();
  expect(await isFree(3111)).toBe(true);
});

it.each([
  ["exits with an error", 1, null],
  ["is killed by a signal", null, "SIGKILL"],
])("stops MongoDB and the fake Groq when the app %s before it is ready", async (_, code, signal) => {
  const mongo = mongoThatStarts();
  mocks.spawn.mockImplementation(() => {
    const app = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      exitCode: null as number | null,
      signalCode: null as string | null,
      kill: vi.fn(),
    });
    setImmediate(() => {
      Object.assign(app, { exitCode: code, signalCode: signal });
      app.emit("exit", code, signal);
    });
    return app;
  });

  await expect(startStack()).rejects.toThrow("The app stopped");

  expect(mongo.stop).toHaveBeenCalledOnce();
  expect(await isFree(3111)).toBe(true);
});
