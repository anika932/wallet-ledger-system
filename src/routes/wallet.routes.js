const express = require('express');
const walletController = require('../controllers/wallet.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { topupSchema, transferSchema } = require('../validators/wallet.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', walletController.getBalance);
router.post('/topup', validate(topupSchema), walletController.topup);
router.get('/transactions', walletController.transactions);
router.post('/transfer', validate(transferSchema), walletController.transfer);

module.exports = router;