# OpenCode 지원 추가 작업 내역

이 문서는 TDD Guard에 OpenCode 지원을 추가한 작업의 전체 내역을 기록합니다.

## 작업 개요

| 항목 | 내용 |
|------|------|
| 시작일 | 2026-08-31 |
| 기반 프로젝트 | [nizos/tdd-guard](https://github.com/nizos/tdd-guard) |
| 작업 저장소 | [ezreal12/tdd-guard-opencode](https://github.com/ezreal12/tdd-guard-opencode) (private) |
| 작업자 | ezreal12 |
| 작업 환경 | opencode (Windows, bun 1.4.0, node v24.19.0) |
| 작업 방식 | 서브에이전트 병렬 디스패치 |

## 목표

Claude Code는 지원하지만 OpenCode는 지원하지 않는 TDD Guard에 OpenCode 지원을 추가하여, OpenCode 사용자가 동일한 TDD enforcement를 받을 수 있도록 한다.

## 조사 결과

### 1. TDD Guard 현황 분석

TDD Guard는 Claude Code의 hook 시스템(`.claude/settings.json`에 등록된 stdin/stdout JSON RPC)을 통해 동작한다. 핵심 구조:

- **`src/cli/tdd-guard.ts`** — CLI 진입점, stdin으로 hook data 수신
- **`src/hooks/processHookData.ts`** — 이벤트 라우터 (PreToolUse, PostToolUse, SessionStart, UserPromptSubmit)
- **`src/validation/`** — AI 모델 호출 및 TDD 검증 로직
- **`src/contracts/schemas/toolSchemas.ts`** — tool_name 변환 규칙 (`Edit`, `Write`, `MultiEdit`, `TodoWrite`)
- **`plugin/`** — Claude Code용 plugin (`hooks.json`, `skills/setup/SKILL.md`)
- **`Config.CLAUDE_PROJECT_DIR`** — 프로젝트 루트 결정

### 2. OpenCode plugin 시스템 분석

공식 문서(`https://opencode.ai/docs/plugins/`) 및 GitHub 소스(`anomalyco/opencode@dev`)에서 다음을 확인:

- OpenCode는 **in-process TypeScript plugin** 방식 (Claude Code와 달리 외부 프로세스 X)
- Plugin은 `.opencode/plugins/*.ts`에서 로드되거나 npm 패키지로 설치 가능
- Bun 런타임에서 실행 (TypeScript 직접 실행 가능)
- Hook 시그니처: `(input, output) => Promise<void>`, throw로 차단
- 주요 hook 이벤트:
  - `tool.execute.before` (도구 실행 전) — throw로 차단 가능
  - `tool.execute.after` (도구 실행 후)
  - `chat.message` (사용자 prompt)
  - `event` (pub/sub, `session.created` 등)

### 3. Tool 이름 및 인자 매핑

| OpenCode | Claude Code | 비고 |
|----------|-------------|------|
| `edit` | `Edit` | 동일 의미 |
| `write` | `Write` | 동일 의미 |
| `apply_patch` | `MultiEdit` | OpenCode 고유, v4A patch 형식 |
| `todowrite` | `TodoWrite` | 동일 의미 |

인자 형식 변환:
- OpenCode: `filePath`, `oldString`, `newString`, `replaceAll` (camelCase)
- Claude Code: `file_path`, `old_string`, `new_string`, `replace_all` (snake_case)

## 설계 결정

### 결정: Wrapper 아키텍처

OpenCode plugin은 **wrapper**로 동작한다. OpenCode hook 이벤트를 Claude Code 형식으로 변환한 후, 기존 `tdd-guard` CLI를 subprocess로 실행하고 결과에 따라 throw로 차단한다.

**이유:**
1. 검증 로직 중복 방지 (prompts, models, contracts, processors 100% 재사용)
2. 단일 진실의 출처 유지 — Claude Code와 동일한 TDD 규칙 적용
3. 향후 다른 AI 코딩 도구 추가 시 wrapper만 추가하면 됨

**대안 검토:**
- ❌ Native OpenCode plugin (검증 로직 재구현) → 코드 중복, 유지보수 부담
- ❌ OpenCode SDK로 직접 LLM 호출 → `@anthropic-ai/sdk` 별도 의존성 추가

자세한 내용은 [`docs/adr/011-opencode-plugin-support.md`](../docs/adr/011-opencode-plugin-support.md) 참조.

### Hook 이벤트 매핑

| OpenCode hook | Claude Code 이벤트 | 용도 |
|---------------|------------------|------|
| `tool.execute.before` (edit/write/apply_patch/todowrite) | `PreToolUse` | TDD 검증, 위반 시 도구 차단 |
| `tool.execute.after` (모든 도구) | `PostToolUse` | Lint 검사 |
| `chat.message` (`tdd-guard on/off`) | `UserPromptSubmit` | on/off 명령 처리 후 세션 종료 |
| `event` (`session.created`) | `SessionStart` | 세션 초기화 |

## 구현 내역

### 새로 생성된 파일

```
plugin-opencode/
├── .opencode/
│   ├── plugins/
│   │   ├── tdd-guard.ts          (메인 plugin, 298줄)
│   │   └── tdd-guard.test.ts     (20 unit tests)
│   ├── package.json              (의존성: @opencode-ai/plugin ^1.18.25)
│   ├── tsconfig.json             (타입 체크)
│   └── commands/
│       └── tdd-guard-setup.md    (/tdd-guard-setup 명령)
├── README.md                     (한국어 설치 가이드)
└── LICENSE (MIT)

docs/
├── opencode.md                   (영문 설치 가이드)
└── adr/011-opencode-plugin-support.md
```

### 수정된 파일

| 파일 | 변경 내용 |
|------|----------|
| `package.json` | description, keywords에 `opencode`, `plugins` 추가. `files`에 `plugin`, `plugin-opencode` 추가 |
| `README.md` | "Claude Code and OpenCode" 표현, OpenCode 설치 섹션 추가 |
| `.gitignore` | `**/.opencode/` 추가, `!plugin-opencode/.opencode/` 예외 (plugin 소스는 추적) |
| `docs/installation.md` | OpenCode Installation 섹션 추가 |

### Plugin 핵심 동작

#### 환경 변수 스코핑

```typescript
const subprocessEnv = {
  ...process.env,
  CLAUDE_PROJECT_DIR: worktree,
  TDD_GUARD_OPENCODE: '1',
}
```

전역 `process.env` 변형 대신 subprocess에만 환경 변수를 전달하여 다른 plugin과의 격리를 유지한다.

#### apply_patch 단순 변환

OpenCode의 `apply_patch`는 여러 파일을 수정할 수 있는 v4A 형식의 patch text를 사용한다. Claude Code `MultiEdit` 형식으로의 완전한 변환은 복잡하므로, 첫 번째 파일 경로만 추출하고 patch text 전체를 `edits[0].new_string`에 wrap한다.

```typescript
case 'apply_patch': {
  const patchText = typeof args.patchText === 'string' ? args.patchText : ''
  return {
    file_path: extractFirstPatchPath(patchText),
    edits: [{ old_string: '', new_string: patchText }],
  }
}
```

이는 OpenCode에서 apply_patch가 단일 파일만 수정하는 경우에 효과적이다. 여러 파일 동시 수정은 향후 개선 사항으로 남겨둔다.

#### Synthetic part 필터링

OpenCode SDK의 `TextPart`에는 `synthetic?: boolean`, `ignored?: boolean` 필드가 있다 (compaction, 자동 메시지 등에서 사용). `tdd-guard on/off` 같은 사용자 명령을 잘못 감지하지 않도록 이들을 제외한다:

```typescript
if (part.synthetic === true) continue
if (part.ignored === true) continue
```

#### 클라이언트 형 변환

- OpenCode `edit` → Claude Code `Edit`
- OpenCode `write` → Claude Code `Write`
- OpenCode `apply_patch` → Claude Code `MultiEdit`
- OpenCode `todowrite` → Claude Code `TodoWrite`

## 검증 결과

### 1. 정적 검증

| 항목 | 결과 |
|------|------|
| TypeScript 컴파일 (`tsc --noEmit`) | ✅ 에러 없음 |
| Plugin 단위 테스트 (`bun test`) | ✅ 20/20 통과 |
| OpenCode SDK 타입 호환성 (v1.18.25) | ✅ 시그니처 일치 |
| `apply_patch` v4A 형식 | ✅ OpenCode 소스의 `parsePatchHeader`와 일치 |
| `.gitignore` 동작 | ✅ `plugin-opencode/.opencode/`는 추적, 일반 `.opencode/`는 ignore |

### 2. OpenCode 소스 직접 검증

`anomalyco/opencode@dev` 브랜치에서 직접 확인한 사항:

| Hook | Source 위치 | 확인 내용 |
|------|------------|----------|
| `tool.execute.before` | `packages/opencode/src/session/tools.ts:99-103` | Input shape 일치, throw 시 tool 실행 중단 |
| `tool.execute.after` | `packages/opencode/src/session/tools.ts:104-108` | Input shape 일치 |
| `chat.message` | `packages/opencode/src/session/prompt.ts` | `parts: Part[]` 구조 일치, text/synthetic/ignored 필드 존재 |
| `session.created` | `packages/schema/src/v1/session.ts:469` | `properties.info.id` 구조 정확 |

### 3. End-to-end 통합 테스트

`npx tdd-guard@latest`에 plugin이 생성하는 JSON을 stdin으로 전달하여 검증:

| 테스트 케이스 | 결과 |
|-------------|------|
| Edit (md 파일) | ✅ 허용 (md ignore 패턴) |
| **Write (새 .ts 파일)** | ✅ **차단**: `{"decision":"block","reason":"Premature implementation..."}` |
| SessionStart | ✅ 정상 처리 |
| **`tdd-guard off` 명령** | ✅ **정상 처리**: `{"reason":"TDD Guard disabled","continue":false}` |
| PostToolUse | ✅ 정상 처리 |

특히 "Premature implementation" 차단은 AI 모델이 실제로 TDD 위반을 감지하여 차단한 사례로, plugin이 단순 패스스루가 아닌 실질적 enforcement를 수행함을 증명한다.

### 4. 검증되지 않은 항목

다음은 실제 OpenCode 세션 환경이 필요하여 검증하지 못했다:

- [ ] 실제 OpenCode TUI에서 plugin 자동 로드
- [ ] AI 모델이 patch_text의 복잡한 변경을 정확히 이해하는지 (현재 단순 변환만)
- [ ] apply_patch file_path가 상대 경로일 때의 동작 (OpenCode 내부에서 절대 경로 처리됨)

## Git 작업 내역

### 원격 저장소

| 이름 | URL | 용도 |
|------|-----|------|
| `origin` | https://github.com/ezreal12/tdd-guard-opencode.git | 새 private repo |
| `upstream` | https://github.com/nizos/tdd-guard.git | 원본 프로젝트 추적용 |

### 작업 흐름

1. `gh auth status`로 `ezreal12` 로그인 확인
2. `gh repo create ezreal12/tdd-guard-opencode --private --source .`로 private repo 생성
3. 기존 `origin` (ezreal12/tdd-guard public)을 제거하고 새 origin 추가
4. `git push -u origin main`으로 푸시

## 향후 개선 사항

| 항목 | 설명 |
|------|------|
| `apply_patch` 다중 파일 처리 | patch text를 파싱하여 파일별로 별도 MultiEdit 호출 |
| OpenCode 직접 통합 | `tdd-guard` 패키지에서 OpenCode plugin export하여 npm 설치만으로 활성화 |
| E2E 테스트 자동화 | OpenCode TUI를 띄우고 실제 시나리오 테스트 |
| Subprocess 오버헤드 최적화 | daemon 프로세스로 long-lived 상태 유지 |

## 참고 자료

- [OpenCode Plugins Documentation](https://opencode.ai/docs/plugins/)
- [OpenCode Tools Documentation](https://opencode.ai/docs/tools/)
- [OpenCode GitHub Repository](https://github.com/anomalyco/opencode)
- [TDD Guard Original Repository](https://github.com/nizos/tdd-guard)
- Claude Code Hooks Documentation
