# Reverse-proxy SSO

The web/Docker build can authenticate automatically through a trusted reverse proxy that already handles SSO (Rauthy, Authelia, Authentik, oauth2-proxy, etc.). This is designed for Navidrome, which supports reverse-proxy authentication via its `Remote-User` header.

## How it works

1. The reverse proxy authenticates the user and forwards the username to Feishin as `X-Forwarded-User-Pref-Username`.
2. Feishin's container exposes that identity at `/sso/session` and logs in automatically. No login page is shown.
3. Feishin makes Navidrome API and Subsonic requests to the same origin as Feishin (`SERVER_URL`).
4. The reverse proxy forwards `/api/*` and `/rest/*` to Navidrome and sets `Remote-User` from the authenticated username. Navidrome's external authentication accepts those requests without a password or API key.

## Feishin configuration

```yaml
environment:
    - SSO_ENABLED=true
    - SERVER_LOCK=true
    - SERVER_TYPE=navidrome
    - SERVER_URL=https://music.example.com
    - REMOTE_URL=https://music.example.com
    # Optional: send users to the IdP when they click Logout
    # - SSO_LOGOUT_URL=https://auth.example.com/auth/v1/oidc/logout
```

Navidrome must trust the proxy's IP address:

```yaml
environment:
    - ND_EXTAUTH_TRUSTEDSOURCES=10.89.0.61/32
    - ND_EXTAUTH_USERHEADER=Remote-User
```

## Caddy example (Rauthy forward_auth)

```caddyfile
music.example.com {
    # Never trust a client-supplied identity header.
    request_header -Remote-User
    request_header -X-Forwarded-User-Pref-Username

    handle /oidc/rauthy/callback {
        reverse_proxy rauthy:8080 {
            rewrite /auth/v1/clients/feishin/forward_auth/callback?{query}
        }
    }

    handle /api/* {
        forward_auth rauthy:8080 {
            uri /auth/v1/clients/feishin/forward_auth?redirect_state=302
            copy_headers x-forwarded-user-pref-username>Remote-User
        }
        reverse_proxy navidrome:4533
    }

    handle /rest/* {
        forward_auth rauthy:8080 {
            uri /auth/v1/clients/feishin/forward_auth?redirect_state=302
            copy_headers x-forwarded-user-pref-username>Remote-User
        }
        reverse_proxy navidrome:4533
    }

    # Public Navidrome share links do not require a user identity.
    handle /share/* {
        reverse_proxy navidrome:4533
    }

    handle {
        forward_auth rauthy:8080 {
            uri /auth/v1/clients/feishin/forward_auth?redirect_state=302
            copy_headers x-forwarded-user x-forwarded-user-roles x-forwarded-user-groups x-forwarded-user-pref-username x-forwarded-user-email x-forwarded-user-mfa
        }
        reverse_proxy feishin:9180
    }
}
```

In Rauthy, register the forward-auth client redirect URI as `https://music.example.com/oidc/rauthy/callback`.

## Security notes

- Only expose the Feishin container behind the proxy. The `/sso/session` endpoint trusts `X-Forwarded-User-Pref-Username` because the proxy sets it after authenticating the user.
- Always strip incoming `Remote-User` and `X-Forwarded-User-Pref-Username` headers at the proxy before adding the authenticated values.
- `/api/*` and `/rest/*` must pass through the proxy's authentication before reaching Navidrome.
- Proxy SSO currently targets Navidrome (`SERVER_TYPE=navidrome`). It does not apply to Jellyfin servers.
