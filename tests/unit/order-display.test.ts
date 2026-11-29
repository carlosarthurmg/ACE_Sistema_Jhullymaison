import { describe, expect, it } from "vitest";
import {
  isOrderFinal,
  money,
  nextOrderStatus,
} from "../../src/utils/order-display";
import { ApiError } from "../../src/services/api-client";
import { errorMessage, toQuery } from "../../src/utils/query";

const order = (
  order_status: string,
  payment_status = "pending",
  fulfillment_type = "delivery",
) => ({ order_status, payment_status, fulfillment_type });

describe("nextOrderStatus (espelha admin_change_order_status)", () => {
  it("segue o fluxo de entrega", () => {
    expect(nextOrderStatus(order("awaiting_payment"))).toBe("preparing");
    expect(nextOrderStatus(order("preparing", "paid", "delivery"))).toBe("shipped");
    expect(nextOrderStatus(order("shipped", "paid", "delivery"))).toBe("delivered");
  });
  it("segue o fluxo de retirada", () => {
    expect(nextOrderStatus(order("preparing", "pending", "pickup"))).toBe("ready_for_pickup");
    expect(nextOrderStatus(order("ready_for_pickup", "paid", "pickup"))).toBe("delivered");
  });
  it("não oferece 'entregue' sem pagamento confirmado", () => {
    expect(nextOrderStatus(order("shipped", "pending"))).toBe("");
    expect(nextOrderStatus(order("ready_for_pickup", "pending", "pickup"))).toBe("");
  });
  it("não tem próximo passo em pedido finalizado", () => {
    expect(nextOrderStatus(order("delivered", "paid"))).toBe("");
    expect(nextOrderStatus(order("cancelled"))).toBe("");
  });
});

describe("isOrderFinal", () => {
  it("considera entregue e cancelado como finais", () => {
    expect(isOrderFinal({ order_status: "delivered" })).toBe(true);
    expect(isOrderFinal({ order_status: "cancelled" })).toBe(true);
    expect(isOrderFinal({ order_status: "preparing" })).toBe(false);
  });
});

describe("formatação", () => {
  it("formata em reais", () => {
    expect(money(45.5).replace(/\s/g, " ")).toBe("R$ 45,50");
  });
});

describe("toQuery", () => {
  it("omite filtros vazios e converte números", () => {
    expect(toQuery({ status: "", code: "JM-1", page: 2, x: undefined, y: null })).toBe(
      "code=JM-1&page=2",
    );
  });
  it("codifica caracteres especiais", () => {
    expect(toQuery({ customer: "João & Maria" })).toBe("customer=Jo%C3%A3o+%26+Maria");
  });
});

describe("errorMessage", () => {
  const fallback = "Não foi possível concluir. Verifique sua conexão e tente novamente.";

  it("repassa a mensagem dos erros da nossa API", () => {
    expect(errorMessage(new ApiError(401, "UNAUTHORIZED", "Faça login novamente."))).toBe(
      "Faça login novamente.",
    );
  });
  it("não deixa mensagens em inglês do navegador chegarem ao usuário", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe(fallback);
    expect(errorMessage(new TypeError("Cannot read properties of undefined"))).toBe(fallback);
    expect(errorMessage(new ApiError(500, "X", ""))).toBe(fallback);
    expect(errorMessage("texto")).toBe(fallback);
  });
});
