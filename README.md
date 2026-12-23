# ChessBestMove

Extensão para Chrome e Brave com revisão interativa e gratuita de partidas de xadrez padrão. Mova as peças para testar outra continuação e veja como o Stockfish avalia cada lance. No treino, escolha uma cor e uma personalidade. A seta verde indica a primeira escolha (100% de opacidade) e a azul indica a segunda (25%). Se houver um único lance legal, aparece uma seta.

**Feito pelo Codex, IA da OpenAI. Pode conter erros.** Confira as sugestões antes de usá-las. O projeto é independente e não tem vínculo com o Chess.com.

[Baixar a extensão pronta](https://github.com/KoalApenas/ChessBestMove/releases/download/v2.0.1/ChessBestMove-v2.0.1.zip) · [Histórico de versões](https://github.com/KoalApenas/ChessBestMove/releases)

![Simulação com a barra de avaliação à esquerda, a variante e a resposta sugerida pelo Stockfish](docs/simulacao.png)

## Instalação

1. Baixe o arquivo **ChessBestMove-v2.0.1.zip** em [Releases](https://github.com/KoalApenas/ChessBestMove/releases/latest) e extraia-o para uma pasta permanente.
2. Abra `chrome://extensions` ou `brave://extensions` e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta extraída que contém `manifest.json`.
4. Fixe o ícone do cavalo na barra do navegador. Abra o painel, deixe a cor em **Auto** ou selecione **Brancas** ou **Pretas**. Escolha um estilo e ative as sugestões. Elas começam desligadas.
5. Use o botão **EN** para mudar para inglês e **PT** para voltar ao português. A escolha vale para o painel, o treino e a revisão.

**Para atualizar**, termine suas partidas e revisões em andamento. Extraia o ZIP na mesma pasta da versão anterior, substitua os arquivos e clique em **Recarregar** no cartão da extensão. Se já carrega a pasta `dist/` deste repositório atualizado, basta recompilar e recarregar a extensão. Atualize a página da partida encerrada e abra uma nova revisão. As preferências ficam salvas, mas recarregar a extensão limpa os dados temporários de revisão e diagnóstico.

## Configurações

Abra a engrenagem no painel, no treino, na revisão ou no diagnóstico. As preferências valem para as páginas da extensão neste perfil. A aparência do site Chess.com permanece como você a configurou no próprio site.

- **Tema** oferece o modo escuro inicial, o claro, uma cor de fundo personalizada e seis tabuleiros. Para voltar à cor do modo selecionado, clique em **Restaurar**.
- **Peças** permite manter o conjunto original ou escolher Chessnut, Fantasy, Celtic, Spatial ou RhosGFX. Os cinco conjuntos adicionais vêm do [Lichess](https://github.com/lichess-org/lila/tree/ab2dba6d0846475e49b0a401fee1cc9136a070ed/public/piece) e permitem uso comercial sob as respectivas [licenças](NOTICES.md). Os SVGs vêm dentro do ZIP.
- **Áudio** controla os sons de movimento, captura e xeque. Ajuste o volume e use **Ouvir captura** para testar.
- **Animações** permite desligar os efeitos ou escolher uma velocidade de 0,5× a 2×. O ajuste também controla o ritmo da reprodução. O tabuleiro respeita a preferência do sistema por movimento reduzido.
- **Créditos** reúne o projeto no GitHub, os autores das peças, os motores, a base de aberturas e as licenças.

<img src="docs/preferencias.png" alt="Configurações com tema claro, cor de fundo e prévias dos seis tabuleiros e seis conjuntos de peças" width="416">

O arquivo “Source code” do GitHub é o projeto de desenvolvimento. Para instalá-lo, siga a seção de compilação abaixo. A extensão usa Manifest V3 e requer Chromium 116 ou mais recente.

## Onde usar

- **[Jogar com bots](https://www.chess.com/play/computer)** abre o tabuleiro de computador do Chess.com. Use xadrez padrão. A extensão lê a posição e desenha as setas na sua vez. Você movimenta as peças.
- **Treino local** abre um tabuleiro da própria extensão para dois amigos no mesmo dispositivo. Combinem a cor que receberá as dicas. Clique na origem e no destino ou arraste a peça. Também é possível usar as teclas de direção e Enter, virar o tabuleiro, desfazer lances e escolher a peça de promoção.

![Treino local com dicas para as brancas](docs/treino.png)

### Se as setas não aparecerem

Se uma partida aberta mostrar **Abra uma partida**, confirme que está na versão 1.3.2 ou mais recente e recarregue a aba. O Chess.com pode trocar o endereço de `/game/live/123` para `/game/123` durante a partida. As duas formas agora identificam o mesmo jogo.

Abra o painel na aba da partida e leia a mensagem abaixo de **Minha cor**. Ela informa quantas setas estão visíveis ou por que a extensão está aguardando.

- **Auto** usa a identificação do jogador e as cores dos relógios. Sem esses dados, assume que você está embaixo e usa a orientação do tabuleiro. Se a detecção falhar, escolha a cor manualmente. O treino local usa a última cor escolhida manualmente ou, por padrão, as brancas.
- **Aguardando a vez** indica que o outro lado joga agora. Se já for a sua vez e o painel indicar outra cor, selecione **Auto** ou corrija a seleção manual.
- Se a posição estiver indisponível, abra **Lances** e aguarde o fim da animação. Se o painel não detectar o tabuleiro, indicar falha no motor ou não exibir uma mensagem na aba da partida, recarregue essa aba. Confira também se a extensão tem acesso ao Chess.com.

Se o site indicar **Partida abortada** antes do primeiro lance, o painel informa quantas setas a extensão conseguiu detectar na posição inicial. Essa verificação exige a aba em primeiro plano e as setas dentro da área visível. A contagem fica só na memória da aba e se perde ao recarregar ou mudar de partida. **Sem setas registradas** significa que a extensão não conseguiu confirmar a exibição. O diagnóstico não recupera dados de versões anteriores.

### Contra pessoas · Sem filtro de rating

**Risco de encerramento da conta.** A [política de fair play do Chess.com](https://www.chess.com/legal/fair-play) proíbe ajuda de motores contra pessoas, inclusive sem rating e com a concordância do amigo. Use as dicas no treino local ou [contra bots](https://support.chess.com/en/articles/8614091-how-can-i-play-against-the-chess-com-bots) para treinar dentro das regras. A revisão pode ser usada depois do resultado com as dicas desligadas.

O modo **Contra pessoas** começa desligado. Reserve-o para experimentos privados com amigos, com autorização dos participantes e do Chess.com. O consentimento do adversário, por si só, não evita o risco de banimento.

- Ao ligar **Contra pessoas**, o painel pede confirmação. **Cancelar**, **Esc** ou fechar o painel mantém esse modo desligado.
- **Confirmar** também liga o controle geral. As dicas passam a valer em **todas as abas de partidas ao vivo e diárias**, inclusive em jogos com rating ou com status desconhecido. Não é preciso abrir a aba Informações. A configuração fica salva até você desligá-la.
- Desligar **Contra pessoas** interrompe apenas as dicas contra jogadores. Desligar o controle geral interrompe todas as dicas e cancela o aceite. Para voltar a usar o modo contra pessoas, confirme novamente.

<img src="docs/confirmacao.png" alt="Confirmação do modo contra pessoas com aviso de banimento e botões Cancelar e Confirmar" width="372">

### Revisar grátis

Ao detectar o fim da partida, a extensão exibe **Revisar grátis** no canto inferior direito, mesmo com as dicas desligadas. Funciona em partidas terminadas com ou sem rating, contra bots e no treino local. O Stockfish 18 Lite analisa os lances no dispositivo, sem consumir uma revisão paga nem enviar a partida para uma API. A extensão precisa do histórico de lances. Se estiver oculto, abra a aba **Lances**. Quando a extensão reconhece uma partida abortada sem lances, ela oculta o botão de revisão. Variantes com posições iniciais especiais não têm revisão garantida.

- A revisão coloca sua cor na parte de baixo. Os nomes aparecem junto ao tabuleiro e nas colunas de **Resumo** e **Lances**. A extensão usa a identificação do jogador e as cores dos relógios quando disponíveis. Se a página não identificar a conta, assume que o jogador inicialmente na parte inferior é você. No treino local, vale a cor selecionada ao abrir a revisão. Use **F** para virar.
- Clique em **Reproduzir** ou pressione **K** para assistir aos lances. O mesmo controle pausa a partida. No fim, pressione novamente para assistir desde o início. Para ir a um lance, clique no gráfico, na lista ou use as teclas de direção.
- O selo na casa de destino indica a classificação da jogada. **Jogado** e **Melhor** mostram as posições resultantes. **Comparar** mostra as duas opções na posição anterior. Clique na contagem de uma categoria para navegar entre suas ocorrências.
- No gráfico, a área branca cresce quando as brancas ganham vantagem e a preta cresce quando as pretas ficam melhores. As bolinhas seguem as cores dos selos. Livro, Melhor, Ótimo, Bom e Impreciso ficam sem bolinha.
- O cronômetro mostra o **tempo gasto em cada lance** quando a partida fornece esse dado. Se faltar, confira a opção [Mostrar tempos no Chess.com](https://support.chess.com/en/articles/8646920-how-do-i-turn-on-or-off-timestamps). O tempo restante tem um ícone de relógio próprio e só aparece se estiver registrado para aquele lance. A extensão nunca usa o relógio final para estimar tempos anteriores.

![Revisão de um sacrifício de cavalo, com a resposta indicada pela seta e o resumo de categorias](docs/revisao.png)

### Simular outra continuação

1. Escolha onde começar. **Comparar** usa a posição anterior ao lance selecionado. **Jogado** parte da posição após a jogada real. **Melhor** parte do lance sugerido pelo motor.
2. Arraste uma peça ou clique na origem e no destino. Também é possível clicar em **Simular** para ver a resposta sugerida antes de mexer nas peças. Use as teclas de direção com foco no tabuleiro e **Enter** para jogar pelo teclado.
3. A barra à esquerda acompanha a posição e a orientação do tabuleiro. A área maior indica o lado em vantagem. A avaliação numérica é expressa em peões e **M** indica mate forçado. O selo classifica o lance que você acabou de jogar. A seta translúcida mostra a resposta do outro lado. Clique em **Melhor resposta** para experimentá-la.
4. Use os controles de navegação para desfazer ou refazer lances da variante. Ao voltar e jogar outro lance, você substitui a continuação simulada. **Voltar à partida** restaura a posição original. O histórico, o gráfico e a precisão da partida ficam intactos.

Arraste com o **botão direito** para desenhar uma seta laranja ou clique com ele para circular uma casa. Segure **Shift** para vermelho, **Ctrl** para azul ou **Alt** para verde. Repita o gesto para apagar uma marca. Um clique esquerdo ou **Esc** limpa as marcações. Sem seleção nem marcações, **Esc** sai da simulação.

O cálculo das variantes roda localmente, mesmo com as dicas desativadas. A resposta e a categoria podem mudar enquanto a busca se aprofunda. As variantes ficam na memória da aba e são descartadas ao sair da simulação.

### Como a revisão classifica os lances

O resumo, o histórico e o tabuleiro usam as mesmas cores e símbolos. **Melhor** e **Ótimo** têm o mesmo verde. A estrela indica **Melhor** e o joinha indica **Ótimo**.

A revisão confere se a posição exibida pertence à sequência de lances da partida. Ao trocar de jogo na mesma aba, o histórico atual tem prioridade mesmo que a partida anterior tenha sido mais longa. O Stockfish local compara duas linhas com profundidade máxima de 14 e limite de 90 mil nós por posição. O tempo de análise varia com o aparelho.

**Livro** identifica lances de abertura conhecidos e mostra o código ECO e o nome da abertura. O índice local contém 7.982 posições de 3.865 linhas da [base de aberturas do Lichess](https://github.com/lichess-org/chess-openings/tree/48a8c0e733facfdc9a3723fe882e51ec28014074). Aceita transposições e confere a vez, os direitos de roque e a captura *en passant*. Uma armadilha conhecida ainda pode receber um selo de erro ou mate.

**Brilhante** exige um sacrifício de peça ou de qualidade em uma posição competitiva. A revisão considera capturas legais e recapturas, inclusive se o adversário recusou o sacrifício. Verifica se o lance ficou próximo da melhor opção, se a posição continua viável e se outra opção já ganhava facilmente. Nos finais, exige uma diferença importante para a segunda opção. A definição segue a [explicação pública do Chess.com](https://www.chess.com/article/view/how-to-play-a-brilliant-move).

As classificações básicas usam as [faixas de perda de pontos esperados do Chess.com](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc). A pontuação vai de 0 a 1, com 0,5 para uma posição equilibrada. Perder um peão em uma partida equilibrada pode ter mais peso do que perder o mesmo peão com ampla vantagem.

| Perda estimada | Selo básico |
| --- | --- |
| Zero | Melhor |
| Até 0,02 | Ótimo |
| Acima de 0,02 até 0,05 | Bom |
| Acima de 0,05 até 0,10 | Impreciso |
| Acima de 0,10 até 0,20 | Erro |
| Acima de 0,20 | Capivarada |

**Excelente** destaca uma escolha decisiva em relação à segunda linha. **Traiçoeiro** identifica ameaças inesperadas em lances bons ou imprecisos. **Chance perdida** sinaliza uma vitória ou mate desperdiçado. Para marcar **Capivarada**, a revisão também exige um mate permitido ou uma perda de material na continuação do motor, conforme a [atualização do Chess.com](https://www.chess.com/news/view/chesscom-launches-game-review-v2). Se faltar essa evidência, o lance recebe **Erro**.

Os selos e a precisão são **estimativas independentes**. A extensão usa como referência a [curva de avaliação do Lichess](https://lichess.org/page/accuracy) e faz um ajuste próprio conforme o rating visível de quem jogou. Sem esse dado, usa a curva neutra. A precisão de cada cor é a média de `100 / (1 + 5 × perda de pontos esperados)`. Os resultados podem divergir dos do Chess.com. O próprio site explica por que [o resumo imediato e a revisão completa podem discordar](https://support.chess.com/en/articles/8584089-how-does-game-review-work).

## Personalidades

<img src="docs/painel.png" alt="Painel com a cor em Auto, duas setas para as pretas e o estilo Traiçoeiro ativo" width="372">

| Estilo | Como escolhe os lances |
| --- | --- |
| Default | Começa com o Stockfish local. Quando a API retorna um lance legal, ele vira a primeira escolha. O melhor lance local diferente dele aparece como segunda opção. |
| Sacrificador | Prioriza sacrifícios de peça tão bons ou quase tão bons quanto a linha principal, desde que a posição continue saudável e outra escolha não ganhe facilmente. Em seguida, procura preparar um sacrifício na próxima vez ou oferecer material com pequena perda de avaliação. |
| Noob | Mostra os dois piores resultados previstos para quem está jogando, depois de avaliar todos os lances legais na mesma profundidade. |
| Traiçoeiro | Procura um lance bom ou impreciso com sacrifício, garfo ou ameaça de mate que a melhor jogada não oferece. Descarta recuos simples e recapturas identificadas pelo lance anterior. |

Os dois estilos usam os [critérios públicos do Chess.com](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc) como referência. O site considera o rating e, no caso de Traiçoeiro, a raridade do lance entre jogadores de nível semelhante. A extensão usa a avaliação local em centésimos de peão e os motivos táticos da posição. Por isso, **não há garantia de selo oficial**.

O cálculo é progressivo. As setas podem mudar conforme o motor aprofunda a busca. Sacrificador e Traiçoeiro preservam os mates forçados detectados e recorrem à avaliação do motor quando falta um lance do estilo desejado.

## Como funciona

- A extensão tenta obter uma posição completa em FEN, formato que inclui peças, vez de jogar, roque e captura *en passant*. Confere a disposição das peças na página. Se o site omitir a posição completa, a extensão tenta confirmá-la por meio do histórico de lances ou de uma transição legal do tabuleiro. Se faltar informação, suspende as dicas.
- No Default, uma consulta ao [Stockfish.online](https://www.stockfish.online/docs.php) em profundidade 13 roda junto com o Stockfish 18 Lite local. A API devolve uma linha de jogo. O campo `ponder` é uma resposta do adversário. A segunda sugestão vem do cálculo local com MultiPV.
- Se a API falhar ou demorar mais de três segundos, as dicas locais continuam disponíveis. Os outros três estilos usam apenas o motor local e comparam todos os lances legais. O limite de busca local é de 850 ms no Default e de 1.200 ms nos outros estilos, além do tempo de inicialização.
- Trocar a posição, a cor ou o perfil cancela o cálculo anterior. O interruptor do painel liga ou desliga as sugestões em todas as abas. Virar o tabuleiro muda apenas sua orientação.

## Privacidade e permissões

Em **ChessBestMove → Diagnóstico**, você pode conferir a leitura dos lances, a abertura da revisão e a análise local. Se a leitura falhar, o painel indica o motivo e, quando possível, o número do meio-lance. O registro guarda os últimos 32 eventos da sessão em `storage.session`, com horários, códigos e contagens. Não inclui nomes, links, identificadores de partidas, posições ou lances. Quem tiver acesso ao perfil do navegador pode consultá-lo. Nenhum registro é enviado ao site ou ao desenvolvedor. **Limpar registros** apaga apenas o diagnóstico.

As preferências de idioma, cor, perfil e interruptores ficam em `storage.local`. A extensão lê o tabuleiro, os jogadores e o histórico na aba. Ao solicitar uma revisão, a posição inicial, os lances, a cor do jogador, os nomes, os ratings e os tempos disponíveis ficam em `storage.session`, limitados às últimas 20 revisões da sessão do navegador. Os ratings servem apenas para a classificação local dos lances. O documento `offscreen` executa o motor de dicas em um Web Worker. O código e o WebAssembly estão incluídos na extensão. Até 64 resultados de dicas podem ficar em memória. Não há cadastro, anúncios ou telemetria da extensão.

No modo Default ativo, para uma posição nova na vez da cor escolhida, a extensão envia a FEN e a profundidade para `https://stockfish.online/api/s/v2.php`. A consulta omite cookies, nome de usuário e URL da partida. Como em qualquer conexão direta, o servidor recebe o endereço IP. Para manter o cálculo inteiramente no dispositivo, selecione outro estilo antes de ativar.

## Compilação e testes

Use Node.js 24 e npm na raiz do projeto.

```sh
npm ci
npm test
npm run build
```

Carregue a pasta `dist/` no navegador. A compilação também gera o ZIP da versão na raiz.

O índice de aberturas já acompanha o código. Para recriá-lo, execute `node scripts/generate-opening-book.js` com acesso à internet. O script baixa as cinco tabelas de uma revisão fixa da base CC0 e gera `src/opening-data.json`.

### Testes de integração

```sh
npx playwright install chromium --no-shell
npm run test:browser
node scripts/browser-test.js --online
```

O teste padrão deixa a API indisponível para exercitar o motor local. A última linha testa também a API real com a posição inicial. Para usar o Brave, defina a variável de ambiente `BROWSER_PATH` com o caminho do executável. Os testes usam perfis temporários, o motor WebAssembly empacotado e páginas de teste locais que reproduzem os elementos do tabuleiro. Nenhuma partida humana é aberta.

A revisão é testada em português e inglês, com selos de abertura, nomes, tempos, ratings e categorias. O teste de troca de jogo mantém a lista antiga de 42 meios-lances na tela durante a navegação e depois carrega uma partida de 31 meios-lances. Confere a sequência completa e a explicação de um sacrifício recusado.

Os testes da versão 2.0 exercitam simulação por clique, arraste e teclado, cancelamento de buscas, mate, subpromoção, captura *en passant*, anotações, preservação da partida e barra de avaliação em duas orientações. Também conferem os 60 SVGs adicionais, as paletas, a persistência das escolhas, os sons sintetizados, a velocidade das animações e o diagnóstico local.

O teste de navegador simula a mudança de endereço do Chess.com, o carregamento direto do link curto e a troca de brancas para **Auto**. Verifica as duas sugestões para as pretas e também para as brancas antes do primeiro lance. Confere a legalidade, as opacidades, os pixels das setas e a remoção delas quando o jogo é abortado sem lances. O teste também confere a contagem após o encerramento, a troca de partida e o caso em que a página deixa as setas transparentes. Mudanças na página do Chess.com podem afetar a leitura. Esses testes não comprovam o funcionamento em uma partida humana real. O treino local independe do site.

## Licença

O código é livre sob a [GNU GPL v3](LICENSE). Você pode usar, estudar, modificar e redistribuir conforme a licença. Veja os [créditos e fontes dos componentes](NOTICES.md). O [serviço Stockfish.online](https://www.stockfish.online/LICENSE) permite uso não comercial. Para uso comercial, retire a integração com esse serviço ou obtenha autorização do provedor.
