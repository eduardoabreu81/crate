# Crate — onde paramos (11 dez 2026)

Índice não oficial e automático de extensões do Ableton Live. Três peças: **site** (a parada),
**extensão Crate** (abre o site dentro do Live) e **Crate Helper** (instala em um clique via `crate://`).
Contexto de produto: `PRODUCT.md`. Direção visual: `.impeccable/surfaces/site-index-html.md`.

## O que funciona (testado)

- **Coletor** `npm run crawl` → `data/catalog.json`: 89 extensões do GitHub + 15 entradas manuais
  (`data/seeds.json`, Gumroad/sites) = 104. Descobre pela dependência `@ableton-extensions/sdk` no
  `package.json`; lê manifests, releases `.ablx` e downloads. `data/known.json` guarda todo repo já
  visto (a busca de código do GitHub não é determinística) e falhas de rede mantêm a entrada anterior.
  Um retrato diário vai para `data/history/` (o "Trending" liga sozinho após 7 dias).
- **Site** `npm run build` → `dist/`: direção "The Weekly Chart" (escolhida por você; o Teletext do
  sorteio foi a alternativa). Busca (`/`), abas de categoria com contagem, filtros, ordenação com
  reordenação animada, ficha de cada extensão, links compartilháveis, celular. Conferido em 1440 px e 390 px.
- **Extensão Crate** (`extension/`): clique direito em track/clip/cena → *Crate: Browse extensions…*
  abre a parada numa janela do Live (testado no 12.4.25b3). Leva site + catálogo embutidos (offline).
  Links e downloads saem pelo navegador padrão, porque a janela do Live não baixa arquivos.
- **Crate Helper** (`helper/`, `helper/dist/crate-helper.exe`, 94 MB, sem dependências):
  instala a partir de `crate://install?id=...`. Só aceita IDs do catálogo e baixa do endereço que o
  catálogo registra (link com `url` injetada é ignorado). Mostra confirmação com nome, versão, origem,
  pasta de destino e o que o código faz (rede, arquivos, processos, eval, binários nativos). Faz backup
  ao atualizar. Testado pela linha de comando (instalação real + 4 recusas).

## Falta testar / fazer

1. ~~Teste de ponta a ponta do Install dentro do Live~~ **feito em 9 dez**: Paulstretch instalado
   pelo Crate → Helper. Crate 0.1.0 instalado como `.ablx` e abrindo sem terminal.
   **Novo, ainda na 0.1.0** (`extension/Crate-0.1.0.ablx` e `crate-helper.exe` refeitos, falta
   conferir no Live): botões *Install* viram *Installed* (cinza) ou *Update* (catálogo com versão
   maior). Uma extensão instalada **não pode ler** `%LOCALAPPDATA%\Ableton\Extensions`
   (`ERR_ACCESS_DENIED`, permissões do Node; no modo dev não há a trava). Por isso o Helper grava a
   lista em `%LOCALAPPDATA%\Ableton\Extensions Data\eduardo-abreu.crate\installed.json` (pasta de
   dados do Crate, legível por ele): ao registrar, depois de cada instalação e em `crate://refresh`,
   que o Crate chama ao abrir (só se o arquivo já existe; espera até 2 s, o Helper leva ~1,1 s).
   Estado **Restart Live** (amarelo): o Helper grava `t` = criação da pasta (Live e Helper recriam a
   pasta inteira ao instalar); se `t` é posterior ao início do Extension Host
   (`Date.now() - process.uptime()`), a extensão está no disco mas ainda não carregou.
   **Armadilha resolvida:** o Node repassa as flags `--permission` do Extension Host aos filhos via
   `NODE_OPTIONS`; o Helper (também Node) nascia travado e morria calado no primeiro `mkdir`. O
   Helper agora se reabre sem `NODE_OPTIONS` quando nasce com `process.permission`, e a extensão
   já chama os filhos com o ambiente limpo. Qualquer exe Node chamado por uma extensão tem esse risco.
   Para rodar a extensão em modo dev: `cd extension && npm start` (Developer Mode ligado no Live).
   **10 dez, testado dentro do Live (12 Beta, extensão instalada):** com o `manifest.json` do BBenCut
   baixado para `0.9.0`, o Crate mostrou *Update* nele e *Installed* no Paulstretch e no YT Ableton;
   o clique abriu a confirmação do Helper ("replaces the installed version 0.9.0, a backup is kept"),
   que instalou a 1.0.0 (backup em `%LOCALAPPDATA%\Crate\backups`); ao reabrir, *Restart Live*; depois
   de reiniciar o Live, *Installed*. O `crate://refresh` ao abrir o Crate regravou a lista nas duas vezes.
   **Defeito visual corrigido:** a coluna de ação da tabela tinha 84/76 px e os botões transbordavam
   (no site, *Source*/*Website*/*Update* com 90–95 px; no Live, *Restart Live* com 118 px). Agora é
   `--act` em `site/styles.css`: 98 px no site, 120 px com `.in-live`. Medido no navegador em 1280 e
   1440 px: nenhum botão sai da coluna. `Crate-0.1.0.ablx` refeito e copiado para a pasta de extensões
   (versão mantida); conferido dentro do Live: os botões terminam na borda da tabela.
