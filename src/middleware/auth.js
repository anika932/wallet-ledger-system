const jwt = require('jsonwebtoken');
const config = require('../config/env');
const AppError = require('../utils/AppError');

function authenticate(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401, 'NO_TOKEN'));
  }

  const token = header.split(' ')[1];

  try {
    const payload = jwt.verify(token, config.jwt.secret);
    req.user = { id: payload.userId };
    next();
  } catch (err) {
    next(new AppError('Invalid or expired token', 401, 'INVALID_TOKEN'));
  }
}

module.exports = authenticate;