const { request, app, registerUser, auth } = require('./helpers');

describe('Wallet', () => {
  test('top-up increases balance and rejects bad amounts', async () => {
    const { token } = await registerUser('topup');

    const ok = await request(app).post('/api/wallet/topup').set(auth(token)).send({ amount: 500 });
    expect(ok.status).toBe(201);
    expect(ok.body.data.balance).toBe('500.00');

    for (const amount of [-5, 0, '500', 10.555]) {
      const bad = await request(app).post('/api/wallet/topup').set(auth(token)).send({ amount });
      expect(bad.status).toBe(400);
    }
  });

  test('transfer moves money between two wallets', async () => {
    const sender = await registerUser('sender');
    const receiver = await registerUser('receiver');
    await request(app).post('/api/wallet/topup').set(auth(sender.token)).send({ amount: 1000 });

    const res = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .send({ toEmail: receiver.email, amount: 300 });
    expect(res.status).toBe(201);
    expect(res.body.data.balance).toBe('700.00');

    const rb = await request(app).get('/api/wallet').set(auth(receiver.token));
    expect(rb.body.data.balance).toBe('300.00');
  });

  test('transfer fails on insufficient funds, self transfer and unknown receiver', async () => {
    const sender = await registerUser('poor');
    const other = await registerUser('other');

    const insufficient = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .send({ toEmail: other.email, amount: 50 });
    expect(insufficient.status).toBe(422);
    expect(insufficient.body.error.code).toBe('INSUFFICIENT_FUNDS');

    const self = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .send({ toEmail: sender.email, amount: 1 });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('SELF_TRANSFER');

    const missing = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .send({ toEmail: 'nobody@test.com', amount: 1 });
    expect(missing.status).toBe(404);
  });

  test('ledger has matching debit and credit entries', async () => {
    const sender = await registerUser('ledger-s');
    const receiver = await registerUser('ledger-r');
    await request(app).post('/api/wallet/topup').set(auth(sender.token)).send({ amount: 200 });
    await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .send({ toEmail: receiver.email, amount: 80 });

    const hs = await request(app).get('/api/wallet/transactions').set(auth(sender.token));
    const hr = await request(app).get('/api/wallet/transactions').set(auth(receiver.token));

    expect(hs.body.data.entries[0].entry_type).toBe('DEBIT');
    expect(hs.body.data.entries[0].amount).toBe('80.00');
    expect(hr.body.data.entries[0].entry_type).toBe('CREDIT');
    expect(hr.body.data.entries[0].amount).toBe('80.00');
  });
});