import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const profileA = 'bank_12345678-1234-4123-8123-123456789abc';
const profileB = 'bank_22345678-1234-4123-8123-123456789abc';
const normalize = value => JSON.parse(JSON.stringify(value));
function fixture() {
  const bindings = new Map(), calls = [], state = { fail: false, mismatch: false, tokenError: false };
  const db = { collection: () => ({ doc: uid => ({ uid, get: async () => ({ data: () => bindings.get(uid) }) }) }), runTransaction: callback => callback({ get: ref => ref.get(), set: (ref, value) => bindings.set(ref.uid, normalize(value)) }) };
  const bindingExports = {};
  const compile = file => ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(compile('../lib/actions/demo-support-binding.ts'), { exports: bindingExports, require: id => {
    if (id === 'server-only') return {}; if (id.endsWith('/admin')) return { getAdminDb: () => db }; throw Error(id);
  } });
  const route = {}, tokens = new Map([['alice-token', `eazytool_${profileA}`], ['bob-token', `eazytool_${profileB}`], ['legacy-token', 'legacy-user']]);
  runInNewContext(compile('../app/api/demo-support/route.ts'), {
    exports: route, URL, Buffer, AbortSignal, process: { env: { NOVABANK_SSO_SHARED_SECRET: 'fictional-connector', NEXT_PUBLIC_FIREBASE_API_KEY: 'public-test-key' } },
    require: id => {
      if (id === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
      if (id.endsWith('/identity-rest')) return { verifyIdTokenRest: async (token, signal) => { assert.ok(signal); if (state.tokenError || !tokens.has(token)) throw Error('Invalid token'); return { uid: tokens.get(token), email: '' }; } };
      if (id.endsWith('/demo-support-binding')) return bindingExports; throw Error(id);
    },
    fetch: async (url, init) => {
      calls.push({ url: String(url), ...init });
      if (state.fail) throw Error('Network error containing private upstream details');
      if (init.method === 'POST') return Response.json({ ok: true });
      return Response.json({ profileId: state.mismatch ? profileB : init.headers['x-demo-profile'], messages: [], unread: false, hasOlder: false, hasMoreNew: false });
    },
  });
  const request = (method, token = 'alice-token', query = '', body, headers = {}) => new Request(`https://nova.example.test/api/demo-support${query}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
  return { bindings, calls, state, binding: bindingExports, get: (...args) => route.GET(request('GET', ...args)), post: (body, token = 'alice-token', headers = {}) => route.POST(request('POST', token, '', body, headers)) };
}
test('participant authentication is required before any connector request', async () => {
  const app = fixture();
  assert.equal((await app.get(null)).status, 401); assert.equal((await app.get('invalid')).status, 401);
  assert.equal((await app.post({ action: 'read', through: 1 }, 'invalid')).status, 401); assert.equal(app.calls.length, 0);
});
test('the authenticated NovaBank identity selects its own profile; browser headers and query IDs cannot redirect it', async () => {
  const app = fixture();
  const response = await app.get('alice-token', '?profileId=other&summary=1&after=2', undefined, { 'x-demo-profile': profileB, 'x-sso-secret': 'attacker' });
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const first = app.calls[0];
  assert.equal(first.headers['x-demo-profile'], profileA); assert.equal(first.headers['x-sso-secret'], 'fictional-connector');
  assert.equal(first.headers.authorization, undefined); assert.equal(new URL(first.url).origin, 'https://www.eazytool.app');
  assert.equal(new URL(first.url).searchParams.has('profileId'), false); assert.equal(new URL(first.url).searchParams.get('after'), '2');
  await app.get('bob-token'); assert.equal(app.calls[1].headers['x-demo-profile'], profileB); assert.equal(first.redirect, 'error');
});
test('bounded message forwarding excludes auth tokens and preserves request IDs for safe retries', async () => {
  const app = fixture(), message = { action: 'send', id: '12345678-1234-4123-8123-123456789abc', text: 'Demo question' };
  assert.equal((await app.post(message)).status, 200); assert.deepEqual(JSON.parse(app.calls[0].body), message);
  assert.equal((await app.post('x'.repeat(12001))).status, 413); assert.equal(app.calls.length, 1);
  assert.ok(!JSON.stringify(app.calls).includes('alice-token'));
});
test('network failures and mismatched upstream profiles never return another profile or report success', async () => {
  const app = fixture(); app.state.fail = true;
  let response = await app.get(); assert.equal(response.status, 503); assert.ok(!JSON.stringify(await response.json()).includes('private upstream'));
  app.state.fail = false; app.state.mismatch = true; response = await app.get(); assert.equal(response.status, 503);
  assert.ok(!JSON.stringify(await response.json()).includes(profileB));
});
test('legacy chat binding is server-only and cannot move a conversation between owners', async () => {
  const app = fixture(); assert.equal((await app.get('legacy-token')).status, 409); assert.equal(app.calls.length, 0);
  await app.binding.linkLegacyDemoSupport('legacy-user', 'old-profile-a');
  assert.equal((await app.get('legacy-token')).status, 200); assert.equal(app.calls[0].headers['x-demo-profile'], 'old-profile-a');
  await app.binding.linkLegacyDemoSupport('legacy-user', 'old-profile-b');
  assert.equal((await app.get('legacy-token')).status, 409);
  await app.binding.linkLegacyDemoSupport('legacy-user', 'old-profile-a');
  assert.equal((await app.get('legacy-token')).status, 409); assert.equal(app.bindings.get('legacy-user').disabled, true);
});
test('managed profile resolution cannot fall back to emails or accept arbitrary prefixed identities', async () => {
  const app = fixture();
  assert.equal(app.binding.managedDemoProfileId(`eazytool_${profileA}`), profileA);
  assert.equal(app.binding.managedDemoProfileId('eazytool_some-other-user'), null);
  assert.throws(() => app.binding.nextLegacyBinding(undefined, '../other-profile'));
});
