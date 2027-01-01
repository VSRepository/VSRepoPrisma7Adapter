<div align="center">
  <img src="https://res.cloudinary.com/ddbfifdxd/image/upload/w_200,q_auto,f_auto/v1786386427/VS_logo_TextoAbaixo_yev4tq.png" alt="VSRepository Logo" width="200"/>

  <p style="margin-top: 12px;">
    <img src="https://img.shields.io/npm/v/@vsrepo/prisma7-adapter?style=flat-square" alt="npm version"/>
    <img src="https://img.shields.io/npm/l/@vsrepo/prisma7-adapter?style=flat-square" alt="npm license"/>
    <img src="https://img.shields.io/npm/dt/@vsrepo/prisma7-adapter?style=flat-square" alt="npm downloads"/>
    <img src="https://img.shields.io/badge/inspired%20by-Spring%20Data%20JPA-E6DB33F?style=flat-square" alt="inspired by Spring Data JPA"/>
  </p>
</div>

# VSRepoPrisma7Adapter

🇺🇸 [Read in English](./README.md)

> 🚧 **Em desenvolvimento.** Esta é a `v2` do `@vsrepo/prisma7-adapter`, feita para o [VSRepository v3](https://github.com/VSRepository/VSRepository). É uma versão de desenvolvimento, ainda não uma release estável, então a API pode mudar. Para o VSRepository v2, use a linha 1.x (última: `1.3.2`). É um dos adapters oficialmente suportados, junto com o [`@vsrepo/mikro-orm-adapter`](https://github.com/VSRepository/VSRepoMikroOrmAdapter) (MikroORM) — adapters para outros ORMs estão planejados, mas ainda não foram publicados (veja [Status dos adapters](https://github.com/VSRepository/VSRepository/blob/main/README.pt-BR.md#status-dos-adapters) no README do VSRepository).

Implementação de `VSRepoAdapter` para o [VSRepository v3](https://github.com/VSRepository/VSRepository) usando [Prisma 7](https://www.prisma.io/). Traduz toda operação do `VSRepository` em chamadas do Prisma Client, resolvendo `VSRepoWhere`, `Ordering`, `select`/`relations` através de parsers dedicados e — quando uma config de `relations` é fornecida — resolvendo campos de relação em `create`/`update`/`upsert`/`save`.

---

## Sumário

- [Instalação](#instalação)
- [Uso básico](#uso-básico)
- [Config do construtor](#config-do-construtor)
    - [Primary key composta](#primary-key-composta)
- [Config global](#config-global)
- [Relations](#relations)
    - [Os dois `relations`](#os-dois-relations)
    - [`relations` no construtor (escrita)](#relations-no-construtor-escrita)
        - [`mode`](#mode)
        - [`pk`](#pk)
        - [`onUpdate`](#onupdate)
        - [`onDisconnect`](#ondisconnect)
        - [Deixando uma relation fora das escritas](#deixando-uma-relation-fora-das-escritas)
        - [`fkHere` e `fkThere`](#fkhere-e-fkthere)
        - [`allowOmitPk`](#allowomitpk)
        - [Como cada método de escrita resolve relations](#como-cada-método-de-escrita-resolve-relations)
    - [`relations` nas options (leitura)](#relations-nas-options-leitura)
    - [`relationsOptions` nas options (leitura)](#relationsoptions-nas-options-leitura)
    - [Soft delete nas relations carregadas](#soft-delete-nas-relations-carregadas)
- [Métodos atômicos e de agregação](#métodos-atômicos-e-de-agregação)
- [`createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` não suportam nested writes](#createmanycreatemanyreturningupdatemanyupdatemanyreturning-não-suportam-nested-writes)
- [Validação dos métodos dinâmicos](#validação-dos-métodos-dinâmicos)
- [Limitações por provider](#limitações-por-provider)
- [Transactions](#transactions)
    - [Nested transactions](#nested-transactions)
    - [Opções da transaction e `maxWait`](#opções-da-transaction-e-maxwait)
    - [Iniciar uma transaction sem uma instância do adapter (`execInTransaction`)](#iniciar-uma-transaction-sem-uma-instância-do-adapter-execintransaction)
- [Logging](#logging)
- [Requisitos](#requisitos)
- [Contribuindo](#contribuindo)
- [Segurança](#segurança)

---

## Instalação

```bash
npm install vsrepo@dev @prisma/client@7 @vsrepo/prisma7-adapter@dev
```

Enquanto a `2.0.0` está em desenvolvimento, instale o `vsrepo` e o `@vsrepo/prisma7-adapter` com a tag `dev`.

## Uso básico

```typescript
import { VSRepository } from "vsrepo";
import { Prisma7Adapter, Prisma7OrmTypes } from "@vsrepo/prisma7-adapter";
import { PrismaClient, User } from "./generated/prisma/client";
import { prisma } from "./prisma";

type MyOrmTypes = Prisma7OrmTypes<PrismaClient>;

class UserRepository extends VSRepository<User, number, MyOrmTypes> {
    constructor() {
        super({
            adapter: new Prisma7Adapter(prisma, {
                modelName: "user",
                pkName: "id",
            }),
        });
    }
}

const userRepository = new UserRepository();

const user = await userRepository.get(1); // pela primary key
```

`Prisma7OrmTypes<DB>` amarra os tipos de retorno de `getDbClient()`/`transaction()` do `VSRepository` aos seus tipos reais e gerados do Prisma — ver [Transactions](#transactions).

## Config do construtor

```typescript
new Prisma7Adapter(prisma, {
    modelName: "user", // obrigatório — nome do model/delegate do Prisma Client, como em `prisma.user`
    pkName: "id",       // obrigatório — nome do campo de primary key da entidade
    relations: { ... }, // opcional — ver "relations no construtor (escrita)" abaixo
    provider: "postgresql", // opcional — detectado a partir do Prisma Client quando omitido
    logLevel: VSLogLevel.WARN, // opcional — default: VSLogLevel.WARN
    allowOmitPk: false, // opcional — default: false. Leia "`allowOmitPk`" antes de ativar
    escapeLikeWildcards: false, // opcional — default: false. Compara `%` e `_` literalmente no `contains`, `startsWith` e `endsWith`
    contextName: "analytics", // opcional — default: o contexto padrão. Para aplicações com mais de um banco
});
```

Na construção, o adapter confere o Prisma Client e o model, e resolve o provider do datasource:

- um client `null`/`undefined` lança um `VSRepoAdapterError` (code `MISSING_DB_CLIENT`);
- um `modelName` sem delegate correspondente no client (`prisma.<modelName>`) lança `MODEL_NOT_FOUND`;
- um `pkName` que não é um campo escalar do model (`prisma.<modelName>.fields`) lança `FIELD_NOT_FOUND`, e a mensagem lista os campos encontrados. Um delegate sem a metadata `fields` (ou seja, que não é um client gerado do Prisma 7) lança `MODEL_NOT_FOUND`;
- uma primary key composta (`@@id([a, b])`) **não é suportada nem detectada** — veja [Primary key composta](#primary-key-composta);
- o provider vem do `provider`, quando informado; senão é detectado a partir do client gerado (`_engineConfig.activeProvider`, com fallback pro `provider` do driver adapter). Se não for detectável, a construção lança `NOT_SUPPORTED` — nesse caso, informe o `provider` explicitamente (um de `postgresql`, `cockroachdb`, `mysql`, `sqlite`, `sqlserver`).

Por padrão, `%` e `_` são curingas do `LIKE` no valor de `contains`, `startsWith` e `endsWith`, porque o Prisma não os escapa: `contains: "100%"` também encontra "1000". Com `escapeLikeWildcards: true`, eles são escapados e comparados literalmente, assim como o próprio caractere de escape, `\`. No SQL Server, o escape usa colchetes, então quem é escapado é o `[`, e não a `\`. No SQLite, a construção lança `NOT_SUPPORTED` com a opção ligada.

Os outros campos (`relations`, `logLevel`, `allowOmitPk`, `contextName`) são checados só pelo TypeScript, não em runtime.

O `contextName` define qual [config global](#config-global) é usada e é o `contextName` padrão do repository (veja [Contextos](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.pt-BR.md#contextos)). Um model é identificado pelo nome dele no schema do Prisma (`User`, para `prisma.user`), então dois bancos que têm um model com o mesmo nome precisam de contextos diferentes.

### Primary key composta

O adapter **não suporta** models com primary key composta (`@@id([a, b])`). O `pkName` recebe um único campo, que precisa identificar um registro sozinho.

Não passe um dos campos da chave composta como `pkName`: a construção não rejeita, já que o Prisma Client não expõe essa informação em runtime, e os métodos que selecionam os registros pelo `pkName` atingiriam os errados.

Para usar o adapter com um model desses, dê a ele uma primary key própria e mantenha a combinação única:

```prisma
model Membership {
  id      Int @id @default(autoincrement())
  userId  Int
  groupId Int

  @@unique([userId, groupId])
}
```

## Config global

`provider`, `logLevel`, `allowOmitPk` e `escapeLikeWildcards` podem ser definidos uma vez pra todos os adapters, pelo `setGlobalConfig` estático:

```typescript
import { VSLogLevel } from "vsrepo";
import { Prisma7Adapter } from "@vsrepo/prisma7-adapter";

Prisma7Adapter.setGlobalConfig({ logLevel: VSLogLevel.WARN });
```

- Só afeta adapters criados **depois** da chamada, então chame antes de instanciar seus repositories.
- Cada chamada **substitui** a config global anterior — não faz merge com ela.
- Um valor definido na config do próprio adapter sempre vence o global.
- O segundo argumento, opcional, é o nome de um contexto: `setGlobalConfig(config, "analytics")` só vale para os adapters com `contextName: "analytics"`, que não herdam nada do contexto padrão.

## Relations

### Os dois `relations`

O nome `relations` aparece em **dois lugares diferentes** da API, com **formas e propósitos diferentes** — fácil de confundir. Em resumo:

|                   | `relations` no **construtor**                                                                                                                                                                                                | `relations` nas **options**                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Onde você define  | `new Prisma7Adapter(prisma, { relations: ... })`                                                                                                                                                                             | `repository.get(where, { relations: ... })` — e demais métodos                                       |
| Formato           | Um objeto de **configuração** por campo (`{ mode, pk, onUpdate?, onDisconnect?, fkHere?, fkThere? }`)                                                                                                                        | Um objeto por campo **só com `true` ou sub-objeto**: `{ posts: true }`                               |
| Propósito         | **Escrita** — quando um payload de `create`/`update`/`upsert`/`save` tem campo de relação, diz como transformá-lo num nested write do Prisma (`create`/`connect`/`connectOrCreate`/`upsert`/`disconnect`/`deleteMany`/`set`) | **Leitura** — eager loading: quais relations trazer junto no resultado (vira um `include` do Prisma) |
| Precisa da outra? | Não — só afeta escritas                                                                                                                                                                                                      | Não — funciona mesmo sem `relations` no construtor                                                   |

Nenhum depende do outro: o `relations` das options faz eager loading de leitura mesmo quando o construtor não tem `relations`; e o `relations` do construtor governa o comportamento de escrita mesmo que você nunca passe `relations` nas options. As duas subseções abaixo detalham cada um.

### `relations` no construtor (escrita)

A config `relations` do construtor descreve, para cada campo de relação da entidade, **como o adapter deve resolver esse campo quando ele aparecer nos payloads de escrita** (`create`/`update`/`upsert`/`save`).

Cada relation é configurada pelo nome do campo:

```typescript
relations: {
    posts: { mode: "otm", pk: "id", onUpdate: "set" },
    address: { mode: "oto", pk: "id", onUpdate: "upsert", onDisconnect: "delete" },
    author: { mode: "mto", pk: "id" }, // toda opção tem default
}
```

Só os **campos escalares do model** (lidos de `prisma.<modelName>.fields` quando o adapter é criado) e as relations configuradas aqui são escritos. Qualquer outra chave num payload de `create`/`update`/`upsert`/`save` — normalmente um campo de relação que você não configurou — fica fora da escrita, em vez de ser enviada ao Prisma (que a rejeitaria com `Unknown argument`). O Prisma também espera um formato bem específico de nested write (`create`/`connectOrCreate`/`upsert`/`disconnect`/`deleteMany`/`set`) pra campos de relação, então, se você quer uma relation persistida, configure-a. Os filtros `where` não são afetados.

#### `mode`

Cardinalidade da relation, do ponto de vista da entidade dona do campo:

| `mode` | Significado  | Formato do campo que você envia | Opções                                                                                     |
| ------ | ------------ | ------------------------------- | ------------------------------------------------------------------------------------------ |
| `oto`  | one-to-one   | um único objeto, ou `null`      | `pk`, `onUpdate` (to-one), `onDisconnect` (`"disconnect"`/`"delete"`), `fkHere`, `fkThere` |
| `mto`  | many-to-one  | um único objeto, ou `null`      | `pk`, `onUpdate` (to-one), `onDisconnect` (`"disconnect"`/`"delete"`), `fkHere`, `fkThere` |
| `otm`  | one-to-many  | um array de objetos             | `pk`, `onUpdate` (to-many), `fkThere`                                                      |
| `mtm`  | many-to-many | um array de objetos             | `pk`, `onUpdate` (to-many), `fkThere`                                                      |

#### `pk`

O campo usado pra identificar um registro relacionado já existente. Um item **com** `pk` no payload é conectado (ou recebe upsert) ao registro existente; um item **sem** ele é criado.

#### `onUpdate`

Como `save`/`update`/`upsert` escrevem a relation no update. Os valores aceitos dependem do `mode`.

**To-one (`oto`/`mto`)**, quando o objeto relacionado tem a `pk`:

- **`"connect"`** (default) nunca cria nem sobrescreve o registro relacionado: só aponta a relation pra ele.
- **`"connectOrCreate"`** cria o relacionado quando ele não existe. É o default quando a relation tem [`fkThere`](#fkhere-e-fkthere), já que o registro relacionado é o que guarda a FK.
- **`"upsert"`** é a que **sobrescreve** o relacionado com os campos enviados.
- Quando o próprio registro dono está sendo criado (`create`, ou o ramo `create` do `save`), um relacionado com `pk` sempre vira `connectOrCreate`.

**To-many (`otm`/`mtm`)**, pros itens que já existem (casados por `pk`) e pros que **não** foram enviados:

- **`"add"`** (default) — só cria/conecta/faz upsert dos itens enviados. Itens já existentes que não estão no payload permanecem intocados.
- **`"set"`** — igual ao `"add"`, mas também remove o que não foi enviado: `otm` roda um `deleteMany` nos itens ausentes do array, e `mtm` zera o join (`set: []`) antes de reconectar.

#### `onDisconnect`

O que enviar `null` pra uma relation to-one faz no update:

- **`"disconnect"`** (default) — desanexa o registro relacionado e o mantém. O Prisma rejeita quando a relation é obrigatória.
- **`"delete"`** — apaga o registro relacionado. Existe pra `oto` e `mto`, e é sempre opt-in. Cuidado num `mto`: o relacionado é compartilhado com outras linhas, então apagar afeta todas elas, e o Prisma rejeita a escrita enquanto outras linhas ainda o referenciam (a menos que a FK tenha uma ação referencial como `onDelete: Cascade`).

**Limitação conhecida: `null` numa relation que já está vazia.** O `null` sempre vira um `disconnect` ou um `delete`, conforme o `onDisconnect`, e o Prisma pode falhar quando não há nenhum registro relacionado: com `"delete"`, em qualquer relation to-one (`NOT_FOUND`), e com `"disconnect"`, quando a FK fica na entidade relacionada e é obrigatória (`CONSTRAINT_VIOLATION`). Isso acontece ao salvar um registro carregado com uma relation vazia. Para contornar, troque o `null` por `undefined`, que deixa a relation fora da escrita:

```typescript
const user = await userRepository.findOne({ id: 1 }, { relations: { address: true } }); // address: null

user.balance = 9;
user.address ??= undefined;

await userRepository.save(user);

user.address ??= null; // opcional, volta para null
```

Só faça isso quando não quiser desanexar nem apagar o relacionado.

#### Deixando uma relation fora das escritas

Uma relation que **não tem entrada** em `relations` fica fora de toda escrita (`create`, `update`, `save`...): o objeto (ou array) é simplesmente descartado. Serve pra uma relation que você **carrega** mas não quer **persistir** por essa entidade — basta não configurá-la.

```typescript
// AddressRepository: `user` é carregado mas nunca escrito
new Prisma7Adapter(prisma, { modelName: "address", pkName: "id" });
```

Como o objeto de relation é descartado, uma FK escalar no payload (`userId`) passa como está, junto da primary key. Isso faz dela a forma mais simples de contornar o [problema do `allowOmitPk`](#allowomitpk) quando você só quer manter a FK: `address.save(addressCarregadoComUser)` atualiza o address e nunca toca no user.

O mesmo vale para as relations **dentro** de um registro relacionado: só os campos escalares dele são escritos, então as relations dele são descartadas, e alterações nelas não são salvas. Persista-as pelo repository daquela entidade.

```typescript
// UserRepository, com relations: { posts: { mode: "otm", pk: "id", fkThere: "authorId" } }
const user = await userRepository.getOrThrow(1, { relations: { posts: { tags: true } } });

user.name = "João";

await userRepository.save(user); // escreve o user e os posts dele, nunca as tags
```

Um registro relacionado carregado também traz a FK dele (`authorId`), então a relation precisa do [`fkThere`](#fkhere-e-fkthere) aqui.

#### `fkHere` e `fkThere`

Numa relation one-to-one ou many-to-one, só um dos lados guarda a coluna da foreign key. Em `Address.user`, é a `Address.userId`. Informe ao adapter em qual lado cada entidade está:

| Entidade              | Campo da relation | Guarda a FK?                                        | Config              |
| --------------------- | ----------------- | --------------------------------------------------- | ------------------- |
| `Address` (lado dono) | `user`            | **sim** — `userId` é uma coluna de `Address`        | `fkHere: "userId"`  |
| `User` (lado inverso) | `address`         | não — a FK fica na entidade relacionada (`Address`) | `fkThere: "userId"` |

```typescript
// UserRepository
relations: { address: { mode: "oto", pk: "id", fkThere: "userId" } }

// AddressRepository
relations: { user: { mode: "oto", pk: "id", fkHere: "userId" } }
```

- **`fkThere`** — nome da FK que fica na entidade **relacionada**. Um objeto relacionado carregado com `get`/`find` normalmente a traz (`address: { id, street, userId }`), mas a relation já define esse valor, e o Prisma não aceita ela dentro do nested write. O adapter remove a FK do(s) payload(s) relacionado(s) antes de montar a escrita.
- **`fkHere`** — nome da FK que fica **nesta** entidade. O Prisma não aceita a FK escalar junto do objeto de relation, então, quando o campo da relation está no payload, o adapter remove esse campo do `create` e do `update`. Um payload que traz só a FK escalar (sem o objeto de relation) fica como está.

**Models com mais de uma FK.** O Prisma também não aceita o objeto de uma relation junto da FK escalar de **outra**. É o que acontece ao carregar um produto com `category` e salvá-lo: ele traz o objeto `category` e o `supplierId`. Configure o `fkHere` das duas relations, e o adapter envia a FK como um `connect` (ou um `disconnect`, quando ela é `null`):

```typescript
// ProductRepository, com allowOmitPk: true (veja a próxima seção)
relations: {
    category: { mode: "mto", pk: "id", fkHere: "categoryId" },
    supplier: { mode: "mto", pk: "id", fkHere: "supplierId" },
}

const product = await productRepository.getOrThrow(1, { relations: { category: true } });

product.name = "Novo nome";

await productRepository.save(product); // supplierId: 7 vira supplier: { connect: { id: 7 } }
```

- Se a relation da outra FK **não** estiver configurada, o Prisma rejeita a escrita (`INVALID_DATA`), já que o adapter não tem como saber a qual relation a FK pertence.
- A `pk` da relation precisa ser o campo que a FK referencia (o `references` do `@relation`), porque é por ela que o `connect` busca o registro.
- Com o `connect`, uma FK que aponta pra um registro que não existe lança `NOT_FOUND`, e não `FOREIGN_KEY_VIOLATION`.

O `fkHere` tem mais uma consequência, pra primary key — leia a próxima seção.

#### `allowOmitPk`

`allowOmitPk` é uma opção do adapter (também dá pra definir na [config global](#config-global)), mas só importa pra relations configuradas com `fkHere`.

**O problema.** Pegue um `Address` carregado junto com o `user` (`relations: { user: true }`) e enviado de volta pro `save`. O payload tem a primary key (`id`) **e** uma relation que guarda a FK na própria entidade. Com o objeto de relation presente, o Prisma não aceita nem a FK escalar nem uma primary key autoincrement (`Unknown argument 'id'`), então o adapter não consegue enviar tudo.

**Quais primary keys são afetadas.** Só estas duas; uma de qualquer outro tipo, como `String` (com ou sem `uuid()`/`cuid()`), é sempre enviada, e o `allowOmitPk` não muda nada pra ela:

- **`Int` ou `BigInt`**, mesmo quando é a aplicação que define os ids: o Prisma não informa em runtime se o campo tem `autoincrement()`, só o tipo dele.
- **Uma primary key que também é a FK de uma relation** (o `fkHere` dela). Configure essa relation: sem isso, o adapter envia a primary key, e o Prisma a rejeita.

**O que o adapter faz com elas:**

- **`allowOmitPk: false`** (default) — lança um `VSRepoAdapterError` (`INVALID_DATA`) **antes** de tocar no banco, explicando o que fazer. Payloads sem primary key (um `create` simples, por exemplo) ou sem o objeto de relation não são afetados.
- **`allowOmitPk: true`** — remove a primary key do `create` e do `update`. Registros que já existem continuam sendo achados pelo `where: { id }`, então **os updates funcionam normalmente**. O porém é o ramo `create` do `save`: se o registro ainda não existe, ele é criado com uma **primary key gerada pelo banco, e não a que você enviou**.

**Quando ativar.** Só se for realmente necessário, e só se não for a sua aplicação que gerencia os ids — ou seja, o banco os gera (`autoincrement`, sequences...). Se a aplicação atribui os ids, mantenha **desativado**: um registro que não existe seria gravado com outro id.

**Formas de contornar, sem `allowOmitPk`:**

1. **Deixar a relation fora do `relations`** quando você só quer manter a FK (veja [Deixando uma relation fora das escritas](#deixando-uma-relation-fora-das-escritas)). O payload mantém `id` e `userId`, e a entidade relacionada não é escrita.
2. **Enviar a FK escalar no lugar do objeto de relation.** `address.save({ id, city, userId })` mantém `id` e `userId`, já que não há objeto de relation. Persista a entidade relacionada por conta própria (pelo repository dela) quando ela também mudou — de preferência numa só `transaction`.
3. **Enviar só o que mudou.** `address.update({ id }, { city })` não carrega nem a primary key nem a relation.
4. **Salvar pelo outro lado.** `user.save({ ...user, address })` mantém as primary keys (configure o `fkThere` lá): a FK fica em `Address`, então `User` não tem FK própria pra conflitar.
5. **Deixar o banco gerar a key dos registros novos.** Não envie `id` ao criar: `address.create({ city, user })`.

#### Como cada método de escrita resolve relations

| Método                                                                      | Relations                                                                                                                                             |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create`                                                                    | Só `create`/`connectOrCreate` (sem upsert — ainda não existe nada pra atualizar)                                                                      |
| `update` / `upsert` (metade do `update`) / `save` (branch de upsert)        | Resolução completa: `create`/`connect`/`connectOrCreate`/`upsert`/`disconnect`/`delete`/`deleteMany`/`set`, conforme `mode`/`onUpdate`/`onDisconnect` |
| `createMany` / `createManyReturning` / `updateMany` / `updateManyReturning` | Não suportado — lança um `VSRepoAdapterError` apontando o campo problemático se o payload tiver uma relation configurada                              |

### `relations` nas options (leitura)

Esse é o `relations` que você passa no `options` de um método do `VSRepository` (`get`, `find`, `findOne`, etc.). A forma é bem mais simples: um objeto onde cada campo de relação aceita:

- `true` — carrega a relation completa;
- ou outro objeto `relations` — para eager loading aninhado (relations da relation).

```typescript
const user = await userRepository.get(
    "...", // primary key
    {
        relations: {
            posts: true, // carrega os posts junto
            author: { profile: true }, // e, dentro do author, o profile (eager loading aninhado)
        },
    },
);
```

Esse objeto é transformado num `include` do Prisma pelo adapter. Ele **não** usa a config `relations` do construtor: é puramente uma opção de leitura e funciona mesmo sem `relations` na config.

O `select` e o `relations` que você passa nas options são transformados num `select` do Prisma e num `include`, respectivamente. Quando o `select` é fornecido, o `include` derivado do `relations` é descartado (fica `undefined`), porque o Prisma não permite combinar `include` e `select` na mesma query. Ou seja, se você já estiver usando `select`, o objeto `relations` vira redundante — por isso ele é facultativo. Essa é a lógica resolvida:

```ts
const prismaSelect = options.select && parsePrismaSelect(options.select, options.relationsOptions, provider);
const prismaInclude = prismaSelect
    ? undefined
    : options.relations && parsePrismaInclude(options.relations, options.relationsOptions, provider);
```

### `relationsOptions` nas options (leitura)

`relations` (ou `select`) decide **quais** relations são carregadas; `relationsOptions` decide **quais registros** delas voltam, filtrados, ordenados e paginados. Cada chave é um campo de relação e aceita `where`, `order` e `pagination` (os dois últimos só em relações to-many), além de um `relationsOptions` aninhado para as relations da relation:

```typescript
const user = await userRepository.get("...", {
    relations: { posts: { comments: true } },
    relationsOptions: {
        posts: {
            where: { published: true },
            order: { createdAt: "desc" },
            pagination: { limit: 10 },
            relationsOptions: { comments: { pagination: { limit: 5 } } },
        },
    },
});
```

O adapter coloca as options de cada relation ao lado dela, dentro do `include` do Prisma (ou dentro do `select`, quando ele é fornecido):

| `relationsOptions`                       | Prisma                                                      |
| ---------------------------------------- | ----------------------------------------------------------- |
| `where`                                  | `where` (mesmos operadores do `where` principal)            |
| `order`                                  | `orderBy`                                                   |
| `pagination.offset` / `pagination.limit` | `skip` / `take`                                             |
| `relationsOptions` aninhado              | os args das relations dentro do `include`/`select` aninhado |

O exemplo acima é resolvido para:

```ts
include: {
    posts: {
        where: { published: true },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { comments: { take: 5 } },
    },
},
```

O que vale saber:

- O `where` filtra os registros **carregados**, não os pais: todo pai continua voltando, só com os registros relacionados que casam. Para filtrar os pais pelas relations deles, use `_some`/`_every`/`_none` no `where` principal.
- O `pagination` vale **por registro pai** (`take: 10` traz até 10 posts de cada usuário).
- As options de uma relation que não está sendo carregada são ignoradas: o `relationsOptions` configura uma relation, não a carrega.
- Funciona com `select` também (os args ficam ao lado do `select` da relation) e em todo método que aceita `select`/`relations`. `createManyReturning`, `updateManyReturning`, `deleteManyReturning` e os métodos atômicos `*ManyReturning` o aplicam na releitura dos registros.

### Soft delete nas relations carregadas

O `see` do `relationsConfig` e do `relationsOptions` (veja [Soft-delete nas relations carregadas](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.pt-BR.md#soft-delete-nas-relations-carregadas)) chega ao adapter como o `where` da relation, então tudo o que foi dito acima vale para ele. Uma relation to-one com soft delete é carregada como `null`, e o pai dela continua voltando.

**Cuidado ao salvar um registro carregado com relations escondidas.** Para o adapter, um registro escondido é igual a um que você tirou do payload. O que acontece com ele depende do [`relations`](#relations-no-construtor-escrita) do construtor:

| Relation no construtor               | Registro escondido quando o registro carregado é salvo           |
| ------------------------------------ | ---------------------------------------------------------------- |
| não configurada                      | mantido                                                          |
| to-many, `onUpdate: "add"` (default) | mantido                                                          |
| `otm`, `onUpdate: "set"`             | **apagado permanentemente**                                      |
| `mtm`, `onUpdate: "set"`             | desvinculado                                                     |
| to-one, `"disconnect"` (default)     | desvinculado, ou a escrita é rejeitada quando a FK é obrigatória |
| to-one, `onDisconnect: "delete"`     | **apagado permanentemente**                                      |

Para evitar isso, deixe a relation fora do payload quando ela não mudar. Para alterá-la, faça o merge das alterações com `merge()`/`combine()` e a estratégia `to-many`, carregue-a com `see: "all"` antes de editar, ou escreva no repository da relation. Veja os exemplos em [Salvando registros com relations escondidas](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.pt-BR.md#salvando-registros-com-relations-escondidas).

O `see` precisa do data model de runtime do Prisma Client para encontrar o model relacionado. Se o client não o expõe (veja [Validação dos métodos dinâmicos](#validação-dos-métodos-dinâmicos)), usar um `see` diferente de `"all"` em uma relation lança um `VSRepoError` do tipo `RELATIONS`.

## Métodos atômicos e de agregação

O adapter implementa os 16 métodos abstratos pros quais `increment`/`decrement`/`multiply`/`divide`, suas versões `*Many` e `*ManyReturning` e `sum`/`average`/`min`/`max` do `VSRepository` delegam:

- `incrementOne`/`decrementOne`/`multiplyOne`/`divideOne` traduzem direto pra escrita atômica nativa de campo único do Prisma — `data: { [field]: { increment: value } }` (e `decrement`/`multiply`/`divide`) — então a operação é avaliada **server-side** contra o valor _atual_ do registro (`UPDATE ... SET field = field + value`), e não como um fetch-then-save no cliente. O `update()` do Prisma já retorna a linha refletindo o estado _após_ a escrita, então o adapter nunca precisa fazer uma leitura extra.
- `incrementMany`/`decrementMany`/`multiplyMany`/`divideMany` aplicam essa mesma escrita nativa em **todo** registro que casa com `where`, através do `updateMany` do Prisma, também avaliada server-side. Eles retornam a quantidade de linhas afetadas (`number`) em vez dos registros.
- `incrementManyReturning`/`decrementManyReturning`/`multiplyManyReturning`/`divideManyReturning` são as mesmas escritas através do `updateManyAndReturn` do Prisma, retornando os registros atualizados em vez da quantidade — um array vazio quando nada casa. Eles aceitam `select`/`relations`/`relationsOptions` igual ao `updateManyReturning`: sem eles é uma única chamada `updateManyAndReturn`; com eles, os registros são relidos pela primary key dentro de uma transaction. Como o `updateManyAndReturn` só existe em PostgreSQL, CockroachDB e SQLite, eles rejeitam com `NOT_SUPPORTED` em MySQL e SQL Server (veja [Limitações por provider](#limitações-por-provider)).
- `sum`/`average`/`min`/`max` traduzem pro `aggregate()` do Prisma, com `_sum`/`_avg`/`_min`/`_max: { [field]: true }`. O resultado bruto (`number`, `bigint`, uma instância de `Decimal`, ou `null`) é normalizado pra `number | null` — `null` é repassado como está (espelhando o `SUM()`/`AVG()`/`MIN()`/`MAX()` do SQL, que retornam `NULL`, não `0`, sobre um conjunto vazio), e um valor `Decimal`/`DecimalLike` é convertido via seu `.toNumber()`.

```typescript
// Atômico — avaliado server-side, sem read-modify-write:
await productRepository.increment("stock", 10, { id: productId });
await accountRepository.decrement("balance", 50, { id: accountId });
await productRepository.multiply("price", 1.1, { id: productId }); // ex: um reajuste de 10% no preço
await productRepository.divide("price", 2, { id: productId });

// O mesmo, pra todo registro que casa com `where` — retorna a quantidade de linhas afetadas:
await productRepository.incrementMany("stock", 10, { category: "books" });

// O mesmo, retornando os registros atualizados em vez da quantidade:
const restocked = await productRepository.incrementManyReturning("stock", 10, { category: "books" });

// Agregação — entre todos os registros que casam com um `where` opcional (todos se omitido):
const total = await productRepository.sum("price"); // number | null
const avgPrice = await productRepository.average("price", { active: true });
const cheapest = await productRepository.min("price");
const mostExpensive = await productRepository.max("price");
```

## `createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` não suportam nested writes

`createMany`, `createManyReturning`, `updateMany` e `updateManyReturning` só aceitam campos escalares no `data`. Se seu payload incluir um campo configurado em `relations` com qualquer valor diferente de `undefined`, o adapter lança um `VSRepoAdapterError` apontando o campo problemático. Uma relation que não está configurada é descartada, como nos outros métodos de escrita.

> Nota sobre a ordem de retorno: `createManyReturning` não garante que os registros devolvidos seguem a ordem do payload de entrada (`objs`). Sem `select`/`relations` ele é uma única chamada `createManyAndReturn`; com eles, o resultado vem de um segundo `findMany` (re-buscando as linhas inseridas pela primary key, dentro de uma transaction). Em qualquer caso, não conte com a ordem batendo com a da entrada.

## Validação dos métodos dinâmicos

O adapter implementa `getEntityFields()`, então o `VSRepository` consegue conferir, quando resolve os métodos dinâmicos, se os campos presentes nos nomes existem (veja `validateDynamicMethods` no `vsrepo`). O model é lido do data model de runtime do Prisma Client (`_runtimeDataModel`, uma propriedade interna do client, que clients criados com `$extends` herdam):

- `scalarFields`: escalares e enums (colunas `Unsupported` ficam de fora).
- `relations`: toda relation, cada uma com os campos escalares do model relacionado (`findByPostsSomeTitle`, `findByAddressWithCity`) e sua cardinalidade. A cardinalidade vem do `mode` da relation no [`relations`](#relations-no-construtor-escrita) do construtor (`oto`/`mto` são to-one, `otm`/`mtm` são to-many) e, para uma relation que não está configurada lá, do `isList` do data model de runtime. O gerador `prisma-client` remove o `isList` dele, então uma relation que não está em nenhum dos dois fica sem cardinalidade, e só a checagem de que `Some`/`Every`/`None` exigem to-many e `With`/`Without` exigem to-one é pulada para ela.
- Se o client não expõe o data model de runtime (é uma propriedade interna, então uma versão futura do Prisma pode mudá-la), o adapter usa como fallback o `delegate.fields` (público, só escalares) e deixa `relations` de fora: o que depende das relations não é validado, em vez de reportar problemas que não dá para provar.

## Limitações por provider

Alguns recursos que esse adapter usa não estão disponíveis em todo banco. O adapter checa todos os recursos abaixo antecipadamente e lança um `VSRepoAdapterError` (code `NOT_SUPPORTED`) antes de tocar no banco.

| Recurso                                                                                                                                       | Providers com suporte                      | Sem suporte                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ignoreCase` (traduzido pro `mode: "insensitive"` do Prisma; usado pelos métodos dinâmicos `findByXIgnoreCase`)                               | PostgreSQL, CockroachDB                    | MySQL, SQLite, SQL Server — MySQL e SQL Server já são case-insensitive por padrão (conforme a collation), então não precisam de `mode`; SQLite só é case-insensitive pra caracteres ASCII |
| `createManyReturning` / `updateManyReturning` / atômicos `*ManyReturning` (baseados no `createManyAndReturn`/`updateManyAndReturn` do Prisma) | PostgreSQL, CockroachDB, SQLite            | MySQL, SQL Server                                                                                                                                                                         |
| `ignoreConflicts: true` no `createMany` / `createManyReturning` (o `skipDuplicates` do Prisma)                                                | PostgreSQL, MySQL, CockroachDB             | SQL Server, SQLite                                                                                                                                                                        |
| `escapeLikeWildcards: true` na config                                                                                                         | PostgreSQL, MySQL, CockroachDB, SQL Server | SQLite — precisa da cláusula `ESCAPE`, que o Prisma não envia                                                                                                                             |

O operador `like` não é suportado em nenhum provider — o Prisma não tem equivalente, então o adapter lança `NOT_SUPPORTED`. Use `contains`, `startsWith` ou `endsWith`.

O `where` de uma relation (`relationsOptions`) é checado igual ao `where` principal, então o `ignoreCase` dentro dele segue a primeira linha da tabela.

> Essas limitações vêm do próprio Prisma, não do adapter — veja a [doc de case sensitivity](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference#mode) e a [referência de CRUD](https://www.prisma.io/docs/orm/v7/prisma-client/queries/crud) do Prisma pra mais detalhes. O adapter é coberto por testes de integração em PostgreSQL, MySQL, SQLite, SQL Server e CockroachDB.

## Transactions

**Todos** os métodos aceitam `options.db` e executam a operação no client/transaction passado — a diferença está em **como** cada um o trata (para abrir uma transaction sem nenhuma instância de adapter/repository em mãos, use o estático [`execInTransaction`](#iniciar-uma-transaction-sem-uma-instância-do-adapter-execintransaction)):

- A maioria (operações de uma única chamada Prisma) roda direto em `options?.db`: você passa um transaction client e a chamada participa da transaction, sem iniciar nada novo.
- `saveMany` e `deleteManyReturning` — e `updateManyReturning`/`createManyReturning`/os métodos atômicos `*ManyReturning` quando você passa `select` ou `relations` — precisam rodar **mais de uma operação** do Prisma atomicamente (`saveMany` salva cada registro individualmente; `updateManyReturning`/`createManyReturning`/os métodos atômicos `*ManyReturning` fazem um `updateManyAndReturn`/`createManyAndReturn` + `findMany`; `deleteManyReturning` faz um `findMany` + `deleteMany`), então passam por `runTransactional`. Sem `select`/`relations`, `updateManyReturning`/`createManyReturning`/os métodos atômicos `*ManyReturning` são uma única chamada do Prisma. Se `options.db` já for um transaction client ativo, ele é reaproveitado — nenhum savepoint é criado (veja [Nested transactions](#nested-transactions) se precisar de um); caso contrário, uma nova transaction é criada (em `options.db`, se fornecido, ou no client raiz caso contrário).

Um transaction client é diferenciado do `PrismaClient` raiz pelo método `$connect`: o client raiz do Prisma o expõe, mesmo quando criado com `$extends`, e o transaction client interativo não. É isso que `Prisma7ClientLike`/`Prisma7OrmTypes` codificam nos seus tipos.

```typescript
await userRepository.transaction(async tx => {
    // Toda chamada de repository feita com `{ db: tx }` dentro desse
    // callback compartilha a mesma transaction — incluindo chamadas a
    // `saveMany`/`updateManyReturning`/`createManyReturning`/`deleteManyReturning`
    // e os métodos atômicos `*ManyReturning`, que vão detectar que `tx` já é uma
    // transaction e rodar direto nele, sem
    // aninhar uma nova.
    await userRepository.save(user, { db: tx });
    await userRepository.save(outrosUsuarios, { db: tx }); // um array salva vários registros
});
```

### Nested transactions

O `runInTransaction` (e o `repository.transaction`) aceita `db`: o client em que a transaction é aberta (por padrão, o do adapter). Quando `db` **já é um transaction client** — o `tx` de um callback externo, o Prisma abre uma **nested transaction** dentro dele, como um savepoint:

```typescript
await userRepository.transaction(async tx => {
    await userRepository.save(user, { db: tx });

    try {
        await userRepository.transaction(
            async inner => {
                await auditLogRepository.create({ action: "user.save" }, { db: inner });
                await notificationRepository.create({ userId: user.id }, { db: inner });
            },
            { db: tx },
        );
    } catch {
        // Só a nested transaction sofreu rollback (até o savepoint): o `user` continua fazendo parte do `tx`.
    }
});
```

- Se o callback aninhado lançar um erro, só as escritas dele sofrem rollback. A transaction externa segue aberta e utilizável; se você deixar o erro subir, a externa também sofre rollback.
- Se o callback aninhado terminar, o savepoint é liberado, mas nada é persistido até a transaction externa dar commit: se a externa falhar depois, as escritas da aninhada sofrem rollback junto com ela.
- A nested transaction ignora os próprios `isolationLevel`, `timeoutMs` e `maxWait`: ela faz parte da externa, então roda no nível de isolamento da transaction externa e dentro do limite de tempo dela. Defina essas [opções](#opções-da-transaction-e-maxwait) na transaction mais externa.
- Dá para aninhar quantos níveis precisar, e um `db` que é um client raiz simplesmente abre uma transaction comum.
- O mesmo vale para o [`execInTransaction`](#iniciar-uma-transaction-sem-uma-instância-do-adapter-execintransaction) estático quando ele recebe um transaction client.
- `saveMany`, `deleteManyReturning` e os demais métodos que [passam pelo `runTransactional`](#transactions) reaproveitam o transaction client que recebem e não abrem um savepoint próprio.

### Opções da transaction e `maxWait`

O `runInTransaction`, o `repository.transaction` e o `execInTransaction` aceitam estas opções quando abrem uma transaction:

| Opção                    | Opção do Prisma  | O que faz                                                                                                                                                                                 |
| ------------------------ | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isolationLevel`         | `isolationLevel` | Nível de isolamento da transaction (o padrão do banco quando omitido).                                                                                                                    |
| `timeoutMs`              | `timeout`        | Tempo máximo que a transaction pode rodar. Quando estoura, o Prisma fecha a transaction e a chamada falha. O padrão do Prisma é 5000 ms.                                                  |
| `adapterOptions.maxWait` | `maxWait`        | Tempo máximo (em ms) que o Prisma espera para obter uma conexão e **iniciar** a transaction. Quando estoura, a chamada falha antes de rodar o seu callback. O padrão do Prisma é 2000 ms. |

O `maxWait` é o que se aumenta quando o pool de conexões está ocupado (muitas transactions concorrentes) e as transactions falham ao iniciar, enquanto o `timeoutMs` é o que se aumenta quando o trabalho **dentro** do callback leva mais de 5 segundos. As duas falhas são o `P2028` do Prisma, que o adapter mapeia para `TRANSACTION_CLOSED`. Sem elas, valem as `transactionOptions` do seu `PrismaClient` (ou os padrões do Prisma).

```typescript
await userRepository.transaction(
    async tx => {
        await userRepository.save(user, { db: tx });
    },
    {
        isolationLevel: VSRepoIsolationLevel.SERIALIZABLE,
        timeoutMs: 10_000, // até 10 s rodando
        adapterOptions: { maxWait: 15_000 }, // até 15 s esperando uma conexão para iniciar
    },
);
```

O `adapterOptions.maxWait` é tipado pelo [`Prisma7AdapterOptions`](#opções-da-transaction-e-maxwait), que o `Prisma7OrmTypes` já inclui. Só os métodos que abrem uma transaction (`runInTransaction`, `transaction` e `execInTransaction`) o respeitam.

### Iniciar uma transaction sem uma instância do adapter (`execInTransaction`)

O `runInTransaction` é um método de instância — ele abre a transaction no client com que o adapter foi criado, a menos que você passe outro em `db`. Quando você não tem uma instância de adapter/repository em mãos, use o **estático** `execInTransaction`: ele recebe o client do banco explicitamente, então você pode abrir uma transaction única no bootstrap, dentro de um service que só recebe o `PrismaClient`, ou pra agrupar escritas de vários repositories que ainda não foram instanciados.

### Concorrência em `deleteManyReturning`

O `deleteManyReturning` roda um `findMany` no `where` informado (pra capturar os registros que vai devolver) e depois deleta **esses mesmos registros pela primary key** num `deleteMany`, tudo dentro de uma transaction. Como o Prisma não tem um `deleteManyAndReturn` nativo, ele precisa dessas duas etapas. Se o seu `select` deixar a primary key de fora, o adapter a adiciona internamente na query e a remove dos registros devolvidos.

Como o delete é guiado pelas primary keys que de fato foram buscadas, uma linha **inserida depois** do `findMany` nunca é deletada por engano. Ainda assim, uma alteração concorrente entre as duas etapas pode fazer os dois divergirem:

- uma linha devolvida que foi **deletada por outra pessoa** nesse meio-tempo continua sendo devolvida, mesmo não tendo sido deletada por essa chamada;
- uma linha devolvida que **deixa de bater** com o `where` antes do `deleteMany` rodar ainda é deletada, já que o `where` não é re-aplicado.

Se você quiser garantir que não haverá problemas de concorrência, rode esse método **dentro** de um `repository.transaction()` num nível de isolamento mais alto — ex.: `SERIALIZABLE`:

```typescript
import { VSRepoIsolationLevel } from "vsrepo";

await userRepository.transaction(async tx => {
    // Atômico: nenhum insert/update concorrente consegue entrar entre o
    // findMany e o deleteMany, pois o SERIALIZABLE isola esta transaction.
    // Sempre passe `{ db: tx }` pra chamada rodar dentro desta transaction.
    const deleted = await userRepository.deleteManyReturning({ id: { in: [...] } }, { db: tx });
}, {
    isolationLevel: VSRepoIsolationLevel.SERIALIZABLE,
});
```

> O nível de isolamento só se aplica quando a chamada roda **dentro** daquela transaction (ou seja, com `{ db: tx }`). Quando o `deleteManyReturning` inicia a própria transaction interna (sem `options.db`), ele usa o nível de isolamento padrão.

## Logging

O adapter usa o `VSLogger` (de `vsrepo`) internamente: cada operação loga uma linha `DEBUG` com o arg resolvido do Prisma, e a construção loga uma linha `INFO` com a config resolvida. Configure `logLevel` na config do construtor pra controlar a verbosidade; o default é `VSLogLevel.WARN`.

## Requisitos

- `vsrepo` ^3.0.0-dev.16
- `@prisma/client` ^7.10.1
- Node.js `>=22.12`
- Um banco PostgreSQL, CockroachDB, MySQL, SQLite ou SQL Server (todos cobertos pelos testes de integração)

## Contribuindo

Contribuições são bem-vindas — bug reports, features e documentação. Veja o [CONTRIBUTING.pt-BR.md](./CONTRIBUTING.pt-BR.md) para as regras de escopo (este repositório vs. o [core do VSRepository](https://github.com/VSRepository/VSRepository)), como configurar o projeto e como abrir um pull request.

## Segurança

Por favor, não abra uma issue pública para uma vulnerabilidade. Veja o [SECURITY.pt-BR.md](./SECURITY.pt-BR.md) para saber como reportar em privado.
