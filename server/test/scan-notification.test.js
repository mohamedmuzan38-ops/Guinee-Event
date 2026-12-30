import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { closeDb, getDb, setTestSchema } from '../src/db/database.js';
import { createApp } from '../src/index.js';
import {
  buildBuyerScanNotificationMessage,
  setScanNotifierForTest,
  waitForPendingScanNotifications,
} from '../src/routes/scan.js';

let server;
let baseUrl;
let db;
let testSchema;
let orgaToken;
let scannerToken;
let buyerToken;
let buyerId;

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return { status: res.status, data: await res.json() };
  }
  return { status: res.status, text: await res.text() };
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  testSchema = `festivax_test_scan_ntf_${Date.now()}`;
  await getDb().exec(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);
  setTestSchema(testSchema);
  db = getDb();
  const app = await createApp({ skipSeed: false });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const [orgaLogin, scannerLogin, partLogin] = await Promise.all([
    api('/api/auth/login', { method: 'POST', body: { email: 'orga@evt.local', password: 'Orga123!' } }),
    api('/api/auth/login', { method: 'POST', body: { email: 'scanner@evt.local', password: 'Scan123!' } }),
    api('/api/auth/login', { method: 'POST', body: { email: 'participant@evt.local', password: 'Part123!' } }),
  ]);
  orgaToken = orgaLogin.data.token;
  scannerToken = scannerLogin.data.token;
  buyerToken = partLogin.data.token;
  buyerId = partLogin.data.user.id;
});

test.after(async () => {
  setScanNotifierForTest(null);
  await waitForPendingScanNotifications();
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

test('Scan réussi notifie une seule fois l’acheteur dans l’app (sans SMS) et le double scan reste bloqué', async () => {

  // Création d'un événement dédié
  const createEv = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Concert Conakry Test Notif',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Palais du Peuple',
      max_capacity: 20,
      status: 'published',
      ticket_types: [{ name: 'Standard', category: 'free', price_cents: 0, quantity_total: 20 }],
    },
  });
  assert.equal(createEv.status, 201);
  const eventId = createEv.data.event.id;
  const ttId = createEv.data.event.ticket_types[0].id;

  // Achat connecté pour un ami (acheteur = participant@evt.local)
  const reserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: buyerToken,
    body: {
      eventId,
      buyerName: 'Amira Benali',
      buyerEmail: 'participant@evt.local',
      paymentMethod: 'free',
      items: [
        {
          ticketTypeId: ttId,
          attendees: [{ name: 'Ami Test', email: 'ami.scan.notif@test.local' }],
        },
      ],
    },
  });
  assert.equal(reserve.status, 201);
  const orderId = reserve.data.order.id;

  const ordersRes = await api('/api/orders/mine', { token: buyerToken });
  const order = ordersRes.data.orders.find((o) => o.id === orderId);
  assert.ok(order);
  const ticketId = order.items[0].id;

  const tRow = await db.queryOne('SELECT qr_token FROM tickets WHERE id = $1', [ticketId]);
  assert.ok(tRow?.qr_token);

  // Premier scan valide par l'agent autorisé
  const scan1 = await api('/api/scan', {
    method: 'POST',
    token: scannerToken,
    body: { eventId, qrToken: tRow.qr_token, entryPoint: 'Porte Principale' },
  });
  assert.equal(scan1.status, 200);
  assert.equal(scan1.data.result, 'valid');
  assert.ok(scan1.data.scannedAt);

  await waitForPendingScanNotifications();

  const expectedBody = buildBuyerScanNotificationMessage('Concert Conakry Test Notif', scan1.data.scannedAt);
  const notifRows = await db.queryAll(
    "SELECT * FROM notifications WHERE ticket_id = $1 AND type = 'ticket_scanned'",
    [ticketId]
  );
  assert.equal(notifRows.length, 1);
  assert.equal(notifRows[0].user_id, buyerId);
  assert.equal(notifRows[0].body, expectedBody);
  assert.notEqual(notifRows[0].channel, 'sms');

  // Vérification via l'API notifications de l'application
  const myNotifs = await api('/api/notifications/mine', { token: buyerToken });
  assert.equal(myNotifs.status, 200);
  const scanNotif = myNotifs.data.notifications.find((n) => n.ticket_id === ticketId && n.type === 'ticket_scanned');
  assert.ok(scanNotif);
  assert.equal(scanNotif.body, expectedBody);
  assert.ok(myNotifs.data.unreadCount >= 1);

  const markRead = await api(`/api/notifications/${scanNotif.id}/read`, {
    method: 'POST',
    token: buyerToken,
  });
  assert.equal(markRead.status, 200);

  // Deuxième scan : refusé (already_used) + heure du 1er scan + aucune 2e notification
  const scan2 = await api('/api/scan', {
    method: 'POST',
    token: scannerToken,
    body: { eventId, qrToken: tRow.qr_token, entryPoint: 'Porte B' },
  });
  assert.equal(scan2.status, 200);
  assert.equal(scan2.data.result, 'already_used');
  assert.ok(scan2.data.firstScannedAt);
  assert.match(scan2.data.message, /\d{2}:\d{2}/);

  await waitForPendingScanNotifications();
  const notifAfterDouble = await db.queryAll(
    "SELECT * FROM notifications WHERE ticket_id = $1 AND type = 'ticket_scanned'",
    [ticketId]
  );
  assert.equal(notifAfterDouble.length, 1);
});

