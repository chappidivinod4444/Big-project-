# Agent Office

Local-first pilot for independent AI Sales and Engineering teams on Windows and Linux. React + Vite provides the dashboard, and a loopback-only TypeScript service stores queues and run history in SQLite. No NestJS, WSL, or tmux is required.

## Run locally

Install Node.js 24 or later. From this folder in PowerShell or a Linux shell:

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Open http://127.0.0.1:4173. The SQLite database lives under the ignored `data/` directory. Use fictional data in this pilot.

## Private cloud deployment

To run the dashboard and queues without an always-on PC, see [Cloudflare deployment](docs/cloudflare-deployment.md). The desktop command runner stays local.

## Release and handoff

Start with the [release and handoff guide](docs/release-handoff.md) for verified workflows, clean-install and browser checks, operator transfer, and open public-launch gates. The hosted workspace remains private.

## What works

- Separate Sales and Engineering queues with their own intake.
- Explicit Sales-to-Engineering handoff: copy a request once, with a link to the original.
- Agent desks show each role’s saved inbox, last action, handoffs and evidence.
- Run activity shows saved Sales-to-Engineering handoffs and completed Browser QA runs with downloadable results.
- A separate workflow lab visualizes simulated team events and demonstrates quota handoff, warnings, uncertain writer state, and failed test gates.
- Unit tests cover queue independence, duplicate handoffs, and failover/release rules. GitHub Actions is configured for Windows and Linux.

The lab is a simulation, not production automation. Engineering can run opt-in repository checks and request a local Codex proposal for Browser QA. CRM, team authentication, production deployments, and live outreach are not implemented. See the [product plan](docs/product-plan.md) for scope, security boundaries, and release criteria.

## Browser QA example

See [Browser QA](examples/browser-qa/README.md) for a standalone Playwright crawler, a deliberate failure fixture, and a repeatable Agent Office Sales-to-Engineering product smoke test. The browser checks work without API keys; optional test planning uses a signed-in Codex CLI.

## Engineering runner

Use the [Engineering runner](docs/engineering-runner.md) to run fixed tests in an isolated Git worktree or request a reviewable Browser QA patch from a signed-in Codex CLI. Agent Office does not apply, push, or deploy proposed changes.
