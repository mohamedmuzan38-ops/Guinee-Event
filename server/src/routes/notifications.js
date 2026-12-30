import express from 'express';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/mine', requireAuth, async (req, res) => {
  const db = getDb();
  const notifications = await db.queryAll(
    `
      SELECT n.id, n.event_id, n.ticket_id, n.type, n.subject, n.body, n.channel,
        n.status, n.read_at, n.created_at, e.title AS event_title
      FROM notifications n
      LEFT JOIN events e ON e.id = n.event_id
      WHERE n.user_id = $1
      ORDER BY n.created_at DESC
      LIMIT 30
    `,
    [req.user.id]
  );

  const unreadRow = await db.queryOne(
    'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [req.user.id]
  );

  res.json({
    notifications,
    unreadCount: unreadRow?.count || 0,
  });
});

router.post('/read-all', requireAuth, async (req, res) => {
  const db = getDb();
  await db.execute(
    'UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE user_id = $1 AND read_at IS NULL',
    [req.user.id]
  );
  res.json({ updated: true });
});

router.post('/:id/read', requireAuth, async (req, res) => {
  const db = getDb();
  const row = await db.queryOne(
    `
      UPDATE notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE id = $1 AND user_id = $2
      RETURNING id, read_at
    `,
    [req.params.id, req.user.id]
  );
  if (!row) {
    return res.status(404).json({ error: 'Notification introuvable.' });
  }
  res.json({ notification: row });
});

export default router;
