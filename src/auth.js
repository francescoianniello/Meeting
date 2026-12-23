import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'meeting_admin';
const DURATION = 12 * 60 * 60 * 1000;

const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

function loadSecret(dataDir) {
  const file = path.join(dataDir, 'session.key');
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8');
}

export function createAuth({ adminPassword, dataDir, production }) {
  // La password entra nella chiave: cambiarla chiude le sessioni aperte.
  const key = createHmac('sha256', loadSecret(dataDir)).update(adminPassword).digest();
  const sign = (value) => createHmac('sha256', key).update(value).digest('hex');
  const options = { httpOnly: true, sameSite: 'strict', secure: production, path: '/' };

  return {
    checkPassword: (given) => typeof given === 'string' && same(given, adminPassword),
    login(res) {
      const expires = String(Date.now() + DURATION);
      res.cookie(COOKIE, `${expires}.${sign(expires)}`, { ...options, maxAge: DURATION });
    },
    logout: (res) => res.clearCookie(COOKIE, options),
    isAdmin(req) {
      const match = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([a-f0-9]+)`));
      return Boolean(match) && same(match[2], sign(match[1])) && Number(match[1]) > Date.now();
    },
  };
}

/** Rifiuta le richieste POST che non partono dal sito stesso (CSRF). */
export function sameOriginOnly(req, res, next) {
  if (req.method !== 'POST') return next();
  let host = null;
  try { host = new URL(req.headers.origin).host; } catch { /* assente o "null" */ }
  if (host && host === req.host) return next();
  res.status(403);
  next(new Error('Richiesta non valida. Ricarica la pagina e riprova.'));
}
