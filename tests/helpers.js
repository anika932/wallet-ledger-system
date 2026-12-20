const request = require('supertest');
const app = require('../src/app');

let counter = 0;

async function registerUser(label = 'user') {
  counter += 1;
  const email = `${label}-${Date.now()}-${counter}@test.com`;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: label, email, password: 'Password@123' });

  return { email, token: res.body.data.token, res };
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

module.exports = { request, app, registerUser, auth };