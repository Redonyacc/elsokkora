'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {createAccounts, readConfig, isAdmin} = require('../lib/accounts');

const ADMIN_ID = 'f7d8f8c7-8150-493e-86b1-10b22f6dbe8f';
const config = {
  enabled: true, origin: 'https://azelsokkora.hu', url: 'https://project.supabase.co',
  publicKey: 'public-test-key', secretKey: 'private-test-key', adminId: ADMIN_ID,
  googleEnabled: true, privacyUrl: 'https://azelsokkora.hu/adatkezeles.html', secure: true,
};
const admin = {id: ADMIN_ID, email: 'elsokkora@gmail.com', email_confirmed_at: '2026-12-27T06:00:00Z',
  created_at: '2026-12-27T05:00:00Z', last_sign_in_at: '2026-12-27T06:00:00Z',
  user_metadata: {full_name: 'Tamás'}, app_metadata: {providers: ['google']}};
const member = {...admin, id: 'member-id', email: 'member@example.com',
  user_metadata: {full_name: '<img src=x onerror=alert(1)>', role: 'admin'}};

function mocks() {
  const calls = [];
  return {
    calls,
    serverClient: (url, key, options) => {
      assert.equal(key, config.publicKey);
      const marker = options.cookies.getAll().find(c => c.name === 'session')?.value;
      const users = {admin, member, unverified: {...admin, email_confirmed_at: null},
        impersonator: {...admin, id: 'other-id'}};
      const user = users[marker] || null;
      return {auth: {
        getUser: async () => ({data: {user}, error: user ? null : {message: 'Invalid session'}}),
        signUp: async data => {calls.push(['signup', data]); return {data: {user: member, session: null}, error: null};},
        signInWithPassword: async data => {
          calls.push(['signin', data]);
          if (data.password === 'wrong') return {data: {}, error: {message: 'Provider secret'}};
          options.cookies.setAll([{name: 'aek-auth', value: 'test-token', options: {domain: '.example.com', maxAge: 500}}]);
          return {data: {user: data.email === admin.email ? admin : member}, error: null};
        },
        signInWithOAuth: async data => {
          calls.push(['google', data]);
          options.cookies.setAll([{name: 'aek-auth-code-verifier', value: 'pkce', options: {maxAge: 300}}]);
          return {data: {url: config.url + '/auth/v1/authorize?provider=google'}, error: null};
        },
        exchangeCodeForSession: async code => {
          calls.push(['exchange', code]);
          return {error: marker === 'admin' && code === 'valid-code' ? null : {message: 'Bad PKCE'}};
        },
        verifyOtp: async data => {calls.push(['confirm', data]); return {error: data.token_hash === 'valid-token' ? null : {message: 'Expired'}};},
        resetPasswordForEmail: async (email, options) => {calls.push(['reset', email, options]); return {data: {}, error: null};},
        updateUser: async data => {calls.push(['password', data]); return {data: {user}, error: null};},
        signOut: async data => {calls.push(['signout', data]); return {error: null};},
      }};
    },
    adminClient: (url, key, options) => {
      calls.push(['admin-client']);
      assert.equal(key, config.secretKey);
      assert.equal(options.auth.persistSession, false);
      return {auth: {admin: {listUsers: async data => {
        calls.push(['list', data]);
        return {data: {users: [admin, member]}, error: null};
      }}}};
    },
  };
}
async function fixture(t, changes = {}, deps = mocks(), limit = 100) {
  const app = express();
  app.use(createAccounts({config: {...config, ...changes}, ...deps, limit}));
  app.use((req, res) => res.status(404).send('Not found'));
  const server = await new Promise(resolve => {const s = app.listen(0, '127.0.0.1', () => resolve(s));});
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (url, options) => fetch(origin + url, {redirect: 'manual', ...options});
  const post = (url, body, session, headers = {}) => request(url, {method: 'POST',
    headers: {'Content-Type': 'application/json', Origin: config.origin,
      ...(session ? {Cookie: 'session=' + session} : {}), ...headers}, body: JSON.stringify(body)});
  return {request, post, calls: deps.calls};
}

