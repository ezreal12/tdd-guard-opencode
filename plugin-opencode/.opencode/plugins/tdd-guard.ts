import type { Plugin } from '@opencode-ai/plugin'

interface ClaudeHookData {
  session_id: string
  transcript_path: string
  hook_event_name: string
  tool_name?: string
  tool_input?: unknown
  prompt?: string
  cwd?: string
  source?: string
}

interface ValidationResult {
  decision?: 'block'
  reason?: string
  continue?: boolean
  stopReason?: string
}

const TOOL_NAME_MAP: Record<string, string> = {
  edit: 'Edit',
  write: 'Write',
  apply_patch: 'MultiEdit',
  todowrite: 'TodoWrite',
}

const TRACKED_TOOLS = new Set(['edit', 'write', 'apply_patch', 'todowrite'])

const TDD_GUARD_BIN = process.env.TDD_GUARD_BIN ?? 'npx tdd-guard@latest'

export const TddGuardPlugin: Plugin = async ({ worktree, client }) => {
  const log = async (level: string, message: string): Promise<void> => {
    try {
      await client.app.log({
        body: {
          service: 'tdd-guard-opencode',
          level: level as 'debug' | 'info' | 'warn' | 'error',
          message,
        },
      })
    } catch {
      if (level === 'error') console.error('[tdd-guard]', message)
    }
  }

  const subprocessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: worktree,
    TDD_GUARD_OPENCODE: '1',
  }

  return {
    'tool.execute.before': async (input, output) => {
      if (!TRACKED_TOOLS.has(input.tool)) return

      const hookData = convertToPreToolUse(input, output, worktree)
      await runHook(hookData, worktree, subprocessEnv, log)
    },

    'tool.execute.after': async (input) => {
      const hookData = convertToPostToolUse(input, worktree)
      await runHook(hookData, worktree, subprocessEnv, log)
    },

    'chat.message': async (input, output) => {
      const userPrompt = extractUserPrompt(output.parts)
      if (!userPrompt) return
      if (!/^tdd-guard\s+(on|off)\s*$/i.test(userPrompt.trim())) return

      const hookData: ClaudeHookData = {
        session_id: input.sessionID,
        transcript_path: '',
        hook_event_name: 'UserPromptSubmit',
        prompt: userPrompt,
        cwd: worktree,
      }
      await runHook(hookData, worktree, subprocessEnv, log)
    },

    event: async ({ event }) => {
      if (event.type !== 'session.created') return

      const sessionId =
        (event as { properties?: { info?: { id?: string } } }).properties?.info
          ?.id ?? ''

      const hookData: ClaudeHookData = {
        session_id: String(sessionId),
        transcript_path: '',
        hook_event_name: 'SessionStart',
        source: 'startup',
        cwd: worktree,
      }
      await runHook(hookData, worktree, subprocessEnv, log)
    },
  }
}

export function convertToPreToolUse(
  input: { tool: string; sessionID: string; callID: string },
  output: { args: Record<string, unknown> },
  cwd: string,
): ClaudeHookData {
  const toolName = TOOL_NAME_MAP[input.tool] ?? input.tool
  const toolInput = convertToolInput(input.tool, output.args)
  return {
    session_id: input.sessionID,
    transcript_path: '',
    hook_event_name: 'PreToolUse',
    tool_name: toolName,
    tool_input: toolInput,
    cwd,
  }
}

export function convertToPostToolUse(
  input: {
    tool: string
    sessionID: string
    callID: string
    args: Record<string, unknown>
  },
  cwd: string,
): ClaudeHookData {
  const toolName = TOOL_NAME_MAP[input.tool] ?? input.tool
  return {
    session_id: input.sessionID,
    transcript_path: '',
    hook_event_name: 'PostToolUse',
    tool_name: toolName,
    tool_input: convertToolInput(input.tool, input.args),
    cwd,
  }
}

