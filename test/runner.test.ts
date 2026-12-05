import { describe, expect, it } from 'vitest'
import { subscriptionEnv } from '../src/server/runner.ts'

describe('subscriptionEnv', () => {
  it('구독 로그인만 쓰도록 API 키와 다른 공급자 설정을 뺀다', () => {
    process.env.ANTHROPIC_API_KEY = 'x'
    process.env.OPENAI_API_KEY = 'y'
    process.env.CLAUDE_CODE_USE_BEDROCK = '1'
    const env = subscriptionEnv({ JOBVAULT_RUN_ID: 'RUN-1' })
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(env.OPENAI_API_KEY).toBeUndefined()
    expect(env.CLAUDE_CODE_USE_BEDROCK).toBeUndefined()
    expect(env.JOBVAULT_RUN_ID).toBe('RUN-1')
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.OPENAI_API_KEY
    delete process.env.CLAUDE_CODE_USE_BEDROCK
  })
})
