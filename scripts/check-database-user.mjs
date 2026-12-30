// Asks MongoDB what the user in MONGODB_URI may do, and compares it with the six
// rights that FitProof needs. It changes nothing and never prints the address,
// the user name or the password. Run it before opening Atlas to all addresses:
//
//   node --env-file=.env.local scripts/check-database-user.mjs
import { MongoClient } from "mongodb";

const NEEDED = [
  "fitproof.visits find",
  "fitproof.visits insert",
  "fitproof.visits update",
  "fitproof.visits createIndex",
  "fitproof.runs insert",
  "fitproof.runs createIndex",
];

const client = new MongoClient(process.env.MONGODB_URI ?? "", {
  serverSelectionTimeoutMS: 10_000,
});
try {
  const { authInfo } = await client
    .db("admin")
    .command({ connectionStatus: 1, showPrivileges: true });

  // An empty name stands for every database or every collection.
  const has = new Set();
  for (const { resource, actions } of authInfo.authenticatedUserPrivileges) {
    const { db, collection } = resource;
    const place =
      db === undefined ? "the whole cluster" : `${db || "*"}.${collection || "*"}`;
    for (const action of actions) has.add(`${place} ${action}`);
  }
  const isAllowed = (right) =>
    [right, right.replace(/\.\w+/, ".*"), right.replace(/^\S+/, "*.*")].some(
      (wider) => has.has(wider),
    );
  const missing = NEEDED.filter((right) => !isAllowed(right));
  const extra = [...has].filter((right) => !NEEDED.includes(right));

  const list = (rights) =>
    rights.length === 0 ? "none" : `${rights.length} (${rights.slice(0, 6).join(", ")}${rights.length > 6 ? ", ..." : ""})`;
  console.log(
    `Roles: ${authInfo.authenticatedUserRoles.map(({ role }) => role).join(", ") || "none"}`,
  );
  console.log(`Rights that are missing: ${list(missing)}`);
  console.log(`Rights beyond the six: ${list(extra)}`);
  const ok = missing.length === 0 && extra.length === 0;
  console.log(ok ? "OK: exactly the six rights FitProof needs." : "NOT OK.");
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  // The message can contain the address, so only the kind of error is shown.
  console.log(`NOT OK: could not ask MongoDB (${error.codeName ?? error.name}).`);
  process.exitCode = 1;
} finally {
  await client.close();
}
