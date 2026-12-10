import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("only the approved account receives server-verified profile-name editing", () => {
  const access = read("lib/profile-access.ts");
  const action = read("lib/actions/profile-actions.ts");
  const form = read("components/dashboard/profile/profile-details-form.tsx");

  assert.match(access, /bankingandfinance251@gmail\.com/);
  assert.match(action, /verifyIdTokenRest\(idToken\)/);
  assert.match(action, /identity\.email && !canSelfEditProfileName\(identity\.email\)/);
  assert.match(action, /doc\(identity\.uid\)/);
  assert.match(action, /canSelfEditProfileName\(String\(profile\.email/);
  assert.match(action, /selfManagedName: true/);
  assert.match(form, /canSelfEditProfileName\(profile\.email\)/);
  assert.match(form, /updateOwnProfileName/);
});

test("EazyTool synchronization preserves a self-managed NovaBank name", () => {
  const sso = read("lib/actions/sso.ts");
  assert.match(sso, /existingData\?\.selfManagedName === true/);
  assert.match(sso, /preserveSelfManagedName/);
  assert.match(sso, /displayName: `\$\{firstName\} \$\{lastName\}`/);
});