2. **Limpeza (10 dez):** o `manual-test.kit-forge-copy` já não existia; os dois backups do BBenCut
   em `%LOCALAPPDATA%\Crate\backups` foram para a Lixeira. Continuam instalados, sem decisão:
   BBenCut (entrou por engano no teste do Helper), Paulstretch e YT Ableton (testes de 9 dez) e
   `eduardo-abreu.kit-forge`.
3. **Publicado em 10 dez:** repositório público `eduardoabreu81/crate` e site em
   https://eduardoabreu81.github.io/crate/ (Pages com origem *GitHub Actions*). O workflow agora tem
   dois jobs, `build` e `deploy`: no mesmo job o `deploy-pages` não enxergava o artefato recém-enviado.
   **O crawl no Actions falha:** o token automático do workflow não pode usar a busca de código
   (responde "rate limited" até desistir). Agora a falha vira um aviso e o site sai com o último
   catálogo commitado. **Resolvido em 10 dez:** o secret `CRATE_TOKEN` (token fine-grained, só
   repositórios públicos) foi criado; a execução manual coletou, commitou `chart: update 2026-12-10`
   (104 extensões, segundo retrato diário) e publicou. Quando o token vencer, a coleta volta a falhar
   com o aviso "Crawl failed" e o site fica com o último catálogo: renovar o token e o secret.
   **Release v0.1.0** publicada em 10 dez com `Crate-0.1.0.ablx` e `crate-helper.exe`;
   *releases/latest* leva a ela (é para onde o site e a extensão mandam baixar o Helper).
4. ~~Empacotar a extensão~~ feito (`cd extension && npm run package` → `.ablx`, anexado à release).
5. **Fechamento do design:** revisão final independente e `DESIGN.md` (pendentes no processo do impeccable).
6. **macOS:** pasta de extensões e helper ainda só para Windows.
7. `.exe` sem assinatura digital: o Windows mostra aviso de editor desconhecido.

## Divulgação

- **Vitrine (10 dez, feita):** README novo com GIF do fluxo real no Live (menu → Update → confirmação
  do Helper → Restart Live → Installed), capturas e seção para autores; imagens em `docs/` (o nome
  de usuário do Windows está mascarado na confirmação do Helper). Topics e endereço do site
  configurados no repositório.
- **Falta, manual:** enviar `docs/social-preview.png` em Settings → General → *Social preview* (a
  API do GitHub não permite).
- **Lançamento (10 dez):** post no `#extensions-community-gallery` do Discord da Ableton (fórum;
  modelo fixado: nome, uma frase, links, GIF, limitações; tag Utility; uma thread por extensão,
  novidades vão como resposta) e no Reddit, em r/ableton e r/abletonlive. Textos no kit:
  https://claude.ai/artifact/AuCzvXH7NtAcsMaTRJtb5M
