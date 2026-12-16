import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";
const requireNode = createRequire(import.meta.url);

const transfer = { id: "native-transfer", userId: "nova-owner", accountId: "current", type: "transfer_bank", direction: "debit", amount: 100, fee: 5, currency: "USD", status: "pending", reference: "DEMO-REF", description: "Demo transfer", createdAt: "2026-12-06T11:00:00.000Z" };
function fixture() {
  const records = new Map([["accounts/current", { userId: "nova-owner", type: "current", currency: "USD", balance: 895 }], ["transactions/native-transfer", { ...transfer }], ["transactions/other-owner", { ...transfer, userId: "other-owner" }]]);
  let tail = Promise.resolve();
  const docsFor = (name, uid) => [...records].filter(([key, value]) => key.startsWith(`${name}/`) && value.userId === uid).map(([key, value]) => ({ id: key.split('/')[1], data: () => structuredClone(value), get: field => value[field] }));
  const db = { collection: name => ({ doc: id => ({ key: `${name}/${id}`, set: async (value, options) => records.set(`${name}/${id}`, options?.merge ? { ...records.get(`${name}/${id}`), ...value } : value) }), where: (_field, _op, uid) => ({ collection: name, uid, get: async () => ({ docs: docsFor(name, uid) }) }) }), runTransaction(fn) {
    const job = tail.then(async () => {
      const writes = new Map();
      const result = await fn({ get: async ref => {
        if (ref.key) return { data: () => structuredClone(records.get(ref.key)) };
        return { docs: docsFor(ref.collection, ref.uid) };
      }, delete: ref => writes.set(ref.key, null), update: (ref, value) => writes.set(ref.key, { ...records.get(ref.key), ...value }), set: (ref, value, options) => writes.set(ref.key, options?.merge ? { ...records.get(ref.key), ...value } : value) });
      assert.ok(writes.size <= 500, "Must stay within the Firestore write limit");
      for (const [key, value] of writes) value === null ? records.delete(key) : records.set(key, structuredClone(value));
      return result;
    }); tail = job.catch(() => {}); return job;
  } };
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/actions/ledger-sync.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: name => name === "server-only" ? {} : name.endsWith("/admin") ? { getAdminDb: () => db } : { COLLECTIONS: { accounts: "accounts", transactions: "transactions" } } });
  return { service: exports, records, db };
}
const acknowledge = (extra = {}) => ({ ...transfer, id: "eazytool-imported-id", novaBankTransactionId: transfer.id, novaBankUserId: "nova-owner", novaBankAccountId: "current", ...extra });

test("deleted native and mirrored receipts stay removed across repeated and stale syncs without changing balances", async () => {
  const app = fixture();
  app.records.set("transactions/nexova_local", { ...transfer, id: "nexova_local" });
  const native = acknowledge();
  const local = { ...transfer, id: "local" };
  for (let attempt = 0; attempt < 2; attempt++) {
    const ledger = await app.service.reconcileEazyToolLedger("nova-owner", "current", 895, [], [native, local]);
    assert.equal(ledger.transactions.length, 0);
    assert.equal(app.records.has("transactions/native-transfer"), false);
    assert.equal(app.records.has("transactions/nexova_local"), false);
    assert.equal(app.records.get("accounts/current").balance, 895);
  }
  await app.service.reconcileEazyToolLedger("nova-owner", "current", 895, [native, local]);
  assert.equal(app.records.has("transactions/native-transfer"), false);
  assert.equal(app.records.has("transactions/nexova_local"), false);
  assert.equal(app.records.get("accounts/current").balance, 895);
  assert.equal(app.records.has("transactions/other-owner"), true);
});

test("deletion rejects foreign owners/accounts, malformed and duplicate identifiers atomically", async () => {
  const app = fixture();
  app.records.set("transactions/nexova_savings", { ...transfer, accountId: "savings" });
  for (const deleted of [[acknowledge({ novaBankUserId: "other-owner" })], [acknowledge({ novaBankAccountId: "savings" })], [{ id: "savings" }], [{ id: "bad/path" }], [{ id: "local" }, { id: "local" }], [{ id: "local", novaBankTransactionId: "native-transfer" }]]) {
    await assert.rejects(app.service.reconcileEazyToolLedger("nova-owner", "current", 500, [], deleted));
    assert.equal(app.records.get("accounts/current").balance, 895);
    assert.equal(app.records.has("transactions/native-transfer"), true);
  }
});

