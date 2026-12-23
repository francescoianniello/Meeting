import path from 'node:path';
import { company } from './site.js';

export function loadConfig(env = process.env) {
  if ((env.ADMIN_PASSWORD ?? '').length < 10) {
    throw new Error('Imposta ADMIN_PASSWORD (almeno 10 caratteri) nel file .env. Vedi .env.example.');
  }
  return {
    adminPassword: env.ADMIN_PASSWORD,
    siteName: env.SITE_NAME || 'Meeting & Words',
    contactEmail: env.CONTACT_EMAIL || company.email,
    dataDir: path.resolve(env.DATA_DIR || './data'),
    port: Number(env.PORT) || 3000,
    production: env.NODE_ENV === 'production',
    trustProxy: Number(env.TRUST_PROXY) || 0,
    smtp: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT) || 587,
          user: env.SMTP_USER || '',
          pass: env.SMTP_PASS || '',
          from: env.SMTP_FROM || env.SMTP_USER || env.CONTACT_EMAIL || company.email,
        }
      : null,
  };
}
