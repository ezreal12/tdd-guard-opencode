import { describe, expect, test } from 'bun:test'
import {
  convertToPostToolUse,
  convertToPreToolUse,
  convertToolInput,
  extractFirstPatchPath,
  extractUserPrompt,
} from './tdd-guard'

describe('extractFirstPatchPath', () => {
  test('returns the path from a single Update File block', () => {
    const patch = [
      '*** Begin Patch',
      '*** Update File: src/foo.ts',
      '@@',
      '-old',
      '+new',
      '*** End Patch',
    ].join('\n')

    expect(extractFirstPatchPath(patch)).toBe('src/foo.ts')
  })

  test('returns the path from the first Add File block when no Update exists', () => {
    const patch = [
      '*** Begin Patch',
      '*** Add File: src/new.ts',
      '+export const x = 1',
      '*** End Patch',
    ].join('\n')

    expect(extractFirstPatchPath(patch)).toBe('src/new.ts')
  })

  test('prefers Update File over Add File in the same patch', () => {
    const patch = [
      '*** Begin Patch',
      '*** Add File: a.ts',
      '+a',
      '*** Update File: b.ts',
      '@@',
      '-x',
      '+y',
      '*** End Patch',
    ].join('\n')

    expect(extractFirstPatchPath(patch)).toBe('b.ts')
  })

  test('returns empty string when patch has no recognized headers', () => {
    expect(extractFirstPatchPath('')).toBe('')
    expect(extractFirstPatchPath('garbage content')).toBe('')
  })

  test('trims whitespace from the captured path', () => {
    const patch = '*** Update File:   src/spaced.ts   \n@@\n-x\n+y'
    expect(extractFirstPatchPath(patch)).toBe('src/spaced.ts')
  })
})

describe('extractUserPrompt', () => {
  test('returns the text from the first text part', () => {
    const parts = [
      { type: 'file', mime: 'image/png', url: 'data:...' },
      { type: 'text', text: 'tdd-guard on' },
    ]
    expect(extractUserPrompt(parts as unknown as Record<string, unknown>[])).toBe(
      'tdd-guard on',
    )
  })

  test('returns null when there are no text parts', () => {
    const parts = [{ type: 'file', mime: 'image/png', url: 'data:...' }]
    expect(extractUserPrompt(parts as unknown as Record<string, unknown>[])).toBeNull()
  })

  test('returns null for an empty parts array', () => {
    expect(extractUserPrompt([])).toBeNull()
  })

  test('skips text parts whose text field is not a string', () => {
    const parts = [
      { type: 'text', text: 123 },
      { type: 'text', text: 'tdd-guard off' },
    ]
    expect(extractUserPrompt(parts as unknown as Record<string, unknown>[])).toBe(
      'tdd-guard off',
    )
  })

  test('skips synthetic text parts', () => {
    const parts = [
      { type: 'text', text: 'tdd-guard on', synthetic: true },
      { type: 'text', text: 'tdd-guard off' },
    ]
    expect(extractUserPrompt(parts as unknown as Record<string, unknown>[])).toBe(
      'tdd-guard off',
    )
  })

  test('skips ignored text parts', () => {
    const parts = [
      { type: 'text', text: 'tdd-guard on', ignored: true },
      { type: 'text', text: 'tdd-guard off' },
    ]
    expect(extractUserPrompt(parts as unknown as Record<string, unknown>[])).toBe(
      'tdd-guard off',
    )
  })
})

describe('convertToolInput', () => {
  test('converts OpenCode edit args to Claude Code Edit shape', () => {
    const result = convertToolInput('edit', {
      filePath: 'src/foo.ts',
      oldString: 'a',
      newString: 'b',
      replaceAll: true,
    })

    expect(result).toEqual({
      file_path: 'src/foo.ts',
      old_string: 'a',
      new_string: 'b',
      replace_all: true,
    })
  })

  test('converts OpenCode write args to Claude Code Write shape', () => {
    const result = convertToolInput('write', {
      filePath: 'src/foo.ts',
      content: 'hello',
    })

    expect(result).toEqual({
      file_path: 'src/foo.ts',
      content: 'hello',
    })
  })

  test('wraps apply_patch into Claude Code MultiEdit shape with first path', () => {
    const patch = '*** Update File: src/foo.ts\n@@\n-x\n+y'
    const result = convertToolInput('apply_patch', { patchText: patch })

    expect(result).toEqual({
      file_path: 'src/foo.ts',
      edits: [{ old_string: '', new_string: patch }],
    })
  })

  test('falls back to empty path when apply_patch has no recognizable header', () => {
    const result = convertToolInput('apply_patch', { patchText: 'no header' })

    expect(result).toEqual({
      file_path: '',
      edits: [{ old_string: '', new_string: 'no header' }],
    })
  })

  test('converts todowrite args', () => {
    const todos = [{ id: '1', content: 'do', status: 'pending', priority: 'high' }]
    expect(convertToolInput('todowrite', { todos })).toEqual({ todos })
  })

  test('passes unknown tool args through unchanged', () => {
    const args = { custom: 'value' }
    expect(convertToolInput('read', args)).toEqual(args)
  })
})

describe('convertToPreToolUse', () => {
  test('maps OpenCode tool names to PascalCase Claude Code tool names', () => {
    const hook = convertToPreToolUse(
      { tool: 'edit', sessionID: 's1', callID: 'c1' },
      { args: { filePath: 'a.ts', oldString: 'x', newString: 'y' } },
      '/worktree',
    )

    expect(hook.tool_name).toBe('Edit')
    expect(hook.hook_event_name).toBe('PreToolUse')
    expect(hook.session_id).toBe('s1')
    expect(hook.cwd).toBe('/worktree')
    expect(hook.tool_input).toEqual({
      file_path: 'a.ts',
      old_string: 'x',
      new_string: 'y',
      replace_all: undefined,
    })
  })

  test('maps apply_patch to MultiEdit tool_name', () => {
    const patch = '*** Update File: a.ts\n@@\n-x\n+y'
    const hook = convertToPreToolUse(
      { tool: 'apply_patch', sessionID: 's1', callID: 'c1' },
      { args: { patchText: patch } },
      '/worktree',
    )

    expect(hook.tool_name).toBe('MultiEdit')
    expect(hook.tool_input).toEqual({
      file_path: 'a.ts',
      edits: [{ old_string: '', new_string: patch }],
    })
  })
})

describe('convertToPostToolUse', () => {
  test('maps tool names and uses input.args for tool_input', () => {
    const hook = convertToPostToolUse(
      {
        tool: 'write',
        sessionID: 's1',
        callID: 'c1',
        args: { filePath: 'a.ts', content: 'hello' },
      },
      '/worktree',
    )

    expect(hook.tool_name).toBe('Write')
    expect(hook.hook_event_name).toBe('PostToolUse')
    expect(hook.tool_input).toEqual({
      file_path: 'a.ts',
      content: 'hello',
    })
  })
})