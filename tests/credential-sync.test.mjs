import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const requireNode = createRequire(import.meta.url);

test("EazyTool banking passwords are applied to new and existing NovaBank identities", async () => {
  let existingUser = null;
  const createdUsers = [];
  const updates = [];
  const auth = {
    getUserByEmail: async () => {
      if (existingUser) return existingUser;
      throw Object.assign(new Error("missing"), { code: "auth/user-not-found" });
    },
    createUser: async (input) => {
      createdUsers.push(input);
      existingUser = { uid: "nova-user" };
      return existingUser;
    },
    updateUser: async (uid, input) => updates.push({ uid, input }),
    deleteUser: async () => {},
    createCustomToken: async (uid) => `token:${uid}`,
  };
  const db = {
    collection: (name) => ({
      doc: (id) => ({ set: async () => {}, id, name }),
      where: () => ({}),
    }),
    runTransaction: async (callback) => callback({ get: async () => ({ docs: [] }) }),
  };
  const exports = {};
  const source = readFileSync(new URL("../lib/actions/sso.ts", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports,
    console,
    Error,
    require: (id) => {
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

  const first = await exports.provisionSsoUser({
    email: "customer@example.com",
    password: "first-password",
    firstName: "Nova",
    lastName: "Customer",
  });
  assert.equal(first.ok, true);
  assert.equal(createdUsers[0].password, "first-password");
  assert.equal(updates.at(-1).input.password, "first-password");

  const second = await exports.provisionSsoUser({
    email: "customer@example.com",
    password: "changed-password",
    firstName: "Nova",
    lastName: "Customer",
  });
  assert.equal(second.ok, true);
  assert.equal(createdUsers.length, 1);
  assert.equal(updates.at(-1).input.password, "changed-password");
});
