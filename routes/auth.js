const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const pool = require('../db');

const router = express.Router();

const secretDir = path.join(__dirname, '..', 'secret');
const secretFile = path.join(secretDir, 'user_passwords.json');

function readSecrets() {
  if (!fs.existsSync(secretFile)) return [];
  return JSON.parse(fs.readFileSync(secretFile, 'utf-8'));
}

function writeSecrets(data) {
  if (!fs.existsSync(secretDir)) {
    fs.mkdirSync(secretDir, { recursive: true });
  }
  fs.writeFileSync(secretFile, JSON.stringify(data, null, 2), 'utf-8');
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { username, password } = req.body;

  if (!username || typeof username !== 'string' || username.trim().length < 3) {
    return res.status(400).json({ error: 'Логин должен содержать минимум 3 символа' });
  }
  if (!password || typeof password !== 'string' || password.length < 4) {
    return res.status(400).json({ error: 'Пароль должен содержать минимум 4 символа' });
  }

  const cleanUsername = username.trim();

  try {
    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [cleanUsername]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Пользователь с таким логином уже существует' });
    }

    const countRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
    const isAdmin = countRes.rows[0].cnt === 0;

    // 1. Сохраняем профиль пользователя в PostgreSQL (таблица users)
    const userRes = await pool.query(
      'INSERT INTO users (username, is_admin) VALUES ($1, $2) RETURNING id, username, is_admin, created_at',
      [cleanUsername, isAdmin]
    );
    const user = userRes.rows[0];

    // 2. Сохраняем хеш пароля только в локальный файл secret/user_passwords.json
    const passwordHash = await bcrypt.hash(password, 10);
    const secrets = readSecrets();
    secrets.push({
      user_id: user.id,
      username: user.username,
      password_hash: passwordHash,
      created_at: user.created_at,
    });
    writeSecrets(secrets);

    const token = jwt.sign(
      { id: user.id, username: user.username, is_admin: user.is_admin },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      token,
      user: { id: user.id, username: user.username, is_admin: user.is_admin },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера при регистрации' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Введите логин и пароль' });
  }

  try {
    const result = await pool.query(
      'SELECT id, username, is_admin FROM users WHERE username = $1',
      [username.trim()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    const user = result.rows[0];
    const secrets = readSecrets();
    const userSecret = secrets.find((item) => item.user_id === user.id);

    if (!userSecret) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    const isMatch = await bcrypt.compare(password, userSecret.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, is_admin: user.is_admin },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: { id: user.id, username: user.username, is_admin: user.is_admin },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка сервера при входе' });
  }
});

module.exports = router;