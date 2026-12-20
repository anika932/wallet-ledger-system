// Use a separate database so real data is never touched
const DEMO_DB = 'wallet_race_demo';
process.env.DB_NAME = DEMO_DB;

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../src/config/env');

const N = 10; // number of simultaneous transfers
const AMOUNT = 300; // each transfer
const START = 1000; // sender's starting balance

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function createDemoDatabase() {
  const schema = fs
    .readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8')
    .replace(/wallet_db/g, DEMO_DB);

  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });
  await conn.query(`DROP DATABASE IF EXISTS ${DEMO_DB}`);
  await conn.query(schema);
  await conn.end();
}

async function makeUser(pool, label) {
  const email = `${label}-${Date.now()}@demo.test`;
  const [u] = await pool.execute(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
    [label, email, 'not-a-real-hash']
  );
  const [w] = await pool.execute('INSERT INTO wallets (user_id) VALUES (?)', [u.insertId]);
  return { userId: u.insertId, walletId: w.insertId, email };
}

// DELIBERATELY WRONG: read balance, check in JavaScript, write later, no lock.
// Never write code like this in src/. It exists only to show the bug.
async function unsafeTransfer(pool, senderWalletId, receiverWalletId, amount) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[row]] = await conn.execute('SELECT balance FROM wallets WHERE id = ?', [senderWalletId]);
    const current = Number(row.balance);
    if (current < amount) throw new Error('Insufficient balance');

    await sleep(100); // widens the race window so the bug shows up reliably

    await conn.execute('UPDATE wallets SET balance = ? WHERE id = ?', [
      (current - amount).toFixed(2),
      senderWalletId,
    ]);
    await conn.execute('UPDATE wallets SET balance = balance + ? WHERE id = ?', [
      amount.toFixed(2),
      receiverWalletId,
    ]);

    await conn.commit();
    return 'ok';
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function report(pool, title, sender, receiver, results) {
  const succeeded = results.filter((r) => r.status === 'fulfilled').length;

  const [rows] = await pool.query(
    `SELECT w.id AS wallet_id, w.balance AS stored_balance,
            COALESCE(SUM(CASE WHEN l.entry_type = 'CREDIT' THEN l.amount ELSE -l.amount END), 0) AS ledger_balance
     FROM wallets w
     LEFT JOIN ledger_entries l ON l.wallet_id = w.id
     WHERE w.id IN (?, ?)
     GROUP BY w.id, w.balance`,
    [sender.walletId, receiver.walletId]
  );

  const senderRow = rows.find((r) => r.wallet_id === sender.walletId);
  const receiverRow = rows.find((r) => r.wallet_id === receiver.walletId);
  const total = Number(senderRow.stored_balance) + Number(receiverRow.stored_balance);

  console.log(`\n===== ${title} =====`);
  console.log(`Transfers succeeded : ${succeeded} of ${N} (correct answer: 3)`);
  console.log(`Sender balance      : ${senderRow.stored_balance} (correct answer: 100.00)`);
  console.log(`Receiver balance    : ${receiverRow.stored_balance} (correct answer: 900.00)`);
  console.log(`Total money         : ${total.toFixed(2)} (correct answer: ${START}.00)`);
  console.log(
    total === START ? 'RESULT: money is conserved' : `RESULT: BUG! ${(total - START).toFixed(2)} created from nothing`
  );
  console.log('\nAudit: stored balance vs ledger balance');
  console.table(
    rows.map((r) => ({
      wallet_id: r.wallet_id,
      stored_balance: r.stored_balance,
      ledger_balance: r.ledger_balance,
      match: Number(r.stored_balance) === Number(r.ledger_balance) ? 'yes' : 'NO',
    }))
  );
}

async function main() {
  await createDemoDatabase();

  // Require after the database exists
  const { pool } = require('../src/config/db');
  const walletService = require('../src/services/wallet.service');

  try {
    // Experiment A: unsafe
    const a1 = await makeUser(pool, 'unsafe-sender');
    const b1 = await makeUser(pool, 'unsafe-receiver');
    await walletService.topup(a1.userId, START);

    const unsafeResults = await Promise.allSettled(
      Array.from({ length: N }, () => unsafeTransfer(pool, a1.walletId, b1.walletId, AMOUNT))
    );
    await report(pool, 'EXPERIMENT A: UNSAFE (no lock)', a1, b1, unsafeResults);

    // Experiment B: safe (your real service)
    const a2 = await makeUser(pool, 'safe-sender');
    const b2 = await makeUser(pool, 'safe-receiver');
    await walletService.topup(a2.userId, START);

    const safeResults = await Promise.allSettled(
      Array.from({ length: N }, () =>
        walletService.transfer(a2.userId, { toEmail: b2.email, amount: AMOUNT })
      )
    );
    await report(pool, 'EXPERIMENT B: SAFE (row lock + atomic check)', a2, b2, safeResults);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Demo failed:', err);
  process.exit(1);
});