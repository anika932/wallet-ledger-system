const app = require('./app');
const config = require('./config/env');
const { testConnection } = require('./config/db');

async function start() {
  try {
    await testConnection();
    app.listen(config.port, () => {
      console.log(`Server running on http://localhost:${config.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();