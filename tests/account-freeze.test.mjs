import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function fixture() {
  const records = new Map([
    ['users/owner', { status: 'active', transactionPin: 'test-pin' }],
    ['accounts/current', { userId: 'owner', status: 'active', balance: 1000, currency: 'USD' }],
    ['accounts/savings', { userId: 'owner', status: 'active', balance: 500, currency: 'USD' }],
    ['accounts/fixed', { userId: 'owner', status: 'active', balance: 500, currency: 'USD' }],
    ['accounts/foreign', { userId: 'another-owner', status: 'active', balance: 500 }],
    ['savingsPlans/plan', { userId: 'owner', name: 'Test plan', currentAmount: 0 }],
    ['loans/loan', { userId: 'owner', outstandingBalance: 100, status: 'active' }],
  ]);
  let tail = Promise.resolve(), count = 0;
  const ref = key => ({ key, get: async () => ({ data: () => structuredClone(records.get(key)) }) });
  const db = { collection: name => ({ doc: id => ref(`${name}/${id || `generated-${++count}`}`) }), runTransaction(fn) {
    const job = tail.catch(() => {}).then(async () => {
      const writes = [];
      const write = { get: async target => { assert.equal(writes.length, 0, 'All freeze reads must precede writes'); return { data: () => structuredClone(records.get(target.key)) }; },
        set: (target, value, options) => writes.push([target.key, value, options?.merge]), update: (target, value) => writes.push([target.key, value, true]) };
      const result = await fn(write);
      for (const [key, value, merge] of writes) {
        const next = merge ? { ...records.get(key) } : {};
        for (const [field, data] of Object.entries(value)) next[field] = data?.increment !== undefined ? (next[field] || 0) + data.increment : data;
        records.set(key, structuredClone(next));
      }
      return result;
    }); tail = job; return job;
  } };
  const dependencies = {
    'server-only': {}, '@/lib/firebase/admin': { getAdminDb: () => db, getAdminInitError: () => null },
    '@/lib/firebase/collections': { COLLECTIONS: { accounts: 'accounts', users: 'users', transactions: 'transactions', savingsPlans: 'savingsPlans', billPayments: 'billPayments', loans: 'loans', investments: 'investments' } },
    'firebase-admin/firestore': { FieldValue: { increment: value => ({ increment: value }) } },
    '@/lib/utils': { generateReference: () => 'FICTIONAL-REFERENCE' }, '@/lib/actions/crypto': { verifySecret: () => true },
    '@/lib/actions/rate-limit': { checkAndRecordAttempt: async () => ({ allowed: true }), resetAttempts: async () => {} },
    '@/lib/actions/admin-guard': { requireAdmin: async () => ({ ok: true }), writeAuditLog: async () => {} },
  };
  function load(name) {
    const exports = {};
    runInNewContext(ts.transpileModule(readFileSync(new URL(`../lib/actions/${name}.ts`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Date, Error, console: { error() {} }, require: key => dependencies[key] || {} });
    return exports;
  }
  const status = load('account-status'); dependencies['@/lib/actions/account-status'] = status;
  return { records, db, status, load };
}

test('freeze, unfreeze, replay and out-of-order updates preserve balances and unrelated identities', async () => {
  const f = fixture();
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'frozen', revision: 10 }, true);
  for (const state of [{ status: 'active', revision: 9 }, { status: 'frozen', revision: 10 }]) await f.status.applyEazyToolAccountStatus('owner', 'current', state, true);
  assert.equal(f.records.get('accounts/current').status, 'frozen');
  assert.equal(f.records.get('users/owner').eazyToolBankingStatus.status, 'frozen');
  assert.equal(f.records.get('accounts/current').balance, 1000);
  assert.equal(f.records.get('accounts/foreign').status, 'active');
  await assert.rejects(f.status.applyEazyToolAccountStatus('owner', 'foreign', { status: 'frozen', revision: 11 }, true));
  await assert.rejects(f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'active', revision: 10 }, true));
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'active', revision: 11 }, true);
  assert.equal(f.records.get('accounts/current').status, 'active');
  assert.equal(f.records.get('users/owner').eazyToolBankingStatus.status, 'active');
});

test('legacy frozen accounts sync; replayed active handoffs preserve a later NovaBank-admin freeze', async () => {
  const f = fixture();
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'frozen', revision: 0 }, true);
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'active', revision: 1 }, true);
  f.records.get('accounts/current').status = 'frozen';
  const result = await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'active', revision: 1 }, true);
  assert.equal(result.status, 'frozen');
  assert.equal(f.records.get('accounts/current').status, 'frozen');
  for (const value of [null, {}, { status: ['frozen'], revision: 1 }, { status: 'active', revision: -1 }, { status: 'invalid', revision: 1 }, { status: 'frozen', revision: 1.5 }]) assert.throws(() => f.status.parseSyncedAccountStatus(value));
});

test('all outgoing payment paths reject a primary-profile freeze without writing any ledger entry', async () => {
  for (const [module, action, input] of [
    ['transfer-actions', 'transferFunds', { fromAccountId: 'savings', amount: 10, pin: '1234', kind: 'bank', recipientName: 'Demo', recipientAccount: 'DEMO' }],
    ['bill-actions', 'payBill', { accountId: 'fixed', amount: 10, provider: 'Demo', category: 'electricity' }],
    ['savings-actions', 'createSavingsPlan', { fundingAccountId: 'savings', initialDeposit: 10, name: 'Demo' }],
    ['savings-actions', 'fundSavingsPlan', { fundingAccountId: 'savings', planId: 'plan', amount: 10 }],
    ['investment-actions', 'buyInvestment', { accountId: 'fixed', units: 1, price: 10 }],
    ['loan-actions', 'repayLoan', { accountId: 'savings', loanId: 'loan', amount: 10 }],
  ]) {
    const f = fixture();
    await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'frozen', revision: 1 }, true);
    const before = JSON.stringify([...f.records]);
    const result = await f.load(module)[action]({ userId: 'owner', ...input });
    assert.equal(result.ok, false, action); assert.match(result.error, /frozen/i, action);
    assert.equal(JSON.stringify([...f.records]), before, action);
  }
});

test('an already open NovaBank session cannot transfer after freeze, and explicit unfreeze restores it', async () => {
  const f = fixture(), transfer = f.load('transfer-actions').transferFunds;
  const input = { userId: 'owner', fromAccountId: 'current', amount: 10, pin: '1234', kind: 'bank', recipientName: 'Demo', recipientAccount: 'DEMO' };
  assert.equal((await transfer(input)).ok, true);
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'frozen', revision: 1 }, true);
  assert.equal((await transfer(input)).ok, false);
  await f.status.applyEazyToolAccountStatus('owner', 'current', { status: 'active', revision: 2 }, true);
  assert.equal((await transfer(input)).ok, true);
  assert.equal(f.records.get('accounts/current').balance, 980);
  assert.equal([...f.records.keys()].filter(key => key.startsWith('transactions/')).length, 2);
});
