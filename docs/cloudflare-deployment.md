# Private Agent Office on Cloudflare

The Worker serves the existing dashboard and implements live Sales and
Engineering queues, approved handoffs, and the Workflow Lab using D1. It
starts with a new database, not a copy of any local data. The Workflow Lab
remains a simulation. Browser QA and the Codex command runner stay on a
separate machine. Local installation is unchanged.

## Deploy into an existing Cloudflare account

1. Enable Cloudflare Zero Trust. Allow only your own email address in an
   [Access application for this Worker](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
   Protect production and preview traffic. Enable the one-time PIN identity
   provider if desired. Do not add a bypass policy.
2. Create a D1 database named `agent-office`. In the repo root, copy
   `wrangler.example.jsonc` to `wrangler.private.jsonc`. Fill in the real database
   UUID, exact HTTPS origin, Access team domain and application audience, and
   your approved email. Do not commit this local configuration.
3. Sign in with Wrangler and run:

   ```sh
   npm ci
   npm run build:cloudflare
   npx wrangler d1 migrations apply DB --remote -c wrangler.private.jsonc
   npx wrangler deploy -c wrangler.private.jsonc
   ```

   If Access cannot be set up before the first deploy, the app refuses access
   until the exact issuer, audience and owner are configured and a valid
   signature is presented. Static files also go through the Worker.
4. Verify that a signed-out session cannot load the dashboard or read
   `/api/items`. On Android, sign in, make a fictional Sales task, approve its
   Engineering handoff, and reload to verify persistence.

## Claimable private link

A temporary Cloudflare account is a separate path for first-time deployment.
Cloudflare requires the owner to complete its claim flow within 60 minutes;
otherwise, it deletes the deployment and any D1 data. After claiming, the
deployment and D1 resources remain in the claimed account. See the
[Cloudflare claim docs](https://developers.cloudflare.com/workers/platform/claim-deployments/).

In this mode the first-page link acts as a key; anyone who has it can sign in.
Share it only with the owner. The app removes the key from the address bar
after sign-in and uses a secure session cookie. It stores only the key hash in
Cloudflare configuration. Sign out on shared devices. If a link is exposed,
rotate the hash immediately to invalidate the link and existing sessions.
Use Cloudflare Access mode for normal identity-based enrollment. Existing
work from private-link mode must be migrated deliberately if switching that
deployment to an Access identity.

For a temporary deployment, set `AUTH_MODE=private-link` and the exact
`PUBLIC_ORIGIN` as Worker variables, set the SHA-256 hex hash of a
cryptographically random 32-byte base64url key as the `APP_ACCESS_HASH`
secret, and set `AGENT_OFFICE_HOSTED_LINK=1` for the build. Disable preview
URLs. A new, bound D1 database initializes after authorized access.
Never set a test key in production or commit an access URL or secret.

## Username/password mode

The single-owner Worker can instead use browser Basic Auth. Set
`AUTH_MODE=basic`, `APP_BASIC_USER` and the same exact `PUBLIC_ORIGIN`.
Generate a fresh random 32-byte base64url password and set the SHA-256 hex
digest as the Worker secret `APP_BASIC_HASH`. No default password is built
in. Keep the password out of Git, URLs and the frontend. Deploy the normal
Cloudflare build without `AGENT_OFFICE_HOSTED_LINK=1`.

Basic Auth runs only at the exact configured HTTPS origin and covers the
dashboard, assets and API. After this switch private sign-in links no longer
authenticate; saved data stays in the same single-owner partition. Browsers
may cache Basic Auth until the session closes. Rotate the secret hash if
credentials are exposed or a shared device is lost. Use Cloudflare Access
rather than Basic Auth for separate user accounts.
