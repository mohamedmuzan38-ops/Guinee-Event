import express from 'express';
import { getDb, withTransaction } from '../db/database.js';
import { generateId, verifyQrToken } from '../utils/crypto.js';
import { getEventAccess, requireAuth } from '../middleware/auth.js';
import { sendNotification } from '../services/notificationService.js';
import { scheduleAfterResponse } from '../utils/serverless.js';

const router = express.Router();

const pendingScanNotifications = new Set();
let customScanNotifier = null;

export function setScanNotifierForTest(fn) {
  customScanNotifier = typeof fn === 'function' ? fn : null;
}

export async function waitForPendingScanNotifications() {
  while (pendingScanNotifications.size > 0) {
    await Promise.allSettled([...pendingScanNotifications]);
  }
}

export function formatScanHour(iso) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Conakry',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
}

function formatScanDateTime(iso) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Africa/Conakry',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString('fr-FR');
  }
}

export function buildBuyerScanNotificationMessage(eventTitle, scannedAtIso) {
  const hour = formatScanHour(scannedAtIso);
  return `Votre billet pour ${eventTitle} a été validé à ${hour}. Si ce n'est pas vous, contactez l'organisateur.`;
}

async function notifyBuyerOnFirstScan(db, ticket, scannedAtIso) {
  if (!ticket) return null;
  const targetUserId = ticket.buyer_user_id || ticket.attendee_user_id || null;
  const buyerEmail = String(ticket.buyer_email || '').trim();
  if (!targetUserId && !buyerEmail) {
    return null;
  }

  const body = buildBuyerScanNotificationMessage(ticket.event_title, scannedAtIso);
  const channel = buyerEmail.includes('@') ? 'email' : 'in_app';

  return sendNotification(db, {
    eventId: ticket.event_id,
    userId: targetUserId,
    ticketId: ticket.id,
    recipientEmail: buyerEmail || ticket.attendee_email || 'notification@guineevent.local',
    channel,
    type: 'ticket_scanned',
    subject: `Billet validé à l'entrée — ${ticket.event_title}`,
    body,
  });
}

function triggerBuyerScanNotification(db, ticket, scannedAtIso) {
  if (!ticket) return;
  const run = async () => {
    if (customScanNotifier) {
      await customScanNotifier(db, ticket, scannedAtIso);
      return;
    }
    await notifyBuyerOnFirstScan(db, ticket, scannedAtIso);
  };

  const task = Promise.resolve()
    .then(run)
    .catch((err) => {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('[Guinée-Event Scan Notification]', err?.message || err);
      }
    })
    .finally(() => {
      pendingScanNotifications.delete(task);
    });

  pendingScanNotifications.add(task);
  scheduleAfterResponse(task);
}

