const express = require('express');
const { rateLimit } = require('express-rate-limit');
const walletController = require('../controllers/wallet.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { topupSchema, transferSchema } = require('../validators/wallet.validator');

const router = express.Router();

const transferLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  skip: () => process.env.NODE_ENV === 'test',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many transfers, try again in a minute' },
  },
});

router.use(authenticate);

router.get('/', walletController.getBalance);
router.post('/topup', validate(topupSchema), walletController.topup);
router.get('/transactions', walletController.transactions);
router.post('/transfer', transferLimiter, validate(transferSchema), walletController.transfer);

module.exports = router;