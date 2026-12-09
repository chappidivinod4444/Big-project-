# Product plan

## Product boundary

A local-first workspace for one company running Engineering and Sales. Each department can intake, prioritize, and carry out work without depending on the other. The shared leadership view sees only the data each role is allowed to see. Do not treat team roles as equivalent to human authorization.

| Department | Independent workflow | Cross-team interface |
|---|---|---|
| Sales | Lead intake, account research, qualification, draft follow-up, review queue | Submit an explicit product request with a customer problem and relevant evidence. Receive a release summary, not Engineering secrets. |
| Engineering | Repository intake, planning, implementation, QA, review, release | Accept an approved product request as a linked work item. Return scope, status, and verified release evidence. |
| Leadership | Objectives, priorities, approvals, budgets, exception review | Resolve tradeoffs; the owner can approve or stop consequential actions. |

### Security and workflow rules

- Department-level role assignments and least privilege; deliberate sharing through approved, typed actions, never unrestricted shared transcripts.
- Sales agents draft messages only until the user approves the recipient and the exact communication. Sales data must not be written into a public repository.
- One repository writer per work item. A quota warning is not a handoff. On a confirmed terminal quota rejection, wait for the first writer to stop and pass the branch/diff, agreed next action, and test state to one approved backup.
- A green model response is not a green build. Bind test evidence and release approval to the exact commit. Failed, missing, or stale evidence blocks release.
- Design for native Windows and Linux, including Unicode/spaces in paths, process cancellation, and identical acceptance tests. Do not assume WSL or tmux.

## Delivery order and exit criteria

1. **Local product slice (current).** Independent Sales and Engineering queues, an explicit linked handoff, SQLite persistence, and a separate simulation for orchestration policy. Test independent work, repeated handoffs, and release policy on both OSes.
2. **Engineering in a real repo.** Provider adapters with structured events, isolated worktrees, cancellation, real command exit codes, and test evidence. Prove the same-worktree recovery scenario on both platforms before adding more providers.
3. **Sales workflow.** CRM adapter, research and qualification, draft-only outreach, review history, and product requests with redaction controls. Validate from intake to approved draft without real customer messages.
4. **Release readiness.** Auth and scoped permissions, audit log, encrypted credential storage, backup/restore, cross-platform packaging, accessibility and integration testing, and operational runbooks. Independently review the threat model, cross-department data isolation, and failure paths before calling the product enterprise-ready.

## UI contracts

- A stable navigation hierarchy: Overview, Sales, Engineering, Workflow lab.
- Reuse form, table/list, empty, error and loading states. No control should imply a capability that is simulated or not yet built.
- Keyboard navigation and visible focus, readable density, responsive layout, and explicit wording at cross-team handoffs and approvals.
- The workflow lab is clearly separate from real saved work. Simulated checks cannot authorize a deployment.
