import { describe, expect, it } from 'vitest'
import { classifyCliFailure } from '../../src/main/ai/adapters/cli-runner'

describe('CLI failure messages', () => {
  it('treats an expired sign-in as needing to sign in again', () => {
    expect(
      classifyCliFailure('Failed to authenticate: OAuth session expired and could not be refreshed')
        .code,
    ).toBe('not_signed_in')
  })

  it('still spots usage limits and network trouble', () => {
    expect(classifyCliFailure('Claude usage limit reached').code).toBe('usage_limit')
    expect(classifyCliFailure('fetch failed').code).toBe('network')
  })
})
