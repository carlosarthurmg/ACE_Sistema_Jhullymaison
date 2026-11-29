-- 009_create_order_function.sql
-- RF14, RF17, RF28, RF37, RF38, RN11, RN12, RN15, RN16 | GUIA_CENTRAL D10, D11, D12 e 5.3
--
-- create_order: grava o pedido, os itens, os adicionais e baixa o estoque em UMA transação.
--
-- Quem faz o quê (D12):
--   * O servidor (TypeScript, pricing.ts) lê o catálogo, escolhe a variação, calcula os preços
--     e os totais e entrega a esta função os valores JÁ CALCULADOS.
--   * Esta função NÃO calcula preço. Ela confere se o que foi calculado fecha (soma dos itens = total),
--     trava os produtos, confere disponibilidade, baixa o estoque e grava.
--
-- O que ela NÃO faz (D11): não grava o histórico inicial nem o aviso de novo pedido.
--   O trigger orders_log_created (migration 008) faz as duas coisas no INSERT em orders.
--
-- Estoque: é do PRODUTO e as variações usam o estoque dele (RN16). Duas linhas do carrinho do mesmo
--   produto (variações diferentes) somam a quantidade antes de conferir e de baixar.
--
-- Retorno: sempre jsonb.
--   Sucesso:  {"ok": true,  "order_id": "...", "order_code": "JM-0001"}
--   Falha:    {"ok": false, "code": "PRODUCT_UNAVAILABLE" | "OUT_OF_STOCK",
--              "details": [{"product_id","name","available_quantity"}]}
--   Em qualquer falha NADA foi gravado (a função retorna antes do primeiro INSERT).
--   Entrada inválida (programação, não do cliente) levanta exceção: INVALID_ORDER_INPUT / TOTAL_MISMATCH.
--
-- Formato de p_items (um objeto por linha do carrinho):
--   [{ "product_id": "uuid", "product_name": "texto", "variant_name": "texto|null",
--      "quantity": 1, "unit_price": 180.00, "line_total": 180.00, "personalization_note": "texto|null",
--      "addons": [{ "name": "texto", "quantity": 1, "unit_price": 25.00, "line_total": 25.00 }] }]
--   line_total do item = produto sozinho (unit_price x quantity). line_total do adicional já inclui
--   a quantidade do item (pricing.ts, "Como gravar no pedido").

