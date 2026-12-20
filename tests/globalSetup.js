const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

module.exports = async () => {
  const env = dotenv.parse(fs.readFileSync(path.join(__dirname, '../.env.test')));

  if (!env.DB_NAME.includes('test')) {
    throw new Error(`Refusing to run tests on database "${env.DB_NAME}"`);
  }

  const schema = fs
    .readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8')
    .replace(/wallet_db/g, env.DB_NAME);

  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });

  await conn.query(`DROP DATABASE IF EXISTS ${env.DB_NAME}`);
  await conn.query(schema);
  await conn.end();
};