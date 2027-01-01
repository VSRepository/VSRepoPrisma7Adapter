# Changelog

All notable changes to this project will be documented in this file.

(Português) Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

---

## [2.0.0-dev.12] - 2026-12-31

### Fixed

- `order` with more than one field in the same object, such as `{ name: "asc", balance: "desc" }`, now sorts by all of them, in the order of the keys, instead of throwing `INVALID_DATA`. This also applies to the fields of a relation and to the `order` of `relationsOptions`
- Saving a record loaded with nested relations, such as `{ posts: { tags: true } }`, no longer fails because of the relations inside the related records. Only the scalar fields of a related record are written, and its own relations are left out, like a relation that isn't configured. The relation still needs `fkThere` when the related record carries its FK
- With a Prisma Client created with `$extends`, `saveMany`, `deleteManyReturning` and the other methods that run more than one operation now run in a transaction again. Before, the extended client was mistaken for a transaction client, so when a record of `save([...])` failed, the previous ones stayed in the database
- A class instance in the `where`, such as `Prisma.DbNull` or a `Uint8Array`, is no longer read as a plain object. Before, `{ meta: { not: Prisma.DbNull } }` or an empty `Uint8Array` became an empty filter, so it matched every record, even in `deleteMany` and `updateMany`. `Prisma.DbNull`, `Prisma.JsonNull` and `Prisma.AnyNull` are also accepted as a direct value, as a shorthand for `equals`
- The types now accept a Prisma Client created with `$extends`
- A transaction refused by the database in the `COMMIT`, such as a `SERIALIZABLE` conflict on PostgreSQL, now throws a `VSRepoAdapterError` with `TRANSACTION_CONFLICT`. Before, the raw error of the driver was thrown, so a retry based on the code never ran
- `query()` now reports what the database refused, such as `UNIQUE_CONSTRAINT_VIOLATION`, `FOREIGN_KEY_VIOLATION` or `TABLE_OR_COLUMN_NOT_FOUND`, instead of `INVALID_QUERY` for every failure. `INVALID_QUERY` is now used when no other code applies, such as in a syntax error
- A `CHECK` violation is now `CHECK_VIOLATION`, instead of `UNKNOWN` or, on SQL Server, `FOREIGN_KEY_VIOLATION`. This includes the `P2004` that Prisma 7.11 will use for it, which was mapped to `CONSTRAINT_VIOLATION`
- Connection, credentials, timeout and lock errors that came as `UNKNOWN`, mostly on MySQL and SQL Server, now have their own code
- Saving a record loaded with a relation whose FK is also the primary key of the related entity (`pk` and `fkThere` with the same field) no longer fails. The related record is now found by it, instead of being taken for a new one. In a to-many relation with `onUpdate: "set"`, it is also no longer deleted and created again
- `createMany`, `createManyReturning`, `updateMany` and `updateManyReturning` now leave out the relations that aren't configured and the fields that the model doesn't have, like the other write methods, instead of failing
- A scalar field with a name such as `constructor` or `toString` is no longer taken for a relation in the writes
- `findOne` and `findOneOrThrow` now ignore `pagination.limit`, which failed with any value other than `1` and `-1`. With `-1`, they return the first record instead of the last one: to read the last, invert the `order`
- A payload with the object of a relation and the scalar FK of another one, such as `{ category: {...}, supplierId: 7 }`, no longer fails when both relations are configured with `fkHere`. The FK is sent as a `connect`, or as a `disconnect` when it is `null`. This is what a record loaded with only one of its relations looks like when it is saved
- A primary key that isn't an `Int` or a `BigInt`, such as a `String` with or without `uuid()`, is now sent together with an `fkHere` relation, since Prisma only refuses an autoincrement one. Before, the write threw `INVALID_DATA`. With `allowOmitPk: true`, the primary key was dropped: `save` failed when it had no default, and otherwise stored a record that didn't exist yet under another id. `allowOmitPk` no longer changes anything for these primary keys, unless they are also the `fkHere` of a relation

### Changed

- Prisma's nested write syntax inside a related object, such as `posts: [{ title: "A", tags: { create: [...] } }]`, which was undocumented and not covered by the types, is now left out of the write instead of being sent to Prisma
- `Prisma7ClientLike` now requires `$connect` instead of `$on`, which is also how a root client is told apart from a transaction client. This only affects those who pass a hand-written client, such as a mock
- **`vsrepo` peer dependency bumped to `^3.0.0-dev.16`**
- **BREAKING:** The minimum Node.js version is now **22.12** (it was 22)

### Documentation

- Documented that composite primary keys (`@@id([a, b])`) are not supported

## [2.0.0-dev.12] - 2026-12-31 (Português)

### Corrigido

- `order` com mais de um campo no mesmo objeto, como `{ name: "asc", balance: "desc" }`, agora ordena por todos eles, na ordem das chaves, em vez de lançar `INVALID_DATA`. Isso também vale para os campos de uma relation e para o `order` do `relationsOptions`
- Salvar um registro carregado com relations aninhadas, como `{ posts: { tags: true } }`, não falha mais por causa das relations dentro dos registros relacionados. Só os campos escalares de um relacionado são escritos, e as relations dele ficam de fora, como uma relation não configurada. A relation ainda precisa do `fkThere` quando o relacionado traz a FK dele
- Com um Prisma Client criado com `$extends`, `saveMany`, `deleteManyReturning` e os outros métodos que rodam mais de uma operação voltam a rodar em uma transaction. Antes, o client estendido era confundido com um transaction client, então, quando um registro do `save([...])` falhava, os anteriores ficavam gravados
- Uma instância de classe no `where`, como `Prisma.DbNull` ou um `Uint8Array`, não é mais lida como um objeto comum. Antes, `{ meta: { not: Prisma.DbNull } }` ou um `Uint8Array` vazio viravam um filtro vazio, que batia com todos os registros, até no `deleteMany` e no `updateMany`. `Prisma.DbNull`, `Prisma.JsonNull` e `Prisma.AnyNull` também são aceitos como valor direto, como atalho de `equals`
- Os tipos agora aceitam um Prisma Client criado com `$extends`
- Uma transaction recusada pelo banco no `COMMIT`, como um conflito de `SERIALIZABLE` no PostgreSQL, agora lança um `VSRepoAdapterError` com `TRANSACTION_CONFLICT`. Antes, o erro cru do driver era lançado, então um retry baseado no código nunca rodava
- O `query()` agora informa o que o banco recusou, como `UNIQUE_CONSTRAINT_VIOLATION`, `FOREIGN_KEY_VIOLATION` ou `TABLE_OR_COLUMN_NOT_FOUND`, em vez de `INVALID_QUERY` para toda falha. O `INVALID_QUERY` agora é usado quando nenhum outro código se aplica, como num erro de sintaxe
- Uma violação de `CHECK` agora é `CHECK_VIOLATION`, em vez de `UNKNOWN` ou, no SQL Server, `FOREIGN_KEY_VIOLATION`. Isso inclui o `P2004` que o Prisma 7.11 vai usar para ela, que era mapeado para `CONSTRAINT_VIOLATION`
- Erros de conexão, credenciais, timeout e lock que vinham como `UNKNOWN`, principalmente no MySQL e no SQL Server, agora têm um código próprio
- Salvar um registro carregado com uma relation cuja FK também é a primary key da entidade relacionada (`pk` e `fkThere` com o mesmo campo) não falha mais. O relacionado agora é encontrado por ela, em vez de ser tratado como novo. Numa relation to-many com `onUpdate: "set"`, ele também não é mais apagado e criado de novo
- `createMany`, `createManyReturning`, `updateMany` e `updateManyReturning` agora descartam as relations que não estão configuradas e os campos que o model não tem, como os outros métodos de escrita, em vez de falhar
- Um campo escalar com um nome como `constructor` ou `toString` não é mais tratado como relation nas escritas
- `findOne` e `findOneOrThrow` agora ignoram o `pagination.limit`, que falhava com qualquer valor diferente de `1` e `-1`. Com `-1`, eles retornam o primeiro registro em vez do último: para ler o último, inverta o `order`
- Um payload com o objeto de uma relation e a FK escalar de outra, como `{ category: {...}, supplierId: 7 }`, não falha mais quando as duas relations estão configuradas com `fkHere`. A FK é enviada como um `connect`, ou como um `disconnect` quando é `null`. É assim que fica um registro carregado com só uma das relations quando ele é salvo
- Uma primary key que não é `Int` nem `BigInt`, como uma `String` com ou sem `uuid()`, agora é enviada junto de uma relation com `fkHere`, já que o Prisma só recusa uma autoincrement. Antes, a escrita lançava `INVALID_DATA`. Com `allowOmitPk: true`, a primary key era removida: o `save` falhava quando ela não tinha default e, quando tinha, gravava com outro id um registro que ainda não existia. O `allowOmitPk` não muda mais nada pra essas primary keys, a menos que elas também sejam o `fkHere` de uma relation

### Alterado

- A sintaxe de nested write do Prisma dentro de um objeto relacionado, como `posts: [{ title: "A", tags: { create: [...] } }]`, que não era documentada nem coberta pelos tipos, agora fica fora da escrita em vez de ser enviada ao Prisma
- `Prisma7ClientLike` agora exige o `$connect` em vez do `$on`, que também é como um client raiz é diferenciado de um transaction client. Isso só afeta quem passa um client escrito à mão, como um mock
- **Peer dependency `vsrepo` elevada para `^3.0.0-dev.16`**
- **BREAKING:** A versão mínima do Node.js agora é a **22.12** (era a 22)

### Documentação

- Documentado que primary keys compostas (`@@id([a, b])`) não são suportadas

## [2.0.0-dev.11] - 2026-12-26

### Added

