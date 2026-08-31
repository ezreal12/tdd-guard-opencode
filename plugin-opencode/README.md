# TDD Guard for OpenCode

OpenCode용 자동화된 Test-Driven Development enforcement 플러그인입니다.

OpenCode가 파일을 수정하려고 할 때, TDD Guard가 TDD 원칙 준수 여부를 검증하고, 테스트를 건너뛰거나 과도한 구현을 시도하는 작업을 차단합니다.

이 플러그인은 [`tdd-guard`](../) CLI를 서브프로세스로 호출하여 작동하므로, 검증/린트 로직을 OpenCode 플러그인 안에 다시 구현하지 않고 동일하게 유지됩니다.

## 설치

이 플러그인은 `tdd-guard` CLI를 의존성으로 사용합니다. 설치하기 전에 TDD Guard의 [시스템 요구사항](../README.md)이 충족되는지 확인하세요 (Node.js 22+, [지원되는 테스트 프레임워크](../reporters/)).

### 1. 플러그인 파일 복사

프로젝트 루트에 `.opencode/` 폴더를 만들고 `plugin-opencode/.opencode/` 안의 내용을 복사합니다:

```bash
mkdir -p .opencode/plugins
mkdir -p .opencode/commands
cp -r plugin-opencode/.opencode/plugins/* .opencode/plugins/
cp -r plugin-opencode/.opencode/commands/* .opencode/commands/
cp plugin-opencode/.opencode/package.json .opencode/package.json
cp plugin-opencode/.opencode/tsconfig.json .opencode/tsconfig.json
```

또는 (Bash가 있다면) `cp -r plugin-opencode/.opencode/. .opencode/`로 한 번에 복사할 수 있습니다.

### 2. 의존성 설치

OpenCode는 Bun 런타임에서 동작하므로 Bun 사용을 권장합니다:

```bash
cd .opencode && bun install
```

`bun`이 없다면 `npm install`도 동작합니다 (OpenCode는 `.opencode/package.json`을 직접 인식하지 않으므로, 의존성은 Bun이 플러그인을 로드할 때 자동으로 해결됩니다).

### 3. OpenCode 재시작

OpenCode 세션을 새로 시작하여 플러그인을 로드합니다.

### 4. 테스트 reporter 설치

OpenCode 채팅창에 다음 명령을 입력합니다:

```
/tdd-guard-setup
```

setup 명령이 프로젝트의 테스트 프레임워크를 감지하고 적절한 TDD Guard reporter 설치/설정을 안내합니다.

## 사용법

### 토글

채팅창에 다음을 입력하여 TDD Guard를 켜고 끕니다:

- `tdd-guard on` — 활성화
- `tdd-guard off` — 비활성화

이 명령은 [Claude Code용 플러그인](../plugin)과 동일한 방식으로 처리되며, `continue: false` 응답을 통해 세션을 멈추는 방식으로 동작합니다.

### 동작 방식

OpenCode가 다음 도구 호출을 수행할 때 플러그인이 개입합니다:

| OpenCode 도구         | 매핑되는 Claude Code 이벤트 | 설명                                                  |
|---------------------|--------------------------|-----------------------------------------------------|
| `tool.execute.before` (edit/write/apply_patch/todowrite) | `PreToolUse` | TDD 검증. 위반 시 도구 호출이 차단됨                          |
| `tool.execute.after` (모든 도구)                          | `PostToolUse` | 린트 검사. 새로운 린트 이슈가 감지되면 차단                       |
| `event` (`session.created`)                              | `SessionStart` | 세션 초기화, `.claude/tdd-guard/data` 디렉터리 준비             |
| `chat.message` (`tdd-guard on/off` 일치)                  | `UserPromptSubmit` | on/off 명령 처리 후 세션 종료                                |

각 이벤트는 Claude Code 훅 형식의 JSON 페이스트로 변환되어 `npx tdd-guard@latest`에 stdin으로 전달됩니다. CLI는 차단 결정(`decision: "block"` 또는 `continue: false`)만 stdout에 출력하므로, 플러그인은 해당 출력을 받았을 때만 throw하여 OpenCode 도구 호출을 막습니다.

### 환경 변수

플러그인은 다음 환경 변수를 자동으로 설정합니다:

- `CLAUDE_PROJECT_DIR=<worktree>` — TDD Guard CLI가 프로젝트 루트를 찾도록 합니다.

선택적으로 다음을 사용자 환경에 설정할 수 있습니다:

- `TDD_GUARD_BIN` — `npx tdd-guard@latest` 대신 사용할 실행 명령. 예: `TDD_GUARD_BIN="node /absolute/path/to/tdd-guard/dist/cli/tdd-guard.js"` 또는 `TDD_GUARD_BIN="tdd-guard"` (전역 설치 후).

## 설정

`CLAUDE_PROJECT_DIR`은 플러그인이 자동으로 설정하므로 별도 작업이 필요하지 않습니다. 추가 옵션(모델, 사용자 정의 규칙 등)은 [루트 설정 문서](../docs/configuration.md)를 참조하세요.

## 요구사항

- OpenCode (Bun 런타임 번들)
- Node.js 22+ (`tdd-guard` CLI가 사용)
- 지원되는 테스트 프레임워크 (vitest, jest, pytest, phpunit, go, rust, rspec, minitest, storybook)

## 디렉토리 구조

```
plugin-opencode/
├── .opencode/
│   ├── plugins/
│   │   └── tdd-guard.ts        # 메인 플러그인 (OpenCode가 로드)
│   ├── commands/
│   │   └── tdd-guard-setup.md  # /tdd-guard-setup 명령
│   ├── package.json            # @opencode-ai/plugin 의존성
│   └── tsconfig.json           # 타입 체크용 (선택)
├── README.md                   # 이 파일
└── LICENSE                     # MIT
```

## 문제 해결

### 플러그인이 로드되지 않음

- `.opencode/plugins/tdd-guard.ts`가 존재하는지 확인
- OpenCode 세션을 완전히 재시작 (TUI 종료 → 재실행)
- OpenCode 로그에 `@opencode-ai/plugin`을 찾을 수 없다는 오류가 있으면 `.opencode/package.json`의 의존성 설치 상태 확인

### TDD Guard가 호출되지 않음

- 프로젝트 디렉터리가 git 저장소인지 확인 (TDD Guard는 `.git`에서 위로 거슬러 올라가며 `.claude/tdd-guard`를 찾음)
- OpenCode 환경에서 `npx tdd-guard@latest`를 수동 실행해 보고 정상 동작하는지 확인

### "CLAUDE_PROJECT_DIR must contain the current working directory" 오류

플러그인이 `CLAUDE_PROJECT_DIR`을 `worktree`로 설정하므로, 서브프로세스의 cwd는 `worktree` 또는 그 하위 디렉터리여야 함. OpenCode의 `worktree` 파라미터가 절대 경로인지 확인.

### 차단 결정이 적용되지 않음

- TDD Guard CLI가 stdout으로만 차단 신호를 보냄
- 플러그인이 throw하면 OpenCode가 해당 도구 호출을 막음
- OpenCode 버전에 따라 throw가 "오류"로 표시될 수 있으나 도구 호출은 실행되지 않음

## 자세한 내용

- [루트 README](../README.md)
- [설치 가이드](../docs/installation.md)
- [설정 옵션](../docs/configuration.md)
- [사용자 정의 규칙](../docs/custom-instructions.md)
- [Claude Code용 플러그인](../plugin/README.md) (동일한 검증 로직 사용)