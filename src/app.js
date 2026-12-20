const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const walletRoutes = require('./routes/wallet.routes');

const authRoutes = require('./routes/auth.routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Wallet API is running' });
});

app.use('/api/auth', authRoutes);

app.use('/api/wallet', walletRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;