# OpenCode Installation

This guide covers installing the OpenCode variant of TDD Guard. For Claude Code, see the [main installation guide](installation.md).

## Prerequisites

- [OpenCode](https://opencode.ai) installed
- Node.js 22+
- Bun (bundled with OpenCode)
- A supported test framework (Vitest, Jest, Storybook, pytest, PHPUnit, Go, Rust, RSpec, Minitest)

## Quick Install

Copy the `plugin-opencode/` directory contents into your project root:

```bash
cp -r plugin-opencode/.opencode ./
```

This places the OpenCode plugin (a plugin file and the `/tdd-guard-setup` command) into `.opencode/` at your project root.

## Dependency Setup

The plugin references its runtime dependencies via `.opencode/package.json`. After copying, install them with Bun:

```bash
cd .opencode && bun install
```

Then restart OpenCode so the new plugin and its commands are picked up.

## Initial Setup

In OpenCode, run the setup command:

```
/tdd-guard-setup
```

The setup command detects your test framework, installs the matching reporter, and writes `.claude/tdd-guard/config.json` with the project-specific configuration.

## Verification

Start a new OpenCode session in your project and attempt a trivial file edit. TDD Guard should validate the change. If you need to disable enforcement temporarily, send `tdd-guard off` in the chat; re-enable with `tdd-guard on`.

## Manual Configuration

For project-specific settings, see [Configuration](configuration.md). OpenCode uses the same `.tdd-guard/` data directory and the same environment variables as Claude Code, with `CLAUDE_PROJECT_DIR` set automatically by the plugin.

## Troubleshooting

- **Setup skill not visible**: Restart OpenCode after copying the plugin and running `bun install`.
- **Reporter not detected**: Confirm the matching reporter package is installed for your test framework (see the [main installation guide](installation.md)).
- **Hooks not firing**: Verify that `.opencode/plugins/tdd-guard.ts` is present.

## Updating

To update to a newer TDD Guard release, re-copy the plugin directory and run `bun install` again:

```bash
cp -r plugin-opencode/.opencode ./
cd .opencode && bun install
```