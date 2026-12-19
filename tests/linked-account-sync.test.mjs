import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
const requireNode = createRequire(import.meta.url);
function load(file, dependencies) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, Error, Buffer, Response, process: { env: { NOVABANK_SSO_SHARED_SECRET: 'test-only-secret' } }, console: { error() {} }, require: name => name === 'server-only' ? {} : name === 'crypto' ? requireNode(name) : dependencies[name] });
  return exports;
}
function fixture() {
  const uid = 'nova-owner', records = new Map(); let tail = Promise.resolve();
  const account = (id, type, balance, isPrimary = false) => records.set(`accounts/${id}`, { id, userId: uid, type, name: type, currency: 'USD', accountNumber: '1234567890', balance, isPrimary });
  account('current', 'current', 100, true); account('savings', 'savings', 50); account('fixed', 'fixed_deposit', 0);
  records.set('accounts/foreign', { userId: 'other-owner', type: 'savings', balance: 999, currency: 'USD' });
  const snapshot = key => ({ id: key.split('/')[1], data: () => structuredClone(records.get(key)), get: field => records.get(key)?.[field], ref: { key } });
  const rows = (name, uid) => [...records.keys()].filter(key => key.startsWith(name + '/') && records.get(key).userId === uid).map(snapshot);
  const db = { collection: name => ({
    doc: id => ({ key: `${name}/${id}`, get: async () => snapshot(`${name}/${id}`), set: async (value, options) => records.set(`${name}/${id}`, options?.merge ? { ...records.get(`${name}/${id}`), ...value } : value) }),
    where: (_field, _operator, uid) => ({ name, uid, get: async () => ({ docs: rows(name, uid) }) }),
  }), runTransaction(fn) {
    const job = tail.catch(() => {}).then(async () => {
      const writes = new Map();
      const result = await fn({ get: async ref => ref.key ? snapshot(ref.key) : { docs: rows(ref.name, ref.uid) }, set: (ref, value, options) => writes.set(ref.key, options?.merge ? { ...records.get(ref.key), ...value } : value), update: (ref, value) => writes.set(ref.key, { ...records.get(ref.key), ...value }), delete: ref => writes.set(ref.key, null) });
      for (const [key, value] of writes) { if (value === null) records.delete(key); else records.set(key, structuredClone(value)); }
      return result;
    }); tail = job; return job;
  } };
  const deps = { '@/lib/firebase/admin': { getAdminDb: () => db, getAdminInitError: () => null, getAdminAuth: async () => ({ getUserByEmail: async () => ({ uid }), updateUser: async () => {}, createCustomToken: async () => 'fictional-token' }) }, '@/lib/firebase/collections': { COLLECTIONS: { accounts: 'accounts', transactions: 'transactions', users: 'users' } }, '@/lib/actions/profile-photo-store': { mergeProfilePhoto: async () => undefined }, '@/lib/profile-photo': { parseProfilePhoto: value => value } };
  const linked = load('lib/actions/linked-account.ts', deps); deps['@/lib/actions/linked-account'] = linked;
  const ledger = load('lib/actions/ledger-sync.ts', deps); deps['@/lib/actions/ledger-sync'] = ledger;
  deps['@/lib/actions/account-status'] = load('lib/actions/account-status.ts', deps);
  const service = load('lib/actions/sso.ts', deps);
  deps['@/lib/actions/sso'] = service; deps['next/server'] = { NextResponse: Response };
  return { uid, records, linked, ledger, service, route: load('app/api/sso/provision/route.ts', deps) };
}
const source = type => ({ id: `eazy-${type}`, name: type === 'savings' ? 'Savings Account' : 'Fixed Account', type, currency: 'USD', isPrimary: false });
const receipt = extra => ({ id: 'eazy-credit', type: 'deposit', direction: 'credit', amount: 25, currency: 'USD', status: 'completed', reference: 'FICTIONAL', description: 'Fictional demo funds', createdAt: '2026-12-16T10:00:00.000Z', ...extra });
const payload = extra => ({ email: 'demo@example.test', firstName: 'Demo', lastName: 'Member', ledgerSyncVersion: 3, ledgerAccount: source('savings'), balance: 25, transactions: [receipt()], ...extra });

test('authenticated provision endpoint confirms freezes, rejects malformed states, and older handoffs cannot unfreeze', async () => {
  const h = fixture();
  const input = { email: 'demo@example.test', firstName: 'Demo', lastName: 'User', ledgerSyncVersion: 2, balance: 100, transactions: [], accountStatus: { status: 'frozen', revision: 10 } };
  const send = (body, secret = 'test-only-secret') => h.route.POST(new Request('https://example.test/api/sso/provision', { method: 'POST', headers: { 'x-sso-secret': secret }, body: JSON.stringify(body) }));
  assert.equal((await send(input, 'wrong-secret')).status, 401);
  assert.equal((await send({ ...input, accountStatus: { status: 'frozen', revision: -1 } })).status, 400);
  const response = await send(input), body = await response.json();
  assert.equal(response.status, 200); assert.equal(body.accountStatus.status, 'frozen'); assert.equal(body.accountStatus.revision, 10);
  assert.equal(h.records.get('accounts/current').status, 'frozen'); assert.equal(h.records.get('users/' + h.uid).eazyToolBankingStatus.status, 'frozen');
  await h.service.provisionSsoUser({ ...input, accountStatus: undefined });
  await h.service.provisionSsoUser({ ...input, accountStatus: { status: 'active', revision: 9 } });
  assert.equal(h.records.get('accounts/current').status, 'frozen');
  const active = await send({ ...input, accountStatus: { status: 'active', revision: 11 } });
  assert.equal((await active.json()).accountStatus.status, 'active');
  assert.equal(h.records.get('accounts/current').balance, 100); assert.equal(h.records.get('accounts/foreign').balance, 999);
});

