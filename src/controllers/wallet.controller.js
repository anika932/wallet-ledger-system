const walletService = require('../services/wallet.service');
const asyncHandler = require('../utils/asyncHandler');

const getBalance = asyncHandler(async (req, res) => {
  const wallet = await walletService.getWallet(req.user.id);
  res.status(200).json({ success: true, data: wallet });
});

const topup = asyncHandler(async (req, res) => {
  const result = await walletService.topup(req.user.id, req.body.amount);
  res.status(201).json({ success: true, data: result });
});

const transactions = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  const result = await walletService.getTransactions(req.user.id, page, limit);
  res.status(200).json({ success: true, data: result });
});

const transfer = asyncHandler(async (req, res) => {
  const result = await walletService.transfer(req.user.id, req.body);
  res.status(201).json({ success: true, data: result });
});

module.exports = { getBalance, topup, transactions, transfer };