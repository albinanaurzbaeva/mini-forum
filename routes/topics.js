const express = require('express');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/topics — список тем, отсортированный по последней активности
router.get('/topics', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        t.id,
        t.title,
        t.created_at,
        t.last_activity_at,
        u.username AS author_name,
        COUNT(p.id)::int AS posts_count
      FROM topics t
      JOIN users u ON u.id = t.author_id
      LEFT JOIN posts p ON p.topic_id = t.id
      GROUP BY t.id, u.username
      ORDER BY t.last_activity_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка загрузки тем' });
  }
});

// POST /api/topics — создание темы и первого сообщения
router.post('/topics', requireAuth, async (req, res) => {
  const { title, content } = req.body;

  if (!title || title.trim().length < 3) {
    return res.status(400).json({ error: 'Заголовок темы должен быть не короче 3 символов' });
  }
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'Текст первого сообщения не может быть пустым' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const topicRes = await client.query(
      'INSERT INTO topics (title, author_id) VALUES ($1, $2) RETURNING *',
      [title.trim(), req.user.id]
    );
    const topic = topicRes.rows[0];

    await client.query(
      'INSERT INTO posts (topic_id, author_id, content) VALUES ($1, $2, $3)',
      [topic.id, req.user.id, content.trim()]
    );

    await client.query('COMMIT');
    res.status(201).json(topic);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Ошибка создания темы' });
  } finally {
    client.release();
  }
});

// GET /api/topics/:id/posts?page=1&limit=5 — постраничный вывод сообщений темы
router.get('/topics/:id/posts', optionalAuth, async (req, res) => {
  const topicId = Number(req.params.id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID темы' });
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 5));
  const offset = (page - 1) * limit;
  const currentUserId = req.user ? req.user.id : 0;

  try {
    const topicRes = await pool.query(
      `SELECT t.id, t.title, t.created_at, t.last_activity_at, u.username AS author_name
       FROM topics t JOIN users u ON u.id = t.author_id WHERE t.id = $1`,
      [topicId]
    );
    if (topicRes.rows.length === 0) {
      return res.status(404).json({ error: 'Тема не найдена' });
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS total FROM posts WHERE topic_id = $1',
      [topicId]
    );
    const totalPosts = countRes.rows[0].total;
    const totalPages = Math.max(1, Math.ceil(totalPosts / limit));

    const postsRes = await pool.query(
      `SELECT
        p.id,
        p.topic_id,
        p.author_id,
        p.content,
        p.created_at,
        p.updated_at,
        u.username AS author_name,
        COUNT(pl.user_id)::int AS likes_count,
        BOOL_OR(pl.user_id = $4) AS liked_by_me
      FROM posts p
      JOIN users u ON u.id = p.author_id
      LEFT JOIN post_likes pl ON pl.post_id = p.id
      WHERE p.topic_id = $1
      GROUP BY p.id, u.username
      ORDER BY p.created_at ASC
      LIMIT $2 OFFSET $3`,
      [topicId, limit, offset, currentUserId]
    );

    res.json({
      topic: topicRes.rows[0],
      posts: postsRes.rows.map((row) => ({ ...row, liked_by_me: Boolean(row.liked_by_me) })),
      pagination: { page, limit, totalPosts, totalPages },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка загрузки сообщений' });
  }
});

// POST /api/topics/:id/posts — добавить ответ в тему
router.post('/topics/:id/posts', requireAuth, async (req, res) => {
  const topicId = Number(req.params.id);
  const { content } = req.body;

  if (!Number.isInteger(topicId) || topicId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID темы' });
  }
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'Текст сообщения не может быть пустым' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const topicCheck = await client.query('SELECT id FROM topics WHERE id = $1', [topicId]);
    if (topicCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Тема не найдена' });
    }

    const postRes = await client.query(
      'INSERT INTO posts (topic_id, author_id, content) VALUES ($1, $2, $3) RETURNING *',
      [topicId, req.user.id, content.trim()]
    );

    // Обновляем дату последней активности темы
    await client.query('UPDATE topics SET last_activity_at = NOW() WHERE id = $1', [topicId]);

    await client.query('COMMIT');
    res.status(201).json(postRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Ошибка отправки сообщения' });
  } finally {
    client.release();
  }
});

// PUT /api/posts/:id — редактирование ТОЛЬКО своего сообщения (проверка на сервере!)
router.put('/posts/:id', requireAuth, async (req, res) => {
  const postId = Number(req.params.id);
  const { content } = req.body;

  if (!Number.isInteger(postId) || postId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID сообщения' });
  }
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'Текст сообщения не может быть пустым' });
  }

  try {
    const postRes = await pool.query('SELECT author_id FROM posts WHERE id = $1', [postId]);
    if (postRes.rows.length === 0) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    if (postRes.rows[0].author_id !== req.user.id) {
      return res.status(403).json({ error: 'Запрещено редактировать чужие сообщения' });
    }

    const updated = await pool.query(
      'UPDATE posts SET content = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [content.trim(), postId]
    );
    res.json(updated.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка обновления сообщения' });
  }
});

// DELETE /api/posts/:id — удаление своего сообщения (или любого для модератора)
router.delete('/posts/:id', requireAuth, async (req, res) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID сообщения' });
  }

  try {
    const postRes = await pool.query('SELECT author_id FROM posts WHERE id = $1', [postId]);
    if (postRes.rows.length === 0) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    const isOwner = postRes.rows[0].author_id === req.user.id;
    if (!isOwner && !req.user.is_admin) {
      return res.status(403).json({ error: 'Запрещено удалять чужие сообщения' });
    }

    await pool.query('DELETE FROM posts WHERE id = $1', [postId]);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка удаления сообщения' });
  }
});

// POST /api/posts/:id/like — поставить или снять отметку «Нравится» (доп. задание)
router.post('/posts/:id/like', requireAuth, async (req, res) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return res.status(400).json({ error: 'Некорректный ID сообщения' });
  }

  try {
    const postRes = await pool.query('SELECT id FROM posts WHERE id = $1', [postId]);
    if (postRes.rows.length === 0) {
      return res.status(404).json({ error: 'Сообщение не найдено' });
    }

    const existing = await pool.query(
      'SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2',
      [postId, req.user.id]
    );

    if (existing.rows.length > 0) {
      await pool.query('DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2', [postId, req.user.id]);
    } else {
      await pool.query('INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2)', [postId, req.user.id]);
    }

    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS likes_count FROM post_likes WHERE post_id = $1',
      [postId]
    );

    res.json({
      likes_count: countRes.rows[0].likes_count,
      liked_by_me: existing.rows.length === 0,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка обработки лайка' });
  }
});

module.exports = router;