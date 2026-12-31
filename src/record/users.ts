// People using the app on this device. Each one has their own recordings and profile.
// Everything stays on the device, names included.

import type { Session } from './storage'

export interface User {
  id: string
  /** Empty = not named yet (shown as "Me"). */
  name: string
}

/** Owns every recording made before users existed. Can be renamed, not deleted. */
export const DEFAULT_USER = 'default'
const USERS_KEY = 'hrv-seuils.users'
const CURRENT_KEY = 'hrv-seuils.currentUser'

export function loadUsers(): User[] {
  let users: User[] = []
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]')
    if (Array.isArray(saved)) users = saved.filter((u) => typeof u?.id === 'string' && typeof u?.name === 'string')
  } catch {
    // Unreadable list: the default user is always available.
  }
  return users.some((u) => u.id === DEFAULT_USER) ? users : [{ id: DEFAULT_USER, name: '' }, ...users]
}

export const saveUsers = (users: User[]) => localStorage.setItem(USERS_KEY, JSON.stringify(users))

export function currentUserId(): string {
  const id = localStorage.getItem(CURRENT_KEY)
  return loadUsers().some((u) => u.id === id) ? id! : DEFAULT_USER
}

export const setCurrentUserId = (id: string) => localStorage.setItem(CURRENT_KEY, id)

export const ownerOf = (s: Session) => s.userId ?? DEFAULT_USER

/** Storage key of the guided test profile of a user. */
export const profileKey = (userId: string) => (userId === DEFAULT_USER ? 'hrv-seuils.profile' : `hrv-seuils.profile.${userId}`)
