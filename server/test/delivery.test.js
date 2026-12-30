import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSmtpConfigured,
  normalizeE164Phone,
  resolvePublicOrigin,
  dispatchTicketDelivery,
  sendRealEmail,
  sendRealSms,
  sendRealWhatsapp,
} from '../src/services/deliveryService.js';
import { getGoogleAuthConfig } from '../src/services/googleAuthService.js';
import { scheduleAfterResponse } from '../src/utils/serverless.js';
import { config } from '../src/config.js';

test('isSmtpConfigured ignore une config SMTP incomplète (sans identifiants)', () => {
  const prevHost = config.smtpHost;
  const prevUser = config.smtpUser;
  const prevPass = config.smtpPass;
  try {
    config.smtpHost = 'smtp.gmail.com';
    config.smtpUser = '';
    config.smtpPass = '';
    assert.equal(isSmtpConfigured(), false);

    config.smtpUser = 'test@gmail.com';
    config.smtpPass = 'app-pass';
    assert.equal(isSmtpConfigured(), true);
  } finally {
    config.smtpHost = prevHost;
    config.smtpUser = prevUser;
    config.smtpPass = prevPass;
  }
});

test('normalizeE164Phone formate correctement les numéros guinéens et internationaux', () => {
  assert.equal(normalizeE164Phone('+224 620 12 34 56'), '+224620123456');
  assert.equal(normalizeE164Phone('620123456'), '+224620123456');
  assert.equal(normalizeE164Phone('00224 620 12 34 56'), '+224620123456');
  assert.equal(normalizeE164Phone(''), '');
});

test('resolvePublicOrigin résout proprement l’URL publique', () => {
  const prev = process.env.PUBLIC_APP_URL;
  try {
    process.env.PUBLIC_APP_URL = 'http://localhost:5173';
    const originFromReq = resolvePublicOrigin({
      get: (h) => (h === 'origin' ? 'https://guinevent.vercel.app/' : null),
    });
    assert.equal(originFromReq, 'https://guinevent.vercel.app');

    process.env.PUBLIC_APP_URL = 'https://prod.guinevent.gn/';
    const originProd = resolvePublicOrigin({
      get: (h) => (h === 'origin' ? 'http://localhost:5173' : null),
    });
    assert.equal(originProd, 'https://prod.guinevent.gn');

    process.env.PUBLIC_APP_URL = 'http://localhost:5173';
    const originVercelHost = resolvePublicOrigin({
      get: (h) => (h === 'x-forwarded-host' ? 'festiva-x.vercel.app' : h === 'x-forwarded-proto' ? 'https' : null),
    });
    assert.equal(originVercelHost, 'https://festiva-x.vercel.app');
  } finally {
    if (prev === undefined) delete process.env.PUBLIC_APP_URL;
    else process.env.PUBLIC_APP_URL = prev;
  }
});

test('scheduleAfterResponse utilise waitUntil sur Vercel et getGoogleAuthConfig ignore localhost sur Vercel', async () => {
  const sym = Symbol.for('@vercel/request-context');
  const prevCtx = globalThis[sym];
  const prevVercel = process.env.VERCEL;
  const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
  const waited = [];

  try {
    globalThis[sym] = {
      get: () => ({
        waitUntil: (p) => waited.push(p),
      }),
    };

    const done = scheduleAfterResponse(async () => {
      throw new Error('Erreur simulée capturée sans rejet');
    });
    assert.equal(waited.length, 1);
    await assert.doesNotReject(() => done);

    process.env.VERCEL = '1';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5173/api/auth/google/callback';
    const cfgOnVercel = getGoogleAuthConfig();
    assert.equal(cfgOnVercel.redirectUri, '');
  } finally {
    if (prevCtx === undefined) delete globalThis[sym];
    else globalThis[sym] = prevCtx;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevRedirect === undefined) delete process.env.GOOGLE_REDIRECT_URI;
    else process.env.GOOGLE_REDIRECT_URI = prevRedirect;
  }
});

test('dispatchTicketDelivery et envois externes restent sûrs en mode test', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const emailRes = await sendRealEmail({ to: 'client@example.com', subject: 'Test', text: 'Billet' });
    assert.equal(emailRes.simulated, true);

    const smsRes = await sendRealSms({ to: '+224 620 12 34 56', message: 'Billet QR' });
    assert.equal(smsRes.simulated, true);

    const waRes = await sendRealWhatsapp({ to: '+224 620 12 34 56', message: 'Billet QR' });
    assert.equal(waRes.simulated, true);

    const delivery = await dispatchTicketDelivery({
      ticket: {
        id: 'tkt-demo',
        ticket_number: 'TKT-123456',
        attendee_name: 'Mamadou Bah',
        attendee_email: 'mamadou@example.com',
        attendee_phone: '+224 620 12 34 56',
        qr_token: 'qr-demo-token',
        share_token: 'share-demo-token',
        delivery_channel: 'whatsapp',
        status: 'valid',
        ticket_type_name: 'VIP',
      },
      event: {
        title: 'Concert Conakry',
        start_at: '2026-12-20T20:00:00.000Z',
        location_name: 'Palais du Peuple',
      },
      publicOrigin: 'https://guinevent.app',
    });

    assert.equal(delivery.ticketId, 'tkt-demo');
    assert.equal(delivery.ticketLink, 'https://guinevent.app/ticket/share-demo-token');
    assert.equal(delivery.email.simulated, true);
    assert.equal(delivery.phone.simulated, true);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
