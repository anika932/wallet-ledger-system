const { randomUUID } = require('crypto');
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');

async function getWallet(userId) {
  const [rows] = await pool.execute(
    'SELECT id, balance, currency, updated_at FROM wallets WHERE user_id = ?',
    [userId]
  );
  if (!rows[0]) {
    throw new AppError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  return rows[0];
}

async function topup(userId, amount) {
  const amt = Number(amount).toFixed(2);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Lock both wallets (user's and system) in a fixed order (by id)
    const [wallets] = await connection.execute(
      `SELECT id, user_id, is_system FROM wallets
       WHERE user_id = ? OR is_system = TRUE
       ORDER BY id
       FOR UPDATE`,
      [userId]
    );

    const userWallet = wallets.find((w) => w.user_id === Number(userId));
    const systemWallet = wallets.find((w) => w.is_system === 1);

    if (!userWallet || !systemWallet) {
      throw new AppError('Wallet not found', 404, 'WALLET_NOT_FOUND');
    }

    const referenceId = randomUUID();
    const [txnResult] = await connection.execute(
      `INSERT INTO transactions (reference_id, type, amount, description)
       VALUES (?, 'TOPUP', ?, 'Wallet top-up')`,
      [referenceId, amt]
    );
    const transactionId = txnResult.insertId;

    // System wallet: DEBIT
    await connection.execute(
      'UPDATE wallets SET balance = balance - ?, version = version + 1 WHERE id = ?',
      [amt, systemWallet.id]
    );
    const [[sysAfter]] = await connection.execute(
      'SELECT balance FROM wallets WHERE id = ?',
      [systemWallet.id]
    );
    await connection.execute(
      `INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount, balance_after)
       VALUES (?, ?, 'DEBIT', ?, ?)`,
      [transactionId, systemWallet.id, amt, sysAfter.balance]
    );

    // User wallet: CREDIT
    await connection.execute(
      'UPDATE wallets SET balance = balance + ?, version = version + 1 WHERE id = ?',
      [amt, userWallet.id]
    );
    const [[userAfter]] = await connection.execute(
      'SELECT balance FROM wallets WHERE id = ?',
      [userWallet.id]
    );
    await connection.execute(
      `INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount, balance_after)
       VALUES (?, ?, 'CREDIT', ?, ?)`,
      [transactionId, userWallet.id, amt, userAfter.balance]
    );

    await connection.commit();

    return {
      referenceId,
      type: 'TOPUP',
      amount: amt,
      balance: userAfter.balance,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function getTransactions(userId, page, limit) {
  const wallet = await getWallet(userId);
  const offset = (page - 1) * limit;

  const [rows] = await pool.query(
    `SELECT t.reference_id, t.type, l.entry_type, l.amount, l.balance_after,
            t.description, l.created_at
     FROM ledger_entries l
     JOIN transactions t ON t.id = l.transaction_id
     WHERE l.wallet_id = ?
     ORDER BY l.id DESC
     LIMIT ? OFFSET ?`,
    [wallet.id, limit, offset]
  );

  return { page, limit, entries: rows };
}

module.exports = { getWallet, topup, getTransactions };