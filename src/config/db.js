const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: false,
  allowPublicKeyRetrieval: config.nodeEnv !== 'production',
  ...(config.db.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
});

async function testConnection() {
  const connection = await pool.getConnection();
  await connection.ping();
  connection.release();
  console.log('MySQL connected successfully');
}

module.exports = { pool, testConnection };