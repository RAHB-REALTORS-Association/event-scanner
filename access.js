import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { RequestError } from './http.js';
import { isIdentifier, SUFFIXES } from './public/ticket.js';

const PIN_PATTERN = /^[0-9]{6,32}$/;
const SESSION_LIMIT = 2048;
const FAILURE_LIMIT = 12;
const FAILURE_WINDOW = 60_000;

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function duration(env, key, fallback, maximum, unit) {
  const value = env[key] ?? String(fallback);
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > maximum) {
    throw new Error(`${key} must be a whole number from 1 to ${maximum}.`);
  }
  return Number(value) * unit;
}

export function createAccess(env = process.env) {
  const { OPERATOR_PIN, ADMIN_PIN } = env;
  for (const [name, pin] of Object.entries({ OPERATOR_PIN, ADMIN_PIN })) {
    if (pin && !PIN_PATTERN.test(pin)) throw new Error(`${name} must have 6–32 digits.`);
  }
  if (OPERATOR_PIN && OPERATOR_PIN === ADMIN_PIN) throw new Error('Use different operator and admin PINs.');

  const eventIds = [...new Set((env.EVENT_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean))];
  if (!eventIds.every(isIdentifier)) throw new Error('EVENT_IDS must contain valid AgentBook event IDs.');
  const defaultEventId = env.DEFAULT_EVENT_ID || (eventIds.length === 1 ? eventIds[0] : null);
  if (defaultEventId && !eventIds.includes(defaultEventId)) throw new Error('DEFAULT_EVENT_ID must appear in EVENT_IDS.');
  const defaultSuffix = env.DEFAULT_SCAN_SUFFIX ?? 'Enter';
  if (!SUFFIXES.has(defaultSuffix)) throw new Error('DEFAULT_SCAN_SUFFIX must be Enter, Tab, comma, semicolon or pipe.');

  const secure = env.NODE_ENV === 'production';
  const roles = new Map([
    ['operator', {
      secret: OPERATOR_PIN && eventIds.length ? digest(OPERATOR_PIN) : null,
      duration: duration(env, 'OPERATOR_SESSION_HOURS', 12, 72, 3_600_000),
      settings: { eventIds, defaultEventId, defaultSuffix },
    }],
    ['admin', {
      secret: ADMIN_PIN ? digest(ADMIN_PIN) : null,
      duration: duration(env, 'ADMIN_SESSION_MINUTES', 30, 240, 60_000),
    }],
  ]);
  for (const [role, config] of roles) {
    config.name = `${secure ? '__Host-' : ''}scanner-${role}`;
    config.failures = [];
  }
  const sessions = new Map();

  function sessionKey(request, config) {
    const prefix = `${config.name}=`;
    return request.headers.cookie?.split(';').map((item) => item.trim()).find((item) => item.startsWith(prefix))?.slice(prefix.length);
  }

  function cookie(config, value, lifetime) {
    return `${config.name}=${value}; Max-Age=${lifetime / 1000}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
  }

  function requireSession(request, role) {
    const config = roles.get(role);
    if (!config.secret) throw new RequestError(503, 'Access is awaiting server configuration.');
    const key = sessionKey(request, config);
    const session = sessions.get(key);
    if (!session || session.role !== role || session.expiresAt <= Date.now()) {
      throw new RequestError(401, 'Enter your PIN to unlock access.');
    }
    return { expiresAt: session.expiresAt, ...config.settings };
  }

  function verifyPin(response, role, pin, failureStatus = 401) {
    const config = roles.get(role);
    if (!config.secret) throw new RequestError(503, 'Access is awaiting server configuration.');
    const now = Date.now();
    config.failures = config.failures.filter((time) => time > now - FAILURE_WINDOW);
    if (config.failures.length >= FAILURE_LIMIT) {
      response.setHeader('Retry-After', Math.ceil((config.failures[0] + FAILURE_WINDOW - now) / 1000));
      throw new RequestError(429, 'Too many PIN attempts. Try again in a minute.');
    }
    if (typeof pin !== 'string' || !PIN_PATTERN.test(pin) || !timingSafeEqual(config.secret, digest(pin))) {
      config.failures.push(now);
      throw new RequestError(failureStatus, 'Incorrect PIN.');
    }
    return config;
  }

  function unlock(request, response, role, pin) {
    const config = verifyPin(response, role, pin);
    const now = Date.now();
    for (const [key, session] of sessions) {
      if (session.expiresAt <= now) sessions.delete(key);
    }
    const oldKey = sessionKey(request, config);
    if (sessions.get(oldKey)?.role === role) sessions.delete(oldKey);
    if (sessions.size >= SESSION_LIMIT) sessions.delete(sessions.keys().next().value);
    const key = randomBytes(32).toString('hex');
    const expiresAt = now + config.duration;
    sessions.set(key, { role, expiresAt });
    response.setHeader('Set-Cookie', cookie(config, key, config.duration));
    return { expiresAt, ...config.settings };
  }

  function lock(request, response, role) {
    const config = roles.get(role);
    const key = sessionKey(request, config);
    if (sessions.get(key)?.role === role) sessions.delete(key);
    response.setHeader('Set-Cookie', cookie(config, '', 0));
  }

  return { allowedEvents: new Set(eventIds), requireSession, verifyPin, unlock, lock };
}
