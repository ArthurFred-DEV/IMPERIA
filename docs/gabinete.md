# Uma decisão no gabinete

## Da mesa ao jornal

O gabinete combina uma cena do Phaser com controles HTML. A cena cuida do ciclo da partida e a interface acompanha a posição do canvas. Assim, o jogador pode abrir o decreto pelo teclado, rolar um texto longo e fechar a janela com Escape.

```mermaid
sequenceDiagram
  actor Pessoa as Jogador
  participant UI as OfficeInterface
  participant Cena as OfficeScene
  participant API as Fastify
  Pessoa->>UI: Examinar decreto
  UI->>Cena: Aprovar, negociar ou rejeitar
  Cena->>UI: Bloquear novas decisões
  Cena->>API: POST /api/runs/{id}/decision
  API-->>Cena: Indicadores e narrativa
  Cena->>UI: Abrir o jornal
  alt Partida ativa
    Cena->>API: POST /api/runs/{id}/proposal
    API-->>Cena: Próximo decreto
    Cena->>UI: Liberar as opções
  else Partida encerrada
    Cena->>UI: Desativar o papel
  end
```

## O que acontece se a conexão falhar

Depois de aceitar uma decisão, a API pode demorar para entregar o próximo decreto. A cena usa dois estados. `busy` bloqueia envios simultâneos e `proposalReady` indica se há uma proposta que ainda pode ser respondida. Se a segunda requisição falhar, o jogador recebe uma mensagem sobre o carregamento e a proposta anterior fica bloqueada. Esta proteção opera no cliente. Uma garantia de envio único entre dispositivos exigiria também uma verificação no servidor.

O refinamento da narrativa ocorre em segundo plano. Antes de substituir uma descrição, a cena compara a versão da sessão, o identificador da partida e o número do turno. Ao encerrar a cena, ela invalida a versão e remove a interface e o observador de tamanho.

## Como verificar em um minuto

1. Na demonstração local, abra o Mercado Comunal e aprove o decreto. Confira a economia passando de 60 para 62 no jornal.
2. Volte ao gabinete e abra o decreto seguinte. Redimensione a janela e veja se o texto continua rolável e os botões permanecem acessíveis.
3. Feche o decreto com Escape. Selecione **Demo local · Reiniciar** e confira se a economia voltou a 60 e o jornal anterior está indisponível.
4. Experimente negociar nos 15 turnos. O jornal final informa se todos os indicadores alcançaram a meta.

A demonstração adapta [OfficeInterface](../apps/frontend/src/game/ui/OfficeInterface.ts) para usar o [motor de regras](../apps/backend/src/modules/game/rules.engine.ts) no navegador. Para observar as chamadas assíncronas da [cena](../apps/frontend/src/game/scenes/OfficeScene.ts), use a versão completa com o backend.