test("native transfers survive an EazyTool handoff and replayed/uncertain syncs do not deduct twice", async () => {
  const app = fixture();
  for (let attempt = 0; attempt < 2; attempt++) {
    const ledger = await app.service.reconcileEazyToolLedger("nova-owner", "current", 1000, []);
    assert.equal(ledger.transactions.length, 1);
    assert.equal(ledger.transactions[0].id, transfer.id);
    assert.equal(app.records.get("accounts/current").balance, 895);
  }
  const result = await app.service.reconcileEazyToolLedger("nova-owner", "current", 895, [acknowledge()]);
  assert.equal(result.transactions.length, 0);
  assert.equal(app.records.get("accounts/current").balance, 895);
  assert.equal(app.records.has("transactions/nexova_eazytool-imported-id"), false);
});

test("editing an imported receipt updates its original NovaBank document and creates no duplicate", async () => {
  const app = fixture();
  app.records.get("transactions/native-transfer").category = "Keep unrelated metadata";
  const ledger = await app.service.reconcileEazyToolLedger("nova-owner", "current", 865, [acknowledge({ amount: 125, fee: 10, note: "Demo warning", noteType: "warning", createdAt: "2026-12-05T08:00:00.000Z" })]);
  assert.equal(ledger.transactions.length, 0);
  const saved = app.records.get("transactions/native-transfer");
  assert.equal(saved.amount, 125);
  assert.equal(saved.note, "Demo warning");
  assert.equal(saved.createdAt, "2026-12-05T08:00:00.000Z");
  assert.equal(saved.category, "Keep unrelated metadata");
  assert.equal(app.records.get("accounts/current").balance, 865);
  assert.equal([...app.records.keys()].filter(key => key.startsWith("transactions/")).length, 2);
});

test("forged source identities and duplicate source IDs are rejected before writes", async () => {
  const app = fixture();
  await assert.rejects(app.service.reconcileEazyToolLedger("nova-owner", "current", 1000, [acknowledge({ novaBankUserId: "other-owner" })]));
  await assert.rejects(app.service.reconcileEazyToolLedger("nova-owner", "current", 1000, [acknowledge({ novaBankTransactionId: "other-owner" })]));
  await assert.rejects(app.service.reconcileEazyToolLedger("nova-owner", "current", 1000, [acknowledge(), acknowledge()]));
  assert.equal(app.records.get("accounts/current").balance, 895);
  assert.equal(app.records.get("transactions/native-transfer").amount, 100);
});

test("a newly created native transfer is returned on the next sync, excluding other accounts and mirrored records", async () => {
  const app = fixture();
  app.records.set("transactions/second", { ...transfer, id: "second", amount: 50, fee: 0 });
  app.records.set("transactions/nexova_local", { ...transfer, amount: 500 });
  app.records.set("transactions/savings-transfer", { ...transfer, accountId: "savings", amount: 200 });
  const result = await app.service.reconcileEazyToolLedger("nova-owner", "current", 895, [acknowledge()]);
  assert.equal(result.transactions.length, 1);
  assert.equal(result.transactions[0].id, "second");
  assert.equal(app.records.get("accounts/current").balance, 845);
});

test("reloading a large unchanged imported history avoids rewriting every receipt", async () => {
  const app = fixture();
  const incoming = [acknowledge()];
  for (let index = 0; index < 600; index++) {
    const id = `native-${index}`;
    app.records.set(`transactions/${id}`, { ...transfer, id });
    incoming.push(acknowledge({ id: `import-${index}`, novaBankTransactionId: id }));
  }
  const result = await app.service.reconcileEazyToolLedger("nova-owner", "current", 895, incoming);
  assert.equal(result.transactions.length, 0);
  assert.equal(app.records.get("accounts/current").balance, 895);
});

