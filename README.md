# TDD Guard (OpenCode fork)

Last updated: 2026-12-20

> **Fork note**: 이 저장소는 [nizos/tdd-guard](https://github.com/nizos/tdd-guard)를 기반으로 OpenCode 플러그인 지원을 추가한 포크입니다. OpenCode용 플러그인과 `/tdd-guard-setup` 명령은 `plugin-opencode/`에 있으며, OpenCode 이벤트를 Claude Code 훅 형식으로 변환해 `tdd-guard` CLI를 서브프로세스로 호출하는 래퍼(wrapper) 방식으로 동작합니다. 원문 README의 핵심 내용과 attribution은 아래에 그대로 보존했습니다.

OpenCode에서 파일 수정 시 TDD(Test-Driven Development) 원칙 준수 여부를 검증하고, 테스트를 건너뛰거나 과도하게 구현하려는 도구 호출을 차단하는 도구입니다.

## 주요 기능 및 용도

- **Test-First 강제** — 실패하는 테스트 없이 구현하는 행위 차단
- **최소 구현** — 현재 테스트 요구사항을 넘는 코드 방지
- **Lint 연동** — 린트 규칙으로 리팩터링 강제
- **OpenCode 지원** — `plugin-opencode/`의 플러그인과 `/tdd-guard-setup` 명령 제공
- **Claude Code 지원** — upstream의 `plugin/` 및 marketplace 설치 방식 유지
- **세션 제어** — 채팅에서 `tdd-guard on` / `tdd-guard off`로 활성화·비활성화
- **다국어 테스트 reporter** — `reporters/` 아래 언어별 reporter 제공

## OpenCode 사용법

저장소에서 `plugin-opencode/.opencode`를 프로젝트 루트로 복사한 뒤 의존성을 설치하고 OpenCode를 재시작합니다.

```bash
cp -r plugin-opencode/.opencode ./
cd .opencode && bun install
```

OpenCode 채팅에서 setup 명령을 실행합니다.

```
/tdd-guard-setup
```

동작 방식 요약:

- `tool.execute.before`(edit/write/apply_patch/todowrite) → `PreToolUse`로 매핑되어 TDD 검증 후 위반 시 차단
- `tool.execute.after`(모든 도구) → `PostToolUse`로 매핑되어 린트 검사
- `event`(`session.created`) → `SessionStart`로 매핑되어 `.claude/tdd-guard/data` 준비
- `chat.message`에서 `tdd-guard on/off` 처리

플러그인은 `CLAUDE_PROJECT_DIR=<worktree>`와 `TDD_GUARD_OPENCODE=1`을 설정하고, 기본적으로 `npx tdd-guard@latest`를 호출합니다. 다른 실행 명령은 `TDD_GUARD_BIN` 환경 변수로 지정할 수 있습니다. 세부 내용은 [docs/opencode.md](docs/opencode.md)와 [plugin-opencode/README.md](plugin-opencode/README.md)를 참고하세요.

## 저장소 구조

```
plugin-opencode/        OpenCode 플러그인 및 /tdd-guard-setup 명령
  .opencode/plugins/tdd-guard.ts
  .opencode/commands/tdd-guard-setup.md
plugin/                 Claude Code 플러그인 (hooks, skills)
src/                    메인 CLI 애플리케이션 (hooks, validation, config 등)
reporters/              언어/프레임워크별 테스트 reporter
  dotnet, go, jest, junit5, minitest, phpunit, pytest, rspec, rust, storybook, vitest
test/                   테스트 스위트
docs/                   설치·설정·OpenCode 문서
```

## 요구사항 및 주의사항

- Node.js 22+ (`package.json`의 `engines.node` 기준)
- 지원 테스트 프레임워크 중 하나의 reporter 설정 필요 (Vitest, Jest, Storybook, pytest, PHPUnit, Go, Rust, RSpec, Minitest 등)
- OpenCode 플러그인을 복사한 뒤에는 OpenCode 세션을 재시작해야 로드됨
- OpenCode 환경에서는 `TDD_GUARD_BIN`으로 로컬 `tdd-guard` 실행 경로를 지정할 수 있음 (예: `tdd-guard` 전역 설치 후 `TDD_GUARD_BIN=tdd-guard`)
- TDD Guard 훅은 사용자 권한으로 실행됨

---

## Upstream README (nizos/tdd-guard)

[![npm version](https://badge.fury.io/js/tdd-guard.svg)](https://www.npmjs.com/package/tdd-guard)
[![npm downloads](https://img.shields.io/npm/dt/tdd-guard)](https://www.npmjs.com/package/tdd-guard)
[![CI](https://github.com/nizos/tdd-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/nizos/tdd-guard/actions/workflows/ci.yml)
[![Security](https://github.com/nizos/tdd-guard/actions/workflows/security.yml/badge.svg)](https://github.com/nizos/tdd-guard/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> [!IMPORTANT]
> **TDD Guard grew into [Probity](https://github.com/nizos/probity)**: the same
> TDD enforcement, now for Claude Code, Codex, and GitHub Copilot CLI, with
> more reliable validation and no test reporters to set up. New projects should
> start there. TDD Guard remains maintained for the projects that rely on it.

Automated Test-Driven Development enforcement for Claude Code and OpenCode.

<p align="center">
  <img src="docs/assets/tdd-guard-demo.gif" alt="TDD Guard blocking TDD violations" width="1200">
</p>

TDD Guard ensures Claude Code follows Test-Driven Development principles. When your agent tries to skip tests or over-implement, TDD Guard blocks the action and explains what needs to happen instead.

### Features

- **Test-First Enforcement** - Blocks implementation without failing tests
- **Minimal Implementation** - Prevents code beyond current test requirements
- **Lint Integration** - Enforces refactoring using your linting rules
- **Customizable Rules** - Adjust validation rules to match your TDD style
- **Flexible Validation** - Choose faster or more capable models for your needs
- **Multi-tool Support** - Works with Claude Code and OpenCode
- **Session Control** - Toggle on and off mid-session

### Getting Started

#### Requirements

- Node.js 22+
- A supported test framework (Vitest, Jest, Storybook, pytest, PHPUnit, Go, Rust, RSpec, Minitest)

#### Installation

##### Claude Code

Open Claude Code in your project and run:

1. `/plugin marketplace add nizos/tdd-guard`
2. `/plugin install tdd-guard@tdd-guard`
3. `/tdd-guard:setup`

This adds the marketplace, installs the plugin, and configures the test reporter for your project. You may need to restart your terminal session or IDE extension for the setup skill to appear. For manual installation and configuration, see the [installation guide](docs/installation.md).

##### OpenCode

Copy the OpenCode plugin from this repository to your project:

```bash
cp -r plugin-opencode/.opencode ./
```

Then run the setup command in OpenCode:

```
/tdd-guard-setup
```

For detailed setup instructions, see the [OpenCode installation guide](docs/opencode.md).

### Configuration

- [Custom instructions](docs/custom-instructions.md) - Customize TDD validation rules
- [Lint integration](docs/linting.md) - Automated refactoring support
- [Strengthening enforcement](docs/enforcement.md) - Prevent agents from bypassing validation
- [Ignore patterns](docs/ignore-patterns.md) - Control which files are validated
- [Validation Model](docs/validation-model.md) - Choose faster or more capable model
- [All settings](docs/configuration.md) - Complete settings documentation

### Security

TDD Guard hooks run with your user permissions. We maintain automated security scanning, dependency audits, and welcome source code review. See [Claude Code's security considerations](https://docs.anthropic.com/en/docs/claude-code/hooks#security-considerations) for more on hook safety.

### Development

#### Contributing

Contributions are welcome! See the [contributing guidelines](CONTRIBUTING.md) to get started.

**Contributors:**

- Python/pytest support: [@Durafen](https://github.com/Durafen)
- PHP/PHPUnit support: [@wazum](https://github.com/wazum)
- Rust/cargo support: [@104hp6u](https://github.com/104hp6u)
- Go support: [@sQVe](https://github.com/sQVe), [@wizzomafizzo](https://github.com/wizzomafizzo)
- Storybook support: [@akornmeier](https://github.com/akornmeier)
- Ruby/RSpec & Minitest support: [@Hiro-Chiba](https://github.com/Hiro-Chiba)

### Support

- [Discussions](https://github.com/nizos/tdd-guard/discussions) - Ask questions and share ideas
- [Issues](https://github.com/nizos/tdd-guard/issues) - Report bugs and request features

### License

[MIT](LICENSE)
