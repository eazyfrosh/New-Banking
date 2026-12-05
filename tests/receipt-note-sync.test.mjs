import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";
const nodeRequire = createRequire(import.meta.url);

function load(path, dependencies = {}, extra = {}) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, {
    exports, Date, Error, Buffer, process: { env: { NOVABANK_SSO_SHARED_SECRET: "test-secret" } }, console: { error() {} },
    require(name) { if (name === "server-only") return {}; if (name === "crypto") return nodeRequire(name); if (name in dependencies) return dependencies[name]; throw new Error(name); }, ...extra,
  });
  return exports;
}
const transaction = { id: "demo-tx", type: "deposit", direction: "credit", amount: 100, currency: "USD", status: "completed", reference: "DEMO-REF", description: "Demo transaction", createdAt: "2026-12-06T10:00:00.000Z" };
function fixture() {
  const saved = new Map([["accounts/current", { userId: "nova-owner", type: "current", balance: 100 }]]);
  const db = {
    collection: name => ({
      doc: id => ({ key: `${name}/${id}`, set: async (value, options) => saved.set(`${name}/${id}`, options?.merge ? { ...saved.get(`${name}/${id}`), ...value } : value) }),
      where: () => ({ get: async () => ({ docs: name === "accounts" ? [{ id: "current", get: key => saved.get("accounts/current")[key] }] : [] }) }),
    }),
    runTransaction: async fn => fn({ get: async () => ({ docs: [] }) }),
    batch: () => { const writes = []; return { set: (ref, value) => writes.push([ref.key, value]), commit: async () => { for (const [key, value] of writes) saved.set(key, value); } }; },
  };
  const auth = { getUserByEmail: async () => ({ uid: "nova-owner" }), updateUser: async () => {}, createCustomToken: async () => "test-only-token" };
  const service = load("../lib/actions/sso.ts", {
    "@/lib/firebase/admin": { getAdminAuth: async () => auth, getAdminDb: () => db, getAdminInitError: () => null },
    "@/lib/firebase/collections": { COLLECTIONS: { accounts: "accounts", users: "users", transactions: "transactions" } },
    "@/lib/actions/onboarding": {},
  });
  return { service, saved, input: { email: "demo@example.test", firstName: "Demo", lastName: "User", balance: 100 } };
}

test("NovaBank mirrors notes and warnings into stable transaction documents, clears old text, and preserves balance", async () => {
  const app = fixture();
  const send = tx => app.service.provisionSsoUser({ ...app.input, transactions: [tx] });
  assert.equal((await send({ ...transaction, note: "Line one\r\nLine two", noteType: "warning" })).ok, true);
  const first = app.saved.get("transactions/nexova_demo-tx");
  assert.equal(first.note, "Line one\nLine two");
  assert.equal(first.noteType, "warning");
  assert.equal(first.userId, "nova-owner");
  assert.equal((await send({ ...transaction, note: "Changed note", noteType: "note" })).ok, true);
  assert.equal(app.saved.get("transactions/nexova_demo-tx").noteType, "note");
  assert.equal((await send(transaction)).ok, true);
  assert.equal(app.saved.get("transactions/nexova_demo-tx").note, "");
  assert.equal(app.saved.get("transactions/nexova_demo-tx").noteType, "note");
  assert.equal([...app.saved.keys()].filter(key => key.startsWith("transactions/")).length, 1);
  assert.equal(app.saved.get("accounts/current").balance, 100);
});

test("invalid messages are rejected before any profile, ledger or balance writes", async () => {
  const app = fixture();
  for (const tx of [{ ...transaction, note: "x".repeat(2001) }, { ...transaction, note: {} }, { ...transaction, noteType: "alert" }]) {
    assert.equal((await app.service.provisionSsoUser({ ...app.input, transactions: [tx] })).ok, false);
  }
  assert.equal(app.saved.size, 1);
});

test("authenticated provision route rejects malformed notes without calling provisioning", async () => {
  const app = fixture();
  let calls = 0;
  const route = load("../app/api/sso/provision/route.ts", {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/actions/sso": { ...app.service, provisionSsoUser: async () => { calls++; return { ok: true, token: "test-only-token" }; } },
  });
  const request = (note, secret = "test-secret") => new Request("https://nova.example.test/api/sso/provision", { method: "POST", headers: { "x-sso-secret": secret }, body: JSON.stringify({ ...app.input, transactions: [{ ...transaction, note }] }) });
  assert.equal((await route.POST(request("test", "wrong"))).status, 401);
  assert.equal((await route.POST(request("x".repeat(2001)))).status, 400);
  assert.equal(calls, 0);
  assert.equal((await route.POST(request("Allowed note"))).status, 200);
  assert.equal(calls, 1);
});

test("NovaBank receipt renders escaped plain text and its PDF includes the same message and label", () => {
  const { TransactionNote } = load("../components/shared/transaction-note.tsx", {
    "react/jsx-runtime": nodeRequire("react/jsx-runtime"), "lucide-react": nodeRequire("lucide-react"),
    "@/lib/utils": { cn: (...items) => items.filter(Boolean).join(" ") },
  });
  const note = '<script>alert("demo")</script>\nSecond line';
  const html = renderToStaticMarkup(TransactionNote({ note, noteType: "warning" }));
  assert.ok(html.includes('aria-label="Transaction warning"'));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.equal(html.includes("<script>"), false);
  assert.equal(TransactionNote({ note: " " }), null);
  const tables = [];
  class Pdf { setFontSize() {} text() {} setTextColor() {} save() {} }
  const output = load("../lib/export.ts", {
    papaparse: {}, jspdf: { jsPDF: Pdf }, "jspdf-autotable": { __esModule: true, default: (_doc, table) => tables.push(table) },
    "@/lib/utils": { formatCurrency: amount => `$${amount}`, formatDate: date => String(date) },
    "@/lib/transaction-meta": { transactionLabels: { deposit: "Deposit" } },
  });
  for (const noteType of ["note", "warning"]) {
    output.exportReceiptToPdf({ ...transaction, note, noteType }, {});
    const row = tables.at(-1).body.find(row => row[0] === (noteType === "warning" ? "Warning" : "Note"));
    assert.equal(row[1], note);
  }
  output.exportReceiptToPdf(transaction, {});
  assert.equal(tables.at(-1).body.some(row => ["Note", "Warning"].includes(row[0])), false);
});