test("the rendered receipt preserves receipt details and warnings without exposing the account balance", () => {
  const React = requireNode("react");
  const jsx = requireNode("react/jsx-runtime");
  const element = tag => function ReceiptTestElement({ children, ...props }) { return React.createElement(tag, props, children); };
  const dependencies = {
    react: React, "react/jsx-runtime": jsx, "lucide-react": requireNode("lucide-react"), sonner: { toast: {} },
    "@tanstack/react-query": { useQuery: options => ({ data: options.queryKey[1] === "profile" ? { uid: "nova-owner", firstName: "Demo", lastName: "User" } : { balance: 9999.99, accountNumber: "1234567890" }, isLoading: false }) },
    "@/components/providers/auth-provider": { useAuth: () => ({ profile: { uid: "nova-owner", firstName: "Demo", lastName: "User" } }) },
    "@/lib/firebase/collections": { COLLECTIONS: {} }, "@/lib/services/firestore-helpers": {}, "@/lib/export": {},
    "@/lib/utils": { cn: (...items) => items.filter(Boolean).join(" "), formatCurrency: value => `$${value.toFixed(2)}`, formatDate: value => value, maskAccountNumber: value => `****${value.slice(-4)}` },
    "@/lib/transaction-meta": { transactionLabels: { transfer_bank: "Bank transfer" }, statusColors: { pending: "warning" } },
    "@/components/ui/badge": { Badge: element("span") }, "@/components/ui/button": { Button: element("button") }, "@/components/ui/skeleton": { Skeleton: element("span") },
    "@/components/ui/dialog": { Dialog: element("div"), DialogContent: element("div"), DialogTitle: element("h2") },
  };
  const load = file => {
    const exports = {};
    runInNewContext(ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: name => dependencies[name] });
    return exports;
  };
  dependencies["./transaction-note"] = load("../components/shared/transaction-note.tsx");
  const { TransactionReceiptDialog } = load("../components/shared/transaction-receipt-dialog.tsx");
  const html = renderToStaticMarkup(React.createElement(TransactionReceiptDialog, { transaction: { ...transfer, note: "Demo receipt warning", noteType: "warning" }, onOpenChange() {} }));
  assert.ok(html.includes("DEMO-REF"));
  assert.ok(html.includes("Demo receipt warning"));
  assert.ok(html.includes("$100.00"));
  assert.ok(html.includes("$5.00"));
  assert.equal(html.includes("Balance after transaction"), false);
  assert.equal(html.includes("9999.99"), false);
});

test("the real provision route negotiates v2 and preserves native transfers for older connectors too", async () => {
  const app = fixture();
  const exports = {};
  const dependencies = {
    "@/lib/actions/profile-photo-store": { mergeProfilePhoto: async () => undefined },
    "@/lib/profile-photo": { parseProfilePhoto: value => value },
    "@/lib/firebase/admin": { getAdminInitError: () => null, getAdminDb: () => app.db, getAdminAuth: async () => ({ getUserByEmail: async () => ({ uid: "nova-owner" }), updateUser: async () => {}, createCustomToken: async () => "test-token" }) },
    "@/lib/firebase/collections": { COLLECTIONS: { users: "users", accounts: "accounts", transactions: "transactions" } },
    "@/lib/actions/onboarding": {}, "@/lib/actions/ledger-sync": app.service,
  };
  runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/actions/sso.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Error, Date, console: { error() {} }, require: name => name === "server-only" ? {} : name === "crypto" ? requireNode(name) : dependencies[name] });
  const legacy = await exports.provisionSsoUser({ email: "demo@example.test", firstName: "Demo", lastName: "User", balance: 1000, transactions: [] });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.nativeLedger.transactions[0].id, transfer.id);
  assert.equal(app.records.get("accounts/current").balance, 895);
  const routeExports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL("../app/api/sso/provision/route.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: routeExports, Buffer, process: { env: { NOVABANK_SSO_SHARED_SECRET: "test-secret" } }, require: name => name === "crypto" ? requireNode(name) : name === "next/server" ? { NextResponse: { json: (body, init) => Response.json(body, init) } } : name === "@/lib/profile-photo" ? dependencies[name] : name === "@/lib/actions/ledger-sync" ? app.service : exports });
  const response = await routeExports.POST(new Request("https://example.test", { method: "POST", headers: { "x-sso-secret": "test-secret" }, body: JSON.stringify({ email: "demo@example.test", firstName: "Demo", lastName: "User", ledgerSyncVersion: 2, balance: 1000, transactions: [] }) }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ledgerSyncVersion, 2);
  assert.equal(body.nativeLedger.transactions[0].id, transfer.id);
  assert.equal(body.nativeLedger.userId, "nova-owner");
  assert.equal(app.records.get("accounts/current").balance, 895);
  const deleteRequest = deletedTransactions => new Request("https://example.test", { method: "POST", headers: { "x-sso-secret": "test-secret" }, body: JSON.stringify({ email: "demo@example.test", firstName: "Demo", lastName: "User", ledgerSyncVersion: 2, balance: 895, transactions: [], deletedTransactions }) });
  assert.equal((await routeExports.POST(deleteRequest([{ id: "bad/path" }]))).status, 400);
  const removed = await routeExports.POST(deleteRequest([acknowledge()]));
  assert.equal(removed.status, 200);
  const deletion = await removed.json();
  assert.deepEqual(deletion.deletedTransactionIds, ["eazytool-imported-id"]);
  assert.equal(deletion.nativeLedger.transactions.length, 0);
  assert.equal(app.records.has("transactions/native-transfer"), false);
  assert.equal(app.records.get("accounts/current").balance, 895);
});