test('Scans simultanés : atomicité (1 seul valid, 1 already_used avec heure, 1 seule notification)', async () => {

  const createEv = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Gala Concurrent Test',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Kaloum',
      max_capacity: 10,
      status: 'published',
      ticket_types: [{ name: 'VIP', category: 'free', price_cents: 0, quantity_total: 10 }],
    },
  });
  const eventId = createEv.data.event.id;
  const ttId = createEv.data.event.ticket_types[0].id;

  const reserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: buyerToken,
    body: {
      eventId,
      buyerName: 'Amira Benali',
      buyerEmail: 'participant@evt.local',
      paymentMethod: 'free',
      items: [{ ticketTypeId: ttId, attendees: [{ name: 'Amira Benali', email: 'participant@evt.local' }] }],
    },
  });
  const orderId = reserve.data.order.id;
  const tRow = await db.queryOne('SELECT id, qr_token FROM tickets WHERE order_id = $1', [orderId]);

  const [r1, r2] = await Promise.all([
    api('/api/scan', {
      method: 'POST',
      token: orgaToken,
      body: { eventId, qrToken: tRow.qr_token, entryPoint: 'Porte 1' },
    }),
    api('/api/scan', {
      method: 'POST',
      token: orgaToken,
      body: { eventId, qrToken: tRow.qr_token, entryPoint: 'Porte 2' },
    }),
  ]);

  const results = [r1.data.result, r2.data.result].sort();
  assert.deepEqual(results, ['already_used', 'valid']);

  const rejected = r1.data.result === 'already_used' ? r1.data : r2.data;
  assert.ok(rejected.firstScannedAt);
  assert.match(rejected.message, /\d{2}:\d{2}/);

  await waitForPendingScanNotifications();

  const notifCount = await db.queryAll(
    "SELECT id FROM notifications WHERE ticket_id = $1 AND type = 'ticket_scanned'",
    [tRow.id]
  );
  assert.equal(notifCount.length, 1);

  const scanLogs = await db.queryAll('SELECT result FROM scans WHERE ticket_id = $1', [tRow.id]);
  assert.deepEqual(scanLogs.map((s) => s.result).sort(), ['already_used', 'valid']);
});

test('Accès non autorisé refusé (403) et billet non payé / annulé / mauvais événement refusés sans notification', async () => {

  // Créer un autre organisateur non membre de l'organisation de orga@evt.local
  const rogueEmail = `rogue_${Date.now()}@test.local`;
  const rogueReg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Autre Orga',
      email: rogueEmail,
      phone: '620998877',
      password: 'Password123!',
      role: 'organizer',
    },
  });
  assert.equal(rogueReg.status, 201);
  const rogueToken = rogueReg.data.token;

  const createEv = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Événement Sécurité Scan',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Dixinn',
      max_capacity: 10,
      status: 'published',
      ticket_types: [{ name: 'Payant', category: 'paid', price_cents: 50000, quantity_total: 10 }],
    },
  });
  const eventId = createEv.data.event.id;
  const ttId = createEv.data.event.ticket_types[0].id;

  // Réservation paiement sur place non payée -> statut pending
  const unpaidRes = await api('/api/orders/reserve', {
    method: 'POST',
    token: buyerToken,
    body: {
      eventId,
      buyerName: 'Amira Benali',
      buyerEmail: 'participant@evt.local',
      paymentMethod: 'onsite',
      items: [{ ticketTypeId: ttId, attendees: [{ name: 'Amira Benali', email: 'participant@evt.local' }] }],
    },
  });
  assert.equal(unpaidRes.status, 201);
  const unpaidOrderId = unpaidRes.data.order.id;
  await api('/api/payments/onsite-select', {
    method: 'POST',
    token: buyerToken,
    body: { orderId: unpaidOrderId },
  });
  const unpaidTicket = await db.queryOne('SELECT id, qr_token FROM tickets WHERE order_id = $1', [unpaidOrderId]);

  // 1. Participant ne peut pas scanner -> 403
  const forbiddenPart = await api('/api/scan', {
    method: 'POST',
    token: buyerToken,
    body: { eventId, qrToken: unpaidTicket.qr_token },
  });
  assert.equal(forbiddenPart.status, 403);

  // 2. Autre organisateur non habilité -> 403
  const forbiddenRogue = await api('/api/scan', {
    method: 'POST',
    token: rogueToken,
    body: { eventId, qrToken: unpaidTicket.qr_token },
  });
  assert.equal(forbiddenRogue.status, 403);

  // 3. Billet non payé -> invalid (non payé), aucune notification
  const scanUnpaid = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId, qrToken: unpaidTicket.qr_token },
  });
  assert.equal(scanUnpaid.status, 200);
  assert.equal(scanUnpaid.data.result, 'invalid');
  assert.match(scanUnpaid.data.message, /non payé/i);

  // 4. Autre événement -> wrong_event, aucune notification
  const otherEvTicket = await db.queryOne(
    "SELECT id, qr_token FROM tickets WHERE event_id = 'evt_tech_summit' AND status = 'valid' LIMIT 1"
  );
  if (otherEvTicket) {
    const scanWrongEv = await api('/api/scan', {
      method: 'POST',
      token: orgaToken,
      body: { eventId, qrToken: otherEvTicket.qr_token },
    });
    assert.equal(scanWrongEv.data.result, 'wrong_event');
    assert.match(scanWrongEv.data.message, /autre événement/i);
  }

  // 5. Annulation commande -> billet annulé refusé, aucune notification
  await api(`/api/orders/${unpaidOrderId}/cancel`, { method: 'POST', token: buyerToken });
  const scanCancelled = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId, qrToken: unpaidTicket.qr_token },
  });
  assert.equal(scanCancelled.status, 200);
  assert.equal(scanCancelled.data.result, 'cancelled');
  assert.match(scanCancelled.data.message, /annulé/i);

  await waitForPendingScanNotifications();
  const notifRows = await db.queryAll(
    "SELECT id FROM notifications WHERE ticket_id = $1 AND type = 'ticket_scanned'",
    [unpaidTicket.id]
  );
  assert.equal(notifRows.length, 0);
});

