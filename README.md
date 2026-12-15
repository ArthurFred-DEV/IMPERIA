# ImperIA

**Simulador de governo em 15 turnos · Phaser 3, TypeScript e Fastify**

No primeiro turno, o conselho propõe uma feira popular. Os moradores querem preços menores, mas as guildas resistem à perda de seus monopólios. Você pode aprovar, negociar ou rejeitar a proposta. O jornal mostra o que mudou e o próximo decreto chega à mesa.

[Jogar offline](#experimente-o-gabinete) · [Conhecer a interface](docs/gabinete.md) · [Ver os resultados do TCC](docs/resultados.md)

![Ilustração do gabinete com o decreto sobre a mesa](apps/frontend/public/assets/gabinete.jpg)

## Minha contribuição

Sou [Arthur Rodrigues Frederico](https://github.com/ArthurFred-Gamer). Trabalhei no frontend deste TCC de Ciência da Computação da UNIRP. Implementei o protótipo do menu com navegação e áudio em Phaser, a tela de carregamento e a interface do gabinete. O desafio no gabinete foi manter o decreto legível e a partida consistente enquanto a API gera o texto em segundo plano.

| Desafio | Como resolvi | Código |
| --- | --- | --- |
| O papel precisa continuar clicável quando a janela muda de tamanho | Um `ResizeObserver` acompanha a área do canvas. A interface posiciona os controles em relação à ilustração. | [OfficeInterface.ts](apps/frontend/src/game/ui/OfficeInterface.ts) |
| Uma resposta atrasada pode sobrescrever o decreto seguinte | A cena confere a sessão, a partida e o turno antes de exibir o texto refinado. | [OfficeScene.ts](apps/frontend/src/game/scenes/OfficeScene.ts) |
| O jogador pode clicar duas vezes enquanto a API responde | Os botões ficam bloqueados durante o envio. Se o próximo decreto falhar, a cena mantém a decisão já registrada. | [Fluxo de decisão](docs/gabinete.md) |

## Experimente o gabinete

1. Abra [ImperIA.html](demo/ImperIA.html) e clique na seta de download **↓** no canto superior direito do arquivo no GitHub. O botão **Download raw file** funciona mesmo quando o arquivo é grande demais para a prévia.
2. Abra o arquivo baixado no navegador. A partida funciona offline, sem instalação.
3. Clique no papel sobre a mesa, escolha uma resposta e confira os quatro indicadores no jornal. **Demo local · Reiniciar** volta ao primeiro turno.

Para gerar a demonstração a partir do código, use **Node.js 22** e npm na raiz do projeto.

```sh
npm ci
npm run demo
```

O comando gera `dist/ImperIA.html`. A [demonstração](demo/main.ts) usa a mesma interface e o mesmo [motor de regras](apps/backend/src/modules/game/rules.engine.ts) da aplicação. Os textos são predefinidos. O navegador mantém a partida em memória e dispensa Docker, serviços de IA e chaves de API.

## Como funciona a versão completa

O TCC investiga se recuperar decisões anteriores ajuda um modelo de linguagem a manter a história coerente. Por exemplo, no segundo turno o jogador pode fechar as minas de Lumis. No décimo, o narrador precisa levar essa escolha em conta ao descrever a produção de minério.

1. O frontend em Phaser envia a escolha para a [API Fastify](apps/backend/src/modules/runs/run.route.ts).
2. O motor calcula economia, bem-estar, estabilidade e apoio popular. O modelo de linguagem recebe o resultado para narrar as consequências.
3. A [memória](apps/backend/src/modules/memory/memory.service.ts) recupera contexto da partida no PostgreSQL com pgvector. A [auditoria](apps/backend/src/modules/audit/audit.service.ts) verifica inconsistências na narrativa.
4. A interface apresenta a notícia e libera o próximo decreto. O jogador vence ao concluir 15 turnos com pelo menos 50 em cada indicador. Um valor de 10 ou menos encerra o governo imediatamente.

## O que observamos no TCC

A equipe comparou cinco configurações em **50 partidas e 750 turnos**. Nos dois grupos com recuperação de contexto (RAG), o modelo acertou todas as 140 perguntas sobre decisões anteriores em cada grupo. Mesmo assim, ele ainda podia citar uma decisão no momento errado.

O modelo de 3 bilhões de parâmetros com RAG e uma rodada de correção registrou **13 turnos com violações graves em 150**, contra **30 em 150** no modelo de 8 bilhões sem memória. É uma redução de 57% neste experimento. O mesmo auditor escolheu a reescrita e avaliou o resultado, o que pode favorecer o grupo com correção. Veja [os cinco grupos, o método e os limites do estudo](docs/resultados.md).

## Rodar com Docker

Use o Docker Desktop com contêineres Linux. Copie `.env.example` para `.env` na primeira execução. No PowerShell, execute

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

O Ollama baixa os modelos do narrador, da busca vetorial e do juiz na primeira execução. Reserve alguns gigabytes de espaço e aguarde o serviço `ollama-init` terminar. Abra [o jogo](http://localhost:5173) e selecione **Novo Jogo**. A [rota de saúde](http://localhost:5173/api/health) permite verificar o PostgreSQL e o Redis. Para encerrar, use `docker compose down`.

## Testar e compilar

Depois de `npm ci`, gere o cliente Prisma, execute os testes do backend e compile os três pacotes.

```sh
npm run prisma:generate --workspace @imperia/backend
npm test
npm run lint
npm run typecheck
npm run build
```

## Equipe e documentação

O projeto foi desenvolvido em equipe por [Arthur](https://github.com/ArthurFred-Gamer), [Felipe](https://github.com/Felipinhooo27), [Gabriel](https://github.com/Lentini-imperIA) e [Vinicius](https://github.com/Vini-Imperia). A pesquisa, os serviços de IA, o backend e a camada analítica fazem parte do trabalho coletivo. A demonstração offline foi acrescentada para esta edição de portfólio.

[Decisões de interface](docs/gabinete.md) · [Resultados do benchmark v5](docs/resultados.md) · [Arquitetura original](docs/architecture.md) · [Protocolo inicial v3](docs/tcc-protocolo-v3.md)
