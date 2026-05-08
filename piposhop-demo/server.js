require('dotenv').config();

const {
  SECRET,
  BASE_URL,
  CLIENT_ID,
  CLIENT_SECRET,
  ISSUER_BASE_URL,
  PORT = 3000,
} = process.env;

const required = { SECRET, BASE_URL, CLIENT_ID, CLIENT_SECRET, ISSUER_BASE_URL };
const missing = Object.entries(required).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`Missing required env vars: ${missing.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const { auth, requiresAuth } = require('express-openid-connect');

// SAML / Passport
const passport = require('passport');
const SamlStrategy = require('passport-saml').Strategy;
const session = require('express-session');
const fs = require('fs');
const path = require('path');
const requireActive = require('./middleware/requireActive');

const app = express();

// NOTE: `auth()` must be applied after session & passport initialization (moved further below)

// express-session needed for passport-saml
app.use(session({
  secret: SECRET,
  resave: false,
  saveUninitialized: true,
}));

app.use(passport.initialize());
app.use(passport.session());

// Passport serialize / deserialize
passport.serializeUser(function(user, done){ done(null, user); });
passport.deserializeUser(function(user, done){ done(null, user); });

// Configure SAML strategy: prefer env, fall back to local metadata XML if present
// Now enable OIDC middleware (after session/passport initialized)
let { SAML_ENTRY_POINT, SAML_ISSUER, SAML_CALLBACK_URL, SAML_CERT } = process.env;
// default callback to BASE_URL + /saml/callback when not provided
if (!SAML_CALLBACK_URL && BASE_URL) SAML_CALLBACK_URL = `${BASE_URL.replace(/\/$/, '')}/saml/callback`;

// metadata fallback file (provided in repo)
const metadataFile = path.join(__dirname, 'piposhop_eu_auth0_com-metadata.xml');
let idpMetadata = null;
if (fs.existsSync(metadataFile)){
  try{
    idpMetadata = fs.readFileSync(metadataFile, 'utf8');
    const xml = idpMetadata;
    if (!SAML_ISSUER){
      const m = xml.match(/<EntityDescriptor\s+[^>]*entityID=["']([^"']+)["']/i);
      if (m && m[1]) SAML_ISSUER = m[1];
    }
    if (!SAML_ENTRY_POINT){
      const m2 = xml.match(/<SingleSignOnService[^>]*Location=["']([^"']+)["']/i);
      if (m2 && m2[1]) SAML_ENTRY_POINT = m2[1];
    }
    if (!SAML_CERT){
      const m3 = xml.match(/<X509Certificate[^>]*>([\s\S]*?)<\/X509Certificate>/i);
      if (m3 && m3[1]){
        const raw = m3[1].replace(/\s+/g,'');
        // wrap into PEM
        SAML_CERT = `-----BEGIN CERTIFICATE-----\n${raw}\n-----END CERTIFICATE-----`;
      }
    }
  }catch(err){
    console.warn('Failed to read metadata file for SAML fallback:', err.message);
  }
}

let samlConfigured = false;
// Build strategy options and ensure we have an IdP entryPoint (required)
const stratOptions = { callbackUrl: SAML_CALLBACK_URL, issuer: SAML_ISSUER || 'urn:piposhop-demo' };
if (idpMetadata) stratOptions.idpMetadata = idpMetadata;
// prefer explicit SAML_ENTRY_POINT, else try to extract from metadata
if (SAML_ENTRY_POINT) stratOptions.entryPoint = SAML_ENTRY_POINT;
else if (idpMetadata){
  const m = idpMetadata.match(/<SingleSignOnService[^>]*Location=["']([^"']+)["']/i);
  if (m && m[1]) stratOptions.entryPoint = m[1];
}
// ensure cert is provided when possible
if (SAML_CERT) stratOptions.cert = SAML_CERT;
else if (idpMetadata){
  const m2 = idpMetadata.match(/<X509Certificate[^>]*>([\s\S]*?)<\/X509Certificate>/i);
  if (m2 && m2[1]){
    const raw = m2[1].replace(/\s+/g,'');
    stratOptions.cert = `-----BEGIN CERTIFICATE-----\n${raw}\n-----END CERTIFICATE-----`;
  }
}

if (stratOptions.entryPoint){
  samlConfigured = true;
  // allow a small amount of clock skew between IdP and SP; default 5 minutes
  const envSkew = process.env.SAML_ACCEPTED_CLOCK_SKEW_MS;
  stratOptions.acceptedClockSkewMs = envSkew ? Number(envSkew) : 5 * 60 * 1000;
  passport.use(new SamlStrategy(stratOptions, function(profile, done){
    // Check account status using the existing middleware helper
    try {
      const status = requireActive.getAccountStatus(profile);
      if (status === 'inactive') {
        // Reject authentication for inactive accounts
        return done(null, false);
      }
    } catch (e) {
      console.warn('Error checking account status in SAML callback:', e && e.message || e);
    }
    return done(null, profile);
  }));
  console.log('SAML configured. entryPoint=%s, cert=%s, acceptedClockSkewMs=%d', stratOptions.entryPoint, !!stratOptions.cert, stratOptions.acceptedClockSkewMs);
} else {
  console.warn('SAML not configured - could not determine IdP entryPoint (SingleSignOnService Location).');
}

// Now enable OIDC middleware (after session/passport initialized)
app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: SECRET,
    baseURL: BASE_URL,
    clientID: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    issuerBaseURL: ISSUER_BASE_URL,
    afterCallback: (req, res, session) => {
      // Utiliza la misma lógica centralizada para ver si el usuario está inactivo
      const requireActive = require('./middleware/requireActive');
      if (requireActive.getAccountStatus(session.user, req) === 'inactive') {
        // Abortamos sesión igual que en passport-saml
        // Esto será capturado por el error handler global, que redirige a /denied
        throw new Error('access_denied: account_inactive');
      }
      return session;
    },
  })
);

// Helper to fully clear authentication state
function fullLogout(req, res) {
  // OIDC logout
  if (req.oidc && typeof req.oidc.logout === 'function') {
    try { req.oidc.logout(); } catch (e) {}
  }
  // Do NOT call Passport's req.logout to avoid SessionManager errors when session is missing
  // Destroy session if present
  if (req.session && typeof req.session.destroy === 'function') {
    req.session.destroy(() => {});
  }
  // Clear cookies
  if (req.cookies) {
    Object.keys(req.cookies).forEach(name => {
      try { res.clearCookie(name); } catch (e) {}
    });
  }
}

app.use(requireActive);
app.set('view engine', 'ejs');
app.set('views', `${__dirname}/views`);

app.get('/', (req, res) => {
  if (req.oidc.isAuthenticated()) return res.redirect('/profile');
  res.render('home');
});

// SAML routes
app.get('/saml/login', (req, res, next) => {
  if(!samlConfigured) return res.status(501).send('SAML not configured on this server');
  passport.authenticate('saml')(req, res, next);
});

app.post('/saml/callback', express.urlencoded({ extended: false }), (req, res, next) => {
  if(!samlConfigured) return res.status(501).send('SAML not configured on this server');
  passport.authenticate('saml', (err, user, info) => {
    if (err) {
      // SAML responded with an error (e.g., inactive account)
      return res.redirect('/denied');
    }
    if (!user) {
      // Authentication failed – treat as inactive
      return res.redirect('/denied');
    }
    // Successful login – establish session
    req.logIn(user, (loginErr) => {
      if (loginErr) return res.redirect('/denied');
      return res.redirect('/saml/profile');
    });
  })(req, res, next);
});

app.get('/saml/profile', (req, res) => {
  if(!samlConfigured) return res.status(501).send('SAML not configured on this server');
  if(!req.user) return res.redirect('/');
  res.render('saml_profile', { profile: req.user });
});

app.get('/profile', requiresAuth(), (req, res) => {
  res.render('dashboard', { user: req.oidc.user });
});

// Access Denied route – shows page then triggers full logout before redirecting to /logout
app.get('/denied', (req, res) => {
  // wipe session immediately
  fullLogout(req, res);
  const html = `<!doctype html><html><head><title>Access Denied</title><meta http-equiv="refresh" content="2;url=/logout" /></head><body style="font-family:sans-serif;text-align:center;margin-top:2rem;"><h1>Access Denied</h1><p>Your account is inactive. You will be redirected to logout.</p></body></html>`;
  res.status(403).type('html').send(html);
});

app.get('/logout', (req, res) => {
  fullLogout(req, res);
  res.redirect('/');
});

// Global error handler for OIDC/account‑inactive errors
app.use((err, req, res, next) => {
    if (err && err.message && err.message.includes('access_denied')) {
        // Para ambos (OIDC/SAML): redirige siempre a /denied (allí se limpia sesión y luego /logout → /)
        return res.redirect('/denied');
      } else {
    // default error handling
    console.error(err);
    res.status(err.status || 500).send(err.message || 'Internal Server Error');
  }
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
