# ADR-011: OpenCode Plugin Support via Wrapper Architecture

## Status

Accepted

## Context

TDD Guard currently supports only Claude Code as an AI coding assistant. The plugin system is wired directly into Claude Code's hook format — hooks receive and produce Claude Code JSON payloads, and configuration is loaded from `.claude/` directories. This makes TDD Guard unusable for users on other AI coding tools, including OpenCode, which has its own in-process JS/TS plugin system and a different hook event model.

OpenCode users have asked for the same TDD enforcement guarantees. Building a second validation engine from scratch would duplicate the prompts, models, contracts, and processors in `src/validation/`. Maintaining two engines would also drift over time and erode the single source of truth for TDD rule evaluation.

OpenCode's plugin surface is sufficiently different from Claude Code's hooks that the two integrations cannot share code at the plugin layer. OpenCode uses TypeScript handlers invoked in-process during events like `tool.execute.before`, while Claude Code uses out-of-process hooks reading JSON on stdin. Their event names, payload shapes, and patch formats also differ — for example, Claude Code's `apply_patch` tool is not present in OpenCode.

## Decision

We will add an OpenCode plugin that delegates all validation work to the existing `tdd-guard` CLI as a subprocess. The wrapper translates OpenCode plugin events into the Claude Code hook format that `tdd-guard` already understands, spawns `npx tdd-guard@latest` with the translated payload on stdin, and maps the CLI's stdout back into OpenCode's response shape.

The plugin lives at `plugin-opencode/` and ships as a `.opencode/` directory that users copy into their project root, mirroring the existing `plugin/` Claude Code plugin layout.

Hook event mapping:

| OpenCode event | Claude Code event | Purpose |
| --- | --- | --- |
| `tool.execute.before` | `PreToolUse` | Validate file mutations before they apply |
| `tool.execute.after` | `PostToolUse` | Run lint checks after edits |
| `chat.message` | `UserPromptSubmit` | Handle `tdd-guard on/off` commands |
| `session.created` | `SessionStart` | Initialize session state |

The wrapper is also responsible for translating tool-specific payloads. The `apply_patch` tool — which is Claude Code-specific — is converted into the equivalent Claude Code `Write`/`Edit` hook inputs that the validator already expects. No validation logic is reimplemented in the plugin.

Environment variables required by `tdd-guard` (notably `CLAUDE_PROJECT_DIR`) are set by the plugin before each subprocess invocation, since OpenCode does not provide them natively. A `TDD_GUARD_OPENCODE` flag is also exported so the CLI can detect that it was launched from the OpenCode wrapper and skip Claude Code-specific assumptions where they would otherwise leak into error messages or log output.

## Consequences

### Positive

- **No validation logic duplication.** Prompts, models, contracts, and processors in `src/validation/` remain the single source of truth for TDD rule evaluation.
- **Single bug surface.** Fixes to validation, linting, or session management automatically apply to both Claude Code and OpenCode users without a second implementation to maintain.
- **Cheap onboarding for additional tools.** Future wrappers for other AI coding assistants only need to translate events in and out — the validation core stays untouched.

### Negative

- **Subprocess spawn overhead per hook.** Each OpenCode hook event pays the cost of starting a Node.js process and running `npx`. For chat-heavy sessions this is noticeable and may need to be mitigated later (for example, by keeping a long-lived daemon).
- **Format translation is required at the boundary.** OpenCode tool payloads — including `apply_patch` — must be converted into Claude Code's hook input format before being handed to `tdd-guard`, and the CLI's response must be converted back into OpenCode's response shape. This translation layer is a new source of bugs that does not exist in the Claude Code path.
- **Coupling to Claude Code's internal payload format.** The wrapper depends on the same input/output shapes that `tdd-guard` parses today. Changes to the CLI's wire format will require coordinated updates in the OpenCode wrapper.
- **`CLAUDE_PROJECT_DIR` is a leaky abstraction.** The variable name is Claude-Code-specific but is reused for OpenCode sessions because the CLI already trusts it. This will need a rename or an alias once a second tool ships.

### Neutral

- The `tdd-guard` npm package continues to be the distribution channel for the validation core. OpenCode users get the same CLI as Claude Code users.
- `plugin-opencode/` is added as a sibling to `plugin/` rather than inside it, keeping the two plugin formats — Claude Code's directory of hooks and OpenCode's in-process TypeScript plugin — physically separate.