test('v3 routes balances and receipts to savings/fixed, preserves native transactions and never changes current', async () => {
  const h = fixture();
  h.records.set('transactions/native-savings', { ...receipt({ id: 'native-savings', amount: 50 }), userId: h.uid, accountId: 'savings' });
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await h.service.provisionSsoUser(payload());
    assert.equal(result.ok, true); assert.equal(result.ledgerSyncVersion, 3); assert.equal(result.linkedAccountId, 'eazy-savings');
    assert.equal(result.nativeLedger.accountId, 'savings'); assert.equal(result.nativeLedger.transactions.length, 1);
    assert.equal(h.records.get('accounts/savings').balance, 75);
  }
  assert.equal(h.records.get('transactions/nexova_eazy-credit').accountId, 'savings');
  const ack = receipt({ id: 'imported-native', amount: 50, novaBankTransactionId: 'native-savings', novaBankAccountId: 'savings', novaBankUserId: h.uid });
  const acknowledged = await h.service.provisionSsoUser(payload({ balance: 75, transactions: [receipt(), ack] }));
  assert.equal(acknowledged.nativeLedger.transactions.length, 0); assert.equal(h.records.get('accounts/savings').balance, 75);
  const fixed = await h.service.provisionSsoUser(payload({ ledgerAccount: source('fixed_deposit'), balance: 20, transactions: [receipt({ id: 'fixed-credit', amount: 20 })] }));
  assert.equal(fixed.ok, true); assert.equal(h.records.get('accounts/fixed').balance, 20);
  assert.equal(h.records.get('accounts/current').balance, 100); assert.equal(h.records.get('accounts/foreign').balance, 999);
});
test('account mappings are stable across concurrent handoffs, preserve native metadata and support additional accounts', async () => {
  const h = fixture(); h.records.get('accounts/savings').interestRate = 4.5;
  const ids = await Promise.all(Array.from({ length: 5 }, () => h.linked.resolveLinkedAccount(h.uid, source('savings'))));
  assert.deepEqual([...new Set(ids)], ['savings']); assert.equal(h.records.get('accounts/savings').interestRate, 4.5);
  const extra = { ...source('savings'), id: 'second-savings', name: 'Travel Savings' };
  const first = await h.linked.resolveLinkedAccount(h.uid, extra), second = await h.linked.resolveLinkedAccount(h.uid, extra);
  assert.equal(first, second); assert.notEqual(first, 'savings'); assert.equal(h.records.get('accounts/' + first).balance, 0);
  const other = await h.linked.resolveLinkedAccount('other-profile', source('savings')); assert.notEqual(other, 'savings');
});

test('savings and fixed receipt deletions acknowledge removal without moving any account balance', async () => {
  const h = fixture();
  for (const type of ['savings', 'fixed_deposit']) {
    const id = `receipt-${type}`;
    const initial = await h.service.provisionSsoUser(payload({ ledgerAccount: source(type), transactions: [receipt({ id })] }));
    assert.equal(initial.ok, true);
    const result = await h.service.provisionSsoUser(payload({ ledgerAccount: source(type), transactions: [], deletedTransactions: [{ id }] }));
    assert.equal(result.ok, true);
    assert.equal(result.deletedTransactionIds[0], id);
    assert.equal(h.records.has(`transactions/nexova_${id}`), false);
    assert.equal(h.records.get(`accounts/${type === 'savings' ? 'savings' : 'fixed'}`).balance, 25);
  }
  assert.equal(h.records.get('accounts/current').balance, 100);
  assert.equal(h.records.get('accounts/foreign').balance, 999);
});
test('malformed targets and unexpected protocols fail before profile writes; mismatched receipts cannot move accounts', async () => {
  const h = fixture();
  for (const bad of [{ ...source('savings'), id: '../foreign' }, { ...source('savings'), isPrimary: true }, { ...source('savings'), type: 'wallet' }]) {
    assert.equal((await h.service.provisionSsoUser(payload({ ledgerAccount: bad }))).ok, false);
  }
  assert.equal((await h.service.provisionSsoUser(payload({ ledgerSyncVersion: 4 }))).ok, false);
  assert.equal(h.records.has('users/' + h.uid), false);
  h.records.set('transactions/nexova_eazy-credit', { ...receipt(), userId: h.uid, accountId: 'current' });
  const result = await h.service.provisionSsoUser(payload()); assert.equal(result.ok, false);
  assert.equal(h.records.get('transactions/nexova_eazy-credit').accountId, 'current'); assert.equal(h.records.get('accounts/current').balance, 100); assert.equal(h.records.get('accounts/savings').balance, 50);
});
