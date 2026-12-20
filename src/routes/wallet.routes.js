const express = require('express');
const walletController = require('../controllers/wallet.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { topupSchema } = require('../validators/wallet.validator');

const router = express.Router();

router.use(authenticate);

router.get('/', walletController.getBalance);
router.post('/topup', validate(topupSchema), walletController.topup);
router.get('/transactions', walletController.transactions);

module.exports = router;