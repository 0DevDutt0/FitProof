/**
 * Playwright's global setup. Starts the built app the way `npm start` does, with
 * a temporary MongoDB and a fake Groq, all on this computer. The app has no test
 * mode: only its settings point somewhere else.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { MongoMemoryServer } from "mongodb-memory-server";
import { startFakeGroq } from "./fake-groq";
import { APP_PORT, GROQ_PORT, MONGO_PORT, MONGO_URI, SERVER_LOG } from "./settings";

export default async function startStack() {
  if (!existsSync(".next/BUILD_ID")) {
    throw new Error("Build the app first: npm run build");
  }
  // Tests must never run against a server that was already there, which could
  // hold real keys.
  for (const port of [APP_PORT, GROQ_PORT, MONGO_PORT]) await requireFreePort(port);

  // Whatever has started is stopped again, newest first: at the end of the run,
  // or at once when a later part fails to start.
  const cleanups: (() => Promise<unknown>)[] = [];
  async function stop() {
    for (const cleanup of cleanups.reverse()) await cleanup();
  }

  try {
    cleanups.push(await startFakeGroq(GROQ_PORT));
    const mongo = await MongoMemoryServer.create({ instance: { port: MONGO_PORT } });
    cleanups.push(() => mongo.stop());

    // New for every run. The tests play the part of the trusted proxy with the
    // first, and find their own daily counter with the second.
    process.env.E2E_PROXY_SECRET = randomBytes(32).toString("hex");
    process.env.E2E_IP_HASH_SECRET = randomBytes(32).toString("hex");
    const app = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(APP_PORT), "-H", "127.0.0.1"],
      {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          // These win over .env.local, so no real key or database is ever used.
          NODE_ENV: "production",
          GROQ_BASE_URL: `http://127.0.0.1:${GROQ_PORT}`,
          GROQ_API_KEY: "e2e-fake-groq-key",
          MONGODB_URI: MONGO_URI,
          IP_HASH_SECRET: process.env.E2E_IP_HASH_SECRET,
          PROXY_SECRET: process.env.E2E_PROXY_SECRET,
          NEXT_TELEMETRY_DISABLED: "1",
        },
      },
    );
    cleanups.push(async () => {
      // One that a signal ended has no exit code, and will not exit again.
      if (app.exitCode !== null || app.signalCode !== null) return;
      const exited = once(app, "exit");
      app.kill();
      await exited;
    });

    await ready(app);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}

/** Waits for this process to say it is ready, and keeps everything it prints. */
function ready(app: ChildProcess): Promise<void> {
  mkdirSync("test-results", { recursive: true });
  const log = createWriteStream(SERVER_LOG);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The app did not start. See ${SERVER_LOG}`)), 60_000);
    for (const stream of [app.stdout!, app.stderr!]) {
      stream.on("data", (chunk: Buffer) => {
        log.write(chunk);
        if (chunk.toString().includes("Ready in")) {
          clearTimeout(timer);
          resolve();
        }
      });
    }
    app.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`The app stopped with code ${code}. See ${SERVER_LOG}`));
    });
  });
}

async function requireFreePort(port: number) {
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once("error", (error: NodeJS.ErrnoException) =>
      reject(new Error(`Port ${port} cannot be used (${error.code}). Stop what uses it.`)),
    );
    probe.listen(port, "127.0.0.1", resolve);
  });
  await new Promise((resolve) => probe.close(resolve));
}