CREATE FUNCTION public.create_order(
  p_customer_id UUID,
  p_payment_method public.payment_method,
  p_fulfillment_type public.fulfillment_type,
  p_desired_at TIMESTAMPTZ,
  p_delivery_address JSONB,
  p_recipient_name TEXT,
  p_recipient_phone TEXT,
  p_card_message TEXT,
  p_customer_note TEXT,
  p_subtotal NUMERIC,
  p_total NUMERIC,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_item        JSONB;
  v_addon       JSONB;
  v_need        RECORD;
  v_prod        RECORD;
  v_problems    JSONB := '[]'::jsonb;
  v_has_missing BOOLEAN := false;
  v_sum         NUMERIC := 0;
  v_order_id    UUID;
  v_order_code  TEXT;
  v_item_id     UUID;
  v_updated     INTEGER;
BEGIN
  -- ---- Entrada: formato e consistência (erro de programação, não de cliente) ----
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'INVALID_ORDER_INPUT';
  END IF;
  IF p_fulfillment_type = 'delivery'
     AND (p_delivery_address IS NULL OR jsonb_typeof(p_delivery_address) <> 'object') THEN
    RAISE EXCEPTION 'INVALID_ORDER_INPUT';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF (v_item->>'product_id') IS NULL
       OR (v_item->>'quantity')::INTEGER NOT BETWEEN 1 AND 20
       OR (v_item->>'unit_price')::NUMERIC < 0
       OR (v_item->>'line_total')::NUMERIC < 0 THEN
      RAISE EXCEPTION 'INVALID_ORDER_INPUT';
    END IF;
    v_sum := v_sum + (v_item->>'line_total')::NUMERIC;
    FOR v_addon IN SELECT * FROM jsonb_array_elements(COALESCE(v_item->'addons', '[]'::jsonb)) LOOP
      v_sum := v_sum + (v_addon->>'line_total')::NUMERIC;
    END LOOP;
  END LOOP;

  -- O total que chegou precisa fechar com a soma das linhas (defesa contra bug no servidor).
  IF p_subtotal IS DISTINCT FROM v_sum OR p_total IS DISTINCT FROM v_sum THEN
    RAISE EXCEPTION 'TOTAL_MISMATCH';
  END IF;

  -- ---- Quantidade necessária por PRODUTO (variações dividem o estoque) ----
  -- Trava os produtos em ordem de id (evita deadlock entre dois pedidos simultâneos).
  FOR v_need IN
    SELECT (i->>'product_id')::UUID AS product_id, SUM((i->>'quantity')::INTEGER)::INTEGER AS qty
    FROM jsonb_array_elements(p_items) AS i
    GROUP BY 1
    ORDER BY 1
  LOOP
    SELECT id, name, stock_quantity, is_approved, is_active
      INTO v_prod
      FROM public.products
     WHERE id = v_need.product_id
       FOR UPDATE;

    IF NOT FOUND OR NOT v_prod.is_approved OR NOT v_prod.is_active THEN
      v_has_missing := true;
      v_problems := v_problems || jsonb_build_array(jsonb_build_object(
        'product_id', v_need.product_id,
        'name', COALESCE(v_prod.name, 'Produto'),
        'available_quantity', 0));
    ELSIF v_prod.stock_quantity < v_need.qty THEN
      v_problems := v_problems || jsonb_build_array(jsonb_build_object(
        'product_id', v_need.product_id,
        'name', v_prod.name,
        'available_quantity', v_prod.stock_quantity));
    END IF;
  END LOOP;

  -- Falha de disponibilidade: nada foi gravado até aqui (RN16, RN23, D17).
  IF jsonb_array_length(v_problems) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', CASE WHEN v_has_missing THEN 'PRODUCT_UNAVAILABLE' ELSE 'OUT_OF_STOCK' END,
      'details', v_problems);
  END IF;

  -- ---- Baixa condicional do estoque (RN16) ----
  FOR v_need IN
    SELECT (i->>'product_id')::UUID AS product_id, SUM((i->>'quantity')::INTEGER)::INTEGER AS qty
    FROM jsonb_array_elements(p_items) AS i
    GROUP BY 1
  LOOP
    UPDATE public.products
       SET stock_quantity = stock_quantity - v_need.qty
     WHERE id = v_need.product_id
       AND stock_quantity >= v_need.qty;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN
      -- Não deveria acontecer com o produto travado; se acontecer, desfaz tudo.
      RAISE EXCEPTION 'STOCK_UPDATE_FAILED';
    END IF;
  END LOOP;

  -- ---- Pedido (o trigger da 008 grava histórico inicial e aviso) ----
  v_order_code := public.next_order_code();
  INSERT INTO public.orders (
    order_code, customer_id, payment_method, fulfillment_type, desired_at,
    delivery_address_snapshot, recipient_name, recipient_phone, card_message, customer_note,
    subtotal, total
  ) VALUES (
    v_order_code, p_customer_id, p_payment_method, p_fulfillment_type, p_desired_at,
    CASE WHEN p_fulfillment_type = 'delivery' THEN p_delivery_address ELSE NULL END,
    p_recipient_name, p_recipient_phone, p_card_message, p_customer_note,
    p_subtotal, p_total
  ) RETURNING id INTO v_order_id;

  -- ---- Itens e adicionais, com nome e preço do momento da compra (RN15) ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO public.order_items (
      order_id, product_id, product_name_snapshot, variant_name_snapshot,
      unit_price_snapshot, quantity, personalization_note, line_total
    ) VALUES (
      v_order_id,
      (v_item->>'product_id')::UUID,
      v_item->>'product_name',
      NULLIF(v_item->>'variant_name', ''),
      (v_item->>'unit_price')::NUMERIC,
      (v_item->>'quantity')::INTEGER,
      NULLIF(v_item->>'personalization_note', ''),
      (v_item->>'line_total')::NUMERIC
    ) RETURNING id INTO v_item_id;

    FOR v_addon IN SELECT * FROM jsonb_array_elements(COALESCE(v_item->'addons', '[]'::jsonb)) LOOP
      INSERT INTO public.order_item_addons (
        order_item_id, addon_name_snapshot, unit_price_snapshot, quantity, line_total
      ) VALUES (
        v_item_id,
        v_addon->>'name',
        (v_addon->>'unit_price')::NUMERIC,
        (v_addon->>'quantity')::INTEGER,
        (v_addon->>'line_total')::NUMERIC
      );
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'order_id', v_order_id, 'order_code', v_order_code);
END;
$$;

-- Só a service role (Functions) executa. O navegador nunca cria pedido direto no banco.
REVOKE ALL ON FUNCTION public.create_order(
  UUID, public.payment_method, public.fulfillment_type, TIMESTAMPTZ, JSONB, TEXT, TEXT, TEXT, TEXT,
  NUMERIC, NUMERIC, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(
  UUID, public.payment_method, public.fulfillment_type, TIMESTAMPTZ, JSONB, TEXT, TEXT, TEXT, TEXT,
  NUMERIC, NUMERIC, JSONB
) TO service_role;
