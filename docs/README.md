# Gestor Church para iPhone (iOS)

Versão instalável na tela inicial do iPhone (PWA), sem Mac e sem App Store.
Usa o **mesmo servidor e o mesmo banco de dados** do aplicativo Android
(Google Apps Script + planilha), então membros, células, avisos, dízimos e
textos são os mesmos nos dois aparelhos.

## Arquivos

- `index.html` — entrada, com as marcas do iPhone (tela cheia, ícone)
- `app.js` — aplicativo inteiro (telas e regras de permissão)
- `style.css` — visual azul #215F9A, botões com movimento ao tocar
- `manifest.webmanifest` — nome, ícone e tela cheia
- `sw.js` — guarda a casca do aplicativo no aparelho
- `qrcode.js` — gerador de QR Code (Kazuhiko Arase, licença MIT)
- `icons/` — ícone azul com igreja e cruz (192, 512 e 180 para o iPhone)

## Como publicar (GitHub Pages)

No repositório `ibraepitacio/Gestor-Church`:

1. Copiar esta pasta para `docs/` na raiz do repositório
   (`docs/index.html`, `docs/app.js` etc.).
2. Em **Settings → Pages**, escolher **Deploy from a branch**,
   branch `main`, pasta `/docs`, e salvar.
3. O endereço fica `https://ibraepitacio.github.io/Gestor-Church/`.

## Como instalar no iPhone

1. Abrir o endereço no **Safari** (precisa ser o Safari).
2. Tocar em **Compartilhar** → **Adicionar à Tela de Início** → **Adicionar**.
3. O ícone do Gestor Church aparece na tela inicial e abre em tela cheia.

## Limitações honestas do iPhone

- Não é aplicativo da App Store: instala só pelo Safari, do jeito acima.
- Notificação de aviso novo não chega sozinha como no Android; o aviso
  aparece no sininho e na janela ao abrir o aplicativo.
- Sem internet, abre a casca guardada, mas os dados precisam do servidor.
- A leitura em voz alta (▶ Ouvir) usa a voz do próprio iPhone.

- v1.4.2 (igual ao Android): um botão só **Mensagem da célula** por
  célula; **Editar célula** só para o gestor e o líder daquela célula;
  administrador edita/apaga a mensagem (atual e histórico), com
  confirmação ao apagar.
- v1.4.3 (igual ao Android): olhinho da senha animado em todos os campos
  de senha — senha visível, olho aberto; ao esconder, o olho fecha com
  movimento (piscada).

- v1.4.4 (igual ao Android): Histórico da mensagem da célula nunca mostra UUID/id — mostra data, autor e começo do texto ou PDF + nome do arquivo.
- v1.4.5 (igual ao Android): PDF sozinho posta sem exigir texto; mensagens da célula com caixa de seleção em cada uma e "Selecionar todas" para o administrador apagar as selecionadas de uma vez.
- v1.4.6 (igual ao Android): PDF da célula abre direto, sem pedir conta do Google.
- v1.5.0 (igual ao Android): cache persistente no aparelho e
  pré-carregamento de todas as abas numa chamada só (`painel_completo`)
  ao abrir o painel; botões "Apagar selecionadas" retirados (caixas de
  seleção ficam); sem o aviso "Informe a mensagem.".
- v1.6.0 (igual ao Android): número colado no sininho; batizado na igreja
  local + data de batismo nos cadastros e em Meus dados, com **Imprimir
  certificado** (página do certificado para imprimir/salvar em PDF) só
  para batizado na igreja local com data; cadastro novo no sininho do
  gestor e opção de avisar o gestor no WhatsApp com mensagem pronta (sem
  envio automático); logo aprovada como ícone e na tela inicial.
- v1.6.1: atualização sozinha (rede primeiro no service worker,
  conferência ao abrir/voltar e recarregamento único quando a versão
  nova assume, sem perder a sessão); Convidar membros com links Android
  e iPhone já com o código da igreja; botão "Apagar selecionadas";
  editar PDF sem texto salva; sininho só conta aviso visível e zera ao
  abrir a lista.
- v1.6.2 (igual ao Android): retirado o botão "Apagar mensagem"; o
  botão vermelho virou **Excluir**, abaixo de "Editar mensagem" da
  mensagem atual, excluindo as selecionadas (atual + histórico) com
  confirmação da quantidade.
- v1.6.6 (igual ao Android): atualização interna reforçada — `sw.js`
  nunca vem do cache HTTP (`updateViaCache: 'none'`), casca rede-primeiro
  revalidando, conferência ao abrir/voltar e a cada 30 min com o app
  aberto, e o recarregamento da versão nova não cai no meio de uma
  digitação (espera a próxima volta ao aplicativo).
- v1.6.8 (igual ao Android): botão **Membros da célula** na lista de
  células, só para quem pode gerenciar os membros daquela célula
  (`pode_gerenciar_membros`, com reserva para `pode_editar` em servidor
  antigo); tela com os membros atuais (Remover, com confirmação) e os
  disponíveis para adicionar (Adicionar), recarregando a lista depois de
  cada mudança (`listar_membros_celula`, `adicionar_membro_celula`,
  `remover_membro_celula`).
