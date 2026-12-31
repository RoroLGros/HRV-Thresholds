import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../../src/record/storage'
import { currentUserId, DEFAULT_USER, loadUsers, ownerOf, profileKey, saveUsers, setCurrentUserId } from '../../src/record/users'

beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) })
})
afterEach(() => vi.unstubAllGlobals())

describe('users', () => {
  it('starts with one user who owns the older recordings and profile', () => {
    expect(loadUsers()).toEqual([{ id: DEFAULT_USER, name: '' }])
    expect(currentUserId()).toBe(DEFAULT_USER)
    expect(ownerOf({} as Session)).toBe(DEFAULT_USER)
    expect(profileKey(DEFAULT_USER)).toBe('hrv-seuils.profile')
  })

  it('keeps people apart', () => {
    saveUsers([...loadUsers(), { id: 'b', name: 'B' }])
    setCurrentUserId('b')
    expect(currentUserId()).toBe('b')
    expect(profileKey('b')).not.toBe(profileKey(DEFAULT_USER))
  })

  it('falls back to the first user if the current one is gone or the list is damaged', () => {
    setCurrentUserId('gone')
    expect(currentUserId()).toBe(DEFAULT_USER)
    localStorage.setItem('hrv-seuils.users', '{oops')
    expect(loadUsers()).toHaveLength(1)
  })
})