test('Échec/lenteur de notification ne bloque pas le scan et billet invité sans compte fonctionne sans erreur', async () => {

  const createEv = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Forum Sans Compte & Résilience',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Kipé',
      max_capacity: 10,
      status: 'published',
      ticket_types: [{ name: 'Gratuit', category: 'free', price_cents: 0, quantity_total: 10 }],
    },
  });
  const eventId = createEv.data.event.id;
  const ttId = createEv.data.event.ticket_types[0].id;

  // Billet 1 : lié à un invité sans compte utilisateur (ni buyer user_id ni attendee_user_id)
  const guestOrder = await api('/api/orders/reserve', {
    method: 'POST',
    body: {
      eventId,
      buyerName: 'Invité Sans Compte',
      buyerEmail: 'invite.noaccount@test.local',
      paymentMethod: 'free',
      items: [{ ticketTypeId: ttId, attendees: [{ name: 'Invité Un', email: 'invite.noaccount@test.local' }] }],
    },
  });
  assert.equal(guestOrder.status, 201);
  const guestTicket = await db.queryOne('SELECT id, qr_token, attendee_user_id FROM tickets WHERE order_id = $1', [
    guestOrder.data.order.id,
  ]);
  assert.equal(guestTicket.attendee_user_id, null);

  const guestScan = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId, qrToken: guestTicket.qr_token },
  });
  assert.equal(guestScan.status, 200);
  assert.equal(guestScan.data.result, 'valid');
  await waitForPendingScanNotifications();

  const guestAfter = await db.queryOne('SELECT status FROM tickets WHERE id = $1', [guestTicket.id]);
  assert.equal(guestAfter.status, 'used');

  // Billet 2 : la notification échoue après un délai simulé de 450 ms -> le scan répond vite et valide bien l'entrée
  const guestOrder2 = await api('/api/orders/reserve', {
    method: 'POST',
    body: {
      eventId,
      buyerName: 'Invité Deux',
      buyerEmail: 'invite2@test.local',
      paymentMethod: 'free',
      items: [{ ticketTypeId: ttId, attendees: [{ name: 'Invité Deux', email: 'invite2@test.local' }] }],
    },
  });
  const ticket2 = await db.queryOne('SELECT id, qr_token FROM tickets WHERE order_id = $1', [
    guestOrder2.data.order.id,
  ]);

  let notifierCalled = false;
  let notifierFinishedAt = 0;
  setScanNotifierForTest(async () => {
    notifierCalled = true;
    await new Promise((resolve) => setTimeout(resolve, 450));
    notifierFinishedAt = Date.now();
    throw new Error('Panne simulée du service de notification');
  });

  try {
    const res = await api('/api/scan', {
      method: 'POST',
      token: orgaToken,
      body: { eventId, qrToken: ticket2.qr_token },
    });
    const responseReceivedAt = Date.now();

    assert.equal(res.status, 200);
    assert.equal(res.data.result, 'valid');
    assert.ok(
      notifierFinishedAt === 0 || notifierFinishedAt >= responseReceivedAt - 10,
      'La réponse HTTP du scan doit partir sans attendre la fin/l’échec de la notification'
    );

    await waitForPendingScanNotifications();
    assert.equal(notifierCalled, true);
    assert.ok(notifierFinishedAt >= responseReceivedAt);

    const t2After = await db.queryOne('SELECT status FROM tickets WHERE id = $1', [ticket2.id]);
    assert.equal(t2After.status, 'used');
  } finally {
    setScanNotifierForTest(null);
  }
});
