import crypto from 'node:crypto';
import { config } from '../config.js';
import { withTransaction } from '../db/database.js';
import { generateId } from '../utils/crypto.js';
import { logAudit } from './auditService.js';

const DEFAULT_GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const DEFAULT_GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DEFAULT_GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const jwksCache = new Map();

function createAuthHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function getGoogleAuthConfig() {
  const clientId =
    process.env.GOOGLE_CLIENT_ID !== undefined
      ? String(process.env.GOOGLE_CLIENT_ID).trim()
      : config.googleClientId;
  const clientSecret =
    process.env.GOOGLE_CLIENT_SECRET !== undefined
      ? String(process.env.GOOGLE_CLIENT_SECRET).trim()
      : config.googleClientSecret;
  const rawRedirectUri =
    process.env.GOOGLE_REDIRECT_URI !== undefined
      ? String(process.env.GOOGLE_REDIRECT_URI).trim()
      : config.googleRedirectUri;
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const redirectUri =
    isServerless && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(rawRedirectUri)
      ? ''
      : rawRedirectUri;
  const jwksUrl = String(process.env.GOOGLE_JWKS_URL || DEFAULT_GOOGLE_JWKS_URL).trim();
  const tokenUrl = String(process.env.GOOGLE_TOKEN_URL || DEFAULT_GOOGLE_TOKEN_URL).trim();
  const userInfoUrl = String(process.env.GOOGLE_USERINFO_URL || DEFAULT_GOOGLE_USERINFO_URL).trim();

  return {
    clientId,
    clientSecret,
    redirectUri,
    jwksUrl,
    tokenUrl,
    userInfoUrl,
  };
}

export function getPublicGoogleProviderInfo() {
  const { clientId, clientSecret } = getGoogleAuthConfig();
  return {
    enabled: Boolean(clientId),
    mode: clientId && clientSecret ? 'oauth_code' : clientId ? 'gis' : 'unconfigured',
    clientId: clientId || null,
    oauthRedirectEnabled: Boolean(clientId && clientSecret),
  };
}

export function parseCookies(cookieHeader = '') {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isAllowedOrigin(candidate, req) {
  if (!candidate) return false;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;

  if (['localhost', '127.0.0.1'].includes(parsed.hostname)) {
    return true;
  }

  const reqHost = String(req.get('host') || '').toLowerCase();
  if (reqHost && parsed.host.toLowerCase() === reqHost) {
    return true;
  }

  const allowedUrls = [config.publicAppUrl, ...(String(config.clientOrigin || '').split(','))]
    .map((u) => u.trim())
    .filter((u) => u && u !== '*');

  for (const entry of allowedUrls) {
    try {
      if (new URL(entry).origin === parsed.origin) {
        return true;
      }
    } catch {
      // ignorer entrée invalide
    }
  }
  return false;
}

export function resolveAppOrigin(req, requestedOrigin = '') {
  if (requestedOrigin && isAllowedOrigin(requestedOrigin, req)) {
    return new URL(requestedOrigin).origin;
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  if (forwardedHost) {
    const candidate = `${forwardedProto}://${forwardedHost}`;
    if (isAllowedOrigin(candidate, req)) {
      return new URL(candidate).origin;
    }
  }
  const reqHost = String(req.get('host') || '').trim();
  if (reqHost) {
    const candidate = `${forwardedProto}://${reqHost}`;
    if (isAllowedOrigin(candidate, req)) {
      return new URL(candidate).origin;
    }
  }
  if (config.publicAppUrl) {
    try {
      return new URL(config.publicAppUrl).origin;
    } catch {
      // fallback sur req
    }
  }
  return `${req.protocol || 'http'}://${reqHost}`;
}

async function fetchGoogleJwks(jwksUrl, { forceRefresh = false } = {}) {
  const now = Date.now();
  const cached = jwksCache.get(jwksUrl);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.keys;
  }

  const response = await fetch(jwksUrl, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw createAuthHttpError(502, 'Impossible de récupérer les clés publiques Google.');
  }
  const body = await response.json();
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlMs = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) * 1000 : 300_000;

  jwksCache.set(jwksUrl, {
    keys,
    expiresAt: now + ttlMs,
  });
  return keys;
}

/**
 * Vérifie cryptographiquement (RS256 via JWKS Google) un ID token Google Identity Services / OIDC.
 */
