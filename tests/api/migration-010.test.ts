import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync(
  new URL('../../supabase/migrations/010_catalog_promotion_guard_and_atomic_product.sql', import.meta.url),
  'utf8',
)

describe('migration 010', () => {
  it('protege o preço-base contra promoção ativa', () => {
    expect(sql).toMatch(/CREATE TRIGGER products_check_base_price BEFORE UPDATE OF base_price ON public\.products/)
    expect(sql).toMatch(/ERRCODE = '23514'/)
  })
  it('cria e atualiza produto de forma atômica', () => {
    expect(sql).toMatch(/FUNCTION public\.catalog_create_product\(p_fields JSONB, p_categories UUID\[\]\)/)
    expect(sql).toMatch(/FUNCTION public\.catalog_update_product\(p_product UUID, p_fields JSONB, p_categories UUID\[\] DEFAULT NULL\)/)
  })
  it('só service_role executa as funções novas', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.catalog_create_product/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.catalog_update_product\(UUID, JSONB, UUID\[\]\) TO service_role/)
  })
  it('não apaga nem recria tabelas', () => {
    expect(sql).not.toMatch(/DROP TABLE|ALTER TABLE/)
  })
})
