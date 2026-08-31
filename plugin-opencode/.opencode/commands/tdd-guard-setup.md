---
description: Configure TDD Guard for the current project (detect test framework, install reporter, write config)
---

You are running the TDD Guard setup workflow for an OpenCode project.

Follow these steps in sequence. Do not skip steps. Use the available tools to inspect the project and ask the user only when a decision cannot be inferred from the codebase.

## 1. Detect the test framework

Scan the project root for the following markers and pick the highest-priority framework you find:

| Marker file / dependency                             | Reporter                          |
|--------------------------------------------------|-----------------------------------|
| `vitest.config.*`, `vite.config.*` with vitest, dependency `vitest` | `tdd-guard-vitest` (npm) |
| `jest.config.*`, dependency `jest`               | `tdd-guard-jest` (npm)            |
| `pytest.ini`, `pyproject.toml` with pytest, `conftest.py` | `tdd-guard-pytest` (pip) |
| `phpunit.xml*`, composer dependency `phpunit/phpunit` | `tdd-guard-phpunit` (composer) |
| `go.mod` with `_test.go` files                   | `tdd-guard-go` (go install)       |
| `Cargo.toml` with `#[test]` or `#[cfg(test)]`   | `tdd-guard-rust` (cargo install)  |
| `.rspec`, `Gemfile` with `rspec`                 | `tdd-guard-rspec` (gem)           |
| `Minitest` references in `Gemfile`               | `tdd-guard-minitest` (gem)        |
| `storybook` config + test-runner                 | `tdd-guard-storybook` (npm)       |

If multiple frameworks are detected, ask the user which one to configure.

If no framework is detected, report the situation clearly and stop.

## 2. Install the reporter

Install the matching reporter using the package manager appropriate for the language:

- npm project: `npm install --save-dev tdd-guard-<framework>`
- pip project: `pip install tdd-guard-<framework>`
- gem project: add to `Gemfile` and run `bundle install`
- go project: `go install github.com/nizos/tdd-guard/reporters/go/cmd/tdd-guard-go@latest`
- rust project: `cargo install tdd-guard-rust`
- composer project: `composer require --dev nizos/tdd-guard-phpunit`

Wire the reporter into the test configuration following the instructions printed by the reporter install or referenced from <https://github.com/nizos/tdd-guard>.

## 3. Write the TDD Guard config

Create (or update) `.claude/tdd-guard/config.json` (the location TDD Guard writes to) with sensible defaults. At minimum include:

```json
{
  "model": "claude-sonnet-4-6",
  "testCommand": "<the command the user runs to execute their test suite>"
}
```

If the user has an existing `instructions.md` they want TDD Guard to respect, place it at `.claude/tdd-guard/instructions.md`.

## 4. Verify the setup

Run the project's test suite once with the reporter enabled and confirm `.claude/tdd-guard/data/test.json` is produced. If not, re-check the reporter wiring.

Tell the user when setup is complete and remind them to restart OpenCode so the plugin loads.