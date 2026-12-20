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

async function transfer(senderUserId, { toEmail, amount, description }, idempotencyKey) {
  const amt = Number(amount).toFixed(2);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // Idempotency: claim the key first. A duplicate key means this request was already handled.
    if (idempotencyKey) {
      try {
        await connection.execute(
          'INSERT INTO idempotency_keys (user_id, idempotency_key) VALUES (?, ?)',
          [senderUserId, idempotencyKey]
        );
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;

        const [[saved]] = await connection.execute(
          'SELECT response_body FROM idempotency_keys WHERE user_id = ? AND idempotency_key = ?',
          [senderUserId, idempotencyKey]
        );
        await connection.rollback();

        if (!saved || !saved.response_body) {
          throw new AppError(
            'Request with this key is still being processed',
            409,
            'REQUEST_IN_PROGRESS'
          );
        }
        const body =
          typeof saved.response_body === 'string'
            ? JSON.parse(saved.response_body)
            : saved.response_body;
        return { ...body, replayed: true };
      }
    }

    const [receivers] = await connection.execute(
      'SELECT id FROM users WHERE email = ?',
      [toEmail]
    );
    if (!receivers[0]) {
      throw new AppError('Receiver not found', 404, 'RECEIVER_NOT_FOUND');
    }
    const receiverUserId = receivers[0].id;

    if (receiverUserId === Number(senderUserId)) {
      throw new AppError('Cannot transfer to yourself', 400, 'SELF_TRANSFER');
    }

    // Lock both wallets, smaller id first (prevents deadlock)
    const [wallets] = await connection.execute(
      `SELECT id, user_id FROM wallets
       WHERE user_id IN (?, ?)
       ORDER BY id
       FOR UPDATE`,
      [senderUserId, receiverUserId]
    );

    const senderWallet = wallets.find((w) => w.user_id === Number(senderUserId));
    const receiverWallet = wallets.find((w) => w.user_id === receiverUserId);
    if (!senderWallet || !receiverWallet) {
      throw new AppError('Wallet not found', 404, 'WALLET_NOT_FOUND');
    }

    // Atomic check + debit in one statement
    const [debitResult] = await connection.execute(
      `UPDATE wallets
       SET balance = balance - ?, version = version + 1
       WHERE id = ? AND balance >= ?`,
      [amt, senderWallet.id, amt]
    );
    if (debitResult.affectedRows === 0) {
      throw new AppError('Insufficient balance', 422, 'INSUFFICIENT_FUNDS');
    }

    await connection.execute(
      'UPDATE wallets SET balance = balance + ?, version = version + 1 WHERE id = ?',
      [amt, receiverWallet.id]
    );

    const referenceId = randomUUID();
    const [txnResult] = await connection.execute(
      `INSERT INTO transactions (reference_id, type, amount, description)
       VALUES (?, 'TRANSFER', ?, ?)`,
      [referenceId, amt, description || 'Wallet transfer']
    );
    const transactionId = txnResult.insertId;

    const [[senderAfter]] = await connection.execute(
      'SELECT balance FROM wallets WHERE id = ?',
      [senderWallet.id]
    );
    const [[receiverAfter]] = await connection.execute(
      'SELECT balance FROM wallets WHERE id = ?',
      [receiverWallet.id]
    );

    await connection.execute(
      `INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount, balance_after)
       VALUES (?, ?, 'DEBIT', ?, ?)`,
      [transactionId, senderWallet.id, amt, senderAfter.balance]
    );
    await connection.execute(
      `INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount, balance_after)
       VALUES (?, ?, 'CREDIT', ?, ?)`,
      [transactionId, receiverWallet.id, amt, receiverAfter.balance]
    );

    const result = {
      referenceId,
      type: 'TRANSFER',
      amount: amt,
      to: toEmail,
      balance: senderAfter.balance,
    };

    // Save the response so a retry with the same key gets the same answer
    if (idempotencyKey) {
      await connection.execute(
        'UPDATE idempotency_keys SET response_body = ? WHERE user_id = ? AND idempotency_key = ?',
        [JSON.stringify(result), senderUserId, idempotencyKey]
      );
    }

    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = { getWallet, topup, getTransactions, transfer };