import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { closeDb, getDb, setTestSchema } from '../src/db/database.js';
import { createApp } from '../src/index.js';
import { config } from '../src/config.js';
import { releaseExpiredReservations } from '../src/services/reservationService.js';

let server;
let baseUrl;
let db;
let testSchema;

const SAVED_EXPIRATION_HOURS = config.pendingPaymentExpirationHours;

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
  return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()) };
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  testSchema = `festivax_fixtest_${Date.now()}`;
  await getDb().exec(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);
  setTestSchema(testSchema);
  db = getDb();

  const app = await createApp({ skipSeed: false });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  config.pendingPaymentExpirationHours = SAVED_EXPIRATION_HOURS;
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDb();
});

test('TEST 1 & 2 : Transfert régénère qr_token + share_token, révoque ancien lien et conserve historique', async () => {
  const orgaLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'orga@evt.local', password: 'Orga123!' },
  });
  const orgaToken = orgaLogin.data.token;

  const suffix = Date.now();
  const owner1Email = `ancien.${suffix}@test.gn`;
  const owner2Email = `nouveau.${suffix}@test.gn`;

  const owner1Reg = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Ancien Titulaire', email: owner1Email, phone: '+224 621 10 10 10', password: 'Password123!' },
  });
  const owner1Token = owner1Reg.data.token;

  const owner2Reg = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Nouveau Titulaire', email: owner2Email, phone: '+224 622 20 20 20', password: 'Password123!' },
  });
  const owner2Token = owner2Reg.data.token;
  const owner2Id = owner2Reg.data.user.id;

  const evRes = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Concert Transfert Sécurisé',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Conakry',
      status: 'published',
      ticket_types: [{ name: 'Standard', tier: 'standard', price_cents: 50000, quantity_total: 10 }],
    },
  });
  const ev = evRes.data.event;
  const tt = ev.ticket_types[0];

  const reserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: owner1Token,
    body: {
      eventId: ev.id,
      buyerName: 'Ancien Titulaire',
      buyerEmail: owner1Email,
      items: [{ ticketTypeId: tt.id, attendees: [{ isGift: false, name: 'Ancien Titulaire', email: owner1Email }] }],
    },
  });
  const orderId = reserve.data.order.id;

  await api('/api/payments/onsite/select', { method: 'POST', token: owner1Token, body: { orderId } });
  const confirm = await api(`/api/payments/onsite/${orderId}/confirm`, {
    method: 'POST',
    token: orgaToken,
    body: { onsiteMethod: 'Espèces' },
  });
  assert.equal(confirm.status, 200);

  const beforeMine = await api('/api/tickets/mine', { token: owner1Token });
  const initialTicket = beforeMine.data.tickets.find((t) => t.order_id === orderId);
  assert.ok(initialTicket);
  const oldShareToken = initialTicket.share_token;
  const oldQrToken = initialTicket.qr_token;
  assert.ok(oldShareToken);
  assert.ok(oldQrToken);

  // Vérifie que l'ancien lien fonctionne avant transfert
  const oldShareBefore = await api(`/api/tickets/share/${oldShareToken}`);
  assert.equal(oldShareBefore.status, 200);

  // Transfert vers le nouveau propriétaire
  const transferRes = await api(`/api/tickets/${initialTicket.id}/transfer`, {
    method: 'POST',
    token: owner1Token,
    body: {
      attendeeName: 'Nouveau Titulaire',
      attendeeEmail: owner2Email,
      attendeePhone: '+224 622 20 20 20',
    },
  });
  assert.equal(transferRes.status, 200);
  const newTicket = transferRes.data.ticket;
  assert.ok(newTicket.share_token);
  assert.notEqual(newTicket.share_token, oldShareToken);
  assert.notEqual(newTicket.qr_token, oldQrToken);
  assert.equal(newTicket.attendee_user_id, owner2Id);

  // TEST 1 : Ancien lien immédiatement invalidé + ancien propriétaire bloqué
  const oldShareAfter = await api(`/api/tickets/share/${oldShareToken}`);
  assert.equal(oldShareAfter.status, 404);
  const oldSharePdfAfter = await api(`/api/tickets/share/${oldShareToken}/pdf`);
  assert.equal(oldSharePdfAfter.status, 404);

  const owner1MineAfter = await api('/api/tickets/mine', { token: owner1Token });
  assert.equal(owner1MineAfter.data.tickets.some((t) => t.id === initialTicket.id), false);

  const owner1PdfAfter = await api(`/api/tickets/${initialTicket.id}/pdf`, { token: owner1Token });
  assert.equal(owner1PdfAfter.status, 403);

  // Ancien QR refusé au scan
  const scanOldQr = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId: ev.id, qrToken: oldQrToken },
  });
  assert.equal(scanOldQr.data.result, 'invalid');

  // TEST 2 : Nouveau propriétaire accède normalement et peut scanner son billet
  const newShareAfter = await api(`/api/tickets/share/${newTicket.share_token}`);
  assert.equal(newShareAfter.status, 200);
  assert.equal(newShareAfter.data.ticket.attendee_name, 'Nouveau Titulaire');

  const newSharePdf = await api(`/api/tickets/share/${newTicket.share_token}/pdf`);
  assert.equal(newSharePdf.status, 200);
  assert.equal(newSharePdf.buffer.slice(0, 5).toString(), '%PDF-');

  const owner2Mine = await api('/api/tickets/mine', { token: owner2Token });
  assert.equal(owner2Mine.data.tickets.length, 1);
  assert.equal(owner2Mine.data.tickets[0].id, initialTicket.id);

  const scanNewQr = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId: ev.id, qrToken: owner2Mine.data.tickets[0].qr_token },
  });
  assert.equal(scanNewQr.status, 200);
  assert.equal(scanNewQr.data.result, 'valid');

  // Historique des transferts conservé en audit
  const auditRow = await db.queryOne(
    "SELECT * FROM audit_logs WHERE action = 'TICKET_TRANSFERRED' AND target_id = $1",
    [initialTicket.id]
  );
  assert.ok(auditRow);
  const details = JSON.parse(auditRow.details_json);
  assert.equal(details.from, owner1Email);
  assert.equal(details.to, owner2Email);
  assert.equal(details.shareTokenRotated, true);
  assert.equal(details.qrTokenRotated, true);
});

