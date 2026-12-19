import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const requireNode = createRequire(import.meta.url);
test("separate EazyTool profile IDs with the same email get separate NovaBank identities", async () => {
  const users = new Map();
  const saved = new Map();
  const auth = {
    getUser: async (uid) => { if (users.has(uid)) return users.get(uid); throw Object.assign(new Error("missing"), { code: "auth/user-not-found" }); },
    getUserByEmail: async () => { throw new Error("Managed profiles must not resolve by email"); },
    createUser: async (input) => { users.set(input.uid, input); return input; },
    updateUser: async () => {},
    createCustomToken: async (uid) => `token:${uid}`,
  };
  const db = {
    collection: (name) => ({
      doc: (id) => ({ set: async (data) => saved.set(`${name}/${id}`, data) }),
      where: () => ({}),
    }),
    runTransaction: async (callback) => callback({ get: async () => ({ docs: [] }) }),
  };
  const exports = {};
  const source = readFileSync(new URL("../lib/actions/sso.ts", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, console, Error, require: (id) => {
      if (id === "server-only") return {};
      if (id === "crypto") return requireNode(id);
      if (id.endsWith("/admin")) return { getAdminAuth: async () => auth, getAdminDb: () => db, getAdminInitError: () => null };
      if (id.endsWith("/collections")) return { COLLECTIONS: { users: "users", transactions: "transactions" } };
      if (id.endsWith("/onboarding")) return { initializeCustomerAccount: async () => ({ ok: true }) };
      if (id.endsWith("/ledger-sync")) return {};
      if (id.endsWith("/linked-account")) return {};
      if (id.endsWith("/account-status")) return {};
      if (id.endsWith("/profile-photo-store")) return { mergeProfilePhoto: async () => undefined };
      if (id.endsWith("/profile-photo")) return { parseProfilePhoto: value => value };
      throw new Error(id);
    },
  });
  const input = { email: "same@example.com", firstName: "Example", lastName: "User" };
  const first = await exports.provisionSsoUser({ ...input, bankingProfileId: "bank_first" });
  const second = await exports.provisionSsoUser({ ...input, bankingProfileId: "bank_second" });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.notEqual(first.token, second.token);
  assert.equal(users.size, 2);
  assert.equal(saved.get("users/eazytool_bank_first").email, input.email);
  assert.equal(saved.get("users/eazytool_bank_second").email, input.email);
  assert.equal((await exports.provisionSsoUser({ ...input, bankingProfileId: "bank_first" })).token, first.token);
});
