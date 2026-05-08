# iam-sso-lab

> A hands-on enterprise IAM simulation built from scratch using Auth0, OIDC, SAML 2.0, MFA, and RBAC.
> Designed to demonstrate real-world identity engineering skills in a portfolio-ready format.

![Platform](https://img.shields.io/badge/Platform-Auth0%20Free-orange)
![Protocol](https://img.shields.io/badge/Protocol-OIDC%20%7C%20SAML%202.0-blue)
![Stack](https://img.shields.io/badge/Stack-Node.js%20%2B%20Express-green)
![Security](https://img.shields.io/badge/Controls-MFA%20%C2%B7%20RBAC%20%C2%B7%20JWT-red)
![Cost](https://img.shields.io/badge/Cost-%240-brightgreen)

---

## What This Project Demonstrates

This lab simulates the kind of identity infrastructure found in enterprise environments: a central identity provider, two authentication protocols running in parallel, user roles with different access levels, MFA enforcement for privileged accounts, and security documentation.

**Click the image to see the video.**

[![Watch the OIDC demo](screenshots/link-videos.jpg)](screenshots/OIDC_Video.mp4)


**Key IAM skills demonstrated:**

- Configuring Auth0 as an enterprise Identity Provider (IdP)
- Implementing OIDC Authorization Code Flow end to end
- Implementing SAML 2.0 SP-initiated SSO with XML signature validation
- Defining users, roles and `app_metadata` in a tenant
- Injecting custom claims into JWTs via a Post Login Action
- Enforcing MFA for privileged user groups
- Documenting controls with a threat model

Everything runs on the Auth0 free tier.

---

## Live Demo — Run in 3 Steps

```bash
git clone https://github.com/andreiipipoo/iam-sso-lab.git
cd iam-sso-lab/piposhop-demo
cp .env.example .env        # fill in your Auth0 credentials
npm install && npm start
```

Open `http://localhost:3000` — two login paths available from the same landing page.

| Button | Protocol | What happens |
|---|---|---|
| Sign In OIDC | OIDC Authorization Code | Redirects to Auth0 → JWT issued → Dashboard |
| Sign In SAML 2.0 | SAML SP-Initiated | Posts signed assertion → SAML profile view |

> ⚠️ Never commit `.env`. The `.env.example` file is the only template tracked by git.

---

## Architecture

This demo comprises three main components: the Auth0 tenant (Identity Provider), the Node.js/Express application (`piposhop-demo`) that acts as both an OIDC relying party and a SAML service provider, and the browser client that initiates the flows. Auth0 provides user store, roles, MFA and Post Login Actions; the app validates tokens and assertions, maintains server-side sessions for SAML, and renders the dashboards.

### Diagrams

![OIDC Flow](diagrams/auth-flow-oidc.png)

![SAML Flow](diagrams/auth-flow-saml2.0.png)

### Components (summary)

- **Auth0 (IdP):** Users, `app_metadata`, roles, MFA policies, Actions that inject custom claims into tokens.
- **piposhop-demo (App):** Uses `express-openid-connect` for OIDC and `passport-saml` for SAML; validates tokens/assertions and renders `dashboard` / `saml_profile` views.
- **Browser / Client:** Initiates OIDC Authorization Code or SAML SP-initiated flows and receives tokens/assertions.

## Tech Stack

| Technology | Role in the project |
|---|---|
| **Node.js + Express** | HTTP server, routing, middleware pipeline |
| **express-openid-connect** | OIDC relying-party middleware for Auth0 |
| **passport-saml** | SAML 2.0 Service Provider — validates assertions |
| **passport + express-session** | Session management for the SAML flow |
| **EJS** | Server-side rendering of home, dashboard and SAML profile |
| **Auth0 Developer Tenant** | Identity provider — users, roles, MFA, token signing |

---

## Project Structure

```text
iam-sso-lab/
├── diagrams/
│   ├── auth-flow-oidc.xml          ← OIDC sequence diagram (draw.io XML)
│   └── auth-flow-saml2.0.xml       ← SAML sequence diagram (draw.io XML)
├── docs/
│   ├── threat-model.md             ← STRIDE threat analysis
│   └── security-controls.md        ← Token claims and lifetime docs
├── screenshots/                    ← Evidence of working implementation
└── piposhop-demo/
	├── server.js                   ← Express app (OIDC + SAML config)
	├── piposhop_eu_auth0_com-metadata.xml   ← IdP metadata fallback
	└── views/
		├── home.ejs                ← Landing page (both login buttons)
		├── dashboard.ejs           ← OIDC claims dashboard
		└── saml_profile.ejs        ← SAML profile + raw assertion
```

---

## Authentication Flows

### OIDC — Authorization Code Flow

![OIDC Flow Diagram](diagrams/auth-flow-oidc.png)

```mermaid
sequenceDiagram
	actor User
	participant App as Application
	participant Auth0

	User->>App: Clicks "Sign In OIDC"
	App->>Auth0: Authorization request
	Auth0->>User: Login page
	User->>Auth0: Username + password
	Auth0->>User: MFA challenge (IT-Admins only)
	User->>Auth0: MFA code
	Auth0->>App: Authorization code → /login/callback
	App->>Auth0: Token request (code + client secret)
	Auth0->>App: ID Token (JWT) + Access Token
	App->>User: Dashboard rendered with decoded claims
```

### SAML 2.0 — SP-Initiated Flow

![SAML Flow Diagram](diagrams/auth-flow-saml2.0.png)

```mermaid
sequenceDiagram
	actor User
	participant SP as App (Service Provider)
	participant IdP as Auth0 (Identity Provider)

	User->>SP: Clicks "Sign In SAML 2.0"
	SP->>IdP: SAML AuthnRequest (SP-initiated SSO)
	IdP->>User: Auth0 login page + MFA
	User->>IdP: Credentials
	IdP->>SP: Signed SAML Response (XML assertion)
	SP->>SP: passport-saml validates XML signature
	SP->>User: SAML profile page rendered
```

---

## Users, Roles & Access Policy

Two Auth0 roles configured: `Employees` for standard users, `IT-Admins` for privileged accounts with MFA enforced.

| User | Email | Role | Department | MFA | Account Status |
|---|---|---|---|---|---|
| Alice Johnson | alicejohnson@piposhop.com | Employee | Operations | — | ✅ active |
| Bob Smith | bobsmith@piposhop.com | Employee | Sales | — | ✅ active |
| Eve Inactive | eveinactive@piposhop.com | Employee | Marketing | — | 🔴 inactive |
| Carol Admin | caroladmin@piposhop.com | **IT-Admin** | IT | ✅ enforced | ✅ active |
| Dave IT | daveit@piposhop.com | **IT-Admin** | IT | ✅ enforced | ✅ active |

> **Eve** is intentionally inactive to demonstrate account lifecycle management.

### Auth0 Role IDs

| Role | Auth0 Role ID |
|---|---|
| Employees | `rol_tZB4xq7nyT0dRxRF` |
| IT-Admins | `rol_C8NXCR7sAZoRNy5X` |

---

## Custom Claims — Post Login Action

Example Auth0 Post Login Action used to inject roles and metadata into tokens:

![Post Login Action Flow](screenshots/add-roles-to-token.PNG)

```js
exports.onExecutePostLogin = async (event, api) => {
   const ns = 'https://piposhop.com/';
   if (event.authorization) {
	api.idToken.setCustomClaim(ns + 'roles', event.authorization.roles);
	api.accessToken.setCustomClaim(ns + 'roles', event.authorization.roles);
   }
   const meta = event.user.app_metadata || {};
   api.idToken.setCustomClaim(ns + 'role',           meta.role);
   api.idToken.setCustomClaim(ns + 'department',     meta.department);
   api.idToken.setCustomClaim(ns + 'account_status', meta.account_status);
   api.idToken.setCustomClaim(ns + 'mfa_required',   meta.mfa_required);
};
```

The namespace `https://piposhop.com/` is required by **RFC 7519** — without it, custom claims can collide with standard OIDC fields.

---

## Security Controls

### MFA Enforcement
MFA is mandatory for all `IT-Admins` via Auth0 Sign-On Policy. Because the control lives at the IdP level, application code cannot bypass it.

### Token Security

| Control | Value | Why it matters |
|---|---|---|
| Token lifetime | 3600 s (1 hour) | Limits hijacking window if a token is intercepted |
| Signing algorithm | RS256 | Asymmetric — app verifies against Auth0 public key |
| Custom namespace | `https://piposhop.com/` | RFC 7519 — prevents claim collisions |
| SAML signature | Full XML validation | `passport-saml` validates assertion signature with IdP cert |
| Session store | `express-session` | Server-side SAML sessions, not client-stored |

### Account Lifecycle
Account status (`active` / `inactive`) is stored in `app_metadata` and checked for both OIDC and SAML flows.

---

## Threat Model

| Threat | Attack Scenario | Controls Applied | Residual Risk |
|---|---|---|---|
| Password theft | Credential stuffing against privileged accounts | MFA mandatory for IT-Admins | Low |
| Token hijacking | JWT stolen via XSS or network interception | 1-hour token expiry · CSP | Medium — no refresh token rotation |
| Privilege escalation | Misconfigured role granting excess rights | Least privilege · strict Auth0 RBAC | Low |
| Account takeover | Brute-force login attempts | Auth0 lockout after 5 failures · rate limiting | Low |
| SAML XML wrapping | Tampered assertion bypassing signature check | `passport-saml` validates full XML signature | Low |

Full details → [`docs/threat-model.md`](docs/threat-model.md) · [`docs/security-controls.md`](docs/security-controls.md)

---

## Screenshots

| What it shows | File |
|---|---|
| OIDC claims — Alice (Employee) | `screenshots/oidc-claims-alice.PNG` |
| Raw token — Alice (Operations) | `screenshots/token-claims-alice.PNG` |
| Raw token — Carol Admin (IT-Admin, MFA true) | `screenshots/token-claims-carol.PNG` |
| Raw token — Eve (inactive account) | `screenshots/token-claims-eve.PNG` |
| SAML assertion — Alice | `screenshots/saml-claims-alice.PNG` |
| Auth0 Post Login Action | `screenshots/add-roles-to-token.PNG` |
| Auth0 IT-Admins role (Carol + Dave) | `screenshots/role-it-admins.PNG` |
| Auth0 Employees role (Alice, Bob, Eve) | `screenshots/role-employees.PNG` |
| OIDC walkthrough video | `screenshots/OIDC_Video.mp4` |
| SAML walkthrough video | `screenshots/SAML_Video.mp4` |

---

## Lessons Learned

1. **MFA enforcement belongs in the IdP, not the application.** Enforcing MFA in Auth0's Sign-On Policy means it cannot be bypassed by a bug or misconfiguration in application code.
2. **RFC 7519 is not optional.** Without a custom namespace, a claim named `email` can override the standard OIDC `email` field. Namespacing is the safe approach.
3. **SAML and OIDC require separate session strategies.** Combining `passport-saml` and `express-openid-connect` in one Express server requires careful initialization order — session and Passport must initialize before OIDC middleware.
4. **Short-lived tokens are a low-cost, high-impact control.** Reducing token lifetime from 24 hours to 1 hour reduces the blast radius of token compromise.
5. **Inactive accounts need explicit surface area.** Real IAM systems must reflect account lifecycle state in tokens and UI.

---

## Updates

- [2026-05-08] **Inactive User Blocking (Simple English):**
  - If a user account is marked as inactive:
    - Login is stopped for both OIDC and SAML login methods.
    - The user is redirected to the `/denied` page showing “Access Denied”.
    - The app then logs the user out and sends them to the homepage.
  - This logic is the same for OIDC and SAML, so inactive users never get access or a session.
  - The check is done in one central place for both login systems.

- Added a minimal GitHub Actions workflow: `.github/workflows/ci.yml` (installs dependencies, runs `lint`, and runs `npm run smoke`).
- Added npm scripts in `piposhop-demo/package.json`: `lint` and `smoke`.
- Added `eslint` to `devDependencies` and basic config files: `piposhop-demo/.eslintrc.json` and `piposhop-demo/.eslintignore`.
- Added a smoke-test script: `piposhop-demo/ci/smoke.js` (starts the app with temporary CI env vars and checks `/`).
- Verified the smoke test locally (responded with HTTP 200).
- Updated the `README.md` to document the CI and quickstart commands.

---

## License

MIT