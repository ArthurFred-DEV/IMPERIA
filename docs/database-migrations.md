# Migrations e banco de dados

O IMPERIA usa PostgreSQL com pgvector como banco persistente, Prisma como ORM e Redis apenas como cache/infraestrutura auxiliar. O schema Prisma fica em `apps/backend/prisma/schema.prisma`; as migrations versionadas ficam em `apps/backend/prisma/migrations/`.

## Fluxo de desenvolvimento

1. Atualize sua branch com `git pull origin main`.
2. Altere `apps/backend/prisma/schema.prisma`.
3. Com PostgreSQL local ligado, crie a migration:

   ```bash
   npm run prisma:migrate:dev --workspace @imperia/backend -- --name descricao-da-mudanca
   ```

4. Revise o arquivo `migration.sql` criado e faça commit dele junto com o schema e o código que utiliza a alteração.

Use nomes pequenos em inglês com hífens, como `add-player-profile` ou `add-run-notes`.

## Regras da equipe

- Nunca use `prisma db push` para mudar o schema de ambientes compartilhados.
- Não altere nem remova uma migration que já entrou na `main` ou já foi aplicada fora da sua máquina.
- É permitido ajustar o SQL de uma migration antes do merge quando for necessário, por exemplo para recursos PostgreSQL não representados no schema Prisma. O pgvector é um caso desses.
- Se sua migration conflitar com uma migration que acabou de entrar na `main`, atualize a branch e gere uma nova migration a partir do estado atual.
- Nunca rode `prisma migrate dev` ou `prisma migrate reset` em produção.

## Deploy

O GitHub Actions valida cada pull request e cada push à `main` contra um PostgreSQL limpo com `prisma migrate deploy`. Só depois dessa validação o runner de deploy aplica migrations pendentes e inicia backend e frontend.

`prisma migrate deploy` é idempotente: aplica apenas migrations ainda ausentes no banco. Ele não detecta alterações manuais no schema, não gera Prisma Client e não faz rollback automático.

## Primeira adoção: baseline

A migration `20260819000000_init` descreve o schema atual e deve ser aplicada automaticamente apenas em bancos novos.

Se o PostgreSQL existente já foi criado pelo antigo `prisma db push`, **não** execute `migrate deploy` antes de fazer o baseline. Após confirmar que as tabelas existentes correspondem ao schema atual, marque a migration inicial como aplicada uma única vez:

```bash
npm run prisma:migrate:baseline --workspace @imperia/backend
```

Em seguida, confirme:

```bash
npm run prisma:migrate:status --workspace @imperia/backend
```

Se o banco atual for somente descartável, a alternativa é recriá-lo vazio; então `migrate deploy` aplicará a migration `init` automaticamente. Não recrie volumes que contenham dados relevantes sem backup.

## Shadow database

`prisma migrate dev` usa um shadow database para detectar drift antes de gerar migrations. Com PostgreSQL local, o usuário precisa ter a permissão `CREATEDB`. Caso o provedor não permita criar bancos temporários, configure um banco exclusivo de shadow; ele nunca deve apontar para o mesmo banco de desenvolvimento ou produção.

## Falhas e rollback

Prisma não gera migrations de retorno. Se uma migration aplicada precisar ser desfeita, crie uma nova migration corretiva ou restaure um backup. Nunca tente resolver o problema alterando ou removendo o `migration.sql` que já foi aplicado.