- `escapeLikeWildcards` option in the adapter config and in `setGlobalConfig`: compares `%` and `_` literally in `contains`, `startsWith` and `endsWith`, which Prisma treats as wildcards. It also escapes the escape character itself, `\` (on SQL Server, `[`). Off by default. Not supported on SQLite, where creating the adapter with it on throws `NOT_SUPPORTED`

### Fixed

- An empty `OR` next to other filters or inside an `AND`, such as `{ OR: [], name: "Ana" }`, now matches nothing. Before, Prisma ignored it, so it could match every record, even in `deleteMany` and `updateMany`. This includes any `OR: []` in a repository with soft-delete
- `not` with `between` or with more than one operator now negates them together. Before, `{ age: { not: { between: [18, 60] } } }` never matched
- `not` with a direct value inside another `not`, such as `{ not: { not: "Ana" } }`, now goes back to the original condition
- `between` with `gte` or `lte` on the same field no longer discards one of them
- `updateMany` and `deleteMany` no longer match records that `findMany` doesn't return when a negated to-one filter compares a `null` field of the related record, such as `{ author: { _without: { name: "Bob" } } }` with an author whose `name` is `null`
- `equals` and `not` with `ignoreCase` no longer treat `%` and `_` as wildcards. Before, `{ email: { equals: "%", ignoreCase: true } }`, or `findByEmailIgnoreCase("%")`, matched every record with an email
- `ignoreCase` inside `not`, and `OR` with an object instead of an array, no longer throw

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.14`**

## [2.0.0-dev.11] - 2026-12-26 (Português)

### Adicionado

- Opção `escapeLikeWildcards` na config do adapter e no `setGlobalConfig`: compara `%` e `_` literalmente no `contains`, `startsWith` e `endsWith`, que o Prisma trata como curingas. Também escapa o próprio caractere de escape, `\` (no SQL Server, o `[`). Desligada por padrão. Não funciona no SQLite, em que criar o adapter com ela ligada lança `NOT_SUPPORTED`

### Corrigido

- Um `OR` vazio ao lado de outros filtros ou dentro de um `AND`, como `{ OR: [], name: "Ana" }`, agora não bate com nada. Antes, o Prisma o ignorava, e ele podia bater com todos os registros, até no `deleteMany` e no `updateMany`. Isso inclui qualquer `OR: []` em um repository com soft-delete
- `not` com `between` ou com mais de um operador agora nega todos juntos. Antes, `{ age: { not: { between: [18, 60] } } }` nunca batia
- `not` com um valor direto dentro de outro `not`, como `{ not: { not: "Ana" } }`, agora volta à condição original
- `between` com `gte` ou `lte` no mesmo campo não descarta mais um deles
- `updateMany` e `deleteMany` não batem mais com registros que o `findMany` não traz quando um filtro to-one negado compara um campo `null` do registro relacionado, como `{ author: { _without: { name: "Bob" } } }` com um autor de `name` `null`
- `equals` e `not` com `ignoreCase` não tratam mais `%` e `_` como curingas. Antes, `{ email: { equals: "%", ignoreCase: true } }`, ou `findByEmailIgnoreCase("%")`, batia com todos os registros com email
- `ignoreCase` dentro do `not`, e `OR` com um objeto em vez de um array, não lançam mais erro

### Alterado

- **Peer dependency `vsrepo` elevada para `^3.0.0-dev.14`**

---

## [2.0.0-dev.10] - 2026-12-24

### Added

- **Soft delete in loaded relations.** Implements `getEntityReference()`, now required by the `vsrepo` contract, and reports the `entityReference` of each relation in `getEntityFields()`, so the `see` of `relationsConfig` and `relationsOptions` works. The entity is identified by the name of the model in the Prisma schema
- **Contexts.** `contextName` option in the adapter config, returned by `getContextName()` and used by the repository when it doesn't have its own, and optional second argument in `setGlobalConfig(config, contextName?)`, with one global config per context

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.13`**

### Documentation

- Documented what happens to the hidden records when a record loaded with `see` is saved: `onUpdate: "set"` and `onDisconnect: "delete"` can permanently delete them

---

## [2.0.0-dev.10] - 2026-12-24 (Português)

### Adicionado

- **Soft delete nas relations carregadas.** Implementa o `getEntityReference()`, agora obrigatório no contrato do `vsrepo`, e informa o `entityReference` de cada relation no `getEntityFields()`, para que o `see` do `relationsConfig` e do `relationsOptions` funcione. A entidade é identificada pelo nome do model no schema do Prisma
- **Contextos.** Option `contextName` na config do adapter, retornada pelo `getContextName()` e usada pelo repository quando ele não tem um próprio, e segundo argumento opcional no `setGlobalConfig(config, contextName?)`, com uma config global por contexto

### Alterado

- **Peer dependency `vsrepo` elevada para `^3.0.0-dev.13`**

### Documentação

- Documentado o que acontece com os registros escondidos quando um registro carregado com `see` é salvo: `onUpdate: "set"` e `onDisconnect: "delete"` podem apagá-los permanentemente

---

## [2.0.0-dev.9] - 2026-12-20

### Added

- **Atomic `*ManyReturning` methods.** `incrementManyReturning`, `decrementManyReturning`, `multiplyManyReturning` and `divideManyReturning` apply the same server-side atomic write as their `*Many` counterparts to every record matching `where`, but return the updated records instead of the affected-row count (an empty array when nothing matches). They are built on Prisma's `updateManyAndReturn` and follow the `updateManyReturning` flow: without `select`/`relations` it's a single `updateManyAndReturn` call, with them the records are re-read by primary key inside a transaction (reusing `options.db` when it's already a transaction client), with `relationsOptions` applied on the re-read. Since `updateManyAndReturn` only exists on PostgreSQL, CockroachDB and SQLite, they reject with `NOT_SUPPORTED` on MySQL and SQL Server before touching the database
- **`getEntityFields()`.** Describes the model from Prisma Client's runtime data model (`_runtimeDataModel`) so `vsrepo` can validate the field names of dynamic methods when it resolves them: scalars and enums in `scalarFields`, and every relation with its cardinality and, lazily, the scalar fields of the related model. The cardinality is the `mode` of the relation in the constructor's `relations` config (`oto`/`mto` are to-one, `otm`/`mtm` are to-many), then `isList` of the runtime data model (which the `prisma-client` generator prunes), and is left out when neither is there, so only the cardinality check is skipped for that relation. If the client doesn't expose the runtime data model, it falls back to `delegate.fields` and leaves `relations` out, so what depends on them isn't validated

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.11`**

---

## [2.0.0-dev.9] - 2026-12-20 (Português)

### Adicionado

- **Métodos atômicos `*ManyReturning`.** `incrementManyReturning`, `decrementManyReturning`, `multiplyManyReturning` e `divideManyReturning` aplicam a mesma escrita atômica server-side das versões `*Many` em todo registro que casa com `where`, mas retornam os registros atualizados em vez da quantidade de linhas afetadas (um array vazio quando nada casa). Eles são baseados no `updateManyAndReturn` do Prisma e seguem o fluxo do `updateManyReturning`: sem `select`/`relations` é uma única chamada `updateManyAndReturn`, com eles os registros são relidos pela primary key dentro de uma transaction (reaproveitando `options.db` quando já é um transaction client), com o `relationsOptions` aplicado na releitura. Como o `updateManyAndReturn` só existe em PostgreSQL, CockroachDB e SQLite, eles rejeitam com `NOT_SUPPORTED` em MySQL e SQL Server antes de tocar no banco
- **`getEntityFields()`.** Descreve o model a partir do data model de runtime do Prisma Client (`_runtimeDataModel`) para o `vsrepo` validar os nomes de campos dos métodos dinâmicos quando os resolve: escalares e enums em `scalarFields` e toda relation com sua cardinalidade e, de forma lazy, os campos escalares do model relacionado. A cardinalidade é o `mode` da relation na config `relations` do construtor (`oto`/`mto` são to-one, `otm`/`mtm` são to-many), depois o `isList` do data model de runtime (que o gerador `prisma-client` remove), e fica de fora quando nenhum dos dois existe, então só a checagem de cardinalidade é pulada para essa relation. Se o client não expõe o data model de runtime, usa como fallback o `delegate.fields` e deixa `relations` de fora, então o que depende delas não é validado

### Alterado

- **Peer dependency `vsrepo` elevada pra `^3.0.0-dev.11`**

---

## [2.0.0-dev.8] - 2026-12-14

### Changed

- **`createMany`, `updateMany`, `deleteMany` and the atomic `*Many` methods now return a plain `number`.** They used to return a `CountResult` (`{ count: number }`); now they resolve directly to the number of affected rows (`const affected = await users.deleteMany({ ... })`). This follows the updated `vsrepo` contract, where these methods are typed as `Promise<number>` and the `CountResult` type was dropped — code that read `.count` now reads the number itself
- **`vsrepo` peer dependency bumped to `^3.0.0-dev.10`**

---

## [2.0.0-dev.8] - 2026-12-14 (Português)

### Alterado

- **`createMany`, `updateMany`, `deleteMany` e os métodos atômicos `*Many` agora retornam um `number` puro.** Antes retornavam um `CountResult` (`{ count: number }`); agora resolvem direto pra quantidade de linhas afetadas (`const affected = await users.deleteMany({ ... })`). Isso acompanha o contrato atualizado da `vsrepo`, onde esses métodos são tipados como `Promise<number>` e o tipo `CountResult` foi removido — código que lia `.count` passa a ler o número em si
- **Peer dependency `vsrepo` elevada pra `^3.0.0-dev.10`**

---

## [2.0.0-dev.7] - 2026-12-07

### Added

- **Nested transactions.** `runInTransaction` now honors `options.db`, and `execInTransaction` is documented for it: when `db` is already a transaction client (the `tx` of an outer transaction), a nested transaction is opened inside it, which Prisma runs as a save point. An error in the nested callback rolls back only the save point, and a nested transaction that finished is still rolled back if the outer one fails. A `db` that has no `$transaction` fails with `NOT_SUPPORTED`
- README: new "Nested transactions" and "Transaction options and `maxWait`" sections, and JSDoc on `Prisma7AdapterOptions.maxWait`

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.9`**

---

## [2.0.0-dev.7] - 2026-12-07 (Português)

### Adicionado

- **Nested transactions.** O `runInTransaction` passa a respeitar `options.db`, e o `execInTransaction` também aninha: quando `db` já é um transaction client (o `tx` de uma transaction externa), uma nested transaction é aberta dentro dele, que o Prisma executa como um savepoint. Um erro no callback aninhado desfaz só o savepoint, e uma aninhada que terminou ainda sofre rollback se a externa falhar. Um `db` sem `$transaction` falha com `NOT_SUPPORTED`
- README: novas seções "Nested transactions" e "Opções da transaction e `maxWait`", e JSDoc no `Prisma7AdapterOptions.maxWait`

### Alterado

- **Peer dependency `vsrepo` elevada pra `^3.0.0-dev.9`**

---

## [2.0.0-dev.6] - 2026-11-26

### Added

- **`UnwrapReference` in the atomic methods' `value` type.** `incrementOne`, `decrementOne`, `multiplyOne`, `divideOne` and their `Many` counterparts now type `value` as `NonNullable<UnwrapReference<T[K]>>`, so a numeric field wrapped in an ORM reference (e.g. MikroORM's `Reference`/`ScalarReference`, now supported by `vsrepo`) accepts the wrapped number. Plain numeric fields are unaffected, since `UnwrapReference` is a no-op for them

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.7`**, the version that adds the `CollectionLike`/`ReferenceLike` structural types and the `UnwrapReference` helper
- **`mapPrismaError` no longer keeps a Prisma-error allowlist.** The `prismaErrorNamesSet`/`isPrismaError` guard was removed; the switch now handles the five recognized Prisma error classes and returns the original error in the `default` branch, so anything that isn't a recognized Prisma error (application errors such as an `UnauthorizedException` thrown inside a transaction, or an unknown error) passes through untouched. Removing the `default` wrap, which was unreachable, keeps the runtime behavior the same

---

## [2.0.0-dev.6] - 2026-11-26 (Português)

### Adicionado

- **`UnwrapReference` no tipo `value` dos métodos atômicos.** `incrementOne`, `decrementOne`, `multiplyOne`, `divideOne` e as versões `Many` agora tipam `value` como `NonNullable<UnwrapReference<T[K]>>`, então um campo numérico embrulhado num reference de ORM (ex.: `Reference`/`ScalarReference` do MikroORM, agora suportado pela `vsrepo`) aceita o número embrulhado. Campos numéricos comuns não mudam, já que o `UnwrapReference` é no-op pra eles

### Alterado

- **Peer dependency `vsrepo` atualizada para `^3.0.0-dev.7`**, a versão que adiciona os tipos estruturais `CollectionLike`/`ReferenceLike` e o helper `UnwrapReference`
- **O `mapPrismaError` não mantém mais uma allowlist de erros do Prisma.** O guard `prismaErrorNamesSet`/`isPrismaError` foi removido; o switch agora trata as cinco classes de erro reconhecidas do Prisma e devolve o erro original no branch `default`, então qualquer coisa que não seja um erro reconhecido do Prisma (erros da aplicação, como um `UnauthorizedException` lançado dentro de uma transaction, ou um erro desconhecido) segue intacta. A remoção do wrap `default`, que era inalcançável, mantém o mesmo comportamento em runtime

---

## [2.0.0-dev.5] - 2026-11-20

### Added

- **`relationsOptions` support.** `relationsOptions` (added to `AdapterMethodOptions` in `vsrepo`) now filters, orders and paginates the related records loaded through `relations` or `select`: each relation's `where`, `order` and `pagination` become `where`, `orderBy`, `skip` and `take` next to it in the Prisma `include`/`select`, and the nested `relationsOptions` are applied to the nested relations. It works in every method that accepts `select`/`relations`, and `createManyReturning`, `updateManyReturning` and `deleteManyReturning` apply it when they re-read the records
- The `where` of a relation goes through the same parser as the top-level `where`, so provider limitations apply to it (`ignoreCase` throws `NOT_SUPPORTED` outside PostgreSQL and CockroachDB). A `where` on a to-one relation is only accepted by Prisma when the relation is optional, which is also what `vsrepo`'s types allow. The options of a relation that isn't being loaded are ignored

### Changed

- **`vsrepo` peer dependency bumped to `^3.0.0-dev.6`**, the version that adds `relationsOptions` and drops the perform-log helpers (`startPerformLog`/`endPerformLog`) from `VSLogger`
- **Performance logs are no longer emitted.** The adapter stopped opening/closing a performance log around each operation, since `VSLogger` no longer exposes `startPerformLog`/`endPerformLog`, so the start/end logs and their slow-operation warning are gone. It still logs the `DEBUG` line with the resolved Prisma arg for each method, and `logLevel` keeps controlling the verbosity

### Performance

- **`createManyReturning` and `updateManyReturning` return early when nothing was written.** When `select`/`relations` is used, they run `createManyAndReturn`/`updateManyAndReturn` with only the primary key and then re-read the records by id inside a transaction. If the first call returns no records (`ignoreConflicts` skipped every row, or `where` matched nothing), they now return `[]` right away instead of issuing a `findMany` with an empty `in: []` list

---

## [2.0.0-dev.5] - 2026-11-20 (Português)

### Adicionado

- **Suporte ao `relationsOptions`.** O `relationsOptions` (adicionado ao `AdapterMethodOptions` no `vsrepo`) agora filtra, ordena e pagina os registros relacionados carregados via `relations` ou `select`: o `where`, `order` e `pagination` de cada relation viram `where`, `orderBy`, `skip` e `take` ao lado dela no `include`/`select` do Prisma, e os `relationsOptions` aninhados são aplicados nas relations aninhadas. Funciona em todo método que aceita `select`/`relations`, e `createManyReturning`, `updateManyReturning` e `deleteManyReturning` o aplicam quando releem os registros
- O `where` de uma relation passa pelo mesmo parser do `where` principal, então as limitações por provider valem para ele (`ignoreCase` lança `NOT_SUPPORTED` fora do PostgreSQL e do CockroachDB). Um `where` em uma relação to-one só é aceito pelo Prisma quando a relação é opcional, que é também o que os tipos do `vsrepo` permitem. As options de uma relation que não está sendo carregada são ignoradas

### Alterado

- **Peer dependency `vsrepo` atualizada para `^3.0.0-dev.6`**, a versão que adiciona o `relationsOptions` e remove os helpers de log de performance (`startPerformLog`/`endPerformLog`) do `VSLogger`
- **Os logs de performance não são mais emitidos.** O adapter parou de abrir/fechar um log de performance em volta de cada operação, já que o `VSLogger` não expõe mais `startPerformLog`/`endPerformLog`, então os logs de início/fim e o aviso de operação lenta deixaram de existir. Ele continua logando a linha `DEBUG` com o arg resolvido do Prisma em cada método, e o `logLevel` continua controlando a verbosidade

### Desempenho

- **`createManyReturning` e `updateManyReturning` retornam cedo quando nada foi escrito.** Quando `select`/`relations` é usado, eles rodam `createManyAndReturn`/`updateManyAndReturn` só com a chave primária e depois releem os registros por id dentro de uma transaction. Se a primeira chamada não retorna nenhum registro (`ignoreConflicts` pulou todas as linhas, ou o `where` não casou com nada), agora retornam `[]` na hora, em vez de rodar um `findMany` com uma lista `in: []` vazia

---

## [2.0.0-dev.4] - 2026-11-15

### Fixed

- **Application errors are preserved.** `mapPrismaError` now maps only recognized Prisma errors, allowing errors thrown by application code (such as `UnauthorizedException` inside a transaction) to pass through unchanged

---

## [2.0.0-dev.4] - 2026-11-15 (Português)

### Corrigido

- **Erros da aplicação são preservados.** O `mapPrismaError` agora mapeia apenas erros reconhecidos do Prisma, permitindo que erros lançados pelo código da aplicação (como `UnauthorizedException` dentro de uma transaction) sigam intactos

---

## [2.0.0-dev.3] - 2026-11-14

### Added

- **`VSRepoPrisma7Adapter.execInTransaction`** (static) — the optional `VSRepoAdapter.execInTransaction` hook, which opens a Prisma interactive transaction straight from a `dbClient` you pass in, instead of from an adapter instance
- **`TxParam<DB>`** — the Prisma interactive transaction client type derived from a client type, used by `execInTransaction`, `runInTransaction`'s callback and `Prisma7OrmTypes`
- **`Prisma7Config` alias for `Prisma7AdapterConfig`**, matching the `Prisma7Adapter`/`VSRepoPrisma7Adapter` pair. Both names export the same type

### Changed

- **`runInTransaction`'s callback `tx` is typed as `TxParam<K>`** — the transaction client now carries the generated model delegates of your Prisma client, instead of `any`. Runtime behavior is unchanged
- **`getDbClient()` returns `K`** (the Prisma client type the adapter was created with) instead of `any`, so the delegates are typed on the returned client
- **`Prisma7OrmTypes<DB, TX>` resolves `dbTransaction` to `TxParam<DB>`** when `TX` isn't provided (it stays overridable through `TX`)
- **The adapter declares `configType?: Prisma7AdapterConfig<T, K>`**, the base contract's optional type-only property, so the constructor config type follows the adapter instead of `any`. `setGlobalConfig` is now marked `override`, since the base class declares it as an optional static hook
- **`vsrepo` peer dependency bumped to `^3.0.0-dev.5`**

---

## [2.0.0-dev.3] - 2026-11-14 (Português)

### Adicionado

- **`VSRepoPrisma7Adapter.execInTransaction`** (estático) — o hook opcional `VSRepoAdapter.execInTransaction`, que abre uma transaction interativa do Prisma direto a partir de um `dbClient` que você passa, em vez de a partir de uma instância do adapter
- **`TxParam<DB>`** — o tipo do transaction client interativo do Prisma derivado de um tipo de client, usado pelo `execInTransaction`, pelo callback do `runInTransaction` e pelo `Prisma7OrmTypes`
- **Alias `Prisma7Config` pro `Prisma7AdapterConfig`**, seguindo o par `Prisma7Adapter`/`VSRepoPrisma7Adapter`. Os dois nomes exportam o mesmo tipo

### Alterado

- **O `tx` do callback do `runInTransaction` é tipado como `TxParam<K>`** — o transaction client agora carrega os delegates dos models gerados do seu client Prisma, em vez de `any`. O comportamento em runtime é o mesmo
- **O `getDbClient()` retorna `K`** (o tipo do client Prisma com que o adapter foi criado) em vez de `any`, então os delegates vêm tipados no client retornado
- **O `Prisma7OrmTypes<DB, TX>` resolve o `dbTransaction` pra `TxParam<DB>`** quando o `TX` não é informado (continua podendo ser sobrescrito pelo `TX`)
- **O adapter declara `configType?: Prisma7AdapterConfig<T, K>`**, a propriedade type-only opcional do contrato base, então o tipo da config do construtor acompanha o adapter em vez de ser `any`. O `setGlobalConfig` agora é marcado como `override`, já que a classe base o declara como hook estático opcional
- **Peer dependency `vsrepo` elevada pra `^3.0.0-dev.5`**

---

## [2.0.0-dev.2] - 2026-11-09

### Added

- **`pkName` is validated at construction.** A `pkName` that isn't a scalar field of the model (`prisma.<modelName>.fields`) throws a `VSRepoAdapterError` with code `FIELD_NOT_FOUND`, naming the model, the `pkName` and the fields that were found. A delegate without `fields` metadata (not a Prisma 7 generated client) throws `MODEL_NOT_FOUND`. Before, a wrong `pkName` only showed up later, as a failing query

### Changed

- **Only known keys are written.** On `create`, `update`, `upsert` and `save`, the adapter now sends to Prisma only the scalar fields of the model and the relations configured in `relations`. Any other key in the payload (e.g. a relation field you didn't configure, such as the `user` of an `Address` loaded with its `user`) is left out, instead of being sent as is and rejected by Prisma with `Unknown argument`. Filters (`where`) are not affected
- **A to-one relation with `fkThere` now defaults `onUpdate` to `"connectOrCreate"`** (the related record is the one that holds the FK). Without `fkThere` (no FK config, or `fkHere`) the default stays `"connect"`. Set `onUpdate` to choose another one
- **Stricter types for `pkName`, `pk`, `fkHere` and `fkThere`.** `pkName` only accepts primitive fields of the entity (`KeysOfType<T, Primitive>`), so a relation field is a compile error. `pk`, `fkHere` and `fkThere` suggest the primitive fields of the entity but still accept any string, since a related record may carry columns the entity type doesn't model
- Detailed JSDoc for `Prisma7GlobalConfig`, README (EN and pt-BR) updated for all of the above, and unit tests migrated (the parser now receives the known keys; the fake delegates expose `fields`), with new tests for the pk validation, the unknown-key filtering, the new `fkThere` default and the type-level rules

### Removed

- **`"ignore"` as a relation config** (introduced in `2.0.0-dev.1`). A relation that isn't configured in `relations` is already left out of every write, so just don't configure it: the relation object is dropped and a scalar FK in the payload goes through together with the primary key, as `"ignore"` did. A `"ignore"` entry no longer compiles. The README sections on `"ignore"` and on the `allowOmitPk` workaround were updated

---

## [2.0.0-dev.2] - 2026-11-09 (Português)

### Adicionado

- **O `pkName` é validado na construção.** Um `pkName` que não é um campo escalar do model (`prisma.<modelName>.fields`) lança um `VSRepoAdapterError` com code `FIELD_NOT_FOUND`, informando o model, o `pkName` e os campos encontrados. Um delegate sem a metadata `fields` (que não é um client gerado do Prisma 7) lança `MODEL_NOT_FOUND`. Antes, um `pkName` errado só aparecia depois, como uma query que falhava

### Alterado

- **Só as chaves conhecidas são escritas.** No `create`, `update`, `upsert` e `save`, o adapter agora envia ao Prisma apenas os campos escalares do model e as relations configuradas em `relations`. Qualquer outra chave do payload (ex.: um campo de relação que você não configurou, como o `user` de um `Address` carregado com o `user`) fica de fora, em vez de ser enviada como está e rejeitada pelo Prisma com `Unknown argument`. Os filtros (`where`) não são afetados
- **Uma relation to-one com `fkThere` agora tem `onUpdate` `"connectOrCreate"` como default** (o registro relacionado é o que guarda a FK). Sem `fkThere` (sem config de FK, ou com `fkHere`) o default continua `"connect"`. Defina `onUpdate` pra escolher outro
- **Tipos mais estritos pra `pkName`, `pk`, `fkHere` e `fkThere`.** O `pkName` só aceita campos primitivos da entidade (`KeysOfType<T, Primitive>`), então um campo de relação é erro de compilação. `pk`, `fkHere` e `fkThere` sugerem os campos primitivos da entidade mas ainda aceitam qualquer string, já que um registro relacionado pode ter colunas que o tipo da entidade não modela
- JSDoc detalhado do `Prisma7GlobalConfig`, README (EN e pt-BR) atualizados pra tudo isso, e testes unitários migrados (o parser agora recebe as chaves conhecidas; os delegates falsos expõem `fields`), com testes novos pra validação do pk, o filtro de chaves desconhecidas, o novo default do `fkThere` e as regras de tipo

### Removido

- **`"ignore"` como config de relation** (introduzido na `2.0.0-dev.1`). Uma relation que não está configurada em `relations` já fica fora de toda escrita, então basta não configurá-la: o objeto de relation é descartado e uma FK escalar no payload passa junto da primary key, como o `"ignore"` fazia. Uma entrada `"ignore"` não compila mais. As seções do README sobre `"ignore"` e sobre a forma de contornar o `allowOmitPk` foram atualizadas

---

## [2.0.0-dev.1] - 2026-11-08

### Added

- **`VSRepoPrisma7Adapter.setGlobalConfig`** (static) — sets defaults (`provider`, `logLevel`, `allowOmitPk`) for every adapter created after the call. Each call replaces the previous global config, and the adapter's own config always wins. The `Prisma7GlobalConfig` type is exported
- **`onUpdate` and `onDisconnect` in the `relations` config**, replacing `restriction` and `nullable`:
    - `onUpdate` for to-one relations (`oto`/`mto`) is `"connect"` (default), `"connectOrCreate"` or `"upsert"` (`ToOneStrategy`)
    - `onUpdate` for to-many relations (`otm`/`mtm`) is `"add"` (default) or `"set"` (`ToManyStrategy`)
    - `onDisconnect` (what `null` does on a to-one relation) is `"disconnect"` (default) or `"delete"` (`DisconnectStrategy`)
- **`"ignore"` as a relation config** — leaves the field out of every write. Since the relation object is dropped, a scalar FK in the payload goes through together with the primary key, which makes it the simplest way around the `allowOmitPk` problem when you only want to keep the FK
- **`fkHere` and `fkThere` in the `relations` config** — tell the adapter which side of a to-one relation keeps the foreign key. `fkThere` (FK in the related entity) is stripped from the related payload(s) before the nested write is built; `fkHere` (FK in the entity itself) is dropped from `create`/`update` when the relation is in the payload, since Prisma doesn't accept the scalar FK next to the relation object
- **`allowOmitPk` option** (adapter config and global config) — lets the adapter drop the primary key from a write that also has an `fkHere` relation. Off by default: read the README before enabling it, since a record that doesn't exist yet is then created with a database-generated key instead of the one you sent
- `RelationMode`, `ToOneStrategy`, `ToManyStrategy` and `DisconnectStrategy` types are exported
- JSDoc for the new options and types, and README (EN and pt-BR) sections on the global config, `onUpdate`, `onDisconnect`, `"ignore"`, `fkHere`/`fkThere` and `allowOmitPk` (what it is for, when to turn it on, and how to work around it)

### Changed

- **`Relation` is now a union discriminated by `mode`**: each mode only accepts its own options (`fkHere` and `onDisconnect` for `oto`/`mto` only, the to-one and to-many strategies for their own modes). Invalid combinations no longer compile
- **`restriction` was removed** (it drove three unrelated behaviors). Use `onUpdate`: `"add"`/`"set"` keep their meaning for to-many relations; for to-one relations `restriction: "add"` is now the default `onUpdate: "connect"` and `restriction: "set"` is `onUpdate: "upsert"`
- **`nullable` was removed.** Sending `null` to a to-one relation now always disconnects it (or deletes it with `onDisconnect: "delete"`, on an `oto` or `mto`); the adapter no longer throws `INVALID_DATA` for it, and a required relation is rejected by Prisma itself
- **A to-one relation with the related `pk` now defaults to `connect` on update** (it used to be `connectOrCreate`), so the related record is no longer created when it is missing (the write fails with `NOT_FOUND`). Use `onUpdate: "connectOrCreate"` to get it back
- A write whose payload has the primary key **and** an `fkHere` relation now throws `INVALID_DATA` (a `VSRepoAdapterError` explaining `allowOmitPk`) instead of being sent to Prisma, unless `allowOmitPk` is enabled. Payloads without the primary key are not affected
- The `@prisma/client` peer dependency is now `^7.10.1` (was `^7.10.0`)
- `vsrepo` peer dependency bumped to `^3.0.0-dev.3`

### Fixed

- **`save`/`create`/`update` failed with Prisma's `Unknown argument` validation error on to-one relations whose foreign key lives in the entity itself** (e.g. saving an `Address` loaded with its `user`), because the payload mixed the scalar FK and the primary key with the relation object. Relations configured with `fkHere`/`fkThere` now build a valid nested write
- Unit tests migrated to the new options and integration tests added for `fkHere`/`fkThere`, `allowOmitPk`, `"ignore"` and the `onUpdate` strategies

---

## [2.0.0-dev.1] - 2026-11-08 (Português)

### Adicionado

- **`VSRepoPrisma7Adapter.setGlobalConfig`** (estático) — define defaults (`provider`, `logLevel`, `allowOmitPk`) pra todo adapter criado depois da chamada. Cada chamada substitui a config global anterior, e a config do próprio adapter sempre vence. O tipo `Prisma7GlobalConfig` é exportado
- **`onUpdate` e `onDisconnect` na config `relations`**, no lugar de `restriction` e `nullable`:
    - `onUpdate` pra relations to-one (`oto`/`mto`) é `"connect"` (default), `"connectOrCreate"` ou `"upsert"` (`ToOneStrategy`)
    - `onUpdate` pra relations to-many (`otm`/`mtm`) é `"add"` (default) ou `"set"` (`ToManyStrategy`)
    - `onDisconnect` (o que o `null` faz numa relation to-one) é `"disconnect"` (default) ou `"delete"` (`DisconnectStrategy`)
- **`"ignore"` como config de relation** — deixa o campo fora de toda escrita. Como o objeto de relation é descartado, uma FK escalar no payload passa junto da primary key, o que faz dele a forma mais simples de contornar o problema do `allowOmitPk` quando você só quer manter a FK
- **`fkHere` e `fkThere` na config `relations`** — informam ao adapter qual lado de uma relation to-one guarda a foreign key. O `fkThere` (FK na entidade relacionada) é removido do(s) payload(s) relacionado(s) antes de montar o nested write; o `fkHere` (FK na própria entidade) é removido do `create`/`update` quando a relation está no payload, já que o Prisma não aceita a FK escalar junto do objeto de relation
- **Opção `allowOmitPk`** (config do adapter e config global) — permite que o adapter remova a primary key de uma escrita que também tem uma relation `fkHere`. Desativada por padrão: leia o README antes de ativar, pois um registro que ainda não existe passa a ser criado com uma key gerada pelo banco, e não a que você enviou
- Os tipos `RelationMode`, `ToOneStrategy`, `ToManyStrategy` e `DisconnectStrategy` são exportados
- JSDoc das novas opções e tipos, e seções nos READMEs (EN e pt-BR) sobre a config global, `onUpdate`, `onDisconnect`, `"ignore"`, `fkHere`/`fkThere` e `allowOmitPk` (pra que serve, quando ativar e como contornar)

### Alterado

- **`Relation` agora é uma união discriminada por `mode`**: cada modo só aceita as suas opções (`fkHere` e `onDisconnect` só pra `oto`/`mto`, as estratégias to-one e to-many cada uma no seu modo). Combinações inválidas não compilam mais
- **`restriction` foi removido** (ele controlava três comportamentos sem relação entre si). Use `onUpdate`: `"add"`/`"set"` mantêm o significado nas relations to-many; nas to-one, `restriction: "add"` virou o `onUpdate: "connect"` default e `restriction: "set"` virou `onUpdate: "upsert"`
- **`nullable` foi removido.** Enviar `null` pra uma relation to-one agora sempre desconecta (ou apaga, com `onDisconnect: "delete"`, num `oto` ou `mto`); o adapter não lança mais `INVALID_DATA` por isso, e uma relation obrigatória é rejeitada pelo próprio Prisma
- **Uma relation to-one com a `pk` do relacionado agora usa `connect` por padrão no update** (antes era `connectOrCreate`), então o relacionado não é mais criado quando não existe (a escrita falha com `NOT_FOUND`). Use `onUpdate: "connectOrCreate"` pra recuperar o comportamento antigo
- Uma escrita cujo payload tem a primary key **e** uma relation `fkHere` agora lança `INVALID_DATA` (um `VSRepoAdapterError` explicando o `allowOmitPk`) em vez de ser enviada ao Prisma, a menos que `allowOmitPk` esteja ativado. Payloads sem a primary key não são afetados
- A peer dependency `@prisma/client` agora é `^7.10.1` (era `^7.10.0`)
- Peer dependency `vsrepo` elevada pra `^3.0.0-dev.3`

### Corrigido

- **`save`/`create`/`update` falhavam com o erro de validação `Unknown argument` do Prisma em relations to-one cuja foreign key fica na própria entidade** (ex.: salvar um `Address` carregado com seu `user`), porque o payload misturava a FK escalar e a primary key com o objeto de relation. Relations configuradas com `fkHere`/`fkThere` agora montam um nested write válido
- Testes unitários migrados pras novas opções e testes de integração adicionados pra `fkHere`/`fkThere`, `allowOmitPk`, `"ignore"` e as estratégias de `onUpdate`

---

## [2.0.0-dev] - 2026-10-29

> Development version of the adapter for **VSRepository v3** (`vsrepo` `^3.0.0-dev.2`). The 1.x line keeps targeting VSRepository v2.

### Breaking changes

- **Now targets VSRepository v3** — the `vsrepo` peer dependency is `^3.0.0-dev.2` (was `^2.7.2`) and the adapter implements the new `VSRepoAdapter` contract. It is not compatible with VSRepository v2: stay on 1.x there
- **ESM package, Node `>=22`** — the package is now `"type": "module"` (it was CommonJS) and `engines.node` went from `>=18` to `>=22`
- **`tableName` renamed to `modelName`** in the constructor config
- **`VSRepoPrisma7AdapterConfig` renamed to `Prisma7AdapterConfig`** — the adapter class is still exported as both `VSRepoPrisma7Adapter` and `Prisma7Adapter`
- **`merge` removed** — it was discontinued from the `VSRepoAdapter` contract (`VSRepository` now merges in memory by itself, on top of the adapter's `findOne`). The constructor `relations` config now only drives `create`/`update`/`upsert`/`save`
- **`logSlowThresholdMs` removed** from the constructor config
- **The constructor config is no longer validated at runtime** — the `INVALID_ADAPTER_CONFIG` errors for `tableName`/`pkName`/`relations`/`logLevel`/`provider` are gone, so those fields are now checked by TypeScript only. The constructor still validates the Prisma client and the model, with `MISSING_DB_CLIENT` (client is `null`/`undefined`) and `MODEL_NOT_FOUND` (no `prisma[modelName]` delegate)
- **The provider is resolved in the constructor** — when it can't be detected and no `provider` was set, construction throws a `VSRepoAdapterError` (`NOT_SUPPORTED`) asking for `provider`. Before, construction never threw and only `getPlaceholder` threw, when called
- **What the provider can't run now throws `NOT_SUPPORTED` upfront**, instead of being left to Prisma: `ignoreCase` outside PostgreSQL/CockroachDB, `createManyReturning`/`updateManyReturning` on MySQL and SQL Server, and `ignoreConflicts` (Prisma's `skipDuplicates`) on `createMany`/`createManyReturning` on SQL Server and SQLite. The `like` operator also throws `NOT_SUPPORTED` on every provider (use `contains`/`startsWith`/`endsWith`)

### Added

- **`incrementMany`, `decrementMany`, `multiplyMany` and `divideMany`** — the multi-record counterparts of the `*One` atomic methods: they apply the operation, server-side, to every record matching `where` through Prisma's `updateMany` (`{ field: { increment | decrement | multiply | divide: value } }`) and return a `CountResult`
- **Integration tests against real databases** — PostgreSQL, MySQL, SQLite, SQL Server and CockroachDB share one suite (`test/shared`) and run in CI, each provider with its own Prisma schema, migrations and config under `prisma/<provider>`. Run them with `test:integration` or `test:integration:<provider>`
- **Unit tests** for the adapter and for the parsers, resolvers and validators (colocated `*.spec.ts` files)
- **Publish workflow** — pushing a `v*` tag runs the whole CI (lint, unit tests, integration tests, build) and then publishes; pre-release tags publish under their pre-release dist-tag (`2.0.0-dev` → `dev`)

### Changed

- `where` is now optional on `findOne`, `findOneOrThrow`, `findMany`, `count` and `exists`
- `count` only forwards `where` to Prisma, and every method now forwards only the read options its typing accepts (`select`, `relations`, `order`, `pagination`)
- `createManyReturning` and `updateManyReturning` now run a **single** query (`createManyAndReturn`/`updateManyAndReturn`) unless `select` or `relations` is given; only then do they run the 2 queries (the write returning primary keys + a `findMany`), inside a transaction
- `deleteManyReturning` now deletes the records by the primary keys it fetched, instead of re-applying the `where` in the `deleteMany` — so a row inserted after the `findMany` is no longer deleted by mistake. When `select` leaves the primary key out, it is added internally and stripped from the result
- `update` and `upsert` no longer drop the primary key from the update payload — only `save` omits it, in its update branch (`parsePrismaWriteData` got the `omitPkInUpdate` argument)
- `isDecimal` validation is stricter
- Clearer errors from `parseFieldValue` and `resolveProvider`; JSDoc added for the atomic `*Many` methods and the public types
- Tooling: Jest + Babel → Vitest, npm (`package-lock.json`) → Bun (`bun.lock`), oxlint added, and `tests/` replaced by colocated specs + `test/`. `example.ts` was removed

### Fixed

- **Relation filters (`_some`/`_every`/`_none`/`_with`/`_without`) are now parsed as nested `where`s** — the filter body goes through the same recursive parser as the root `where`, so logical operators and the `ignoreCase`/`like` checks also apply inside relation filters
- `PrismaClientModels` no longer includes numeric keys, so the `modelName` autocomplete only lists real models

---

## [2.0.0-dev] - 2026-10-29 (Português)

> Versão de desenvolvimento do adapter para o **VSRepository v3** (`vsrepo` `^3.0.0-dev.2`). A linha 1.x continua mirando o VSRepository v2.

### Mudanças incompatíveis (breaking)

- **Agora mira o VSRepository v3** — a peer dependency `vsrepo` é `^3.0.0-dev.2` (era `^2.7.2`) e o adapter implementa o novo contrato do `VSRepoAdapter`. Não é compatível com o VSRepository v2: fique na 1.x nele
- **Pacote ESM, Node `>=22`** — o pacote agora é `"type": "module"` (era CommonJS) e o `engines.node` passou de `>=18` pra `>=22`
- **`tableName` renomeado pra `modelName`** na config do construtor
- **`VSRepoPrisma7AdapterConfig` renomeado pra `Prisma7AdapterConfig`** — a classe do adapter continua exportada como `VSRepoPrisma7Adapter` e `Prisma7Adapter`
- **`merge` removido** — ele foi descontinuado do contrato do `VSRepoAdapter` (o `VSRepository` agora faz o merge em memória por conta própria, em cima do `findOne` do adapter). A config `relations` do construtor agora só guia `create`/`update`/`upsert`/`save`
- **`logSlowThresholdMs` removido** da config do construtor
- **A config do construtor não é mais validada em runtime** — os erros `INVALID_ADAPTER_CONFIG` pra `tableName`/`pkName`/`relations`/`logLevel`/`provider` saíram, então esses campos agora são checados só pelo TypeScript. O construtor continua validando o client do Prisma e o model, com `MISSING_DB_CLIENT` (client `null`/`undefined`) e `MODEL_NOT_FOUND` (sem delegate `prisma[modelName]`)
- **O provider é resolvido no construtor** — quando não dá pra detectar e nenhum `provider` foi informado, a construção lança um `VSRepoAdapterError` (`NOT_SUPPORTED`) pedindo o `provider`. Antes, a construção nunca lançava e só o `getPlaceholder` lançava, quando chamado
- **O que o provider não suporta agora lança `NOT_SUPPORTED` antecipadamente**, em vez de ficar por conta do Prisma: `ignoreCase` fora de PostgreSQL/CockroachDB, `createManyReturning`/`updateManyReturning` em MySQL e SQL Server, e `ignoreConflicts` (o `skipDuplicates` do Prisma) no `createMany`/`createManyReturning` em SQL Server e SQLite. O operador `like` também lança `NOT_SUPPORTED` em todo provider (use `contains`/`startsWith`/`endsWith`)

### Adicionado

- **`incrementMany`, `decrementMany`, `multiplyMany` e `divideMany`** — as versões pra vários registros dos métodos atômicos `*One`: aplicam a operação, server-side, em todo registro que casa com `where` através do `updateMany` do Prisma (`{ campo: { increment | decrement | multiply | divide: valor } }`) e retornam um `CountResult`
- **Testes de integração com bancos de verdade** — PostgreSQL, MySQL, SQLite, SQL Server e CockroachDB compartilham uma mesma suíte (`test/shared`) e rodam no CI, cada provider com seu próprio schema do Prisma, migrations e config em `prisma/<provider>`. Rode com `test:integration` ou `test:integration:<provider>`
- **Testes unitários** pro adapter e pros parsers, resolvers e validators (arquivos `*.spec.ts` ao lado do código)
- **Workflow de publicação** — dar push numa tag `v*` roda o CI inteiro (lint, testes unitários, testes de integração, build) e só então publica; tags de pré-release publicam na dist-tag da pré-release (`2.0.0-dev` → `dev`)

### Alterado

- `where` agora é opcional em `findOne`, `findOneOrThrow`, `findMany`, `count` e `exists`
- `count` só repassa o `where` pro Prisma, e todo método agora repassa só as opções de leitura que a sua tipagem aceita (`select`, `relations`, `order`, `pagination`)
- `createManyReturning` e `updateManyReturning` agora rodam **uma única** query (`createManyAndReturn`/`updateManyAndReturn`), a não ser que `select` ou `relations` seja informado; só aí rodam as 2 queries (a escrita retornando as primary keys + um `findMany`), dentro de uma transaction
- `deleteManyReturning` agora deleta os registros pelas primary keys que buscou, em vez de re-aplicar o `where` no `deleteMany` — então uma linha inserida depois do `findMany` não é mais deletada por engano. Quando o `select` deixa a primary key de fora, ela é adicionada internamente e removida do resultado
- `update` e `upsert` não removem mais a primary key do payload de update — só o `save` a omite, no branch de update (o `parsePrismaWriteData` ganhou o argumento `omitPkInUpdate`)
- A validação do `isDecimal` ficou mais rígida
- Erros mais claros no `parseFieldValue` e no `resolveProvider`; JSDoc adicionado para os métodos atômicos `*Many` e para os tipos públicos
- Tooling: Jest + Babel → Vitest, npm (`package-lock.json`) → Bun (`bun.lock`), oxlint adicionado, e `tests/` substituído por specs ao lado do código + `test/`. O `example.ts` foi removido

### Corrigido

- **Filtros de relation (`_some`/`_every`/`_none`/`_with`/`_without`) agora são parseados como `where`s aninhados** — o corpo do filtro passa pelo mesmo parser recursivo do `where` raiz, então operadores lógicos e as checagens de `ignoreCase`/`like` também valem dentro de filtros de relation
- `PrismaClientModels` não inclui mais chaves numéricas, então o autocomplete do `modelName` lista só models de verdade

---

## [1.3.2] - 2026-09-30

### Fixed

- **`mode: "insensitive"` is now always applied when `ignoreCase` is `true`** – prior to this fix, `mode: "insensitive"` was only applied to fields within a specific list; it did not cover the `in` and `notIn` fields, nor others that also support case-insensitivity
- **`is` and `isNot` can now be applied together** – prior to this fix, _parseObjectRelationFilter_ applied only one or the other, potentially silently ignoring user filters

---

## [1.3.2] - 2026-09-30 (Português)

### Corrigido

- **`mode: "insensitive"` agora é sempre aplicado quando `ignoreCase` for `true`** - antes desse fix o `mode: "insensitive"` só era aplicado em campos dentro de uma lista específica, porém não cobria os campos `in` e `notIn`, e outros que também podem aceitar o insensitive
- **`is` e `isNot` agora podem ser aplicados juntos** - antes desse fix o _parseObjectRelationFilter_ só aplicava um ou outro, podendo silenciosamente ignorar filtros do usuário

---

## [1.3.1] - 2026-09-29

### Fixed

- **`saveMany` no longer runs the individual `save` calls in parallel inside the transaction** — previously, all records were dispatched at once with `Promise.all(objs.map(...))` against the same transaction client, but a Prisma/pg transaction client cannot execute concurrent queries: it emitted `DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead.` and would break outright on `pg@9`. Records are now saved sequentially (`await` inside a `for` loop), still inside the same transaction, reusing an active `options.db` transaction client when one is given

### Changed

- `vsrepo` peer dependency bumped to `^2.7.2`

---

## [1.3.1] - 2026-09-29 (Português)

### Corrigido

- **`saveMany` não executa mais os `save` individuais em paralelo dentro da transação** — anteriormente, todos os registros eram disparados de uma vez com `Promise.all(objs.map(...))` contra o mesmo transaction client, mas um transaction client do Prisma/pg não pode executar queries concorrentes: ele emitia `DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead.` e passaria a quebrar de vez no `pg@9`. Agora os registros são salvos sequencialmente (`await` dentro de um `for`), ainda dentro da mesma transação, reaproveitando um transaction client já ativo em `options.db` quando fornecido

### Alterado

- Peer dependency `vsrepo` elevada pra `^2.7.2`

---

## [1.3.0] - 2026-09-26

### Added

- **Provider detection** — detection order: the new `provider` constructor option (overrides) → the generated client's `_engineConfig.activeProvider` → the driver adapter's `provider`. Never throws, even when nothing can be detected
- **`getPlaceholder(index)`** — implements the new optional `VSRepoAdapter.getPlaceholder?` method released with `vsrepo` 2.7.0: returns the raw-query placeholder syntax for the `index`-th (0-based) bound parameter (`$${index + 1}` for `postgresql`/`cockroachdb`, `?` for `mysql`/`sqlite`, `@P${index + 1}` for `sqlserver`). This is what enables `VSSql` fragments and `vsPlaceholders` in `VSRepository`. When the provider can't be resolved, it throws a `VSRepoAdapterError` (code `NOT_SUPPORTED`) only when actually called — never at construction

### Changed

- New optional `provider` field in the constructor config, validated at construction time against the provider picklist
- `vsrepo` peer dependency bumped to `^2.7.0`

---

## [1.3.0] - 2026-09-26 (Português)

### Adicionado

- **Detecção de provider** — ordem de detecção: a nova opção `provider` do construtor (sobrescreve) → o `_engineConfig.activeProvider` do client gerado → o `provider` do driver adapter. Nunca lança, mesmo quando nada é detectável
- **`getPlaceholder(index)`** — implementa o novo método opcional `VSRepoAdapter.getPlaceholder?` lançado junto com a `vsrepo` 2.7.0: retorna a sintaxe de placeholder de query raw pro N-ésimo (base 0) parâmetro ligado (`$${index + 1}` pra `postgresql`/`cockroachdb`, `?` pra `mysql`/`sqlite`, `@P${index + 1}` pra `sqlserver`). É o que habilita os fragmentos `VSSql` e o `vsPlaceholders` no `VSRepository`. Quando o provider não é resolvível, lança um `VSRepoAdapterError` (code `NOT_SUPPORTED`) somente quando é de fato chamado — nunca na construção

### Alterado

- Nova opção opcional `provider` na config do construtor, validada na construção contra o picklist de providers
- Peer dependency `vsrepo` elevada pra `^2.7.0`

---

## [1.2.0] - 2026-09-19

### Added

- `VSRepoPrisma7Adapter` now implements the new optional `getPkName()` adapter method
- Now `logSlowThresholdMs` accepts a `number` (ms) **or** a `boolean` — `false` disables slow-operation warnings entirely, `true`/omitted falls back to the default `300`ms

### Changed

- `vsrepo` peer dependency bumped to `^2.5.0`

---

## [1.2.0] - 2026-09-19 (Português)

### Adicionado

- `VSRepoPrisma7Adapter` agora implementa o novo método opcional `getPkName()` dos adapters
- Agora `logSlowThresholdMs` aceita um `number` (ms) **ou** um `boolean` — `false` desativa os warnings de operação lenta por completo, `true`/omitido cai pro default de `300`ms

### Alterado

- Peer dependency `vsrepo` elevada pra `^2.5.0`

---

## [1.1.6] - 2026-09-16

### Added

- **`PrismaClientModels` type is now exported from the package index** — it is now part of the public API surface with full JSDoc, making it easier to reference the model delegate map type directly from userland
- **Improved `VSRepoPrisma7AdapterConfig` typings for better auto-complete** — the config type now provides more precise generic constraints, improving IDE auto-complete and type inference when instantiating the adapter

### Changed

- **Removed `valibot` runtime dependency — constructor validation is now done manually** — `valibot` has been removed from `dependencies`; all constructor config validation (previously delegated to valibot schemas) is now performed through hand-written checks in `validate-adapter-config.validator.ts`. This eliminates an external runtime dependency without any change to the validation behavior or error surface (`VSRepoAdapterError` codes remain the same)

---

## [1.1.6] - 2026-09-16 (Português)

### Adicionado

- **O tipo `PrismaClientModels` agora é exportado pelo index do pacote** — agora faz parte da API pública com JSDoc completa, facilitando o uso direto do tipo de mapa de delegates do Prisma no código do usuário
- **Tipagem do `VSRepoPrisma7AdapterConfig` melhorada para facilitar o auto-complete** — o tipo de config agora possui restrições genéricas mais precisas, melhorando o auto-complete da IDE e a inferência de tipos ao instanciar o adapter

### Alterado

- **Removida a dependência runtime `valibot` — validações do construtor agora são feitas manualmente** — o `valibot` foi removido das `dependencies`; toda a validação da config do construtor (antes delegada aos schemas do valibot) agora é feita por verificações escritas à mão em `validate-adapter-config.validator.ts`. Isso elimina uma dependência externa de runtime sem nenhuma mudança no comportamento de validação ou na superfície de erros (os códigos de `VSRepoAdapterError` permanecem os mesmos)

---

## [1.1.5] - 2026-09-14

### Added

- **`nullable` support for `oto` (one-to-one) relations** — `nullable: true` is now permitted and validated for `oto` relations (previously restricted to `mto`), allowing optional one-to-one relationships to be configured

### Fixed

- **Robust `null` handling and validation in to-one relations (`oto` / `mto`)**:
    - Providing `null` for a to-one relation when `nullable` is omitted or `false` now explicitly throws a `VSRepoAdapterError` (code `INVALID_DATA`), preventing silent unexpected behaviors or unintended deletions
    - When `nullable: true`:
        - For `oto` with `restriction: "set"`, passing `null` resolves to `{ delete: true }` on update (the owned row is removed)
        - For `oto` with `restriction: "add"` or `mto`, passing `null` resolves to `{ disconnect: true }` on update
    - In `parseToOneRelation`, primary key existence is now checked against `undefined` (`pkValue == undefined`) instead of `null`, preventing false positives when evaluating the relation payload's identifier

---

## [1.1.5] - 2026-09-14 (Português)

### Adicionado

- **Suporte a `nullable` para relações `oto` (one-to-one)** — a opção `nullable: true` agora é permitida e validada também para relações `oto` (anteriormente restrita a `mto`), possibilitando a configuração de relações um-para-um opcionais

### Corrigido

- **Tratamento e validação robusta de `null` em relações to-one (`oto` / `mto`)**:
    - Enviar `null` para uma relação to-one quando `nullable` estiver ausente ou `false` agora lança explicitamente um `VSRepoAdapterError` (código `INVALID_DATA`), evitando comportamentos inesperados ou deleções não intencionais
    - Quando `nullable: true`:
        - Para `oto` com `restriction: "set"`, passar `null` resolve para `{ delete: true }` no update (a linha dependente é removida)
        - Para `oto` com `restriction: "add"` ou `mto`, passar `null` resolve para `{ disconnect: true }` no update
    - No `parseToOneRelation`, a verificação da presença de chave primária agora compara com `undefined` (`pkValue == undefined`) em vez de `null`, prevenindo falsos positivos na avaliação do identificador do payload da relação

---

## [1.1.4] - 2026-09-12

### Added

- **The `Prisma7OrmTypes` utility type now only requires the `PrismaClient` type to infer ORM types** – previously, it required both `PrismaClient` and `Prisma.TransactionClient` types; now, the transaction type is inferred from the `PrismaClient`'s `$transaction` method
- **New alias `Prisma7Adapter` for `VSRepoPrisma7Adapter`** - `VSRepoPrisma7Adapter` can now _also_ be imported as `Prisma7Adapter`

### Performance

- **The payload calculation for `to-many` relations now only calculates the `upsert` for `one-to-many` relations** – previously, the `upsert` was also calculated for `many-to-many` relations but was not used.

---

## [1.1.4] - 2026-09-12 (Português)

### Adicionado

- **O tipo utilitário `Prisma7OrmTypes` agora só precisa da tipagem do PrismaClient para inferir as tipagens do ORM** - antes precisava da tipagem do PrismaClient e do Prisma.TransactionClient, agora o tipo da transaction é inferido pelo método `$transaction` do PrismaClient
- **Novo alias `Prisma7Adapter` para o `VSRepoPrisma7Adapter`** - agora o `VSRepoPrisma7Adapter` _também_ pode ser importado como `Prisma7Adapter`

### Desempenho

- **Agora o cálculo do payload de relações `to-many` só calcula o `upsert` para relações `one-to-many`** - antes o `upsert` era calculado pro `many-to-many` também, mas não era utilizado

---

## [1.1.3] - 2026-09-10

### Fixed

- **`runInTransaction` now correctly forwards the `timeoutMs` option to Prisma** — previously, the method passed the whole options object straight to `$transaction`, which only recognizes `isolationLevel`/`maxWait`/`timeout`, so a `timeoutMs` passed through `VSRepository.transaction()` — documented as an adapter option — never reached Prisma. The signature now types options as `VSRepoTransactionOptions` and explicitly maps `timeoutMs` to Prisma's `timeout` (alongside `isolationLevel`), so interactive transactions actually respect the configured timeout

---

## [1.1.3] - 2026-09-10 (Português)

### Corrigido

- **`runInTransaction` agora repassa corretamente a opção `timeoutMs` pro Prisma** — anteriormente, o método passava o objeto de options inteiro direto pro `$transaction`, que só reconhece `isolationLevel`/`maxWait`/`timeout`, então um `timeoutMs` passado via `VSRepository.transaction()` — documentado como opção do adapter — nunca chegava no Prisma. A assinatura agora tipa as options como `VSRepoTransactionOptions` e mapeia explicitamente `timeoutMs` pro `timeout` do Prisma (junto do `isolationLevel`), fazendo as transactions interativas respeitarem de fato o timeout configurado

---

## [1.1.2] - 2026-09-09

### Fixed

- **`count` now correctly passes `readArg` (pagination, order, select, relations, distinct) to Prisma** — previously, `count` only forwarded `{ where }`, silently ignoring any `pagination` or `order` options passed through `AdapterMethodOptions`. The method now calls `resolveReadArg(options)` and spreads the result into the Prisma arg, enabling pagination (`offset`/`limit`) and ordering to work as expected with `count`

---

## [1.1.2] - 2026-09-09 (Português)

### Corrigido

- **`count` agora repassa corretamente o `readArg` (pagination, order, select, relations, distinct) pro Prisma** — anteriormente, o `count` só encaminhava `{ where }`, ignorando silenciosamente quaisquer opções de `pagination` ou `order` passadas via `AdapterMethodOptions`. O método agora chama `resolveReadArg(options)` e espalha o resultado no arg do Prisma, habilitando paginação (`offset`/`limit`) e ordenação no `count`

---

## [1.1.1] - 2026-09-07

### Added

- **Stronger constructor validation**, catching more misconfigurations at construction time instead of on the first query:
    - The Prisma client (first constructor argument) is now validated: passing `null`/`undefined` throws a `VSRepoAdapterError` (code `MISSING_DB_CLIENT`) immediately, instead of failing later with a raw `Cannot read properties of undefined`
    - `tableName` is now checked against the provided Prisma client: if `prisma[tableName]` doesn't exist as a delegate (e.g. a typo, or a model name that doesn't exist in the generated client), the constructor throws a `VSRepoAdapterError` (code `MODEL_NOT_FOUND`) naming the missing delegate, instead of failing on the first `save`/`get`/etc.
    - `relations[field].nullable: true` is now rejected when `mode` is not `mto` — `nullable` only applies to `mto`. Validated with a new `VSRepoAdapterError` (code `INVALID_ADAPTER_CONFIG`), same as the rest of the relation schema
- New `validators/validate-prisma-client.validator.ts`, plus tests covering all three new validations (`tests/config-validation.test.ts`)

---

## [1.1.1] - 2026-09-07 (Português)

### Adicionado

- **Validação mais forte no construtor**, pegando mais erros de configuração já na construção em vez de na primeira query:
    - O client Prisma (primeiro argumento do construtor) agora é validado: passar `null`/`undefined` lança um `VSRepoAdapterError` (code `MISSING_DB_CLIENT`) imediatamente, em vez de falhar depois com um `Cannot read properties of undefined` genérico
    - `tableName` agora é conferido contra o client Prisma fornecido: se `prisma[tableName]` não existir como delegate (ex.: um typo, ou um nome de model que não existe no client gerado), o construtor lança um `VSRepoAdapterError` (code `MODEL_NOT_FOUND`) nomeando o delegate ausente, em vez de falhar no primeiro `save`/`get`/etc.
    - `relations[campo].nullable: true` agora é rejeitado quando `mode` é diferente de `mto` — `nullable` só se aplica a `mto`. Validado com um novo `VSRepoAdapterError` (code `INVALID_ADAPTER_CONFIG`), igual ao resto do schema de relation
- Novo `validators/validate-prisma-client.validator.ts`, além de testes cobrindo as três novas validações (`tests/config-validation.test.ts`)

---

## [1.1.0] - 2026-09-04

### Added

- **Atomic and aggregation methods** — implements the 8 new abstract methods added to the `VSRepoAdapter` contract by `vsrepo` 2.1.0: `incrementOne`, `decrementOne`, `multiplyOne`, `divideOne`, `sum`, `average`, `min` and `max`
    - `incrementOne`/`decrementOne`/`multiplyOne`/`divideOne` translate directly into Prisma's native single-field atomic write (`data: { [field]: { increment: value } }`, etc.), evaluated server-side against the row's _current_ value, not as a client-side read-modify-write. Prisma's `update()` already returns the row reflecting the state _after_ the write, so no follow-up read is issued
    - `sum`/`average`/`min`/`max` translate into Prisma's `aggregate()` (`_sum`/`_avg`/`_min`/`_max`); the raw result (`number`, `bigint`, `Decimal`, or `null`) is normalized to `number | null`, returning `null` (not `0`) when no record matches, mirroring SQL's `SUM()`/`AVG()`/`MIN()`/`MAX()`
    - `Decimal` fields are fully supported: atomic `value`s are passed through to Prisma as-is, and aggregate results are always normalized to `number` via `.toNumber()`, never returned as a `Decimal` instance
    - New "Atomic and aggregation methods" section in `README.md`/`README.pt-BR.md`, plus JSDoc on every new method

### Changed

- **BREAKING (peer dependency):** the `vsrepo` peer dependency was bumped from `^2.0.0` to `^2.1.0` — the adapter now imports `NumericKeys`/`DecimalLike` types that only exist starting in `vsrepo` 2.1.0, and implements the new abstract methods required by that version's `VSRepoAdapter` contract

---

## [1.1.0] - 2026-09-04 (Português)

### Adicionado

- **Métodos atômicos e de agregação** — implementa os 8 novos métodos abstratos adicionados ao contrato do `VSRepoAdapter` pela `vsrepo` 2.1.0: `incrementOne`, `decrementOne`, `multiplyOne`, `divideOne`, `sum`, `average`, `min` e `max`
    - `incrementOne`/`decrementOne`/`multiplyOne`/`divideOne` traduzem direto pra escrita atômica nativa de campo único do Prisma (`data: { [field]: { increment: value } }`, etc.), avaliada server-side contra o valor _atual_ do registro, e não como um read-modify-write no cliente. O `update()` do Prisma já retorna a linha refletindo o estado _após_ a escrita, então nenhuma leitura extra é feita
    - `sum`/`average`/`min`/`max` traduzem pro `aggregate()` do Prisma (`_sum`/`_avg`/`_min`/`_max`); o resultado bruto (`number`, `bigint`, `Decimal`, ou `null`) é normalizado pra `number | null`, retornando `null` (não `0`) quando nenhum registro casa, espelhando o `SUM()`/`AVG()`/`MIN()`/`MAX()` do SQL
    - Campos `Decimal` são totalmente suportados: os `value`s atômicos são repassados pro Prisma como estão, e os resultados de agregação são sempre normalizados pra `number` via `.toNumber()`, nunca retornados como uma instância de `Decimal`
    - Nova seção "Métodos atômicos e de agregação" no `README.md`/`README.pt-BR.md`, além de JSDoc em cada novo método

### Alterado

- **BREAKING (peer dependency):** a peer dependency `vsrepo` foi elevada de `^2.0.0` pra `^2.1.0` — o adapter agora importa os tipos `NumericKeys`/`DecimalLike`, que só existem a partir da `vsrepo` 2.1.0, e implementa os novos métodos abstratos exigidos pelo contrato `VSRepoAdapter` dessa versão

---

## [1.0.3] - 2026-09-03

### Fixed

- `logSlowThresholdMs` option was missing from the runtime validation schema (`adapterConfigSchema`) — although the option was documented and consumed in the constructor since v1.0.1, it was not declared in the valibot schema, which could cause validation issues; the field is now properly validated as an optional positive number, and a default value of `300` is applied before passing it to `VSLogger`

---

## [1.0.3] - 2026-09-03 (Português)

### Corrigido

- A opção `logSlowThresholdMs` estava faltando no schema de validação em runtime (`adapterConfigSchema`) — embora a opção fosse documentada e consumida no construtor desde a v1.0.1, ela não estava declarada no schema valibot, o que poderia causar problemas de validação; o campo agora é validado corretamente como um número positivo opcional, e um valor padrão de `300` é aplicado antes de passá-lo ao `VSLogger`

---

## [1.0.2] - 2026-09-02

### Docs

- Documented how `deleteManyReturning` works — it fetches the records matching `where` via a `findMany` and then **re-applies the same `where`** to a `deleteMany` (Prisma has no native `deleteManyAndReturn`). Because the delete is driven by the `where` rather than the fetched records, a concurrent change between the two operations can make the returned records and the actually-deleted rows diverge (e.g. a row inserted after the `findMany` still gets deleted even though it wasn't returned; a row that stops matching before the `deleteMany` isn't deleted even though it was returned). Added guidance in the `README.md`/`README.pt-BR.md` (Transactions section) on running the method inside a `repository.transaction()` at a higher isolation level (e.g. `TransactionIsolationLevel.SERIALIZABLE`) to guarantee no concurrency issues, and updated the JSDoc of `deleteManyReturning` accordingly

---

## [1.0.2] - 2026-09-02 (Português)

### Documentação

- Documentado o funcionamento do `deleteManyReturning` — ele busca os registros que batem com o `where` via um `findMany` e depois **re-aplica o mesmo `where`** num `deleteMany` (o Prisma não tem um `deleteManyAndReturn` nativo). Como o delete é guiado pelo `where` — e não pelos registros buscados — uma alteração concorrente entre as duas operações pode fazer os registros retornados e as linhas realmente deletadas divergirem (ex.: uma linha inserida depois do `findMany` ainda é deletada mesmo sem ter sido retornada; uma linha que deixa de bater antes do `deleteMany` não é deletada mesmo tendo sido retornada). Adicionada orientação no `README.md`/`README.pt-BR.md` (seção Transactions) para rodar o método dentro de um `repository.transaction()` num nível de isolamento mais alto (ex.: `TransactionIsolationLevel.SERIALIZABLE`) para garantir que não haverá problemas de concorrência, e atualizado o JSDoc do `deleteManyReturning` de acordo

---

## [1.0.1] - 2026-09-02

### Fixed

- `merge` method now strips `undefined` fields from the source object before merging — previously, when merging entities without `relations` (`relations` config absent), `undefined` values from the source object were carried into the result, which could overwrite existing fields of the stored record with `undefined`
- Corrected the performance log texts — the start/end logs now read `run <method>` (e.g. `run findOne`) consistently across every method instead of the method name alone

### Added

- Documented provider-specific limitations in `README.md`/`README.pt-BR.md` — a table covering which Prisma features this adapter relies on aren't available on every provider (`mode: "insensitive"` for case-insensitive filters, `createManyReturning`/`updateManyReturning` for returning writes, and `skipDuplicates` on the `IgnoreConflicts` variants), noting these come from Prisma itself, not from the adapter
- Added a new `logSlowThresholdMs` option to the `VSRepoPrisma7Adapter` constructor config — the duration (in ms) above which a finished operation is logged as potentially slow, passed through to the internal `VSLogger`; defaults to `300ms`, complementing the existing `logLevel` option for performance monitoring

---

## [1.0.1] - 2026-09-02 (Português)

### Corrigido

- O método `merge` agora remove campos com valor `undefined` do objeto de origem antes de mesclar — antes, ao mesclar entidades sem `relations` (config de `relations` ausente), valores `undefined` do objeto de origem eram propagados para o resultado, o que poderia sobrescrever campos existentes do registro salvo com `undefined`
- Corrigidos os textos dos logs de performance — os logs de início/fim agora leem `run <método>` (ex.: `run findOne`) de forma consistente em todos os métodos, em vez de apenas o nome do método

### Adicionado

- Documentadas as limitações por provider no `README.md`/`README.pt-BR.md` — uma tabela cobrindo quais recursos do Prisma que esse adapter usa não estão disponíveis em todos os bancos (`mode: "insensitive"` para filtros case-insensitive, `createManyReturning`/`updateManyReturning` para escritas com retorno, e `skipDuplicates` nas variantes `IgnoreConflicts`), destacando que essas limitações vêm do próprio Prisma, não do adapter
- Adicionada uma nova opção `logSlowThresholdMs` na config do construtor do `VSRepoPrisma7Adapter` — a duração (em ms) acima da qual uma operação finalizada é logada como potencialmente lenta, repassada ao `VSLogger` interno; o default é `300ms`, complementando a opção `logLevel` já existente para monitoramento de performance

---

## [1.0.0] - 2026-08-31

> First official release. `@vsrepo/prisma7-adapter` is the officially published `VSRepoAdapter` implementation for [VSRepository v2](https://github.com/VSRepository/VSRepository), backed by [Prisma 7](https://www.prisma.io/).

### Added

- **Full `VSRepoAdapter` implementation** — translates every `VSRepository` operation into Prisma Client calls, backed by Prisma 7
- **Where/ordering parsing** — resolves `VSRepoWhere`, `Ordering` and case-insensitive filters (`IgnoreCase`) through dedicated parsers (`parsePrismaWhere`)
- **`select` support** — transforms method-options `select` into a Prisma `select` in read operations (`parsePrismaSelect`)
- **`relations` in method options (read)** — eager loading shape `{ field: true }` / `{ field: { sub: true } }` (nested) transformed into a Prisma `include` (`parsePrismaInclude`); the `include` is discarded when a `select` is provided (Prisma doesn't combine `include` and `select`)
- **`relations` in the constructor (write)** — describes each relation field (`mode: "oto" | "mto" | "otm" | "mtm"`, `restriction: "add" | "set"`, `pk`, `nullable`) so `create`/`update`/`upsert`/`save`/`merge` payload relation fields are resolved into Prisma nested writes (`create`/`connectOrCreate`/`upsert`/`disconnect`/`delete`/`deleteMany`/`set`) — the same behavior the v1 of VSRepository had
- **Full base method support** — `findOne`, `findOneOrThrow`, `findMany`, `save` (create/upsert), `saveMany`, `delete`, `deleteMany`, `deleteManyReturning`, `update`, `updateMany`, `updateManyReturning`, `count`, `exists`, `create`, `createMany`, `createManyReturning`, `merge`, `upsert`
- **`createManyReturning` / `updateManyReturning` / `deleteManyReturning`** — returning writes built on Prisma's `createManyAndReturn`/`updateManyAndReturn`, re-querying the affected rows by primary key via a second `findMany`, with `select`/`include` support and respect for the `order` option
- **Error mapping** — every Prisma/ORM error is mapped and always re-thrown as `VSRepoAdapterError`, carrying the original ORM error and a dedicated `AdapterErrorCode`
- **Config validation** — the constructor config (`tableName`, `pkName`, `relations`, `logLevel`) is validated at runtime with [valibot](https://valibot.dev/); an invalid value throws a `VSRepoPrisma7AdapterError` naming the offending field
- **Transactions** — every method accepts `options.db`; multi-operation methods (`saveMany`, `updateManyReturning`, `createManyReturning`, `deleteManyReturning`) go through `runTransactional`, reusing an already-active transaction client (detected by the `$on` method) instead of nesting a new one
- **`Prisma7OrmTypes<DB, TX>` / `Prisma7ClientLike`** — type helpers that tie `VSRepository`'s `getDbClient()`/`transaction()` return types to your real, generated Prisma types
- **Logging** — uses `VSLogger` internally: a `DEBUG` line with the resolved Prisma arg per method plus start/end performance logs (WARN on slow operations), controlled by the `logLevel` constructor option
- **Nested-write validation** — `createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` only accept scalar fields; a payload containing a configured relation field throws a `VSRepoPrisma7AdapterError`
- **Build & pack** — `tsc` build to `dist/`, npm `prepack` build, `clean`/`build`/`typecheck` scripts, and `files` whitelisting for publishing (commonly CommonJS output)
- **CI workflow** — GitHub Actions (`.github/workflows/ci.yml`)
- **Tests** — implementation tests for the adapter and integration tests with `VSRepository` (including dynamic and query methods), plus `example.ts` usage example
- **Documentation** — `README.md`/`README.pt-BR.md` (English + Portuguese) covering installation, basic usage, the constructor config, the two `relations` (`write` vs `read`), `merge`, transactions, logging, requirements, and full JSDoc on the public API surface (marked `@publicApi`), plus a downloads badge

---

## [1.0.0] - 2026-08-31 (Português)

> Primeira release oficial. `@vsrepo/prisma7-adapter` é a implementação oficial publicada de `VSRepoAdapter` para o [VSRepository v2](https://github.com/VSRepository/VSRepository), usando [Prisma 7](https://www.prisma.io/).

### Adicionado

- **Implementação completa de `VSRepoAdapter`** — traduz toda operação do `VSRepository` em chamadas do Prisma Client, usando Prisma 7
- **Parsing de where/ordering** — resolve `VSRepoWhere`, `Ordering` e filtros case-insensitive (`IgnoreCase`) através de parsers dedicados (`parsePrismaWhere`)
- **Suporte a `select`** — transforma o `select` das options dos métodos num `select` do Prisma nas operações de leitura (`parsePrismaSelect`)
- **`relations` nas options (leitura)** — eager loading com a forma `{ campo: true }` / `{ campo: { sub: true } }` (aninhado) transformado num `include` do Prisma (`parsePrismaInclude`); o `include` é descartado quando um `select` é fornecido (o Prisma não combina `include` e `select`)
- **`relations` no construtor (escrita)** — descreve cada campo de relação (`mode: "oto" | "mto" | "otm" | "mtm"`, `restriction: "add" | "set"`, `pk`, `nullable`) para que os campos de relação dos payloads de `create`/`update`/`upsert`/`save`/`merge` sejam resolvidos em nested writes do Prisma (`create`/`connectOrCreate`/`upsert`/`disconnect`/`delete`/`deleteMany`/`set`) — o mesmo comportamento que a v1 do VSRepository tinha
- **Suporte completo aos métodos base** — `findOne`, `findOneOrThrow`, `findMany`, `save` (create/upsert), `saveMany`, `delete`, `deleteMany`, `deleteManyReturning`, `update`, `updateMany`, `updateManyReturning`, `count`, `exists`, `create`, `createMany`, `createManyReturning`, `merge`, `upsert`
- **`createManyReturning` / `updateManyReturning` / `deleteManyReturning`** — escritas com retorno baseadas nos `createManyAndReturn`/`updateManyAndReturn` do Prisma, re-buscando as linhas afetadas pela primary key num segundo `findMany`, com suporte a `select`/`include` e respeito à opção `order`
- **Mapeamento de erros** — todo erro de Prisma/ORM é mapeado e sempre relançado como `VSRepoAdapterError`, carregando o erro original do ORM e um `AdapterErrorCode` dedicado
- **Validação de config** — a config do construtor (`tableName`, `pkName`, `relations`, `logLevel`) é validada em runtime com [valibot](https://valibot.dev/); um valor inválido lança um `VSRepoPrisma7AdapterError` apontando o campo problemático
- **Transactions** — todos os métodos aceitam `options.db`; métodos com múltiplas operações (`saveMany`, `updateManyReturning`, `createManyReturning`, `deleteManyReturning`) passam por `runTransactional`, reaproveitando um transaction client já ativo (detectado pelo método `$on`) em vez de aninhar uma nova
- **`Prisma7OrmTypes<DB, TX>` / `Prisma7ClientLike`** — helpers de tipo que amarram os tipos de retorno de `getDbClient()`/`transaction()` do `VSRepository` aos seus tipos reais e gerados do Prisma
- **Logging** — usa o `VSLogger` internamente: uma linha `DEBUG` com o arg resolvido do Prisma por método e logs de performance de início/fim (WARN pra operações lentas), controlado pela opção `logLevel` do construtor
- **Validação de nested writes** — `createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` só aceitam campos escalares; um payload contendo um campo de relação configurado lança um `VSRepoPrisma7AdapterError`
- **Build & pack** — build com `tsc` para `dist/`, `prepack` de build no npm, scripts `clean`/`build`/`typecheck`, e whitelist de `files` para publicação (saída CommonJS)
- **Workflow de CI** — GitHub Actions (`.github/workflows/ci.yml`)
- **Testes** — testes de implementação para o adapter e testes de integração com o `VSRepository` (incluindo dynamic e query methods), além do exemplo de uso `example.ts`
- **Documentação** — `README.md`/`README.pt-BR.md` (inglês + português) cobrindo instalação, uso básico, config do construtor, os dois `relations` (escrita vs leitura), `merge`, transactions, logging, requisitos e JSDoc completa na API pública (marcada com `@publicApi`), além do badge de downloads

---
