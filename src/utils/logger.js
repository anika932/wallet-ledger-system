const winston = require('winston');
const config = require('../config/env');

const logger = winston.createLogger({
  level: config.nodeEnv === 'production' ? 'info' : 'debug',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

if (config.nodeEnv !== 'test') {
  logger.add(
    new winston.transports.Console({
      format: 
        config.nodeEnv === 'production' 
            ? winston.format.simple()
            : winston.format.combine(winston.format.colorize(), winston.format.simple()),
    })
  );
}

module.exports = logger;