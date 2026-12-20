# ChessBestMove

Extensão para Chrome e Brave com dicas de treino e revisão gratuita de partidas de xadrez padrão. Escolha uma cor e uma personalidade. A seta verde indica a primeira escolha (100% de opacidade) e a azul indica a segunda (25%). Se houver um único lance legal, aparece uma seta.

**Feito pelo Codex, IA da OpenAI. Pode conter erros.** Confira as sugestões antes de usá-las. O projeto é independente e não tem vínculo com o Chess.com.

[Baixar a extensão pronta](https://github.com/KoalApenas/ChessBestMove/releases/download/v1.1.0/ChessBestMove-v1.1.0.zip) · [Histórico de versões](https://github.com/KoalApenas/ChessBestMove/releases)

![Revisão de uma partida, com gráfico e comparação entre o lance jogado e o recomendado](docs/revisao.png)

## Instalação

1. Baixe o arquivo **ChessBestMove-v1.1.0.zip** em [Releases](https://github.com/KoalApenas/ChessBestMove/releases/latest) e extraia-o para uma pasta permanente.
2. Abra `chrome://extensions` ou `brave://extensions` e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta extraída que contém `manifest.json`.
4. Fixe o ícone do cavalo na barra do navegador. Abra o painel, escolha sua cor, escolha um estilo e ative as sugestões. Elas começam desligadas.
5. Use o botão **EN** para mudar para inglês e **PT** para voltar ao português. A escolha vale para o painel, o treino e a revisão.

**Atualização da versão 1.0.0**. Extraia a nova versão na mesma pasta da anterior e clique em **Recarregar** no cartão da extensão. Recarregue também as abas do Chess.com. A versão 1.1.0 passa a ler páginas de partidas humanas para detectar o resultado, os jogadores e o status de rating.

O arquivo “Source code” do GitHub é o projeto de desenvolvimento. Para instalá-lo, siga a seção de compilação abaixo. A extensão usa Manifest V3 e requer Chromium 116 ou mais recente.

## Onde usar

- **[Jogar com bots](https://www.chess.com/play/computer)** abre o tabuleiro de computador do Chess.com. Use xadrez padrão. A extensão lê a posição e desenha as setas na sua vez. Você movimenta as peças.
- **Treino local** abre um tabuleiro da própria extensão para dois amigos no mesmo dispositivo. Combinem a cor que receberá as dicas. Clique na origem e no destino ou arraste a peça. Também é possível usar as teclas de direção e Enter, virar o tabuleiro, desfazer lances e escolher a peça de promoção.

![Treino local com dicas para as brancas](docs/treino.png)

### Amigo no Chess.com

**Risco de encerramento da conta.** A [política de fair play do Chess.com](https://www.chess.com/legal/fair-play) proíbe ajuda de motores contra pessoas, inclusive sem rating e com a concordância do amigo. Use as dicas no treino local ou [contra bots](https://support.chess.com/en/articles/8614091-how-can-i-play-against-the-chess-com-bots) para treinar dentro das regras. A revisão pode ser usada depois do resultado com as dicas desligadas.

O modo de amigo começa sem nenhum nome cadastrado. O painel **Amigo no Chess.com** aceita um único nome de usuário. **Limpar** revoga essa configuração. Combine o treino com seu amigo antes de usá-lo.

As dicas contra pessoas exigem correspondência exata com o adversário no topo do tabuleiro e uma indicação explícita de partida sem rating. O usuário precisa abrir a aba **Info** ou **Informações** na partida. Depois da confirmação, pode voltar à aba de lances. Se o site não mostrar o status reconhecido em português ou inglês, as dicas ficam bloqueadas. Trocar de partida, inclusive numa revanche, exige nova confirmação. Um parâmetro no endereço ou uma mensagem no chat não serve como confirmação.

### Revisar grátis

Ao detectar o fim da partida, a extensão exibe **Revisar grátis** no canto inferior direito, mesmo com as dicas desligadas. Funciona em partidas terminadas com ou sem rating, contra bots e no treino local. O Stockfish 18 Lite analisa os lances no dispositivo, sem consumir uma revisão paga nem enviar a partida para uma API. A extensão precisa do histórico de lances. Se estiver oculto, abra a aba **Lances**. Partidas abortadas sem lances e variantes com posições iniciais especiais não têm revisão garantida.

Clique no gráfico, selecione um lance ou use as setas do teclado. **Jogado** e **Melhor** mostram as posições resultantes. **Comparar** mostra as duas opções na posição anterior. Clique na contagem de uma categoria para navegar entre suas ocorrências.

As dez categorias são Brilhante, Excelente, Traiçoeiro, Melhor, Ótimo, Bom, Impreciso, Erro, Chance perdida e Capivarada. As classificações e a precisão são estimativas próprias, independentes do [sistema do Chess.com](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc). O motor compara duas linhas com até 90 ms por posição e profundidade máxima de 14. A extensão combina perda de avaliação, sacrifícios, ameaças e mates. A precisão estima a média de `100 / (1 + perda em peões)` dos lances analisados de cada cor.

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

As preferências, inclusive o nome do amigo, são salvas no navegador com `storage.local`. A extensão acompanha a posição e o histórico da partida na aba para detectar o fim do jogo. Ao solicitar uma revisão, a posição inicial e os lances ficam em `storage.session`, limitados às últimas 20 revisões da sessão do navegador. O documento `offscreen` executa o motor de dicas em um Web Worker. O código e o WebAssembly estão incluídos na extensão. Até 64 resultados de dicas podem ficar em memória. Não há cadastro, anúncios ou telemetria da extensão.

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

Se as dicas não aparecerem, verifique a cor, a vez de jogar e a chave de ativação. A leitura da página pode parar de funcionar após mudanças do Chess.com. Os testes de integração usam páginas controladas com os elementos observados no site e não comprovam o funcionamento em uma partida humana real. O treino local independe do site.

## Licença

O código é livre sob a [GNU GPL v3](LICENSE). Você pode usar, estudar, modificar e redistribuir conforme a licença. Veja os [créditos e fontes dos componentes](NOTICES.md). O [serviço Stockfish.online](https://www.stockfish.online/LICENSE) permite uso não comercial. Para uso comercial, retire a integração com esse serviço ou obtenha autorização do provedor.
