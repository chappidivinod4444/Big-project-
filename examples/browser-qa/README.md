# Browser QA example

A local Playwright runner that discovers visible links, walks an approved demo app, and produces reports and screenshots. Browser checks do not require model access, internet access to an app, or an AI API key.

## Workflow

1. Start an app you own in a disposable local test environment.
2. Point the runner at an explicit loopback URL. It visits rendered same-origin links, up to 30 pages, and optionally checks named navigation buttons inside a navigation landmark.
3. Review HTTP responses, visible page headings, uncaught browser errors, and horizontal overflow at a 390px viewport.
4. Read `report.md` or `report.json` and inspect the local screenshots. A failing crawl exits with code 1.
5. Optionally ask the installed Codex CLI for a follow-up test plan. The runner sends only route paths, HTTP statuses, failed check categories, and your goal. It does not send titles, HTML, raw browser messages, or screenshots. Review the plan; its instructions are never executed by the runner.

This is functional UI QA, not a security scanner or a substitute for scripted business-process tests. The generic crawler blocks cross-origin traffic, WebSockets, non-read HTTP methods, downloads, and server redirects. It does not fill forms or click unlisted buttons. Use fictional data: same-origin GET routes in the app must be safe, and local screenshots can contain whatever the app renders. Third-party assets or CDN-dependent apps may not render fully in this intentionally restricted mode.

## Run on Windows or Linux

Use Node.js 24 or later. From this example folder:

```sh
npm ci
npx playwright install chromium
npm test
npm run demo
```

The demo starts two temporary applications, confirms the healthy fixture passes, and confirms the broken fixture fails for known defects. The demo command itself succeeds when both outcomes are as expected. Reports appear in `output/demo/`.

Run against Agent Office itself from the repository root:

```sh
npm ci
npm run build
npm ci --prefix examples/browser-qa
npm exec --prefix examples/browser-qa -- playwright install chromium
npm --prefix examples/browser-qa run agent-office
```

That smoke test writes only fictional data to a temporary database and stops the app afterward. It creates a Browser QA product request in Sales, approves one linked Engineering item, then crawls the Overview, Sales, Engineering, and Workflow lab views. This workflow is exercised by the test harness, not run autonomously by the Agent Office UI.

For another local application, start it yourself and run from this example folder:

```sh
npm run crawl -- --url http://127.0.0.1:4173 --nav Sales --nav Engineering --out output/agent-office-manual
```

Omit `--nav` for ordinary websites with links. Supply only known, read-only navigation buttons. A bounded run marked incomplete means more routes were discovered than the configured page limit.

## Optional Codex planning, no API key

Use a [Codex CLI signed into ChatGPT](https://learn.chatgpt.com/docs/auth?surface=cli) with a writable local Codex state directory. Check with `codex login status`. The runner invokes a read-only, ephemeral `codex exec` turn, without OpenAI or Codex API-key environment variables, and saves a validated `codex-plan.json`. You may need to set `QA_CODEX_EXECUTABLE` to the full native `codex.exe` path on Windows if your `codex` command resolves to an npm `.cmd` shim.

```sh
npm run demo -- --codex
```

The optional plan can also be requested on a specific crawl with `--codex --goal "Check the Orders flow on mobile"`. If planning fails, the browser report is still written. The live planner was not verified on the test cloud host; its Codex CLI sign-in was present, but its initialized state was read-only.

## Cloud verification

| Run | Observed |
| --- | --- |
| Healthy Northstar Orders demo | 3 routes, 0 findings |
| Deliberately broken fixture | 4 routes, 4 findings: HTTP 404, missing heading, uncaught JavaScript error, and mobile overflow |
| Agent Office product flow | Sales intake and one approved Engineering handoff, then all 4 views passed |
| Automated checks | 7 Agent Office tests and 4 crawler/planner-guard tests passed |

These results are from a real Chromium browser. The synthetic defects exist only in the isolated demo fixture. No production application or real customer data was touched.

## Scripted browser journeys

The journey runner is separate from the read-only crawler. It runs a small, **operator-authored** JSON sequence of `goto`, `fill`, `click`, `expectVisible`, `expectText`, and `reload` steps. Controls are addressed by exact labels or accessible roles and names. It does not execute arbitrary scripts, CSS selectors, or instructions produced by a model.

```sh
npm ci
npx playwright install chromium
npm run journey:demo
```

The example starts disposable loopback fixtures and checks all three cases:

| Case | Expected outcome |
| --- | --- |
| Healthy fixture | Saves a note and proves it is still visible after a reload. |
| Persistence regression | The UI reports success, but the journey fails when the note disappears after reload. |
| Unapproved write | The browser blocks the POST, the journey fails, and no note is saved. |

The demo exits successfully only when all three outcomes match. It writes `journey.json`, `journey.md`, and a screenshot for each case under `output/journey-demo/`.

For an app you own, write a matching plan using [the example JSON](journeys/save-note.json), start an isolated local test instance with fictional data, then run:

```sh
npm run journey -- --url http://127.0.0.1:4173 --plan path/to/your-journey.json --out output/your-journey
```

If the test must write data, add each exact POST endpoint to `allowedWrites` and pass `--allow-writes` intentionally. Other write methods, cross-origin requests, and redirects remain blocked. The app must use disposable data, and cleanup of a custom fixture is the operator's responsibility. Exit codes: 0 for pass, 1 for a failed journey, and 2 for setup or input errors. The ordinary `crawl` command remains read-only.

This is a focused local Chromium runner, not general production automation. It does not log into third-party apps or accept open-ended model instructions.