test('TEST 3 & 4 : Remboursement admin libère le stock, notifie waitlist et bloque le double remboursement', async () => {
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@evt.local', password: 'Admin123!' },
  });
  const adminToken = adminLogin.data.token;

  const orgaLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'orga@evt.local', password: 'Orga123!' },
  });
  const orgaToken = orgaLogin.data.token;

  const partLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'participant@evt.local', password: 'Part123!' },
  });
  const partToken = partLogin.data.token;

  // Événement avec exactement 2 places
  const evRes = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Forum Remboursement Stock',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Kaloum',
      status: 'published',
      ticket_types: [{ name: 'Pass', tier: 'standard', price_cents: 40000, quantity_total: 2 }],
    },
  });
  const ev = evRes.data.event;
  const tt = ev.ticket_types[0];

  // Achat complet des 2 places + confirmation paiement
  const reserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: partToken,
    body: {
      eventId: ev.id,
      buyerName: 'Acheteur Litige',
      buyerEmail: 'participant@evt.local',
      items: [{ ticketTypeId: tt.id, quantity: 2 }],
    },
  });
  assert.equal(reserve.status, 201);
  const orderId = reserve.data.order.id;

  await api('/api/payments/onsite/select', { method: 'POST', token: partToken, body: { orderId } });
  const paid = await api(`/api/payments/onsite/${orderId}/confirm`, {
    method: 'POST',
    token: orgaToken,
    body: { onsiteMethod: 'Espèces' },
  });
  assert.equal(paid.status, 200);

  // Stock doit être sold=2, reserved=0
  let ttRow = await db.queryOne('SELECT quantity_sold, quantity_reserved FROM ticket_types WHERE id = $1', [tt.id]);
  assert.equal(ttRow.quantity_sold, 2);
  assert.equal(ttRow.quantity_reserved, 0);

  // Inscription liste d'attente pendant que c'est complet
  const wl = await api('/api/orders/waitlist', {
    method: 'POST',
    body: { eventId: ev.id, ticketTypeId: tt.id, name: 'Client Waitlist', email: 'wl.refund@test.gn', quantity: 1 },
  });
  assert.equal(wl.status, 201);

  // Ouverture de deux litiges sur la même commande (pour tester le blocage double remboursement)
  const d1 = await api('/api/admin/disputes', {
    method: 'POST',
    token: partToken,
    body: { orderId, reason: 'Demande remboursement 1' },
  });
  const d2 = await api('/api/admin/disputes', {
    method: 'POST',
    token: partToken,
    body: { orderId, reason: 'Demande remboursement 2' },
  });
  assert.equal(d1.status, 201);
  assert.equal(d2.status, 201);

  // TEST 3 : Approbation du 1er litige libère les 2 places + notifie waitlist
  const resolve1 = await api(`/api/admin/disputes/${d1.data.dispute.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'approved', resolutionNote: 'Remboursement accordé' },
  });
  assert.equal(resolve1.status, 200);
  assert.equal(resolve1.data.dispute.status, 'approved');

  ttRow = await db.queryOne('SELECT quantity_sold, quantity_reserved FROM ticket_types WHERE id = $1', [tt.id]);
  assert.equal(ttRow.quantity_sold, 0);
  assert.equal(ttRow.quantity_reserved, 0);

  const ordRow = await db.queryOne('SELECT status FROM orders WHERE id = $1', [orderId]);
  assert.equal(ordRow.status, 'refunded');
  const payRow = await db.queryOne('SELECT status FROM payments WHERE order_id = $1', [orderId]);
  assert.equal(payRow.status, 'refunded');
  const wlRow = await db.queryOne('SELECT status FROM waitlist WHERE id = $1', [wl.data.entry.id]);
  assert.equal(wlRow.status, 'notified');

  // TEST 4 : Double remboursement (sur le même litige ET sur le second litige de la même commande) bloqué sans toucher au stock
  const dupSameDispute = await api(`/api/admin/disputes/${d1.data.dispute.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'approved', resolutionNote: 'Double clic' },
  });
  assert.equal(dupSameDispute.status, 409);

  const dupSecondDispute = await api(`/api/admin/disputes/${d2.data.dispute.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'approved', resolutionNote: 'Deuxième litige sur même commande' },
  });
  assert.equal(dupSecondDispute.status, 409);

  ttRow = await db.queryOne('SELECT quantity_sold, quantity_reserved FROM ticket_types WHERE id = $1', [tt.id]);
  assert.equal(ttRow.quantity_sold, 0);
  assert.equal(ttRow.quantity_reserved, 0);
});

test('TEST 5 & 6 : Expiration auto pending_payment (durée, fin événement, concurrence) sans jamais expirer une commande payée', async () => {
  config.pendingPaymentExpirationHours = 24;

  const orgaLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'orga@evt.local', password: 'Orga123!' },
  });
  const orgaToken = orgaLogin.data.token;

  const partLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'participant@evt.local', password: 'Part123!' },
  });
  const partToken = partLogin.data.token;

  // Événement 1 : long terme (3 places)
  const evRes = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Salon Expiration Sur Place',
      start_at: new Date(Date.now() + 3 * 86400_000).toISOString(),
      end_at: new Date(Date.now() + 4 * 86400_000).toISOString(),
      location_name: 'Conakry',
      status: 'published',
      ticket_types: [{ name: 'Standard', tier: 'standard', price_cents: 30000, quantity_total: 3 }],
    },
  });
  const ev = evRes.data.event;
  const tt = ev.ticket_types[0];

  // 1) Commande payée (qui vieillit beaucoup et ne doit JAMAIS expirer — TEST 6)
  const paidReserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: partToken,
    body: {
      eventId: ev.id,
      buyerName: 'Client Payé',
      buyerEmail: 'participant@evt.local',
      items: [{ ticketTypeId: tt.id, quantity: 1 }],
    },
  });
  const paidOrderId = paidReserve.data.order.id;
  await api('/api/payments/onsite/select', { method: 'POST', token: partToken, body: { orderId: paidOrderId } });
  await api(`/api/payments/onsite/${paidOrderId}/confirm`, {
    method: 'POST',
    token: orgaToken,
    body: { onsiteMethod: 'Espèces' },
  });

  // 2) Commande pending_payment (2 places) qui dépasse la durée configurée
  const pendReserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: partToken,
    body: {
      eventId: ev.id,
      buyerName: 'Client Absent',
      buyerEmail: 'absent@test.gn',
      items: [{ ticketTypeId: tt.id, quantity: 2 }],
    },
  });
  const pendOrderId = pendReserve.data.order.id;
  const pendSelect = await api('/api/payments/onsite/select', {
    method: 'POST',
    token: partToken,
    body: { orderId: pendOrderId },
  });
  assert.equal(pendSelect.status, 200);
  assert.equal(pendSelect.data.order.status, 'pending_payment');
  assert.ok(pendSelect.data.order.reserved_until);

  // Inscription liste d'attente car toutes les 3 places sont prises (1 sold + 2 reserved)
  const wl = await api('/api/orders/waitlist', {
    method: 'POST',
    body: { eventId: ev.id, ticketTypeId: tt.id, name: 'Waitlist Sur Place', email: 'wl.exp@test.gn', quantity: 1 },
  });
  assert.equal(wl.status, 201);

  // Vieillir artificiellement la commande pending_payment (> 24h) ET aussi la commande payée (> 100h)
  await db.execute(
    "UPDATE orders SET reserved_until = NOW() - INTERVAL '1 hour', updated_at = NOW() - INTERVAL '25 hours' WHERE id = $1",
    [pendOrderId]
  );
  await db.execute(
    "UPDATE orders SET reserved_until = NOW() - INTERVAL '50 hours', updated_at = NOW() - INTERVAL '100 hours' WHERE id = $1",
    [paidOrderId]
  );

  // Exécution simultanée (concurrence) de releaseExpiredReservations
  const [relA, relB] = await Promise.all([
    releaseExpiredReservations(db, ev.id),
    releaseExpiredReservations(db, ev.id),
  ]);
  assert.equal(relA + relB, 1);

  // TEST 5 vérifié : pending_payment est passée à 'expired', ses billets à 'cancelled', stock libéré, waitlist notifiée
  const expiredOrd = await db.queryOne('SELECT status FROM orders WHERE id = $1', [pendOrderId]);
  assert.equal(expiredOrd.status, 'expired');
  const expiredTickets = await db.queryAll('SELECT id, status FROM tickets WHERE order_id = $1', [pendOrderId]);
  assert.equal(expiredTickets.every((t) => t.status === 'cancelled'), true);

  const ttAfter = await db.queryOne('SELECT quantity_sold, quantity_reserved FROM ticket_types WHERE id = $1', [tt.id]);
  assert.equal(ttAfter.quantity_sold, 1);
  assert.equal(ttAfter.quantity_reserved, 0);

  const wlAfter = await db.queryOne('SELECT status FROM waitlist WHERE id = $1', [wl.data.entry.id]);
  assert.equal(wlAfter.status, 'notified');

  // Impossible d'encaisser ou d'utiliser une commande expirée
  const confirmExpired = await api(`/api/payments/onsite/${pendOrderId}/confirm`, {
    method: 'POST',
    token: orgaToken,
    body: { onsiteMethod: 'Espèces' },
  });
  assert.equal(confirmExpired.status, 400);

  // TEST 6 vérifié : la commande payée n'a JAMAIS expiré
  const stillPaid = await db.queryOne('SELECT status FROM orders WHERE id = $1', [paidOrderId]);
  assert.equal(stillPaid.status, 'paid');

  // Vérification adaptation quand l'événement se termine avant les 24h
  const soonEvRes = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Événement Imminent',
      start_at: new Date(Date.now() + 1800_000).toISOString(),
      end_at: new Date(Date.now() + 3600_000).toISOString(), // Se termine dans 1h (< 24h)
      location_name: 'Kipé',
      status: 'published',
      ticket_types: [{ name: 'Place', tier: 'standard', price_cents: 10000, quantity_total: 2 }],
    },
  });
  const soonEv = soonEvRes.data.event;
  const soonReserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: partToken,
    body: {
      eventId: soonEv.id,
      buyerName: 'Client Dernière Minute',
      buyerEmail: 'participant@evt.local',
      items: [{ ticketTypeId: soonEv.ticket_types[0].id, quantity: 1 }],
    },
  });
  const soonOnsite = await api('/api/payments/onsite/select', {
    method: 'POST',
    token: partToken,
    body: { orderId: soonReserve.data.order.id },
  });
  assert.equal(soonOnsite.status, 200);
  assert.ok(new Date(soonOnsite.data.order.reserved_until).getTime() <= new Date(soonEv.end_at).getTime() + 1000);

  // Dès que end_at de l'événement est dépassé, la réservation expire
  await db.execute("UPDATE events SET end_at = NOW() - INTERVAL '5 minutes' WHERE id = $1", [soonEv.id]);
  const releasedEnded = await releaseExpiredReservations(db, soonEv.id);
  assert.equal(releasedEnded, 1);
});

test('TEST 7 & 8 : Invalidation de billet révoque QR + share_token, bloque scan/envoi et envoie uniquement notification annulation', async () => {
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@evt.local', password: 'Admin123!' },
  });
  const adminToken = adminLogin.data.token;

  const orgaLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'orga@evt.local', password: 'Orga123!' },
  });
  const orgaToken = orgaLogin.data.token;

  const partLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'participant@evt.local', password: 'Part123!' },
  });
  const partToken = partLogin.data.token;

  const evRes = await api('/api/events', {
    method: 'POST',
    token: orgaToken,
    body: {
      title: 'Concert Test Invalidation',
      start_at: new Date(Date.now() + 86400_000).toISOString(),
      end_at: new Date(Date.now() + 90000_000).toISOString(),
      location_name: 'Ratoma',
      status: 'published',
      ticket_types: [{ name: 'VIP', tier: 'vip', price_cents: 100000, quantity_total: 5 }],
    },
  });
  assert.equal(evRes.status, 201);
  const ev = evRes.data.event;
  const tt = ev.ticket_types[0];

  const reserve = await api('/api/orders/reserve', {
    method: 'POST',
    token: partToken,
    body: {
      eventId: ev.id,
      buyerName: 'Amira Test',
      buyerEmail: 'participant@evt.local',
      items: [{ ticketTypeId: tt.id, attendees: [{ name: 'Amira Test', email: 'participant@evt.local' }] }],
    },
  });
  assert.equal(reserve.status, 201);
  const orderId = reserve.data.order.id;

  await api('/api/payments/onsite/select', { method: 'POST', token: partToken, body: { orderId } });
  await api(`/api/payments/onsite/${orderId}/confirm`, {
    method: 'POST',
    token: orgaToken,
    body: { onsiteMethod: 'Espèces' },
  });

  const mineBefore = await api('/api/tickets/mine', { token: partToken });
  const targetTicket = mineBefore.data.tickets.find((t) => t.order_id === orderId);
  assert.ok(targetTicket);
  const oldQr = targetTicket.qr_token;
  const oldShare = targetTicket.share_token;
  assert.ok(oldQr);
  assert.ok(oldShare);

  const countNotifsBefore = await db.queryOne(
    "SELECT COUNT(*)::int AS c FROM notifications WHERE event_id = $1 AND type = 'ticket_resent'",
    [ev.id]
  );

  // Admin invalide le billet
  const invRes = await api(`/api/tickets/${targetTicket.id}/invalidate`, {
    method: 'POST',
    token: adminToken,
    body: { reason: 'Fraude détectée' },
  });
  assert.equal(invRes.status, 200);
  assert.equal(invRes.data.invalidated, true);
  assert.equal(invRes.data.ticket.status, 'invalidated');
  assert.equal(invRes.data.ticket.qr_token, null);
  assert.equal(invRes.data.ticket.share_token, null);

  // TEST 7 : Ancien QR et check-in manuel bloqués au scan ; ancien share_token et PDF bloqués
  const scanOld = await api('/api/scan', {
    method: 'POST',
    token: orgaToken,
    body: { eventId: ev.id, qrToken: oldQr },
  });
  assert.equal(scanOld.data.result, 'invalid');

  const scanManual = await api(`/api/scan/events/${ev.id}/manual-checkin`, {
    method: 'POST',
    token: orgaToken,
    body: { ticketId: targetTicket.id },
  });
  assert.equal(scanManual.data.result, 'invalid');

  const oldShareView = await api(`/api/tickets/share/${oldShare}`);
  assert.equal(oldShareView.status, 404);
  const pdfBlocked = await api(`/api/tickets/${targetTicket.id}/pdf`, { token: partToken });
  assert.equal(pdfBlocked.status, 403);

  // Historique audit conservé
  const invAudit = await db.queryOne(
    "SELECT * FROM audit_logs WHERE action = 'TICKET_INVALIDATED' AND target_id = $1",
    [targetTicket.id]
  );
  assert.ok(invAudit);

  // TEST 8 : Notification d'annulation uniquement, aucun renvoi de billet, et /resend bloqué (403)
  const cancelNotif = await db.queryOne(
    "SELECT * FROM notifications WHERE event_id = $1 AND type = 'ticket_invalidated'",
    [ev.id]
  );
  assert.ok(cancelNotif);
  assert.ok(cancelNotif.body.includes('invalidé'));

  const countNotifsAfter = await db.queryOne(
    "SELECT COUNT(*)::int AS c FROM notifications WHERE event_id = $1 AND type = 'ticket_resent'",
    [ev.id]
  );
  assert.equal(countNotifsAfter.c, countNotifsBefore.c);

  const resendBlocked = await api(`/api/tickets/${targetTicket.id}/resend`, {
    method: 'POST',
    token: partToken,
  });
  assert.equal(resendBlocked.status, 403);
});