async function performAtomicScan(
  db,
  {
    eventId,
    qrToken,
    agentId,
    entryPoint = 'Entrée Principale',
    offlineSync = false,
    clientScanId = null,
    scannedAtOverride = null,
  }
) {
  const nowIso = scannedAtOverride || new Date().toISOString();
  const offlineFlag = offlineSync ? 1 : 0;

  return withTransaction(db, async (tx) => {
    const verified = verifyQrToken(qrToken);
    if (!verified.validSignature) {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, NULL, $2, $3, $4, 'invalid', $5, $6, $7)
        `,
        [generateId('scn'), eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      return { result: 'invalid', message: 'QR code invalide ou signature incorrecte.' };
    }

    const ticket = await tx.queryOne(
      `
        SELECT t.*, tt.name AS ticket_type_name, e.title AS event_title,
          o.user_id AS buyer_user_id, o.buyer_email, o.buyer_name, o.status AS order_status
        FROM tickets t
        JOIN ticket_types tt ON tt.id = t.ticket_type_id
        JOIN events e ON e.id = t.event_id
        JOIN orders o ON o.id = t.order_id
        WHERE t.id = $1 AND t.qr_token = $2
        FOR UPDATE OF t
      `,
      [verified.ticketId, qrToken.trim()]
    );

    if (!ticket) {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, NULL, $2, $3, $4, 'invalid', $5, $6, $7)
        `,
        [generateId('scn'), eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      return { result: 'invalid', message: 'Billet introuvable ou jeton révoqué (transféré).' };
    }

    if (ticket.event_id !== eventId) {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, $2, $3, $4, $5, 'wrong_event', $6, $7, $8)
        `,
        [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      return {
        result: 'wrong_event',
        message: `Autre événement : ce billet est valable pour "${ticket.event_title}".`,
        ticket,
      };
    }

    if (['cancelled', 'invalidated', 'refunded', 'expired'].includes(ticket.status)) {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, $2, $3, $4, $5, 'cancelled', $6, $7, $8)
        `,
        [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      const reason =
        ticket.status === 'refunded'
          ? 'Billet annulé (remboursé).'
          : ticket.status === 'expired'
            ? 'Billet annulé (réservation expirée).'
            : 'Billet annulé ou invalidé.';
      return {
        result: 'cancelled',
        message: reason,
        ticket,
      };
    }

    if (
      ticket.status === 'pending' ||
      ticket.status === 'reserved' ||
      ['pending_payment', 'reserved', 'payment_processing'].includes(ticket.order_status)
    ) {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, $2, $3, $4, $5, 'invalid', $6, $7, $8)
        `,
        [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      return {
        result: 'invalid',
        message: 'Billet non payé (paiement ou validation en attente).',
        ticket,
      };
    }

    if (ticket.status === 'used') {
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, $2, $3, $4, $5, 'already_used', $6, $7, $8)
        `,
        [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      const firstAt = ticket.scanned_at || nowIso;
      return {
        result: 'already_used',
        firstScannedAt: firstAt,
        message: `Premier scan effectué à ${formatScanHour(firstAt)} (${formatScanDateTime(firstAt)} · ${ticket.entry_point || 'Entrée'}).`,
        ticket,
      };
    }

    // Verrouillage atomique : un seul scan concurrent peut passer status='valid' -> 'used'
    const updateInfo = await tx.execute(
      `
        UPDATE tickets
        SET status = 'used', scanned_at = $1, scanned_by = $2, entry_point = $3
        WHERE id = $4 AND status = 'valid'
      `,
      [nowIso, agentId, entryPoint, ticket.id]
    );

    if (updateInfo.rowCount !== 1) {
      const latestTicket = await tx.queryOne(
        `
          SELECT t.*, tt.name AS ticket_type_name, e.title AS event_title
          FROM tickets t
          JOIN ticket_types tt ON tt.id = t.ticket_type_id
          JOIN events e ON e.id = t.event_id
          WHERE t.id = $1
        `,
        [ticket.id]
      );
      const firstAt = latestTicket?.scanned_at || ticket.scanned_at || nowIso;
      await tx.execute(
        `
          INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
          VALUES ($1, $2, $3, $4, $5, 'already_used', $6, $7, $8)
        `,
        [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
      );
      return {
        result: 'already_used',
        firstScannedAt: firstAt,
        message: `Premier scan effectué à ${formatScanHour(firstAt)} (${formatScanDateTime(firstAt)} · ${latestTicket?.entry_point || 'Entrée'}).`,
        ticket: latestTicket || ticket,
      };
    }

    await tx.execute(
      `
        INSERT INTO scans (id, ticket_id, event_id, agent_id, entry_point, result, offline_sync, client_scan_id, scanned_at)
        VALUES ($1, $2, $3, $4, $5, 'valid', $6, $7, $8)
      `,
      [generateId('scn'), ticket.id, eventId, agentId, entryPoint, offlineFlag, clientScanId, nowIso]
    );

    const updatedTicket = await tx.queryOne(
      `
        SELECT t.*, tt.name AS ticket_type_name, e.title AS event_title,
          o.user_id AS buyer_user_id, o.buyer_email, o.buyer_name
        FROM tickets t
        JOIN ticket_types tt ON tt.id = t.ticket_type_id
        JOIN events e ON e.id = t.event_id
        JOIN orders o ON o.id = t.order_id
        WHERE t.id = $1
      `,
      [ticket.id]
    );

    return {
      result: 'valid',
      scannedAt: updatedTicket?.scanned_at || nowIso,
      message: 'Billet valide ! Entrée autorisée.',
      ticket: updatedTicket,
    };
  });
}

router.post('/', requireAuth, async (req, res) => {
  const { eventId, qrToken, entryPoint = 'Entrée Principale' } = req.body || {};
  if (!eventId || !qrToken) {
    return res.status(400).json({ error: 'eventId et qrToken requis.' });
  }
  const db = getDb();
  const access = await getEventAccess(db, eventId, req.user);
  if (access.notFound) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!access.isScanner) return res.status(403).json({ error: 'Vous n’êtes pas habilité à scanner pour cet événement.' });

  const outcome = await performAtomicScan(db, {
    eventId,
    qrToken,
    agentId: req.user.id,
    entryPoint,
  });

  res.json(outcome);
  if (outcome.result === 'valid') {
    triggerBuyerScanNotification(db, outcome.ticket, outcome.scannedAt);
  }
});

