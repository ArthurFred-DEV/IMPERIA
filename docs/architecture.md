# Arquitetura do IMPERIA

## Objetivo da arquitetura

Entregar uma base tecnica coerente para um jogo web de navegador, com baixo risco de execucao para um time pequeno, e facil de justificar academicamente em um TCC.

## Decisao principal

Foi escolhido um **monolito modular em monorepo**.

Motivos:

- reduz complexidade operacional
- facilita onboard da equipe
- simplifica deploy e ambiente local
- permite separar dominios sem pagar o custo de microservicos
- gera uma narrativa arquitetural clara para apresentacao do TCC

## Visao geral

```text
Phaser (frontend) -> API Fastify -> Prisma -> PostgreSQL
                         |
                         -> Redis
                         |
                         -> Groq API
```

## Camadas

### Frontend

Responsavel por:

- loop de gameplay
- renderizacao com Phaser
- preload de assets
- fluxo de escritorio/gabinete
- consumo da API
- fallback local para prototipacao visual

### Backend

Responsavel por:

- expor endpoints do jogo
- validar payloads
- integrar com Groq
- normalizar respostas
- aplicar fallback offline
- persistir telemetria e runs futuras
- health checks e rate limiting

### Shared

Responsavel por:

- contratos entre frontend e backend
- tipos centrais do dominio
- constantes como eras e indicadores base

## Modulos iniciais do backend

- `health`: status da API, banco e cache
- `world`: geracao do mundo inicial
- `laws`: geracao de leis
- `outcomes`: consequencias das decisoes
- `events`: eventos aleatorios
- `vice`: dicas e propostas do vice-presidente
- `telemetry`: captura de eventos do jogo

## Modulos iniciais do frontend

- `game/scenes`: ciclo de cenas Phaser
- `game/services`: cliente HTTP e fallbacks
- `modules/game-state`: estado local da sessao

## Persistencia inicial

O schema Prisma comeca simples:

- `Run`: representa uma partida ou sessao futura
- `TelemetryEvent`: eventos para diagnostico, UX e balancing

No MVP o save principal continua local no navegador. A persistencia em banco entra primeiro para observabilidade, extensao futura e estrutura de TCC.

## Integracao com IA

O backend conversa com a Groq via HTTP server-to-server. A chave nunca vai para o cliente. Caso a IA falhe, o sistema cai para um fallback offline com conteudo curado e heuristicas simples.

## Estrategia de assets

Os assets vivem em `apps/frontend/public/assets/` para manter o fluxo inicial simples. Essa escolha reduz friccao no começo do projeto e permite que a equipe artistica entregue imagens sem depender de pipelines mais complexos.

## Decisoes importantes

### Por que nao microservicos

- escopo nao pede distribuicao independente
- custo de observabilidade e integracao seria desnecessario
- aumentaria o tempo de setup sem ganho pratico no MVP

### Por que Phaser

- curva de aprendizado baixa para equipe web
- bom encaixe com jogo 2D orientado a cenas
- leve para navegador
- excelente para iteracao rapida

### Por que Fastify

- simples, rapido e tipado
- plugins maduros para CORS e rate limit
- boa experiencia com TypeScript

### Por que Prisma

- schema legivel para documentacao
- onboarding facil
- bom encaixe com PostgreSQL
