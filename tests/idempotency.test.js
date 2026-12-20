const { request, app, registerUser, auth } = require('./helpers');

describe('Idempotency', () => {
  test('same key twice charges only once and replays the response', async () => {
    const sender = await registerUser('idem-s');
    const receiver = await registerUser('idem-r');
    await request(app).post('/api/wallet/topup').set(auth(sender.token)).send({ amount: 500 });

    const body = { toEmail: receiver.email, amount: 100 };
    const key = 'test-key-' + Date.now();

    const first = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .set('Idempotency-Key', key)
      .send(body);
    const second = await request(app)
      .post('/api/wallet/transfer')
      .set(auth(sender.token))
      .set('Idempotency-Key', key)
      .send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.data.replayed).toBe(true);
    expect(second.body.data.referenceId).toBe(first.body.data.referenceId);

    const bal = await request(app).get('/api/wallet').set(auth(sender.token));
    expect(bal.body.data.balance).toBe('400.00');
  });
});