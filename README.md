# ChessBestMove

Extensão para Chrome e Brave que mostra dois lances no tabuleiro durante o treino. Escolha uma cor e uma personalidade. A seta verde indica a primeira escolha (100% de opacidade) e a azul indica a segunda (25%). Se houver um único lance legal, aparece uma seta.

**Feito pelo Codex, IA da OpenAI. Pode conter erros.** Confira as sugestões antes de usá-las. O projeto é independente e não tem vínculo com o Chess.com.

[Baixar a extensão pronta](https://github.com/KoalApenas/ChessBestMove/releases/download/v1.0.0/ChessBestMove-v1.0.0.zip) · [Histórico de versões](https://github.com/KoalApenas/ChessBestMove/releases)

![Treino local com dicas do Stockfish para as brancas](docs/treino.png)

## Instalação

1. Baixe o arquivo **ChessBestMove-v1.0.0.zip** em [Releases](https://github.com/KoalApenas/ChessBestMove/releases/latest) e extraia-o para uma pasta permanente.
2. Abra `chrome://extensions` ou `brave://extensions` e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta extraída que contém `manifest.json`.
4. Fixe o ícone do cavalo na barra do navegador. Abra o painel, escolha sua cor, escolha um estilo e ative as sugestões. Elas começam desligadas.
5. Clique em **Jogar com bots** ou **Treino local**. Se o Chess.com já estava aberto antes da instalação, recarregue a página.

O arquivo “Source code” do GitHub é o projeto de desenvolvimento. Para instalá-lo, siga a seção de compilação abaixo. A extensão usa Manifest V3 e requer Chromium 116 ou mais recente.

## Onde usar

- **[Jogar com bots](https://www.chess.com/play/computer)** abre o tabuleiro de computador do Chess.com. Use xadrez padrão. A extensão lê a posição e desenha as setas na sua vez. Você movimenta as peças.
- **Treino local** abre um tabuleiro da própria extensão para dois amigos no mesmo dispositivo. Combinem a cor que receberá as dicas. Clique na origem e no destino ou arraste a peça. Também é possível usar as teclas de direção e Enter, virar o tabuleiro, desfazer lances e escolher a peça de promoção.

A [política de fair play do Chess.com](https://www.chess.com/legal/fair-play) proíbe análise por motor em partidas contra outras pessoas, inclusive amistosas sem rating. [Partidas contra bots são sempre sem rating](https://support.chess.com/en/articles/8614091-how-can-i-play-against-the-chess-com-bots). A integração exige o endereço de bots e o identificador do tabuleiro de computador. Partidas ao vivo, diárias, partidas humanas sem rating, problemas e outras páginas ficam de fora. Não há opção para liberar essas páginas.

## Personalidades

<img src="docs/painel.png" alt="Painel de configurações com o estilo Traiçoeiro ativo" width="372">

| Estilo | Como escolhe os lances |
| --- | --- |
| Default | Começa com o Stockfish local. Quando a API retorna um lance legal, ele vira a primeira escolha. O melhor lance local diferente dele aparece como segunda opção. |
| Sacrificador | Dá preferência a ofertas de material que o adversário pode aceitar. Admite até 1,5 peão de perda estimada em relação à melhor avaliação. A classificação de “brilhante” no Chess.com não é garantida. |
| Noob | Mostra os dois piores resultados previstos para quem está jogando, depois de avaliar todos os lances legais na mesma profundidade. |
| Traiçoeiro | Procura garfos, xeques, ameaças e iscas que o motor recomenda recusar. Admite até um peão de perda estimada. |

O cálculo é progressivo. As setas podem mudar conforme o motor aprofunda a busca. As avaliações têm limite de tempo, e uma armadilha depende da resposta do adversário. Sacrificador e Traiçoeiro mantêm a prioridade de mates forçados detectados.

## Como funciona

- A extensão tenta obter uma posição completa em FEN, formato que inclui peças, vez de jogar, roque e captura *en passant*. Confere a disposição das peças na página. Quando o site não fornece FEN, tenta reproduzir os lances visíveis ou reconhecer uma transição legal. Se faltar informação, suspende as dicas.
- No Default, uma consulta ao [Stockfish.online](https://www.stockfish.online/docs.php) em profundidade 13 roda junto com o Stockfish 18 Lite local. A API devolve uma linha de jogo. O campo `ponder` é uma resposta do adversário. A segunda sugestão vem do cálculo local com MultiPV.
- Se a API falhar ou demorar mais de três segundos, as dicas locais continuam disponíveis. Os outros três estilos usam apenas o motor local e comparam todos os lances legais. O limite de busca local é de 850 ms no Default e de 1.200 ms nos outros estilos, além do tempo de inicialização.
- Trocar a posição, a cor ou o perfil cancela o cálculo anterior. O interruptor do painel liga ou desliga as sugestões em todas as abas. Virar o tabuleiro muda apenas sua orientação.

## Privacidade e permissões

As preferências são salvas no navegador com `storage`. O documento `offscreen` executa o motor local em um Web Worker. O código e o WebAssembly estão incluídos na extensão. Até 64 resultados podem ficar em memória. Não há cadastro, anúncios ou telemetria da extensão.

No modo Default ativo, para uma posição nova na vez da cor escolhida, a extensão envia a FEN e a profundidade para `https://stockfish.online/api/s/v2.php`. A consulta omite cookies, nome de usuário e URL da partida. Como em qualquer conexão direta, o servidor recebe o endereço IP. Para manter o cálculo inteiramente no dispositivo, selecione outro estilo antes de ativar.

## Compilação e testes

Use Node.js 24 e npm na raiz do projeto.

```sh
npm ci
npm test
npm run build
```

Carregue a pasta `dist/` no navegador. A compilação também gera o ZIP da versão na raiz.

### Testes de integração

```sh
npx playwright install chromium --no-shell
npm run test:browser
node scripts/browser-test.js --online
```

O teste padrão deixa a API indisponível para exercitar o motor local. A última linha testa também a API real com a posição inicial. Para usar o Brave, defina a variável de ambiente `BROWSER_PATH` com o caminho do executável. Os testes usam perfis temporários, o motor WebAssembly empacotado e páginas de teste locais que reproduzem os elementos do tabuleiro. Nenhuma partida humana é aberta.

Se as dicas não aparecerem, verifique a cor, a vez de jogar e a chave de ativação. Reabra a página pelo botão **Jogar com bots**. Mudanças no site podem afetar a leitura do tabuleiro. O treino local independe do site.

## Licença

O código é livre sob a [GNU GPL v3](LICENSE). Você pode usar, estudar, modificar e redistribuir conforme a licença. Veja os [créditos e fontes dos componentes](NOTICES.md). O [serviço Stockfish.online](https://www.stockfish.online/LICENSE) permite uso não comercial. Para uso comercial, retire a integração com esse serviço ou obtenha autorização do provedor.
