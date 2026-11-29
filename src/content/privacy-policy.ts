// Política de Privacidade (RF40, RNF11). TEXTO PROVISÓRIO: precisa ser revisado e validado antes do uso comercial.
// Ao mudar o texto, mude também CURRENT_TERMS_VERSION em netlify/functions/_shared/legal.ts.
export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const privacyPolicy: LegalSection[] = [
  {
    title: "Quem somos",
    paragraphs: [
      "A Jhullymaison é uma loja de buquês, cestas e presentes personalizados, de Jullyanne Hellen. Esta política explica como usamos os dados que você informa neste site.",
    ],
  },
  {
    title: "Quais dados coletamos",
    paragraphs: [
      "No cadastro: nome, telefone, e-mail e senha. Na finalização do pedido: endereço de entrega (quando você escolhe entrega), nome e telefone do destinatário, mensagem do cartão, observações de personalização e a data e o horário desejados.",
      "Coletamos apenas o que é necessário para registrar e entregar o seu pedido. A senha é guardada de forma criptografada e nunca é vista pela loja.",
    ],
  },
  {
    title: "Para que usamos os dados",
    paragraphs: [
      "Usamos os dados para identificar você, registrar e preparar seus pedidos, combinar entrega ou retirada, confirmar o pagamento e manter o histórico de pedidos da loja.",
      "Não vendemos nem compartilhamos seus dados com terceiros para publicidade.",
    ],
  },
  {
    title: "Compartilhamento",
    paragraphs: [
      "Os dados ficam em serviços de hospedagem e banco de dados contratados pela loja (Netlify e Supabase), que só os processam para manter o site funcionando.",
      "O resumo do pedido é enviado ao WhatsApp da loja por uma mensagem que você mesmo(a) envia ao tocar no botão. Esse contato passa a seguir as regras do próprio WhatsApp.",
    ],
  },
  {
    title: "Cookies",
    paragraphs: [
      "Usamos um único cookie, necessário para manter você conectado(a) depois do login. Ele não é usado para publicidade e é apagado quando você sai da conta ou depois de um tempo sem uso.",
      "O carrinho fica guardado no seu próprio navegador.",
    ],
  },
  {
    title: "Por quanto tempo guardamos",
    paragraphs: [
      "Guardamos os dados enquanto sua conta existir. Os pedidos fazem parte do registro de vendas da loja e são mantidos para controle e histórico.",
    ],
  },
  {
    title: "Seus direitos",
    paragraphs: [
      "Você pode pedir acesso aos seus dados, correção de informações erradas e a exclusão ou anonimização da sua conta. Ao excluir ou anonimizar, os pedidos já realizados são mantidos sem identificar você.",
      "Nesta versão do site, esses pedidos são feitos pelo WhatsApp ou pelo Instagram da loja.",
    ],
  },
  {
    title: "Segurança",
    paragraphs: [
      "Adotamos medidas como conexão segura (HTTPS), senhas criptografadas, sessão protegida por cookie e acesso às áreas administrativas somente por pessoas autorizadas. Nenhum sistema é totalmente livre de riscos, mas trabalhamos para proteger os seus dados.",
    ],
  },
  {
    title: "Contato",
    paragraphs: ["Dúvidas sobre esta política: WhatsApp (86) 98862-7504 ou Instagram @jhullymaison."],
  },
];
