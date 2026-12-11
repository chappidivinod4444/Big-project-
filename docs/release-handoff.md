# Agent Office: release and owner handoff

**Release tier: private pilot. Public launch is not approved or verified.** The current product is a private workspace plus a local Engineering runner and an independent Browser QA tool. A working dashboard, published URL, or green build does not make it a multi-tenant enterprise service. Keep real customer data, outreach, billing, and unattended production actions out of this pilot.

## Start here

1. Clone the trusted repository at the reviewed main commit. Install Node.js 24 LTS and Git on native Windows or Linux.
2. From the repository root, run the commands below. They work in PowerShell or a Linux shell. For an independent Browser QA check, its example folder can also be installed and run on its own; only the Agent Office product smoke needs the whole repository.
3. Open [local Agent Office](http://127.0.0.1:4173) after `npm start`. Keep the loopback service local. Use disposable fictional work items. The default local SQLite data lives outside source control in `data/`; set `AGENT_OFFICE_DATA_DIR` to a separate directory for a trial. Do not use a live database for acceptance tests.
4. Use the [Engineering runner guide](engineering-runner.md) only after reviewing the checkout and trusting what it may execute. A signed-in Codex CLI is optional; the default UI and browser checks do not require an AI API key.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run build:cloudflare
npm ci --prefix examples/browser-qa
npm --prefix examples/browser-qa test
npm --prefix examples/browser-qa exec -- playwright install --only-shell chromium
npm run test:release-browser
npm --prefix examples/browser-qa run test:browser-evidence
npm start
```

After reviewing the exact checked-out source, add `-- --with-engineering-checks` to the product browser smoke to verify the fixed local repository test suite, exact revision and persisted run result. This opt-in uses a Git worktree and does not invoke Codex. On a clean Linux CI image, the Playwright install may also need `--with-deps`. The two browser smoke commands use Chromium, isolated loopback servers, and disposable data. They do not sign into Codex, use customer records, or change a cloud workspace. [Exact revision CI evidence](https://github.com/chappidivinod4444/Big-project-/actions/workflows/ci.yml?query=branch%3Amain) should be checked before promotion; a green run on a different revision is not evidence for this one.

## Tested versus not tested

| Area | Supported by this pilot | What remains unverified or unsupported |
| --- | --- | --- |
| Sales and Engineering | Independent intake, explicit approval before copying a Sales request, one linked Engineering item, recorded receipt after save | Reply/decision back to Sales, assigned owners and SLAs, CRM actions, and named multi-user approvals |
| Queue recovery | Drafts stay intact when switching desks or going Back in the same tab. An unconfirmed save offers a return link and retries the same request without an automatic resubmission | Reloading or closing the tab can remove the draft; check the queue before entering it again. Drafts are not stored across tabs or devices |
| Engineering execution | Local opt-in repository checks and review-only Codex proposals scoped to Browser QA | Hosted execution, durable in-progress tracking across sessions, real cross-model quota recovery, and proof that a proposed patch passed independently |
| Browser QA | Owned loopback web apps; read-only crawl, reviewed scripted journeys, saved JSON/Markdown/screenshots, explicit unfinished and failed exits | Arbitrary hosted/authenticated apps, native desktop/mobile applications, complete coverage of every state, and automated vulnerability testing |
| QA archive | Historical evidence with expected demo outcomes and actual per-step outcomes; exportable JSON | Archived reports are not current release or live job results; the archive does not schedule work |
| Hosted identity | A password-gated single private workspace; separate version staging and manual cutover | Multiple users/tenants, per-person access, roles, MFA/SSO, per-customer data lifecycle and security audit evidence |
| Platforms | Windows and Linux are CI targets. The browser smoke exercises the real local service and the built Worker with a disposable SQLite adapter | Native product installer, physical mobile/assistive-technology coverage, signed-in Codex runs on both OSs, and a Cloudflare D1 disaster-recovery drill |

For Browser QA, a clean page-limited crawl exits **3 / INCOMPLETE** rather than pass. An observed problem stays **1 / FAIL** even when other pages were not reached. The output folder must be new or empty, and the runner will refuse to add a second run to it. A successful run only describes the checks that were performed.

## Release checklist

- **Evidence:** Record the exact commit SHA, test run and jobs, browser suite, whether data was synthetic, known defects, and output links. The release smoke must exercise independent queues, save acknowledgement recovery after switching desks at desktop and phone widths, the approved handoff, reload/restart persistence, mobile-width report layout and private asset/API access. A blocked or not-run item has no passing evidence.
- **Cloudflare:** Follow [Cloudflare deployment](cloudflare-deployment.md) in the owning account. Confirm the staged version is from the tested main commit; record the Build ID and Worker version ID separately. Compare the staged and active versions' exact `DB` bindings before switching. Record the full active version ID as the code rollback target. Keep previews and production auto-publishing off. The normal stage script only uploads a version.
- **Go live only with the operator's approval:** Promote that exact staged version. Verify in a fresh browser that signed-out HTML, an asset, and the work API are blocked; verify the new login, the expected version, and that a known existing record still appears. If the wrong database or sign-in appears, stop writes and use the recorded prior Worker version to roll back. A Worker rollback is not a D1 restore.
- **Recovery:** Test two operations with fictional data. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/#restore-a-database) overwrites its target, so record a bookmark and restore only a disposable D1. Separately, test portability by [exporting SQL and importing into a second disposable D1](https://developers.cloudflare.com/d1/best-practices/import-export-data/). For both drills, record recovery time and verify row counts and linked records. Neither drill belongs on production. Do not change Basic Auth to Access in place: the storage identity differs and requires an explicitly tested migration.
- **Transfer:** Name the successor and obtain owner approval for GitHub and Cloudflare access, using scoped named accounts wherever available. Confirm they can sign in, review the active Worker, and carry out the rollback runbook. Transfer or rotate the app secret through an agreed secure channel, then revoke former operator access deliberately. Keep tokens, raw env files, passwords, deploy hooks, private logs and database dumps out of the repo and handoff.
- **Operations:** Assign a release owner and backup, support contact, security-reporting channel, incident escalation and recovery targets. Verify repository ownership, license, and data terms before external distribution. A GitHub transfer can carry webhooks, secrets, and deploy keys; review those deliberately instead of treating transfer as a clean install. See [GitHub's transfer checklist](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository).

## Competitive cross-check (Dec 11, 2026)

| Product | Capabilities already on the market | Implication for Agent Office |
| --- | --- | --- |
| [Paperclip](https://github.com/paperclipai/paperclip#features) | Organizational roles, agents, budgets, review and audit history | A visual agent desk is not a differentiator by itself. Preserve durable, reviewable ownership and actions. |
| [Replit Missions](https://replit.com/missions) | Goal-based work across roles, bounded scope, review controls, and sales use cases | Independent Sales and Engineering need a demonstrably closed handoff, not just two names in the UI. |
| [Emergent](https://help.emergent.sh/custom-agents) | Specialized testing and publishing agents and visible logs | Show exact provenance for each actual run and distinguish recorded results from simulations. |
| [Orchestrator](https://github.com/OrchestratorInc/agent-orchestrator/releases) | Local coding-agent tooling with published Windows and Linux builds | Native install, verified recovery, clear model prerequisites, and trustworthy artifacts set the bar for local operation. |

The proposed angle is **independent Sales work → approved Engineering handoff → revision-bound independent QA evidence → human-approved release**, with an optional local runner. That is a positioning hypothesis, not a claim that no competitor can match it.

## Gates before a public launch

1. Complete the closed Sales-to-Engineering loop with named decision-makers, permission checks, time-stamped decisions, and an audit trail.
2. Add per-person sign-in and revocation, tenant separation, roles, least privilege, data export/deletion, privacy terms, and security review. The current shared password is not an enterprise access model.
3. Attach real evidence to exact work items and revisions; distinguish incomplete, interrupted, proposed, verified, and released states. Verify handoff after quota or interruption without silently losing edits or auto-running a second model. This is not yet implemented as a production feature.
4. Prove clean native Windows/Linux onboarding with a real approved runner, rollback and separate data restoration, accessibility beyond the responsive smoke, an audited toolchain, and an operator support drill.

Do not call these gates complete without the named evidence. The current main build is suitable for an operator to evaluate as a **private pilot**, not for unrestricted public onboarding.
