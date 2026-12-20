const Joi = require('joi');

const topupSchema = Joi.object({
  amount: Joi.number().strict().positive().max(100000).precision(2).required(),
});

const transferSchema = Joi.object({
  toEmail: Joi.string().trim().lowercase().email().required(),
  amount: Joi.number().strict().positive().max(100000).precision(2).required(),
  description: Joi.string().trim().max(100).allow('').optional(),
});

module.exports = { topupSchema, transferSchema };