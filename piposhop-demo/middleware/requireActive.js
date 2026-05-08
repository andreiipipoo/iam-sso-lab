const logger = require('../../utils/logger');

// In-memory set of identifiers for users marked inactive during a session
const inactiveIds = new Set();
// Simple cache for account status (primaryId -> {status, ts})
const accountStatusCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getPrimaryId(user, req) {
  if (!user && req) user = (req.oidc && req.oidc.user) || req.user || (req.session && req.session.passport && req.session.passport.user) || null;
  if (!user) return null;
  // common identifier fields
  const idKeys = ['email', 'mail', 'sub', 'id', 'uid', 'nameID', 'NameID'];
  for (const k of idKeys) {
    if (Object.prototype.hasOwnProperty.call(user, k) && user[k]) return String(user[k]).toLowerCase();
  }
  // check attributes and claims
  if (user.attributes) {
    if (user.attributes.email) return String(user.attributes.email).toLowerCase();
    if (user.attributes.mail) return String(user.attributes.mail).toLowerCase();
  }
  if (user.claims) {
    if (user.claims.email) return String(user.claims.email).toLowerCase();
    if (user.claims.sub) return String(user.claims.sub).toLowerCase();
  }
  // passport-saml may set nameID
  if (user.nameID) return String(user.nameID).toLowerCase();
  return null;
}

function getAccountStatus(user, req) {
  // Try cache first based on primary identifier
  const primaryId = getPrimaryId(user, req);
  if (primaryId) {
    const cached = accountStatusCache.get(primaryId);
    if (cached && (Date.now() - cached.ts) < CACHE_TTL_MS) {
      return cached.status;
    }
  }

  if (!user && req) {
    user = (req.oidc && req.oidc.user) || req.user || (req.session && req.session.passport && req.session.passport.user) || null;
  }
  if (!user) return null;

  const candidateKeys = [
    'https://piposhop.com/account_status',
    'account_status',
    'accountStatus',
    'status',
    'acct_status',
  ];

  let status;
  for (const key of candidateKeys) {
    if (user && Object.prototype.hasOwnProperty.call(user, key)) {
      status = user[key];
      break;
    }
  }

  // SAML profile sometimes stores attributes under `attributes` or as a nested object
  if (!status && user && user.attributes) {
    for (const key of candidateKeys) {
      if (Object.prototype.hasOwnProperty.call(user.attributes, key)) {
        status = user.attributes[key];
        break;
      }
    }
  }

  // Fallback: some OIDC libraries expose claims under `claims` or nested structures
  if (!status && user && user.claims) {
    status = user.claims['https://piposhop.com/account_status'] || user.claims.account_status;
  }

  if (Array.isArray(status)) status = status[0];
  if (typeof status === 'object' && status !== null) {
    status = status.value || status.status || null;
  }
  if (typeof status === 'string') status = status.trim().toLowerCase();

  // Store in cache for future lookups
  if (primaryId) {
    accountStatusCache.set(primaryId, { status, ts: Date.now() });
  }
  return status || null;
}

function isInactiveUser(user, req) {
  const status = getAccountStatus(user, req);
  if (status === 'inactive') return true;
  // also check by identifier (in-memory list) for cross-provider blocking
  const id = getPrimaryId(user, req);
  if (id && isIdInactive(id)) return true;
  return false;
}

// Middleware that blocks authenticated users whose account is inactive.
// Returns a plain-text 403: 'Account inactive. Access denied.'
function requireActive(req, res, next) {
  try {
    // Allow auth entry points so users can start a new auth flow (OIDC/SAML)
    const allowlist = ['/saml/login', '/saml/callback', '/login', '/callback', '/denied', '/logout'];
    if (allowlist.some(p => req.path === p || req.path.startsWith(p + '/'))) return next();

    const isOidcAuth = req.oidc && typeof req.oidc.isAuthenticated === 'function' && req.oidc.isAuthenticated();
    const isPassportAuth = typeof req.isAuthenticated === 'function' && req.isAuthenticated();

    // Only evaluate account status for authenticated users
    if (!isOidcAuth && !isPassportAuth) return next();

    const user = (req.oidc && req.oidc.user) || req.user || (req.session && req.session.passport && req.session.passport.user) || null;
    if (!user) return next();

    if (!isInactiveUser(user, req)) return next();

    // Inactive user – redirect to denial page (logout will happen there)
    return res.redirect('/denied');

  } catch (err) {
    logger.error('requireActive middleware error:', err && err.message || err);
    return next();
  }
}

function markInactive(id) {
  if (!id) return;
  inactiveIds.add(String(id).toLowerCase());
}

function isIdInactive(id) {
  if (!id) return false;
  return inactiveIds.has(String(id).toLowerCase());
}

module.exports = requireActive;
module.exports.getAccountStatus = getAccountStatus;
module.exports.isInactiveUser = isInactiveUser;
module.exports.getPrimaryId = getPrimaryId;
module.exports.markInactive = markInactive;
module.exports.isIdInactive = isIdInactive;
