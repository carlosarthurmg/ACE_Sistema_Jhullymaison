// Termos de Uso (RF40). TEXTO PROVISÓRIO: precisa ser revisado e validado antes do uso comercial.
// Ao mudar o texto, mude também CURRENT_TERMS_VERSION em netlify/functions/_shared/legal.ts.
import type { LegalSection } from "./privacy-policy";

export const termsOfUse: LegalSection[] = [
  {
    title: "Sobre o site",
    paragraphs: [
      "Este site apresenta os produtos da Jhullymaison e permite fazer pedidos. Ao criar uma conta ou fazer um pedido, você concorda com estes termos.",
    ],
  },
  {
    title: "Sua conta",
    paragraphs: [
      "Você pode navegar pelo catálogo sem conta. O cadastro é necessário para finalizar pedidos e acompanhá-los.",
      "Os dados do cadastro devem ser verdadeiros e atuais. Guarde sua senha com cuidado: o que for feito na sua conta é de sua responsabilidade.",
    ],
  },
  {
    title: "Pedidos e preços",
    paragraphs: [
      "Os preços exibidos podem mudar. O valor do seu pedido é calculado no momento em que você o confirma e fica registrado, então mudanças posteriores de preço não afetam pedidos já feitos.",
      "Não há cálculo automático de frete: a taxa e a região de entrega são combinadas com a loja pelo WhatsApp.",
      "Os produtos têm estoque limitado. Se algum item ficar indisponível antes da confirmação, avisamos você para ajustar o pedido.",
    ],
  },
  {
    title: "Pagamento",
    paragraphs: [
      "Você pode escolher Pix antecipado ou pagamento presencial em dinheiro ou cartão, na entrega ou retirada. Não há pagamento online com cartão no site.",
      "No Pix, envie o comprovante pelo WhatsApp da loja. O pagamento só é marcado como pago depois que a loja confere o recebimento. Um pedido só pode ser concluído como entregue com o pagamento confirmado.",
    ],
  },
  {
    title: "Personalização, data e horário",
    paragraphs: [
      "Produtos personalizados precisam de antecedência para a produção. A data e o horário informados são desejados e dependem da confirmação da loja. Se o horário não estiver disponível, a loja combina outro com você pelo WhatsApp.",
    ],
  },
  {
    title: "Cancelamento",
    paragraphs: [
      "Você pode pedir o cancelamento enquanto o pedido não tiver sido entregue, pelo botão Cancelar pedido (que abre uma mensagem pronta no WhatsApp) ou conversando com a loja. O cancelamento é efetivado pela loja. Pedidos cancelados continuam no histórico.",
    ],
  },
  {
    title: "Uso adequado",
    paragraphs: [
      "É proibido tentar acessar áreas restritas, prejudicar o funcionamento do site ou usar dados de outras pessoas.",
    ],
  },
  {
    title: "Mudanças nestes termos",
    paragraphs: [
      "Podemos atualizar estes termos. Quando isso acontecer, a versão aceita no seu cadastro fica registrada e avisaremos sobre mudanças importantes.",
    ],
  },
  {
    title: "Contato",
    paragraphs: ["WhatsApp (86) 98862-7504 ou Instagram @jhullymaison."],
  },
];