export async function verifyGoogleIdToken(idToken, { clientId, jwksUrl } = {}) {
  const cfg = getGoogleAuthConfig();
  const expectedClientId = String(clientId || cfg.clientId || '').trim();
  const resolvedJwksUrl = String(jwksUrl || cfg.jwksUrl || DEFAULT_GOOGLE_JWKS_URL).trim();

  if (!expectedClientId) {
    throw createAuthHttpError(503, 'Connexion Google non configurée sur le serveur (GOOGLE_CLIENT_ID manquant).');
  }
  if (!idToken || typeof idToken !== 'string') {
    throw createAuthHttpError(400, 'Jeton d’identification Google manquant.');
  }

  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    throw createAuthHttpError(401, 'Jeton Google mal formé.');
  }

  const [rawHeader, rawPayload, rawSignature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(rawHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(rawPayload, 'base64url').toString('utf8'));
  } catch {
    throw createAuthHttpError(401, 'Contenu du jeton Google illisible.');
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    throw createAuthHttpError(401, 'Algorithme ou identifiant de clé Google invalide.');
  }

  let keys = await fetchGoogleJwks(resolvedJwksUrl, { forceRefresh: false });
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(resolvedJwksUrl, { forceRefresh: true });
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw createAuthHttpError(401, 'Clé de signature Google introuvable ou expirée.');
  }

  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    signatureValid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${rawHeader}.${rawPayload}`),
      publicKey,
      Buffer.from(rawSignature, 'base64url')
    );
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw createAuthHttpError(401, 'Signature du jeton Google invalide.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(String(payload?.iss || ''))) {
    throw createAuthHttpError(401, 'Émetteur du jeton Google invalide.');
  }
  if (String(payload?.aud || '') !== expectedClientId) {
    throw createAuthHttpError(401, 'Audience du jeton Google invalide.');
  }
  if (!payload?.exp || Number(payload.exp) < nowSec - 30) {
    throw createAuthHttpError(401, 'Jeton Google expiré. Veuillez réessayer.');
  }

  const email = String(payload?.email || '').trim().toLowerCase();
  const sub = String(payload?.sub || '').trim();
  const emailVerified = payload?.email_verified === true || payload?.email_verified === 'true';

  if (!sub || !email || !email.includes('@')) {
    throw createAuthHttpError(400, 'Adresse e-mail ou identifiant Google manquant.');
  }
  if (!emailVerified) {
    throw createAuthHttpError(403, 'Votre adresse e-mail Google doit être vérifiée pour continuer.');
  }

  return {
    sub,
    email,
    name: String(payload?.name || '').trim() || email.split('@')[0],
    emailVerified: true,
  };
}

/**
 * Échange un code OAuth 2.0 Google contre l'identité vérifiée de l'utilisateur.
 */
export async function exchangeGoogleCodeForUser({ code, redirectUri }) {
  const cfg = getGoogleAuthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw createAuthHttpError(503, 'OAuth Google serveur non configuré (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');
  }

  const tokenParams = new URLSearchParams({
    code: String(code || ''),
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: tokenParams.toString(),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok) {
    throw createAuthHttpError(401, tokenData?.error_description || 'Échec de l’échange du code Google.');
  }

  if (tokenData?.id_token) {
    return verifyGoogleIdToken(tokenData.id_token, {
      clientId: cfg.clientId,
      jwksUrl: cfg.jwksUrl,
    });
  }

  if (!tokenData?.access_token) {
    throw createAuthHttpError(401, 'Réponse Google incomplète (jeton manquant).');
  }

  const infoRes = await fetch(cfg.userInfoUrl, {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/json',
    },
  });
  const info = await infoRes.json().catch(() => ({}));
  if (!infoRes.ok || !info?.sub || !info?.email) {
    throw createAuthHttpError(401, 'Impossible de lire le profil Google vérifié.');
  }
  if (!(info.email_verified === true || info.email_verified === 'true')) {
    throw createAuthHttpError(403, 'Votre adresse e-mail Google doit être vérifiée pour continuer.');
  }

  return {
    sub: String(info.sub).trim(),
    email: String(info.email).trim().toLowerCase(),
    name: String(info.name || '').trim() || String(info.email).split('@')[0],
    emailVerified: true,
  };
}

/**
 * Retrouve ou crée l'utilisateur Guinée-Event correspondant au profil Google vérifié,
 * puis rattache automatiquement ses billets en attente.
 */
export async function resolveOrProvisionGoogleUser(db, { sub, email, name, ipAddress }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const displayName = String(name || '').trim() || normalizedEmail.split('@')[0];

  return withTransaction(db, async (tx) => {
    let existing = await tx.queryOne('SELECT * FROM users WHERE google_sub = $1', [sub]);
    if (!existing) {
      existing = await tx.queryOne('SELECT * FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    }

    let userId;
    let created = false;

    if (existing) {
      if (existing.status !== 'active') {
        throw createAuthHttpError(403, 'Compte suspendu. Contactez un administrateur.');
      }
      if (existing.google_sub && existing.google_sub !== sub) {
        throw createAuthHttpError(403, 'Cet e-mail est déjà associé à un autre compte Google.');
      }
      userId = existing.id;
      await tx.execute(
        `
          UPDATE users
          SET google_sub = COALESCE(NULLIF(google_sub, ''), $1),
              email_verified = 1,
              name = CASE WHEN COALESCE(name, '') = '' THEN $2 ELSE name END
          WHERE id = $3
        `,
        [sub, displayName, userId]
      );
    } else {
      userId = generateId('usr');
      created = true;
      await tx.execute(
        `
          INSERT INTO users (
            id, name, email, phone, password_hash, auth_provider, google_sub,
            role, status, email_verified, consent_gdpr
          )
          VALUES ($1, $2, $3, NULL, NULL, 'google', $4, 'participant', 'active', 1, 1)
        `,
        [userId, displayName, normalizedEmail, sub]
      );

      await logAudit(tx, {
        actorId: userId,
        actorEmail: normalizedEmail,
        action: 'USER_REGISTERED',
        targetType: 'user',
        targetId: userId,
        details: { role: 'participant', provider: 'google' },
        ipAddress,
      });
    }

    await tx.execute(
      `
        UPDATE tickets
        SET attendee_user_id = $1,
            attributed_at = COALESCE(attributed_at, NOW())
        WHERE attendee_user_id IS NULL
          AND COALESCE(attendee_email, '') <> ''
          AND LOWER(attendee_email) = $2
      `,
      [userId, normalizedEmail]
    );

    const user = await tx.queryOne(
      'SELECT id, name, email, phone, role, status, email_verified FROM users WHERE id = $1',
      [userId]
    );

    await logAudit(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'USER_LOGIN',
      targetType: 'user',
      targetId: user.id,
      details: { provider: 'google' },
      ipAddress,
    });

    return { user, created };
  });
}
