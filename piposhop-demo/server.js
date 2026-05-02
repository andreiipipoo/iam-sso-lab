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
  passport.use(new SamlStrategy(stratOptions, function(profile, done){ return done(null, profile); }));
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
  })
);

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
  passport.authenticate('saml', { failureRedirect: '/' })(req, res, next);
}, (req, res) => {
  res.redirect('/saml/profile');
});

app.get('/saml/profile', (req, res) => {
  if(!samlConfigured) return res.status(501).send('SAML not configured on this server');
  if(!req.user) return res.redirect('/');
  res.render('saml_profile', { profile: req.user });
});

app.get('/profile', requiresAuth(), (req, res) => {
  res.render('dashboard', { user: req.oidc.user });
});

app.get('/logout', (req, res) => {
  res.oidc.logout();
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
