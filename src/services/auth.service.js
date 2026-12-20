const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const config = require('../config/env');
const AppError = require('../utils/AppError');

const SALT_ROUNDS = 10;

function signToken(userId) {
  return jwt.sign({ userId }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}

async function register({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [userResult] = await connection.execute(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [name, email, passwordHash]
    );
    const userId = userResult.insertId;

    const [walletResult] = await connection.execute(
      'INSERT INTO wallets (user_id) VALUES (?)',
      [userId]
    );

    await connection.commit();

    return {
      user: { id: userId, name, email },
      walletId: walletResult.insertId,
      token: signToken(userId),
    };
  } catch (err) {
    await connection.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError('Email already registered', 409, 'EMAIL_EXISTS');
    }
    throw err;
  } finally {
    connection.release();
  }
}

async function login({ email, password }) {
  const [rows] = await pool.execute(
    'SELECT id, name, email, password_hash FROM users WHERE email = ?',
    [email]
  );
  const user = rows[0];

  const passwordOk = user
    ? await bcrypt.compare(password, user.password_hash)
    : false;

  if (!passwordOk) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  return {
    user: { id: user.id, name: user.name, email: user.email },
    token: signToken(user.id),
  };
}

async function getProfile(userId) {
  const [rows] = await pool.execute(
    `SELECT u.id, u.name, u.email, w.id AS wallet_id, w.balance, w.currency
     FROM users u
     JOIN wallets w ON w.user_id = u.id
     WHERE u.id = ?`,
    [userId]
  );
  if (!rows[0]) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  return rows[0];
}

module.exports = { register, login, getProfile };