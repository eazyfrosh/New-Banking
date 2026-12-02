import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("NovaBank falls back to the trusted EazyTool banking login bridge", () => {
  const form = read("components/auth/login-form.tsx");
  const route = read("app/api/sso/eazytool-login/route.ts");
  assert.match(form, /\/api\/sso\/eazytool-login/);
  assert.match(form, /signInWithCustomToken/);
  assert.match(route, /https:\/\/www\.eazytool\.app/);
  assert.match(route, /x-sso-secret/);
  assert.match(route, /checkAndRecordAttempt/);
});