export function convertToolInput(
  tool: string,
  args: Record<string, unknown>,
): unknown {
  switch (tool) {
    case 'edit':
      return {
        file_path: args.filePath,
        old_string: args.oldString,
        new_string: args.newString,
        replace_all: args.replaceAll,
      }
    case 'write':
      return {
        file_path: args.filePath,
        content: args.content,
      }
    case 'apply_patch': {
      const patchText =
        typeof args.patchText === 'string' ? args.patchText : ''
      return {
        file_path: extractFirstPatchPath(patchText),
        edits: [{ old_string: '', new_string: patchText }],
      }
    }
    case 'todowrite':
      return { todos: args.todos }
    default:
      return args
  }
}

export function extractFirstPatchPath(patchText: string): string {
  const updateMatch = patchText.match(/\*\*\* Update File: (.+)/)
  const addMatch = patchText.match(/\*\*\* Add File: (.+)/)
  return (updateMatch?.[1] ?? addMatch?.[1] ?? '').trim()
}

export function extractUserPrompt(
  parts: ReadonlyArray<Record<string, unknown>>,
): string | null {
  for (const part of parts) {
    if (part.type !== 'text') continue
    if (typeof part.text !== 'string') continue
    if (part.synthetic === true) continue
    if (part.ignored === true) continue
    return part.text
  }
  return null
}

async function runHook(
  hookData: ClaudeHookData,
  cwd: string,
  env: Record<string, string | undefined>,
  log: (level: string, message: string) => Promise<void>,
): Promise<void> {
  let proc: ReturnType<typeof Bun.spawn> | null = null

  try {
    proc = Bun.spawn(resolveBin(), {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      env,
      cwd,
    })
  } catch (error) {
    await log(
      'error',
      `Failed to spawn tdd-guard: ${(error as Error).message}`,
    )
    return
  }

  try {
    const stdin = proc.stdin
    if (!stdin || typeof stdin === 'number') {
      await log('error', 'tdd-guard stdin is not a writable stream')
      try {
        proc.kill()
      } catch {
        // ignore
      }
      return
    }

    const payload = JSON.stringify(hookData)
    const writeResult = stdin.write(payload)
    if (typeof writeResult !== 'number') {
      await writeResult
    }
    stdin.end()
  } catch (error) {
    await log(
      'error',
      `Failed to write to tdd-guard stdin: ${(error as Error).message}`,
    )
    try {
      proc.kill()
    } catch {
      // ignore
    }
    return
  }

  let stdout = ''
  let stderr = ''
  let exitCode = 0
  try {
    const [stdoutText, stderrText, exited] = await Promise.all([
      new Response(proc.stdout as unknown as ReadableStream).text(),
      new Response(proc.stderr as unknown as ReadableStream).text(),
      proc.exited,
    ])
    stdout = stdoutText
    stderr = stderrText
    exitCode = exited
  } catch (error) {
    await log(
      'error',
      `Failed to read tdd-guard output: ${(error as Error).message}`,
    )
    return
  }

  if (exitCode !== 0) {
    await log(
      'error',
      `tdd-guard exited with code ${exitCode}: ${stderr.trim() || '(no stderr)'}`,
    )
    return
  }

  if (stderr.trim()) {
    await log('warn', `tdd-guard stderr: ${stderr.trim()}`)
  }

  const trimmed = stdout.trim()
  if (!trimmed) return

  let result: ValidationResult
  try {
    result = JSON.parse(trimmed)
  } catch {
    return
  }

  if (result.continue === false) {
    throw new Error(
      `TDD Guard: ${result.stopReason ?? result.reason ?? 'session stopped'}`,
    )
  }

  if (result.decision === 'block') {
    throw new Error(`TDD Guard: ${result.reason ?? 'blocked by TDD Guard'}`)
  }
}

function resolveBin(): string[] {
  return TDD_GUARD_BIN.split(' ').filter(Boolean)
}