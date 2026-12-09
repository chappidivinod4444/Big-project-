# Engineering runner

The Engineering workspace can run the fixed Agent Office tests on a committed Git snapshot. It also exposes an optional, separate Codex proposal action for the Browser QA example. A proposal never counts as test evidence or release approval.

## Start locally

Use a trusted Git clone with Node.js 24 or later and Git available on the system path.

```sh
npm ci
npm run build
npm run start:engineering
```

Open the loopback address printed by the app. In Engineering, create or select a work item and choose **Run repository checks**. Agent Office checks out the current committed `HEAD` in a temporary detached worktree and runs a fixed Node test command. The result records the Git commit and process exit code. It does not test uncommitted changes or run a command supplied by the browser.

## Ask Codex for a proposed Browser QA change

Sign into the native Codex CLI using ChatGPT on the computer running Agent Office. Set `AGENT_OFFICE_CODEX_EXECUTABLE` to the absolute path of that executable before starting the app. On Windows this must be the native executable, not an npm `.cmd` shim. Codex must have writable runtime state and be able to start its native sandbox. A managed cloud sandbox that prevents nested Codex sessions cannot run this mode; use a supported, signed-in host without disabling its sandbox.

Create a work item containing the approved Browser QA change, then choose **Ask Codex for a Browser QA patch**. This shares the approved task details with the configured Codex account. Use public or synthetic task data at this stage. The app passes no API key to Codex. The worker runs in a separate worktree and changes are checked against the `examples/browser-qa/` boundary. A valid text diff is saved as a patch in the private local data directory, not applied or pushed. Read and test it manually before deciding whether to ship it.

A quota error does not start another provider. An unavailable or incomplete model run is recorded as blocked, not as done. If a process timed out, confirm it stopped before manually cleaning up the retained worktree. The app does not authorize commits, production deployment, or customer outreach.
