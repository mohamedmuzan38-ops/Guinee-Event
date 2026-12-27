import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { closeDb, getDb, setTestSchema } from '../src/db/database.js';
import { createApp } from '../src/index.js';
import { generateId, generateQrToken, generateShareToken } from '../src/utils/crypto.js';

let server;
let mockGoogleServer;
let baseUrl;
let mockGoogleBaseUrl;
let db;
let testSchema;
let publicJwk;
let privateKey;
let prevEnv;

function signTestGoogleJwt(claims, { kid = 'test-google-key-1', alg = 'RS256', signingKey = privateKey } = {}) {
  const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT', kid })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const input = `${header}.${payload}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(input), signingKey).toString('base64url');
  return `${input}.${sig}`;
}

async function api(path, { method = 'GET', body, token, headers = {}, redirect = 'follow' } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    redirect,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return { status: res.status, data: await res.json(), headers: res.headers };
  }
  return { status: res.status, text: await res.text(), headers: res.headers };
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  prevEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
    GOOGLE_JWKS_URL: process.env.GOOGLE_JWKS_URL,
    GOOGLE_TOKEN_URL: process.env.GOOGLE_TOKEN_URL,
  };

  const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  privateKey = pair.privateKey;
  publicJwk = {
    ...pair.publicKey.export({ format: 'jwk' }),
    kid: 'test-google-key-1',
    use: 'sig',
    alg: 'RS256',
  };

  mockGoogleServer = http.createServer(async (req, res) => {
    if (req.url === '/certs' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=120',
      });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    if (req.url === '/token' && req.method === 'POST') {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const raw = Buffer.concat(chunks).toString('utf8');
      const params = new URLSearchParams(raw);
      if (params.get('code') !== 'valid-oauth-code') {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Code OAuth invalide.' }));
        return;
      }
      const now = Math.floor(Date.now() / 1000);
      const idToken = signTestGoogleJwt({
        iss: 'https://accounts.google.com',
        aud: process.env.GOOGLE_CLIENT_ID,
        sub: 'google-sub-oauth-001',
        email: 'oauth.user@gmail.com',
        email_verified: true,
        name: 'Kadiatou Camara',
        iat: now,
        exp: now + 600,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock-access-token', id_token: idToken }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockGoogleServer.listen(0, '127.0.0.1', resolve));
  mockGoogleBaseUrl = `http://127.0.0.1:${mockGoogleServer.address().port}`;
  process.env.GOOGLE_JWKS_URL = `${mockGoogleBaseUrl}/certs`;
  process.env.GOOGLE_TOKEN_URL = `${mockGoogleBaseUrl}/token`;

  testSchema = `festivax_test_google_${Date.now()}`;
  await getDb().exec(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);
  setTestSchema(testSchema);
  db = getDb();
  const app = await createApp({ skipSeed: false });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  for (const [k, v] of Object.entries(prevEnv || {})) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  if (mockGoogleServer) {
    await new Promise((resolve) => mockGoogleServer.close(resolve));
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    setTestSchema(null);
    if (testSchema) {
      await getDb().exec(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
    }
  } finally {
    await closeDb();
  }
});

test('GET /api/auth/providers reflète la configuration Google et POST /api/auth/google refuse si désactivé', async () => {
  process.env.GOOGLE_CLIENT_ID = '';
  process.env.GOOGLE_CLIENT_SECRET = '';

  const p0 = await api('/api/auth/providers');
  assert.equal(p0.status, 200);
  assert.equal(p0.data.google.enabled, false);
  assert.equal(p0.data.google.mode, 'unconfigured');

  const disabledRes = await api('/api/auth/google', {
    method: 'POST',
    body: { credential: 'anything' },
  });
  assert.equal(disabledRes.status, 503);

  process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  const p1 = await api('/api/auth/providers');
  assert.equal(p1.data.google.enabled, true);
  assert.equal(p1.data.google.mode, 'gis');
  assert.equal(p1.data.google.clientId, 'test-client-id.apps.googleusercontent.com');

  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  const p2 = await api('/api/auth/providers');
  assert.equal(p2.data.google.mode, 'oauth_code');
  assert.equal(p2.data.google.oauthRedirectEnabled, true);
});

test('Google GIS ID Token : création compte, rattachement billets, validation signature/exp/aud et liaison compte', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = '';

  // Billet pré-existant acheté pour une adresse Gmail avant que le bénéficiaire ait un compte
  const ordId = generateId('ord');
  const tktId = generateId('tkt');
  await db.execute(
    `
      INSERT INTO orders (
        id, order_number, event_id, user_id, buyer_name, buyer_email, buyer_phone,
        is_guest, subtotal_cents, fee_cents, total_cents, currency, status, payment_method
      ) VALUES ($1, 'CMD-GOOGTEST1', 'evt_tech_summit', NULL, 'Acheteur', 'acheteur@test.local', '+224620000000', 1, 0, 0, 0, 'GNF', 'paid', 'free')
    `,
    [ordId]
  );
  await db.execute(
    `
      INSERT INTO tickets (
        id, ticket_number, order_id, event_id, ticket_type_id,
        attendee_name, attendee_email, attendee_phone, qr_token, share_token, status
      ) VALUES ($1, 'EVT-GOOG-0001', $2, 'evt_tech_summit', 'tt_tech_early', 'Moussa Keita', 'moussa.google@gmail.com', '', $3, $4, 'valid')
    `,
    [tktId, ordId, generateQrToken(tktId, 'evt_tech_summit'), generateShareToken()]
  );

  const now = Math.floor(Date.now() / 1000);
  const validToken = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: 'google-sub-moussa-123',
    email: 'moussa.google@gmail.com',
    email_verified: true,
    name: 'Moussa Keita',
    iat: now,
    exp: now + 300,
  });

  // 1. Connexion Google initiale -> crée le compte & rattache le billet
  const loginRes = await api('/api/auth/google', {
    method: 'POST',
    body: { credential: validToken },
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.created, true);
  assert.equal(loginRes.data.user.email, 'moussa.google@gmail.com');
  assert.equal(loginRes.data.user.role, 'participant');
  assert.ok(loginRes.data.token);

  const myTickets = await api('/api/tickets/mine', { token: loginRes.data.token });
  assert.equal(myTickets.status, 200);
  assert.equal(myTickets.data.tickets.some((t) => t.id === tktId), true);
  const linkedTicket = await db.queryOne('SELECT attendee_user_id, attributed_at FROM tickets WHERE id = $1', [tktId]);
  assert.equal(linkedTicket.attendee_user_id, loginRes.data.user.id);
  assert.ok(linkedTicket.attributed_at);

  // 2. Compte créé sans mot de passe ne doit jamais accepter une connexion par mot de passe
  const pwAttempt = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'moussa.google@gmail.com', password: 'Part123!' },
  });
  assert.equal(pwAttempt.status, 401);

  // 3. Reconnexion Google -> réutilise le même utilisateur sans doublon
  const secondRes = await api('/api/auth/google', {
    method: 'POST',
    body: { credential: validToken },
  });
  assert.equal(secondRes.status, 200);
  assert.equal(secondRes.data.created, false);
  assert.equal(secondRes.data.user.id, loginRes.data.user.id);

  // 4. Sécurité : mauvaise audience, expiré, non vérifié, signature falsifiée, sub conflictuel
  const wrongAud = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: 'other-client-id',
    sub: 'google-sub-moussa-123',
    email: 'moussa.google@gmail.com',
    email_verified: true,
    exp: now + 300,
  });
  assert.equal((await api('/api/auth/google', { method: 'POST', body: { credential: wrongAud } })).status, 401);

  const expiredToken = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: 'google-sub-moussa-123',
    email: 'moussa.google@gmail.com',
    email_verified: true,
    exp: now - 300,
  });
  assert.equal((await api('/api/auth/google', { method: 'POST', body: { credential: expiredToken } })).status, 401);

  const unverifiedEmail = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: 'google-sub-unverified',
    email: 'unverified@gmail.com',
    email_verified: false,
    exp: now + 300,
  });
  assert.equal((await api('/api/auth/google', { method: 'POST', body: { credential: unverifiedEmail } })).status, 403);

  const otherPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const forgedSig = signTestGoogleJwt(
    {
      iss: 'https://accounts.google.com',
      aud: process.env.GOOGLE_CLIENT_ID,
      sub: 'google-sub-moussa-123',
      email: 'moussa.google@gmail.com',
      email_verified: true,
      exp: now + 300,
    },
    { signingKey: otherPair.privateKey }
  );
  assert.equal((await api('/api/auth/google', { method: 'POST', body: { credential: forgedSig } })).status, 401);

  const mismatchSub = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: 'different-google-sub-999',
    email: 'moussa.google@gmail.com',
    email_verified: true,
    exp: now + 300,
  });
  assert.equal((await api('/api/auth/google', { method: 'POST', body: { credential: mismatchSub } })).status, 403);
});

