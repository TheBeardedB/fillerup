import { describe, it, expect, vi } from 'vitest'
import { configuredProviders } from '../providers'

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv

describe('configuredProviders', () => {
  it('lists providers whose credentials are both set, in display order', () => {
    expect(configuredProviders(env({ GITHUB_ID: 'a', GITHUB_SECRET: 'b' }))).toEqual(['github'])
    expect(configuredProviders(env({ GITHUB_ID: 'a', GITHUB_SECRET: 'b', GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 'd' })))
      .toEqual(['github', 'google'])
    expect(configuredProviders(env({ GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 'd' }))).toEqual(['google'])
  })
  it('warns when only half of a provider is configured', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(configuredProviders(env({ GITHUB_ID: 'a', GITHUB_SECRET: 'b', GOOGLE_CLIENT_ID: 'c' }))).toEqual(['github'])
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/google sign-in is off.*GOOGLE_CLIENT_SECRET/))
    warn.mockRestore()
  })
})
