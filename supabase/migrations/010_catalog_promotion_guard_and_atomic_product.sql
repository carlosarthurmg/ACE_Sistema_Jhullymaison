-- 010_catalog_promotion_guard_and_atomic_product.sql
-- Responsável: Rodolfo Dheymison. Rodar DEPOIS da 007 (e da 008). Não altera nenhuma migration anterior.
-- 1) Preço-base x promoção: o trigger da 007 só confere quando a PROMOÇÃO muda; aqui também quando o PRODUTO muda.
-- 2) Criar/atualizar produto junto com as categorias numa transação só (nada fica pela metade).

-- Recusa baixar o preço-base para um valor menor ou igual ao de uma promoção ativa que ainda não terminou (RN07).
CREATE OR REPLACE FUNCTION public.catalog_check_product_base_price()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.base_price IS DISTINCT FROM OLD.base_price AND EXISTS (
    SELECT 1 FROM public.promotions pr
    WHERE pr.product_id = NEW.id
      AND pr.is_active
      AND pr.ends_at > now()
      AND pr.promotional_price >= NEW.base_price
  ) THEN
    RAISE EXCEPTION 'base_price must stay above the active promotional prices' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS products_check_base_price ON public.products;
CREATE TRIGGER products_check_base_price BEFORE UPDATE OF base_price ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.catalog_check_product_base_price();

-- Cria o produto e vincula as categorias (mínimo 1, RN10). Devolve o id. Se qualquer parte falhar, nada é gravado.
CREATE OR REPLACE FUNCTION public.catalog_create_product(p_fields JSONB, p_categories UUID[])
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE new_id UUID;
BEGIN
  IF p_categories IS NULL OR cardinality(p_categories) = 0 THEN
    RAISE EXCEPTION 'product needs at least one category' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.products (slug, name, description, material, size_description, base_price, stock_quantity)
  VALUES (
    p_fields->>'slug', p_fields->>'name', p_fields->>'description',
    p_fields->>'material', p_fields->>'size_description',
    (p_fields->>'base_price')::NUMERIC, (p_fields->>'stock_quantity')::INTEGER
  )
  RETURNING id INTO new_id;
  -- is_approved e is_active só mudam se vierem no corpo; senão valem os padrões da tabela.
  UPDATE public.products SET
    is_approved = CASE WHEN p_fields ? 'is_approved' THEN (p_fields->>'is_approved')::BOOLEAN ELSE is_approved END,
    is_active   = CASE WHEN p_fields ? 'is_active'   THEN (p_fields->>'is_active')::BOOLEAN   ELSE is_active   END
  WHERE id = new_id;
  PERFORM public.catalog_set_product_categories(new_id, p_categories);
  RETURN new_id;
END $$;

-- Atualiza só os campos que vierem em p_fields e, se p_categories não for nulo, troca as categorias. Tudo ou nada.
CREATE OR REPLACE FUNCTION public.catalog_update_product(p_product UUID, p_fields JSONB, p_categories UUID[] DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.products SET
    name              = CASE WHEN p_fields ? 'name'             THEN p_fields->>'name'                      ELSE name END,
    description       = CASE WHEN p_fields ? 'description'      THEN p_fields->>'description'               ELSE description END,
    material          = CASE WHEN p_fields ? 'material'         THEN p_fields->>'material'                  ELSE material END,
    size_description  = CASE WHEN p_fields ? 'size_description' THEN p_fields->>'size_description'          ELSE size_description END,
    base_price        = CASE WHEN p_fields ? 'base_price'       THEN (p_fields->>'base_price')::NUMERIC     ELSE base_price END,
    stock_quantity    = CASE WHEN p_fields ? 'stock_quantity'   THEN (p_fields->>'stock_quantity')::INTEGER ELSE stock_quantity END,
    is_approved       = CASE WHEN p_fields ? 'is_approved'      THEN (p_fields->>'is_approved')::BOOLEAN    ELSE is_approved END,
    is_active         = CASE WHEN p_fields ? 'is_active'        THEN (p_fields->>'is_active')::BOOLEAN      ELSE is_active END
  WHERE id = p_product;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'product not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_categories IS NOT NULL THEN
    PERFORM public.catalog_set_product_categories(p_product, p_categories);
  END IF;
END $$;

-- Só o servidor (service role) pode chamar estas funções.
REVOKE ALL ON FUNCTION public.catalog_create_product(JSONB, UUID[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.catalog_update_product(UUID, JSONB, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.catalog_create_product(JSONB, UUID[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.catalog_update_product(UUID, JSONB, UUID[]) TO service_role;
