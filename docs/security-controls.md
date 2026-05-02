# Security Controls

## Token Claims Configuration

Auth0 custom claims are added in app namespaces. This prevents namespace collisions with standard JWT claims as defined in RFC 7519. The namespace `https://iam-sso-lab/` is used for both the `roles` and `app_metadata` claims.

* **Roles** – The array of roles assigned to the user through Auth0 Authorization. Included as `https://iam-sso-lab/roles`.
* **App Metadata** – Additional metadata stored in the Auth0 user profile, exposed as `https://iam-sso-lab/app_metadata`.

The JWT access token is configured to expire after **3600 seconds** (1 hour). This short lifetime limits the potential window for token hijacking: if a token is compromised, an attacker can only use it for a brief period before it automatically becomes invalid.
