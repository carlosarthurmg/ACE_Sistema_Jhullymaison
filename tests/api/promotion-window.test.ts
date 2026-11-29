import { describe, expect, it } from 'vitest'
import { isValidPromotionWindow } from '../../netlify/functions/_shared/catalog-validation'

// No PATCH de uma data só, a outra é a que já está salva no banco.
const saved = { starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-31T00:00:00Z' }

describe('isValidPromotionWindow', () => {
  it('aceita fim posterior ao início', () => {
    expect(isValidPromotionWindow(saved.starts_at, saved.ends_at)).toBe(true)
  })
  it('recusa fim igual ao início', () => {
    expect(isValidPromotionWindow(saved.starts_at, saved.starts_at)).toBe(false)
  })
  it('PATCH só do fim, antes do início salvo, é recusado', () => {
    expect(isValidPromotionWindow(saved.starts_at, '2026-11-30T00:00:00Z')).toBe(false)
  })
  it('PATCH só do início, depois do fim salvo, é recusado', () => {
    expect(isValidPromotionWindow('2027-01-01T00:00:00Z', saved.ends_at)).toBe(false)
  })
  it('data inválida é recusada', () => {
    expect(isValidPromotionWindow('não-é-data', saved.ends_at)).toBe(false)
  })
})
