'use strict';

const DEV_FALLBACK_EMAIL = 'dev-tester@rgfamily.app';

/**
 * Decode a base64url-encoded string into UTF-8 text.
 * @param {string} segment
 * @returns {string}
 */
function decodeBase64Url(segment) {
  let base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  if (pad === 2) base64 += '==';
  else if (pad === 3) base64 += '=';
  else if (pad === 1) throw new Error('Invalid base64url segment length');
  return Buffer.from(base64, 'base64').toString('utf8');
}

/**
 * Extract the verified email claim from a Cloudflare Access JWT assertion.
 * Cloudflare Zero Trust validates the JWT signature at the edge before forwarding.
 * @param {string} jwt
 * @returns {{ email: string, sub?: string, exp?: number } | null}
 */
function decodeCloudflareJwt(jwt) {
  if (typeof jwt !== 'string' || !jwt.trim()) return null;
  const parts = jwt.trim().split('.');
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const rawPayload = decodeBase64Url(parts[1]);
    const payload = JSON.parse(rawPayload);
    if (!payload || typeof payload.email !== 'string') return null;

    const email = payload.email.trim().toLowerCase();
    if (!email || !email.includes('@')) return null;

    return {
      email,
      sub: typeof payload.sub === 'string' ? payload.sub : undefined,
      exp: typeof payload.exp === 'number' ? payload.exp : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Determine if an Express request originates from localhost / loopback
 * (and not from a Cloudflare Zero Trust edge tunnel).
 * @param {import('express').Request} req
 * @returns {boolean}
 */
function isLocalhostRequest(req) {
  // If Cloudflare headers indicate an external edge request, do not allow localhost fallback.
  if (req.get('Cf-Connecting-Ip') || req.get('Cf-Ray')) {
    return false;
  }

  const hostHeader = (req.get('host') || '').toLowerCase();
  const hostname = hostHeader.split(':')[0];
  const isLocalHost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1';

  const remoteAddr = req.socket?.remoteAddress || req.ip || '';
  const isLocalSocket =
    remoteAddr === '127.0.0.1' ||
    remoteAddr === '::1' ||
    remoteAddr === '::ffff:127.0.0.1';

  return isLocalHost || isLocalSocket;
}

/**
 * Sanitize an email address into a safe filename stem for data/saves/<stem>.json.
 * @param {string} email
 * @returns {string}
 */
function sanitizeEmail(email) {
  const cleaned = String(email || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');

  return cleaned || 'unknown_player';
}

/**
 * Express middleware resolving player identity from Cloudflare Access JWT or localhost dev fallback.
 * Attaches req.player = { email, sanitizedEmail, displayName, authSource, isDev }.
 */
function resolvePlayerMiddleware(req, res, next) {
  const cfJwt = req.get('Cf-Access-Jwt-Assertion');

  if (cfJwt) {
    const claims = decodeCloudflareJwt(cfJwt);
    if (!claims) {
      return res.status(401).json({
        error: 'Invalid Cf-Access-Jwt-Assertion header',
        code: 'INVALID_CF_JWT',
      });
    }

    req.player = {
      email: claims.email,
      sanitizedEmail: sanitizeEmail(claims.email),
      displayName: claims.email.split('@')[0],
      authSource: 'cloudflare-zero-trust',
      isDev: false,
    };
    return next();
  }

  if (isLocalhostRequest(req)) {
    req.player = {
      email: DEV_FALLBACK_EMAIL,
      sanitizedEmail: sanitizeEmail(DEV_FALLBACK_EMAIL),
      displayName: 'dev-tester',
      authSource: 'localhost-dev',
      isDev: true,
    };
    return next();
  }

  return res.status(401).json({
    error: 'Authentication required via Cloudflare Zero Trust.',
    code: 'AUTH_REQUIRED',
  });
}

module.exports = {
  DEV_FALLBACK_EMAIL,
  decodeCloudflareJwt,
  isLocalhostRequest,
  sanitizeEmail,
  resolvePlayerMiddleware,
};
