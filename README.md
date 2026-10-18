# ZapMock Studio

Editor de conversas fictícias estilo Android para vídeos de humor, futebol e Shorts.
App de arquivo único (`index.html`), sem dependências e sem build.

## Recursos
- Mensagens de texto, foto, áudio, vídeo, figurinha e separador de data, com tiques e horários
- Toque numa mensagem da prévia para editá-la
- Personagens com foto e biblioteca reutilizável, modo grupo
- Linha do tempo de animação com player; arrastar a tela do celular para posicionar a conversa
- Modo Shorts 9:16 (1080×1920), exportando só a tela do celular
- Exportação: PNG, PNG em alta resolução, conversa inteira, ZIP de PNGs por mensagem, vídeo MP4/WebM e projeto `.json`
- Projetos salvos automaticamente no aparelho (IndexedDB, com plano B em localStorage)

## Instalar no celular (app)
O app é instalável (PWA) e funciona offline depois da primeira abertura. Ele precisa estar publicado em um endereço `https://`
(por exemplo GitHub Pages, Vercel ou Netlify, apontando para a raiz deste repositório, sem comando de build).

- **Android (Chrome):** abra o endereço, menu ⋮ → **Instalar app** (ou Adicionar à tela inicial).
- **iPhone/iPad (Safari):** abra o endereço, botão Compartilhar → **Adicionar à Tela de Início**.

Arquivos do app: `manifest.webmanifest`, `sw.js` (offline) e os ícones `icon-*.png` / `apple-touch-icon.png`.
