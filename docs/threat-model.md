# Threat Model

| Threat | Description | Mitigations |
|--------|-------------|-------------|
| Password theft | Credential stuffing attacks targeting user accounts; admins may attempt credential stuffing. | Enforce Multi‑Factor Authentication (MFA) for all administrative accounts. |
| Token hijacking | Tokens can be stolen via cross‑site scripting or network interception. | Use short token lifespan (1 hour) and mitigate XSS with Content Security Policy. |
| Privilege escalation | Mis‑configured roles can allow users to gain higher privileges. | Implement Least Privilege principle and Role‑Based Access Control (RBAC). |
| Account takeover | Brute‑force login attempts aim to compromise user accounts. | Enforce account lockout after 5 failed attempts and use account‑level rate limiting. |