test('Flux OAuth 2.0 complet (/api/auth/google -> /callback -> /exchange) et protection anti-rejeu', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.GOOGLE_REDIRECT_URI = '';

  const initRes = await api(`/api/auth/google?origin=${encodeURIComponent(baseUrl)}`, {
    redirect: 'manual',
  });
  assert.equal(initRes.status, 302);
  const googleAuthLoc = new URL(initRes.headers.get('location'));
  assert.equal(googleAuthLoc.origin, 'https://accounts.google.com');
  assert.equal(googleAuthLoc.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
  assert.equal(googleAuthLoc.searchParams.get('redirect_uri'), `${baseUrl}/api/auth/google/callback`);
  const state = googleAuthLoc.searchParams.get('state');
  assert.ok(state);

  const setCookie = initRes.headers.get('set-cookie') || '';
  const cookiePair = setCookie.split(';')[0];
  assert.ok(cookiePair.startsWith('ge_google_state='));

  // Callback sans cookie CSRF -> rejeté avec erreur
  const badCallback = await api(`/api/auth/google/callback?code=valid-oauth-code&state=${encodeURIComponent(state)}`, {
    redirect: 'manual',
  });
  assert.equal(badCallback.status, 302);
  const badLoc = new URL(badCallback.headers.get('location'));
  assert.ok(badLoc.searchParams.get('google_error'));

  // Callback valide avec cookie CSRF + code OAuth -> redirection avec google_code à usage unique
  const cbRes = await api(`/api/auth/google/callback?code=valid-oauth-code&state=${encodeURIComponent(state)}`, {
    redirect: 'manual',
    headers: { Cookie: cookiePair },
  });
  assert.equal(cbRes.status, 302);
  const appRedirect = new URL(cbRes.headers.get('location'));
  assert.equal(appRedirect.pathname, '/auth');
  const googleCode = appRedirect.searchParams.get('google_code');
  assert.ok(googleCode);

  const ex1 = await api('/api/auth/google/exchange', {
    method: 'POST',
    body: { code: googleCode },
  });
  assert.equal(ex1.status, 200);
  assert.equal(ex1.data.user.email, 'oauth.user@gmail.com');
  assert.equal(ex1.data.user.name, 'Kadiatou Camara');
  assert.ok(ex1.data.token);

  // Protection anti-rejeu sur le même google_code -> 409
  const ex2 = await api('/api/auth/google/exchange', {
    method: 'POST',
    body: { code: googleCode },
  });
  assert.equal(ex2.status, 409);
});
