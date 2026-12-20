const { request, app, registerUser, auth } = require('./helpers');

describe('Auth', () => {
  test('registers a user and creates a wallet with zero balance', async () => {
    const { token, res } = await registerUser('reg');
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeDefined();

    const me = await request(app).get('/api/auth/me').set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.data.balance).toBe('0.00');
  });

  test('rejects duplicate email with 409', async () => {
    const { email } = await registerUser('dup');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'dup', email, password: 'Password@123' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  test('rejects invalid input with 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'A', email: 'abc', password: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('login works with correct password and fails with wrong one', async () => {
    const { email } = await registerUser('login');

    const ok = await request(app).post('/api/auth/login').send({ email, password: 'Password@123' });
    expect(ok.status).toBe(200);

    const bad = await request(app).post('/api/auth/login').send({ email, password: 'wrong-password' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('protected route needs a token', async () => {
    const res = await request(app).get('/api/wallet');
    expect(res.status).toBe(401);
  });
});