router.get('/events/:eventId/search', requireAuth, async (req, res) => {
  const db = getDb();
  const access = await getEventAccess(db, req.params.eventId, req.user);
  if (access.notFound) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!access.isScanner) return res.status(403).json({ error: 'Accès refusé.' });

  const q = String(req.query.q || '').trim().toLowerCase();
  let sql = `
    SELECT t.id, t.ticket_number, t.attendee_name, t.attendee_email, t.attendee_phone,
      t.status, t.scanned_at, t.entry_point, t.qr_token, tt.name AS ticket_type_name
    FROM tickets t
    JOIN ticket_types tt ON tt.id = t.ticket_type_id
    WHERE t.event_id = $1
  `;
  const params = [req.params.eventId];
  if (q) {
    sql += ' AND (LOWER(t.attendee_name) LIKE $2 OR LOWER(t.attendee_email) LIKE $2 OR LOWER(t.ticket_number) LIKE $2)';
    params.push(`%${q}%`);
  }
  sql += ' ORDER BY t.attendee_name ASC LIMIT 50';

  const tickets = await db.queryAll(sql, params);
  res.json({ tickets });
});

router.post('/events/:eventId/manual-checkin', requireAuth, async (req, res) => {
  const { ticketId, entryPoint = 'Check-in Manuel' } = req.body || {};
  if (!ticketId) return res.status(400).json({ error: 'ticketId requis.' });

  const db = getDb();
  const access = await getEventAccess(db, req.params.eventId, req.user);
  if (access.notFound) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!access.isScanner) return res.status(403).json({ error: 'Accès refusé.' });

  const ticket = await db.queryOne(
    'SELECT qr_token FROM tickets WHERE id = $1 AND event_id = $2',
    [ticketId, req.params.eventId]
  );
  if (!ticket) return res.status(404).json({ error: 'Billet introuvable pour cet événement.' });

  const outcome = await performAtomicScan(db, {
    eventId: req.params.eventId,
    qrToken: ticket.qr_token,
    agentId: req.user.id,
    entryPoint,
  });

  res.json(outcome);
  if (outcome.result === 'valid') {
    triggerBuyerScanNotification(db, outcome.ticket, outcome.scannedAt);
  }
});

router.get('/events/:eventId/offline-bundle', requireAuth, async (req, res) => {
  const db = getDb();
  const access = await getEventAccess(db, req.params.eventId, req.user);
  if (access.notFound) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!access.isScanner) return res.status(403).json({ error: 'Accès refusé.' });

  const event = await db.queryOne(
    'SELECT id, title, start_at, location_name FROM events WHERE id = $1',
    [req.params.eventId]
  );
  const tickets = await db.queryAll(
    `
      SELECT t.id, t.ticket_number, t.qr_token, t.attendee_name, t.attendee_email,
        t.status, t.scanned_at, t.entry_point, tt.name AS ticket_type_name
      FROM tickets t
      JOIN ticket_types tt ON tt.id = t.ticket_type_id
      WHERE t.event_id = $1 AND t.status IN ('valid', 'used', 'cancelled', 'invalidated', 'refunded', 'expired')
    `,
    [req.params.eventId]
  );

  res.json({
    downloadedAt: new Date().toISOString(),
    event,
    tickets,
  });
});

router.post('/events/:eventId/offline-sync', requireAuth, async (req, res) => {
  const { scans = [] } = req.body || {};
  const db = getDb();
  const access = await getEventAccess(db, req.params.eventId, req.user);
  if (access.notFound) return res.status(404).json({ error: 'Événement introuvable.' });
  if (!access.isScanner) return res.status(403).json({ error: 'Accès refusé.' });

  const synced = [];
  const conflicts = [];

  for (const item of scans) {
    if (item.clientScanId) {
      const dup = await db.queryOne('SELECT id FROM scans WHERE client_scan_id = $1', [item.clientScanId]);
      if (dup) continue;
    }
    const outcome = await performAtomicScan(db, {
      eventId: req.params.eventId,
      qrToken: item.qrToken,
      agentId: req.user.id,
      entryPoint: item.entryPoint || 'Scanner Hors-Ligne',
      offlineSync: true,
      clientScanId: item.clientScanId || null,
      scannedAtOverride: item.scannedAt || new Date().toISOString(),
    });
    if (outcome.result === 'valid') {
      synced.push({ clientScanId: item.clientScanId, ticket: outcome.ticket });
      triggerBuyerScanNotification(db, outcome.ticket, outcome.scannedAt);
    } else {
      conflicts.push({
        clientScanId: item.clientScanId,
        result: outcome.result,
        firstScannedAt: outcome.firstScannedAt,
        message: outcome.message,
        ticket: outcome.ticket,
      });
    }
  }

  res.json({ syncedCount: synced.length, conflictCount: conflicts.length, synced, conflicts });
});

export default router;
