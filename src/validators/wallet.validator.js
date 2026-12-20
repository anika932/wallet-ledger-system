const Joi = require('joi');

const topupSchema = Joi.object({
  amount: Joi.number().strict().positive().max(100000).precision(2).required(),
});

module.exports = { topupSchema };