- **PR aberto (10 dez):** https://github.com/mattpetters/awesome-ableton-extensions/pull/1 (fork
  `eduardoabreu81/awesome-ableton-extensions`, branch `add-crate`). A thread do Discord é
  https://discord.com/channels/1019528834317553664/1580679030867361893. O `gh` local não abre PR em
  repositório alheio (token fine-grained): o PR foi aberto pelo site.
- **Reddit (11 dez):** não postar mais nada em r/ableton (recepção hostil, e a moderação removeu o post
  pela regra 5, autopromoção); daqui em diante só r/abletonlive (decisão do usuário). Lá: 20 votos,
  4,2 mil views, 5 comentários, todos positivos.
- **Feedback a atacar:**
  1. ~~(r/abletonlive, den0rk, +4) Dentro do Live a página deveria parecer o Live~~ **feito em 11 dez**
     (**release v0.2.0**, publicada em 11 dez com `Crate-0.2.0.ablx` e `crate-helper.exe`):
     - **Tema do usuário:** o Helper acha o nome do tema atual no `Preferences.cfg` binário do Live (o
       nome de cada `.ask` de `C:\ProgramData\Ableton\Live 12*\Resources\Themes`, gravado como
       contagem uint32 + UTF-16LE; prefs mais recentes em `%APPDATA%\Ableton\Live *`) e grava as cores
       em `theme.json` na pasta de dados do Crate (`helper/src/theme.ts`), a cada `crate://refresh`,
       antes do `installed.json`. A extensão manda `&theme=Chave:hex,...` para a página; o `<head>` do
       `index.html` aplica as variáveis `--l-<Chave>` antes do primeiro desenho. Sem Helper: tema padrão
       do Live 12 (Default Dark Neutral Medium). O Live só grava as prefs ao fechar: tema trocado na
       sessão aparece depois de reiniciar. O usuário usa **Default Dark Cool High**.
     - **Fonte:** Ableton Sans lida da instalação do próprio Live (nada redistribuído): a extensão
       calcula `<Live>\Resources\Fonts` a partir do `process.execPath` do Extension Host
       (`<Live>\Program\ExtensionHost\node.exe`) e manda `&fonts=`; o WebView2 do Live carrega
       `file:///` de outra pasta. Fallback Segoe UI. Conferido na captura do usuário.
     - **Visual:** `site/live.css`, tudo sob `.in-live` (o site na web não muda): painéis sobre a cor
       Desktop, categorias na barra lateral como no Browser (seleção em azul standby), lista com
       cabeçalho TreeColumnHead, toggles/checkboxes/botões do Live; laranja só em *Update* e ação
       principal. Testado dentro do Live (captura do usuário) e na prévia em 1280×820.
     - **Helper:** a confirmação virou janela WinForms no tema (cores, Ableton Sans, botões
       *Install*/*Cancel*, barra de título na cor do tema via DWM no Windows 11).
     - README e imagens atualizados (`docs/crate-in-live.png` é a captura do usuário no Live;
       `docs/helper-confirm.png`, a janela nova com caminho de exemplo).
     - Tema claro conferido na prévia (Default Light Neutral Medium): etiquetas em destaque passaram a
       fundo laranja + texto escuro, porque texto laranja sumia no cinza-claro. Essa correção entrou
       depois da tag: o `.ablx` da release foi reenviado com ela (a tag `v0.2.0` aponta para o commit
       anterior, só sem esse ajuste de CSS).
     - **Falta:** refazer o GIF do README; ver "Pendente: refazer o GIF" em Divulgação.
  2. (r/ableton, Big_ifs) "O chart é bom, mas não quero esse app no meu sistema": desconfiança do Helper.
     Reforçar que é opcional, o caminho manual (.ablx) e, mais adiante, a assinatura de código.
- **Próximos:** a partir de 16 dez, post semanal (Reddit: só r/abletonlive) com quem mais subiu; medir downloads da release por ~2 semanas.
  O selo "No. N no Crate" para autores fica para quando o Crate tiver downloads próprios
  (decisão do usuário).
- **Pendente: refazer o GIF** `docs/crate-demo.gif` (ainda no visual antigo; o usuário pediu para
  deixar para depois em 11 dez). Formato do atual: 5 quadros fixos de 3 s, 960×815, com faixa de
  legenda numerada embaixo (1 menu → 2 Crate com *Update* → 3 confirmação do Helper → 4 *Restart
  Live* → 5 *Installed*). Como fazer:
  1. Marcar o BBenCut instalado como 0.9.0 **editando o `manifest.json` no lugar** (sem recriar o
     arquivo, para a data da pasta não mudar; senão o Crate mostra *Restart Live* em vez de *Update*).
  2. Rodar `pwsh scripts/record-live.ps1 -Dir <pasta>` em segundo plano: a cada ~1 s ele junta, via
     `PrintWindow`, a janela do Live com as janelas por cima (menu, diálogo do Crate, Helper) e salva
     um quadro quando a imagem muda. Screenshot e `CopyFromScreen` não funcionam no monitor do Live;
     o diálogo WebView2 do Crate sai certo no `PrintWindow`. Testado em 11 dez.
  3. O usuário opera o Live (eu não consigo clicar nele): menu → Crate → *Update* → *Install* no
     Helper → reabrir o Crate (*Restart Live*) → reiniciar o Live → Crate (*Installed*).
  4. Escolher um quadro por passo, recortar em volta do diálogo, **borrar o nome de usuário** no
     caminho "Into:" da confirmação do Helper, montar com legendas (PIL ou ffmpeg) e voltar o BBenCut
     a 1.0.0 se o fluxo não terminar.

## Lições do SDK (valem para qualquer extensão)

- O Extension Host não tem `URL`, `URLSearchParams`, `DOMException`, `TextDecoder`.
- Em Developer Mode, `tempDirectory` só existe se a CLI receber `--temp-directory`/`--storage-directory`.
- Parar a CLI pode deixar o `node.exe` do host órfão e bloquear novas conexões
  ("Failed to connect to Live within 10s"): matar o órfão resolve.
- Ligar/desligar o Developer Mode pede reiniciar o Live; extensões instaladas só rodam com ele desligado.
- Instalar = descompactar o `.ablx` em `%LOCALAPPDATA%\Ableton\Extensions\<autor>.<nome>\` + reiniciar.
- A página da extensão (WebView2) pode carregar fontes `file:///` de fora da pasta da extensão.
- O SDK não expõe o tema do Live; a extensão também não pode ler as prefs (permissões do Node).

## Lições do Helper (Windows)

- `spawnSync(..., { windowsHide: true })` faz o Windows esconder a **primeira** janela que o processo
  mostra: um `ShowWindow(h, 0)` antes do `ShowDialog` gasta essa chamada.
- No PowerShell, `$byte -shl 8` continua byte: converta para `[int]` antes (COLORREF da barra de título
  saía só com o vermelho).
- Script longo para o PowerShell: `-EncodedCommand` (UTF-16LE em base64), sem problemas de aspas.
- Para ver janelas neste PC: `PrintWindow` funciona; screenshot e `CopyFromScreen` saem pretos ou
  deslocados no monitor do Live (DPI misto e renderização por GPU).

## Projeto irmão

`../kit-forge`: o protótipo de fatiar loop em Drum Rack. Parado: o Live já faz isso nativamente
("Slice to New MIDI Track"). Serviu para mapear o SDK.
- **SDK 1.0.0-beta.2 (18 dez):** a extensão usa o SDK e a CLI beta.2 (`extension/vendor/*.tgz`, fora
  do git: copiar do zip do SDK). O `package` agora valida o `manifest.json` (versão `x.y.z`, nome e
  autor sem espaço nas pontas). O Crate passa; tipos ok; `.ablx` gerado. O SDK pede Node ≥ 24.14.1 e o
  Live 12 Beta traz 24.22.1. Ainda não rodado dentro do Live com o beta.2.
