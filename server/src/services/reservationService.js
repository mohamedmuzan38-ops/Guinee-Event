import { getActiveSchema, withTransaction } from '../db/database.js';
import { config } from '../config.js';
import { releaseOrderInventory } from '../utils/orderLifecycle.js';
import { sendNotification } from './notificationService.js';
import { logAudit } from './auditService.js';

const lockTailBySchema = new Map();
const lastSweepAtBySchema = new Map();

/**
 * Calcule l'échéance d'une réservation en attente de paiement sur place,
 * bornée par la fin de l'événement afin qu'aucune réservation ne bloque des places après coup.
 */
export function computePendingPaymentExpiration(eventEndAt = null, nowMs = Date.now()) {
  const hours = Number(config.pendingPaymentExpirationHours) > 0
    ? Number(config.pendingPaymentExpirationHours)
    : 24;
  const naturalDeadlineMs = nowMs + hours * 3600_000;
  if (!eventEndAt) {
    return new Date(naturalDeadlineMs).toISOString();
  }
  const eventEndMs = new Date(eventEndAt).getTime();
  if (!Number.isFinite(eventEndMs)) {
    return new Date(naturalDeadlineMs).toISOString();
  }
  return new Date(Math.min(naturalDeadlineMs, eventEndMs)).toISOString();
}

async function runExpirationSweep(db, eventId = null) {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const pendingHours = Number(config.pendingPaymentExpirationHours) > 0
    ? Number(config.pendingPaymentExpirationHours)
    : 24;
  const pendingCutoffIso = new Date(nowMs - pendingHours * 3600_000).toISOString();

  // Pré-vérification rapide en lecture seule pour éviter BEGIN/COMMIT inutile si rien n'est expiré
  const checkParams = [nowIso, pendingCutoffIso];
  let checkEventClause = '';
  if (eventId) {
    checkParams.push(eventId);
    checkEventClause = ` AND o.event_id = $${checkParams.length}`;
  }
  const hasExpired = await db.queryOne(
    `
      SELECT 1 AS hit
      FROM orders o
      JOIN events e ON e.id = o.event_id
      WHERE (
        (
          o.status = 'reserved'
          AND (
            (o.reserved_until IS NOT NULL AND o.reserved_until < $1)
            OR (e.end_at IS NOT NULL AND e.end_at < $1)
          )
        )
        OR (
          o.status = 'pending_payment'
          AND (
            (o.reserved_until IS NOT NULL AND o.reserved_until < $1)
            OR COALESCE(o.updated_at, o.created_at) < $2
            OR (e.end_at IS NOT NULL AND e.end_at < $1)
          )
        )
      )
      ${checkEventClause}
      LIMIT 1
    `,
    checkParams
  );
  if (!hasExpired) return 0;

  return withTransaction(db, async (tx) => {
    const params = [nowIso, pendingCutoffIso];
    let eventClause = '';
    if (eventId) {
      params.push(eventId);
      eventClause = ` AND o.event_id = $${params.length}`;
    }

    const expiredOrders = await tx.queryAll(
      `
        SELECT o.*, e.title AS event_title, e.end_at AS event_end_at
        FROM orders o
        JOIN events e ON e.id = o.event_id
        WHERE (
          (
            o.status = 'reserved'
            AND (
              (o.reserved_until IS NOT NULL AND o.reserved_until < $1)
              OR (e.end_at IS NOT NULL AND e.end_at < $1)
            )
          )
          OR (
            o.status = 'pending_payment'
            AND (
              (o.reserved_until IS NOT NULL AND o.reserved_until < $1)
              OR COALESCE(o.updated_at, o.created_at) < $2
              OR (e.end_at IS NOT NULL AND e.end_at < $1)
            )
          )
        )
        ${eventClause}
        FOR UPDATE OF o SKIP LOCKED
      `,
      params
    );

    if (expiredOrders.length === 0) return 0;

    let processedCount = 0;

    for (const order of expiredOrders) {
      if (!['reserved', 'pending_payment'].includes(order.status)) {
        continue;
      }

      const previousStatus = order.status;
      await releaseOrderInventory(tx, order, {
        nextOrderStatus: 'expired',
        nextTicketStatus: 'cancelled',
      });

      await tx.execute('UPDATE tickets SET share_token = NULL WHERE order_id = $1', [order.id]);
      await tx.execute(
        "UPDATE payments SET status = 'expired', updated_at = NOW() WHERE order_id = $1 AND status IN ('pending', 'processing')",
        [order.id]
      );

      if (previousStatus === 'pending_payment') {
        await sendNotification(tx, {
          eventId: order.event_id,
          userId: order.user_id,
          recipientEmail: order.buyer_email,
          type: 'order_expired',
          subject: `Réservation expirée (${order.order_number}) - ${order.event_title}`,
          body: `Le délai de paiement sur place pour votre réservation ${order.order_number} a expiré. Les places ont été remises en vente.`,
        });
      }

      await logAudit(tx, {
        actorEmail: 'system:expiration',
        action: 'ORDER_EXPIRED',
        targetType: 'order',
        targetId: order.id,
        details: {
          orderNumber: order.order_number,
          previousStatus,
          expiredAt: nowIso,
        },
      });

      processedCount += 1;
    }

    return processedCount;
  });
}

/**
 * Libère les réservations temporaires et les commandes sur place expirées,
 * en empêchant les exécutions simultanées sur le même schéma.
 */
export async function releaseExpiredReservations(db, eventId = null, { minIntervalMs = 0 } = {}) {
  const schemaKey = getActiveSchema();
  if (minIntervalMs > 0 && !eventId) {
    const lastAt = lastSweepAtBySchema.get(schemaKey) || 0;
    if (Date.now() - lastAt < minIntervalMs) {
      return 0;
    }
  }
  const prev = lockTailBySchema.get(schemaKey) || Promise.resolve();
  let released = 0;

  const next = prev
    .catch(() => {})
    .then(async () => {
      released = await runExpirationSweep(db, eventId);
      if (!eventId) {
        lastSweepAtBySchema.set(schemaKey, Date.now());
      }
    });

  lockTailBySchema.set(schemaKey, next);
  try {
    await next;
    return released;
  } finally {
    if (lockTailBySchema.get(schemaKey) === next) {
      lockTailBySchema.delete(schemaKey);
    }
  }
}
