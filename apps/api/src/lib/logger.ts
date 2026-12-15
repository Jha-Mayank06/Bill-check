import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-import-key"]',
      'req.headers["x-bot-key"]',
      '*.password',
      '*.currentPassword',
      '*.newPassword',
      '*.tempPassword',
      '*.refreshToken',
    ],
    censor: '[redacted]',
  },
});