test('configuration stays closed without explicit activation, credentials and a same-site privacy notice', () => {
  assert.equal(readConfig({}).enabled, false);
  const env = {AUTH_ENABLED: 'true', SUPABASE_URL: config.url, SUPABASE_PUBLISHABLE_KEY: config.publicKey,
    SUPABASE_SECRET_KEY: config.secretKey, AUTH_PRIVACY_URL: config.privacyUrl};
  assert.equal(readConfig(env).enabled, true);
  assert.equal(readConfig({...env, AUTH_PRIVACY_URL: 'https://evil.example/notice'}).enabled, false);
  assert.equal(readConfig({...env, SUPABASE_SECRET_KEY: ''}).enabled, false);
  assert.equal(readConfig({...env, AUTH_SITE_URL: 'http://azelsokkora.hu'}).enabled, false);
  assert.equal(readConfig({...env, AUTH_SITE_URL: 'https://azelsokkora.hu/other'}).enabled, false);
});
test('disabled accounts do not contact providers or reveal credentials', async t => {
  const f = await fixture(t, {enabled: false});
  const response = await f.request('/api/auth/config');
  assert.deepEqual(await response.json(), {enabled: false, googleEnabled: false, privacyUrl: ''});
  for (const url of ['/api/auth/me', '/api/admin/users', '/admin.html']) assert.equal((await f.request(url)).status, 503);
  assert.equal((await f.post('/api/auth/signup', {})).status, 503);
  assert.deepEqual(f.calls, []);
});
test('all mutating endpoints reject missing or foreign origins and non-JSON bodies', async t => {
  const f = await fixture(t);
  for (const endpoint of ['signin', 'signup', 'google', 'reset', 'password', 'signout']) {
    assert.equal((await f.post('/api/auth/' + endpoint, {}, 'admin', {Origin: 'https://evil.example'})).status, 403);
  }
  assert.equal((await f.request('/api/auth/signin', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})).status, 403);
  assert.equal((await f.request('/api/auth/signin', {method: 'POST', headers: {Origin: config.origin}, body: 'email=a'})).status, 415);
  assert.deepEqual(f.calls, []);
});
test('unauthenticated, unverified, wrong-user and metadata-forged admin requests cannot read users', async t => {
  const f = await fixture(t);
  for (const session of ['', 'expired', 'member', 'unverified', 'impersonator']) {
    const response = await f.request('/api/admin/users', {headers: session ? {Cookie: 'session=' + session} : {}});
    assert.ok([401, 403].includes(response.status), session);
    assert.doesNotMatch(await response.text(), /member@example|private-test-key/);
  }
  assert.equal(f.calls.filter(c => c[0] === 'admin-client').length, 0);
  assert.equal(isAdmin(admin, {...config, adminId: ''}), false);
});
test('verified pinned admin receives only display fields, with private cache headers and bounded pagination', async t => {
  const f = await fixture(t);
  const response = await f.request('/api/admin/users?page=2', {headers: {Cookie: 'session=admin'}});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const data = await response.json();
  assert.equal(data.users[1].email, 'member@example.com');
  assert.equal(data.users[1].lastSignInAt, admin.last_sign_in_at);
  assert.equal(data.users[1].isAdmin, false);
  assert.equal('user_metadata' in data.users[0], false);
  assert.equal('id' in data.users[0], false);
  assert.deepEqual(f.calls.find(c => c[0] === 'list')[1], {page: 2, perPage: 30});
  for (const page of ['0', '-1', '1.5', 'Infinity', '100001', 'text']) {
    assert.equal((await f.request('/api/admin/users?page=' + page, {headers: {Cookie: 'session=admin'}})).status, 400);
  }
});
test('the admin HTML itself is protected before rendering', async t => {
  const f = await fixture(t);
  const guest = await f.request('/admin.html');
  assert.equal(guest.status, 303); assert.equal(guest.headers.get('location'), '/belepes.html');
  assert.equal((await f.request('/admin.html', {headers: {Cookie: 'session=member'}})).status, 403);
  const adminPage = await f.request('/admin.html', {headers: {Cookie: 'session=admin'}});
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /id="users-body"/);
  assert.equal(adminPage.headers.get('x-frame-options'), 'DENY');
});
test('signup validates name, password and notice acknowledgment, and never accepts a role', async t => {
  const f = await fixture(t);
  const body = {name: 'Teszt', email: 'test@example.com', password: 'long-test-password', privacyAcknowledged: true, role: 'admin'};
  assert.equal((await f.post('/api/auth/signup', {...body, privacyAcknowledged: false})).status, 400);
  assert.equal((await f.post('/api/auth/signup', {...body, password: 'short'})).status, 400);
  assert.equal((await f.post('/api/auth/signup', body)).status, 202);
  assert.deepEqual(f.calls.find(c => c[0] === 'signup')[1].options.data, {full_name: 'Teszt'});
});
test('password login returns no token and writes HttpOnly Secure host-only session cookies', async t => {
  const f = await fixture(t);
  const response = await f.post('/api/auth/signin', {email: admin.email, password: 'long-test-password'});
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /Domain=/);
  assert.deepEqual(await response.json(), {redirect: '/admin.html'});
  const failed = await f.post('/api/auth/signin', {email: admin.email, password: 'wrong'});
  assert.equal(failed.status, 401); assert.doesNotMatch(await failed.text(), /Provider secret/);
});
test('Google uses PKCE cookies, fixed callback and only basic identity scopes', async t => {
  const f = await fixture(t);
  assert.equal((await f.post('/api/auth/google', {privacyAcknowledged: false})).status, 400);
  const response = await f.post('/api/auth/google', {privacyAcknowledged: true, next: 'https://evil.example'});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /aek-auth-code-verifier=pkce/);
  const args = f.calls.find(c => c[0] === 'google')[1];
  assert.equal(args.options.redirectTo, config.origin + '/auth/callback');
  assert.equal(args.options.scopes, 'openid email profile');
  const disabled = await fixture(t, {googleEnabled: false});
  assert.equal((await disabled.post('/api/auth/google', {privacyAcknowledged: true})).status, 503);
});
test('callback failures and unbound PKCE exchanges cannot become a session or an open redirect', async t => {
  const f = await fixture(t);
  let response = await f.request('/auth/callback?code=invalid&next=https://evil.example');
  assert.equal(response.headers.get('location'), '/belepes.html?error=callback');
  response = await f.request('/auth/callback?code=valid-code&next=https://evil.example', {headers: {Cookie: 'session=admin'}});
  assert.equal(response.headers.get('location'), '/admin.html');
  assert.equal((await f.request('/auth/callback')).headers.get('location'), '/belepes.html?error=callback');
});
test('confirmation only accepts supported types, recovery goes to the password form', async t => {
  const f = await fixture(t);
  const bad = await f.request('/auth/confirm?token_hash=valid-token&type=invite');
  assert.equal(bad.headers.get('location'), '/belepes.html?error=confirmation');
  const recovery = await f.request('/auth/confirm?token_hash=valid-token&type=recovery&next=https://evil.example');
  assert.equal(recovery.headers.get('location'), '/fiok.html?password=reset');
});
test('password reset is generic, and password updates need a verified session', async t => {
  const f = await fixture(t);
  const known = await f.post('/api/auth/reset', {email: 'member@example.com'});
  const unknown = await f.post('/api/auth/reset', {email: 'unknown@example.com'});
  assert.equal(known.status, 202); assert.deepEqual(await known.json(), await unknown.json());
  assert.equal((await f.post('/api/auth/password', {password: 'long-new-password'})).status, 401);
  assert.equal((await f.post('/api/auth/password', {password: 'long-new-password'}, 'unverified')).status, 401);
  assert.equal((await f.post('/api/auth/password', {password: 'short'}, 'member')).status, 400);
  assert.equal((await f.post('/api/auth/password', {password: 'long-new-password'}, 'member')).status, 200);
});
test('malformed/oversized input and rate limits fail without leaking provider details', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/api/auth/signin', {method: 'POST', headers: {Origin: config.origin, 'Content-Type': 'application/json'}, body: '{'})).status, 400);
  assert.equal((await f.post('/api/auth/signin', {email: 'a'.repeat(10000)})).status, 413);
  const limited = await fixture(t, {}, mocks(), 2);
  for (let i = 0; i < 2; i++) assert.equal((await limited.post('/api/auth/signin', {})).status, 400);
  assert.equal((await limited.post('/api/auth/signin', {})).status, 429);
});
