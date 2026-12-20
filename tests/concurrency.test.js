const { request, app, registerUser, auth } = require('./helpers');
const { pool } = require('../src/config/db');

describe('Concurrency', () => {
  afterAll(async () => {
    await pool.end();
  });

  test('10 simultaneous transfers of 300 from a balance of 1000: exactly 3 succeed', async () => {
    const sender = await registerUser('conc-s');
    const receiver = await registerUser('conc-r');
    await request(app).post('/api/wallet/topup').set(auth(sender.token)).send({ amount: 1000 });

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/wallet/transfer')
          .set(auth(sender.token))
          .send({ toEmail: receiver.email, amount: 300 })
      )
    );

    const succeeded = results.filter((r) => r.status === 201).length;
    const rejected = results.filter((r) => r.status === 422).length;
    const limited = results.filter((r) => r.status === 429).length;

    expect(limited).toBe(0);
    expect(succeeded).toBe(3);
    expect(rejected).toBe(7);

    const s = await request(app).get('/api/wallet').set(auth(sender.token));
    const r = await request(app).get('/api/wallet').set(auth(receiver.token));
    expect(s.body.data.balance).toBe('100.00');
    expect(r.body.data.balance).toBe('900.00');
  });

  test('money is conserved across the whole system and ledger matches balances', async () => {
    const [[total]] = await pool.query('SELECT SUM(balance) AS total FROM wallets');
    expect(Number(total.total)).toBe(0);

    const [mismatches] = await pool.query(
      `SELECT w.id
       FROM wallets w
       LEFT JOIN ledger_entries l ON l.wallet_id = w.id
       GROUP BY w.id, w.balance
       HAVING w.balance <> COALESCE(SUM(CASE WHEN l.entry_type = 'CREDIT' THEN l.amount ELSE -l.amount END), 0)`
    );
    expect(mismatches).toHaveLength(0);
  });
});