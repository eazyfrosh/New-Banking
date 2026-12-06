import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
const requireNode = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const cache = new Map();
function load(file) {
  const full = path.join(root, file);
  if (cache.has(full)) return cache.get(full);
  const exports = {}; cache.set(full, exports);
  runInNewContext(ts.transpileModule(readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, { exports, Date, Intl, require: name => {
    if (!name.startsWith("@/")) return requireNode(name);
    const relative = name.slice(2);
    return load(relative + (existsSync(path.join(root, relative + ".ts")) ? ".ts" : ".tsx"));
  } });
  return exports;
}
const pdf = load("lib/receipt-pdf.ts");
const transaction = { id: "nexova_DEMO-123", type: "transfer_bank", direction: "debit", amount: 1250, currency: "USD", fee: 5, status: "pending", reference: "DEMO-REFERENCE", description: "Illustrative demo transaction - no funds moved.", createdAt: "2026-12-06T11:15:00.000Z", note: "Please check these demo details.\nEND OF DEMO NOTE", noteType: "warning" };
const parties = { senderName: "Demo Sender", recipientName: "Demo Recipient", senderAccount: "****1234", recipientAccount: "****9876" };
const body = doc => Buffer.from(doc.output("arraybuffer")).toString("latin1");

test("the styled PDF keeps actual transaction data, pending status and warning, with no balance-after row", () => {
  const doc = pdf.buildReceiptPdf(transaction, parties);
  const text = body(doc);
  assert.equal(doc.getNumberOfPages(), 1);
  for (const value of ["NovaBank", "TRANSACTION RECEIPT", "USD 1,250.00", "Pending", "Demo Sender", "Demo Recipient", "****1234", "****9876", "DEMO-REFERENCE", "nexova_DEMO-123", "Processing fee", "USD 5.00", "Warning", "END OF DEMO NOTE", "Page 1 of 1"]) assert.ok(text.includes(value), value);
  assert.equal(text.includes("(Completed)"), false);
  assert.equal(text.includes("Balance after transaction"), false);
});

test("zero fees, international currency codes, and absent messages render without inventing notes", () => {
  for (const currency of ["NGN", "JPY", "KRW", "INR", "USD"]) {
    const doc = pdf.buildReceiptPdf({ ...transaction, currency, status: "completed", fee: 0, note: "" }, {});
    const text = body(doc);
    assert.ok(text.includes(currency));
    assert.ok(text.includes("Completed"));
    assert.equal(text.includes("(Warning)"), false);
    assert.equal(text.includes("(Note)"), false);
  }
  assert.equal(pdf.receiptAmount(200000, "NGN"), "NGN 200,000.00");
  assert.equal(pdf.receiptAmount(1200, "JPY"), "JPY 1,200");
});

test("long receipts paginate and preserve the end of a multiline warning on the last pages", () => {
  const note = "Fictional demo detail for receipt pagination.\n".repeat(40) + "END OF DEMO NOTE";
  const doc = pdf.buildReceiptPdf({ ...transaction, description: "Detailed illustrative demo description. ".repeat(100), reference: "DEMO-LONG-" + "A".repeat(300), note }, parties);
  const text = body(doc);
  assert.ok(doc.getNumberOfPages() >= 2);
  assert.ok(text.includes("END OF DEMO NOTE"));
  assert.ok(text.includes("Transaction receipt - continued"));
  assert.ok(text.includes(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`));
});

test("download filenames cannot contain paths or control characters", () => {
  assert.equal(pdf.receiptFilename("DEMO/../REF\n123"), "receipt-DEMO-REF-123.pdf");
  assert.equal(pdf.receiptFilename("../../"), "receipt-transaction.pdf");
  assert.ok(pdf.receiptFilename("A".repeat(1000)).length < 110);
});
