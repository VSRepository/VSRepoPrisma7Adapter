# Contribuindo com o VSRepoPrisma7Adapter

🇧🇷 Português | [🇺🇸 English](./CONTRIBUTING.md)

Contribuições são muito bem-vindas — bug reports, features e documentação. Este repositório é o **adapter do Prisma 7** (`@vsrepo/prisma7-adapter`) para o [VSRepository](https://github.com/VSRepository/VSRepository); saber a qual metade a sua mudança pertence é o caminho mais rápido para ela ser aceita.

## Escopo: este adapter vs. o core

| Sua mudança pertence a…                                                          | Quando                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **este repositório (`@vsrepo/prisma7-adapter`)**                                 | Qualquer coisa específica do Prisma: traduzir `VSRepoWhere`, `Ordering` ou `select`/`relations` para argumentos do Prisma, resolver relations nas escritas, mapear erros do Prisma, limitações por provider. |
| **[core (`vsrepo`)](https://github.com/VSRepository/VSRepository)**              | A classe do repository, os decorators `@DynamicMethod`/`@QueryMethod`, o motor de parsing de nomes, os query builders, soft-delete, logging e o próprio contrato `VSRepoAdapter`.                            |

Se um comportamento é igual para qualquer ORM, ele provavelmente pertence ao core. Na dúvida, abra uma issue aqui e a gente resolve.

## Reportando um bug

Abra uma **Issue** usando o [formulário de bug report](https://github.com/VSRepository/VSRepoPrisma7Adapter/issues/new?template=bug_report.yml), que pede:

1. Versões do `vsrepo`, do adapter, do Prisma, do provider de banco e do Node.js.
2. O que você esperava e o que aconteceu.
3. Uma reprodução mínima: o model do Prisma, o repository e a chamada que se comporta mal.
4. O erro completo, incluindo a stack e qualquer `VSRepoAdapterError`/`AdapterErrorCode`.

## Pedindo uma feature

Abra uma **Issue** com o [formulário de feature request](https://github.com/VSRepository/VSRepoPrisma7Adapter/issues/new?template=feature_request.yml), descrevendo o caso de uso. Confira antes o [escopo](#escopo-este-adapter-vs-o-core).

## Enviando um pull request

1. Faça um **fork** do projeto e clone o seu fork.
2. **Crie uma branch** a partir da `main`, com o nome da mudança.
3. **Faça a mudança.** Mantenha o histórico de commits legível — [Conventional Commits](https://www.conventionalcommits.org/), com a descrição escrita em português, como o resto do histórico.
4. **Rode o gate local**: `bun run full-validation` (typecheck + lint + format:check + testes unitários). Se a mudança mexe no comportamento com o banco, rode também os testes de integração dos providers afetados (veja [Testes de integração](#testes-de-integração)).
5. Faça o **push** da branch e abra um **Pull Request** para a `main`.

Uma boa descrição de PR responde:

- **O que** mudou e **por quê** — o problema, não só o diff.
- **Como** você verificou — quais testes foram adicionados, o que você rodou e em quais providers.
- **Se quebra alguma coisa** — um tipo de retorno alterado, uma option renomeada, uma validação que agora lança erro onde antes não lançava.
- **Os dois idiomas** — se você mexeu no README, as versões em inglês e em português mudam juntas, no mesmo PR.
- **Uma entrada no `CHANGELOG.md`**, se a mudança é visível para quem usa (seções em inglês e em português). Mudanças só de documentação e internas não precisam.

## Revisão

Todo PR roda a suíte completa de CI antes de poder ser mergeado, e todo PR recebe uma revisão.

## Código de conduta

Seja respeitoso e assuma boa-fé. Revisões são sobre o código, não sobre quem o escreveu. Assédio ou ataques pessoais de qualquer tipo não são tolerados em issues, PRs ou discussões.

## Reportando um problema de segurança

Por favor, não abra uma issue pública para uma vulnerabilidade. Reporte em privado, como descrito na [política de segurança](./SECURITY.pt-BR.md).

---

## Configurando o ambiente

| Ferramenta | Versão |
| ---------- | ------ |
| Node.js    | 22+    |
| Bun        | latest |
| TypeScript | 7.x    |

```bash
bun install
bun run prisma:generate
```

O `prisma:generate` gera um Prisma Client para cada provider suportado (PostgreSQL, SQL Server, SQLite, MySQL e CockroachDB). O typecheck precisa deles, então rode depois de instalar. Para gerar só um, use `prisma:generate:<provider>`.

## Scripts

| Script                     | O que faz                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `bun run full-validation`  | `typecheck` + `lint` + `format:check` + `test` — o gate a rodar antes de abrir um PR.                  |
| `bun run build`            | `clean` + `tsc -p tsconfig.build.json` — compila `src/` em `dist/`.                                    |
| `bun run test`             | `vitest run` — roda todo `src/**/*.spec.ts` uma vez (testes unitários, não precisam de banco).         |
| `bun run test:cov`         | O mesmo, com relatório de cobertura. O `test:watch` roda em modo watch.                                |
| `bun run typecheck`        | `tsc --noEmit` — validação de tipos.                                                                   |
| `bun run lint`             | `oxlint --type-aware src/ test/` (o `lint:fix` aplica as correções seguras).                           |
| `bun run format:check`     | Prettier em modo de checagem sobre `src/**/*.ts` e `test/**/*.ts` (o `format` escreve).                |
| `bun run format:docs`      | Prettier sobre os `*.md` da raiz — rode depois de editar a documentação (o `format:docs:check` checa). |
| `bun run test:integration` | Testes de integração contra bancos reais (veja abaixo).                                                |

Os demais scripts (`prisma:migrate:*`, `prepack`, ...) estão no [`package.json`](./package.json).

## Testes de integração

Os testes unitários ficam ao lado do código, como arquivos `*.spec.ts` em `src/`, e não precisam de banco. Os testes de integração ficam em `test/<provider>/` e compartilham uma suíte (`test/shared/adapter-integration.suite.ts`), então um comportamento é verificado da mesma forma em todos os providers.

1. Copie o `.env.example` para `.env` e preencha as connection strings dos bancos em que quer testar.
2. Gere o client e aplique as migrations de cada provider, por exemplo:

    ```bash
    bun run prisma:generate:postgres
    bun run prisma:migrate:postgres
    ```

3. Rode os testes:

    ```bash
    bun run test:integration:postgres
    # também: :mysql, :sqlite, :sqlserver, :cockroachdb — ou `bun run test:integration` para todos
    ```

Você não precisa de todos os bancos: o SQLite roda sem servidor, e o CI roda a matriz completa no seu pull request. Cubra os providers que a sua mudança pode afetar — o comportamento que difere entre eles está documentado em [Limitações por provider](./README.pt-BR.md#limitações-por-provider).

## Estrutura do repositório

```text
src/
  index.ts                  # ponto de entrada público
  prisma7.adapter.ts        # o adapter: implementa o contrato VSRepoAdapter em cima do Prisma 7
  parsers/                  # parsers de where, order-by, select, include, relation-options e data
  resolvers/                # resolução de provider, merge de entidades, mapeamento de erros do Prisma
  validators/               # validadores do Prisma client / de valores
  constants/                # capacidades por provider
  types/                    # tipos públicos e internos
  utils/                    # campos da entidade, helper de transaction
  **/*.spec.ts              # Vitest — testes unitários ficam ao lado do código que cobrem
test/
  <provider>/               # testes de integração por provider
  shared/                   # a suíte compartilhada por todos os providers
prisma/<provider>/          # schema, migrations e config usados pelos testes
```

O `src/index.ts` é a única superfície pública: tudo que não é re-exportado por ele é interno.

## Convenções

- **Formatação** — Prettier (veja o [.prettierrc](./.prettierrc)).
- **Lint** — oxlint (veja o [.oxlintrc.json](./.oxlintrc.json)).
- **Commits** — [Conventional Commits](https://www.conventionalcommits.org/), com a descrição escrita em português: `feat:`, `fix(scope):`, `docs:`, `test:`, `build:`, `ci:`, `style:`, `chore:`, e `version: X.Y.Z` para o bump de release.
- **Docs** — o README e o CHANGELOG existem em inglês e em português, e mudar um é mudar os dois.

## CI

O `.github/workflows/ci.yml` roda em todo push e pull request para a `main`, com `concurrency` cancelando qualquer execução em andamento para a mesma ref.

| Job                       | Roda                                                                    | Depende de     |
| ------------------------- | ----------------------------------------------------------------------- | -------------- |
| `lint`                    | Prisma generate, typecheck, `bun run lint` e `bun run format:check`     | —              |
| `test`                    | Testes unitários no Node 22, 24 e 26                                    | —              |
| `integration`             | Testes de integração de PostgreSQL, MySQL e SQLite                      | `lint`, `test` |
| `integration-sqlserver`   | Testes de integração do SQL Server (isolado: a imagem é pesada e lenta) | `lint`, `test` |
| `integration-cockroachdb` | Testes de integração do CockroachDB                                     | `lint`, `test` |
| `build`                   | `bun run build`, depois sobe o `dist/` como artefato                    | todos os acima |
