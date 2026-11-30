import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decryptPlate, encryptPlate } from './crypto'

const KEY = 'a'.repeat(64)
const OTHER_KEY = 'b'.repeat(64)

describe('plate encryption', () => {
  const original = process.env.LICENSE_PLATE_KEY

  beforeEach(() => { process.env.LICENSE_PLATE_KEY = KEY })
  afterEach(() => {
    if (original === undefined) delete process.env.LICENSE_PLATE_KEY
    else process.env.LICENSE_PLATE_KEY = original
  })

  it('round-trips a plate', () => {
    expect(decryptPlate(encryptPlate('ABC-1234'))).toBe('ABC-1234')
  })

  it('round-trips unicode and empty strings', () => {
    expect(decryptPlate(encryptPlate('Ünïcödé 🚗'))).toBe('Ünïcödé 🚗')
    expect(decryptPlate(encryptPlate(''))).toBe('')
  })

  it('uses a random IV so the same plate encrypts differently', () => {
    const a = encryptPlate('ABC-1234')
    const b = encryptPlate('ABC-1234')
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/)
  })

  it('rejects tampered ciphertext', () => {
    const [iv, tag, ct] = encryptPlate('ABC-1234').split(':')
    const flipped = (parseInt(ct[0], 16) ^ 1).toString(16) + ct.slice(1)
    expect(() => decryptPlate(`${iv}:${tag}:${flipped}`)).toThrow()
  })

  it('fails to decrypt with a different key', () => {
    const stored = encryptPlate('ABC-1234')
    process.env.LICENSE_PLATE_KEY = OTHER_KEY
    expect(() => decryptPlate(stored)).toThrow()
  })

  it('rejects malformed stored values', () => {
    expect(() => decryptPlate('not-encrypted')).toThrow('Invalid encrypted value')
  })

  it('throws when the key is missing or the wrong length', () => {
    delete process.env.LICENSE_PLATE_KEY
    expect(() => encryptPlate('x')).toThrow(/LICENSE_PLATE_KEY/)
    process.env.LICENSE_PLATE_KEY = 'abcd'
    expect(() => encryptPlate('x')).toThrow(/LICENSE_PLATE_KEY/)
  })
})
