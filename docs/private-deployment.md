# Private phone access

This mode runs the same Agent Office dashboard, Sales and Engineering queues,
approved handoffs and Workflow Lab, with persistent SQLite storage on your host.
It is a single-owner pilot, not a multi-user deployment. It does not enable the
Engineering command runner, Codex proposals, or Browser QA over the network.
Keep those on a separate local instance. No AI API key is required.

## Requirements

- A trusted Linux server that stays on, with Node.js 24+ and a current Tailscale client.
- An Android phone connected to the same Tailscale network, signed in as the approved user.
- An unused Tailscale HTTPS port and an unused local port. Check existing
  `tailscale serve status` and `tailscale funnel status` before adding a listener.

The service binds only to `127.0.0.1`. Place **Tailscale Serve**, not Funnel or
another forwarder, directly in front of it. Serve authenticates the Tailscale
user and replaces incoming identity headers; Agent Office requires the HTTPS
origin and the one configured login. Local processes on the server can reach
the loopback listener, so do not use a shared host with untrusted users or apps.
Do not expose the backend port, publish it with a tunnel, or add a second proxy.

## Start the workspace

From the repo checkout on the server, using a non-root service user:

```sh
npm ci
npm run build
install -d -m 700 "$HOME/.local/share/agent-office-private"
```

On the server, configure Tailscale Serve on an unused HTTPS port. For example:

```sh
tailscale serve --bg --https=8443 http://127.0.0.1:4173
```

If prompted to enable HTTPS, follow Tailscale's sign-in flow. Copy the HTTPS
origin printed by Serve (including the port, without a final slash). Only the
sample hostname below should be replaced, along with the login placeholder.

```sh
export PORT=4173
export AGENT_OFFICE_PRIVATE_ORIGIN='https://your-server.your-network.ts.net:8443'
export AGENT_OFFICE_TAILSCALE_LOGIN='your-tailscale-login@example.com'
export AGENT_OFFICE_DATA_DIR="$HOME/.local/share/agent-office-private"
umask 077
npm run start:private
```

This creates a fresh private database. It does not copy a local database or any
test records; stop the app before taking a file backup. If 4173 is already in
use, choose another loopback port and set the same number in Serve and `PORT`.

For an always-on deployment, configure your host's service manager to run
`node /absolute/path/to/checkout/src/server.ts --private` as the same non-root user,
with the four environment values above (use an absolute data path), `UMask=0077`,
and restart on failure. Restart the service after building a new release.
Tailscale Serve with `--bg` does not keep the Node app itself alive.

## Verify and stop

Open the Serve HTTPS URL from Chrome on the Android phone with Tailscale
connected. The UI should say **Private workspace**. Create a fictional Sales
item, approve its Engineering handoff, and reload to confirm it persists;
Engineering should state that command execution is local-only. With an
unapproved Tailscale login or with Tailscale disconnected, the app must not
show its dashboard or queues. Do not copy real records before these checks pass.

To stop access, remove only this mapping
(`tailscale serve --https=8443 off` for the example) and stop the app service.
Keep the SQLite data directory if you plan to resume.

See [Tailscale Serve documentation](https://tailscale.com/docs/features/tailscale-serve)
for sign-in, network policy and Serve behavior.
