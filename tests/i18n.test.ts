import { describe, expect, it } from 'vitest'
import fr from '../src/i18n/fr.json'
import en from '../src/i18n/en.json'

describe('translations', () => {
  it('French and English have exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort())
  })

  it('no translation is empty', () => {
    for (const value of [...Object.values(fr), ...Object.values(en)]) {
      expect(value.trim()).not.toBe('')
    }
  })
})
