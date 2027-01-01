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

🇧🇷 [Ler em português](./README.pt-BR.md)

> 🚧 **In development.** This is the `v2` of `@vsrepo/prisma7-adapter`, targeting [VSRepository v3](https://github.com/VSRepository/VSRepository). It's a development version, not a stable release yet, so its API may still change. For VSRepository v2, use the 1.x line (latest: `1.3.2`). It's one of the officially supported adapters, alongside [`@vsrepo/mikro-orm-adapter`](https://github.com/VSRepository/VSRepoMikroOrmAdapter) (MikroORM) — adapters for other ORMs are planned but not published yet (see [Adapter status](https://github.com/VSRepository/VSRepository#adapter-status) in the VSRepository README).

`VSRepoAdapter` implementation for [VSRepository v3](https://github.com/VSRepository/VSRepository) backed by [Prisma 7](https://www.prisma.io/). It translates every `VSRepository` operation into Prisma Client calls, resolving `VSRepoWhere`, `Ordering`, `select`/`relations` through dedicated parsers, and — when a `relations` config is provided — resolving relation fields on `create`/`update`/`upsert`/`save`.

---

## Table of contents

- [Installation](#installation)
- [Basic usage](#basic-usage)
- [Constructor config](#constructor-config)
    - [Composite primary keys](#composite-primary-keys)
- [Global config](#global-config)
- [Relations](#relations)
    - [The two `relations`](#the-two-relations)
    - [`relations` in the constructor (write)](#relations-in-the-constructor-write)
        - [`mode`](#mode)
        - [`pk`](#pk)
        - [`onUpdate`](#onupdate)
        - [`onDisconnect`](#ondisconnect)
        - [Leaving a relation out of writes](#leaving-a-relation-out-of-writes)
        - [`fkHere` and `fkThere`](#fkhere-and-fkthere)
        - [`allowOmitPk`](#allowomitpk)
        - [How each write method resolves relations](#how-each-write-method-resolves-relations)
    - [`relations` in method options (read)](#relations-in-method-options-read)
    - [`relationsOptions` in method options (read)](#relationsoptions-in-method-options-read)
    - [Soft delete in loaded relations](#soft-delete-in-loaded-relations)
- [Atomic and aggregation methods](#atomic-and-aggregation-methods)
- [`createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` don't support nested writes](#createmanycreatemanyreturningupdatemanyupdatemanyreturning-dont-support-nested-writes)
- [Validation of dynamic methods](#validation-of-dynamic-methods)
- [Provider-specific limitations](#provider-specific-limitations)
- [Transactions](#transactions)
    - [Nested transactions](#nested-transactions)
    - [Transaction options and `maxWait`](#transaction-options-and-maxwait)
    - [Starting a transaction without an adapter instance (`execInTransaction`)](#starting-a-transaction-without-an-adapter-instance-execintransaction)
- [Logging](#logging)
- [Requirements](#requirements)
- [Contributing](#contributing)
- [Security](#security)

---

## Installation

```bash
npm install vsrepo@dev @prisma/client@7 @vsrepo/prisma7-adapter@dev
```

While `2.0.0` is in development, install both `vsrepo` and `@vsrepo/prisma7-adapter` with the `dev` tag.

## Basic usage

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

const user = await userRepository.get(1); // by primary key
```

`Prisma7OrmTypes<DB>` ties `VSRepository`'s `getDbClient()`/`transaction()` return types to your real, generated Prisma types — see [Transactions](#transactions).

## Constructor config

```typescript
new Prisma7Adapter(prisma, {
    modelName: "user", // required — the Prisma Client model/delegate name, as in `prisma.user`
    pkName: "id",       // required — the entity's primary key field name
    relations: { ... }, // optional — see "relations in the constructor (write)" below
    provider: "postgresql", // optional — detected from the Prisma Client when omitted
    logLevel: VSLogLevel.WARN, // optional — default: VSLogLevel.WARN
    allowOmitPk: false, // optional — default: false. Read "`allowOmitPk`" before turning it on
    escapeLikeWildcards: false, // optional — default: false. Compares `%` and `_` literally in `contains`, `startsWith` and `endsWith`
    contextName: "analytics", // optional — default: the default context. For applications with more than one database
});
```

At construction, the adapter checks the Prisma Client and the model, and resolves the datasource provider:

- a `null`/`undefined` client throws a `VSRepoAdapterError` (code `MISSING_DB_CLIENT`);
- a `modelName` with no matching delegate on the client (`prisma.<modelName>`) throws `MODEL_NOT_FOUND`;
- a `pkName` that isn't a scalar field of the model (`prisma.<modelName>.fields`) throws `FIELD_NOT_FOUND`, and the message lists the fields it found. A delegate with no `fields` metadata at all (i.e. not a Prisma 7 generated client) throws `MODEL_NOT_FOUND`;
- a composite primary key (`@@id([a, b])`) **is not supported, and it isn't detected** — see [Composite primary keys](#composite-primary-keys);
- the provider comes from `provider` when set; otherwise it's detected from the generated client (`_engineConfig.activeProvider`, falling back to the driver adapter's `provider`). If it can't be detected, construction throws `NOT_SUPPORTED` — set `provider` explicitly in that case (one of `postgresql`, `cockroachdb`, `mysql`, `sqlite`, `sqlserver`).

By default, `%` and `_` are `LIKE` wildcards in the value of `contains`, `startsWith` and `endsWith`, because Prisma doesn't escape them: `contains: "100%"` also finds "1000". With `escapeLikeWildcards: true`, they are escaped and compared literally, and so is the escape character itself, `\`. On SQL Server, the escape uses brackets, so `[` is escaped instead of `\`. On SQLite, construction throws `NOT_SUPPORTED` with it on.

The other fields (`relations`, `logLevel`, `allowOmitPk`, `contextName`) are checked by TypeScript only, not at runtime.

`contextName` selects the [global config](#global-config) and is the default `contextName` of the repository (see [Contexts](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.md#contexts)). A model is identified by its name in the Prisma schema (`User`, for `prisma.user`), so two databases that have a model with the same name need different contexts.

### Composite primary keys

The adapter **doesn't support** models with a composite primary key (`@@id([a, b])`). `pkName` takes a single field, which has to identify a record by itself.

Don't pass one of the fields of the composite key as `pkName`: the construction doesn't reject it, since the Prisma Client doesn't expose that information at runtime, and the methods that select the records by `pkName` would reach the wrong ones.

To use the adapter with one of these models, give it a primary key of its own and keep the combination unique:

```prisma
model Membership {
  id      Int @id @default(autoincrement())
  userId  Int
  groupId Int

  @@unique([userId, groupId])
}
```

## Global config

`provider`, `logLevel`, `allowOmitPk` and `escapeLikeWildcards` can be set once for every adapter, through the static `setGlobalConfig`:

```typescript
import { VSLogLevel } from "vsrepo";
import { Prisma7Adapter } from "@vsrepo/prisma7-adapter";

Prisma7Adapter.setGlobalConfig({ logLevel: VSLogLevel.WARN });
```

- It only affects adapters created **after** the call, so call it before instantiating your repositories.
- Each call **replaces** the previous global config — it doesn't merge with it.
- A value set in an adapter's own config always wins over the global one.
- The optional second argument is the name of a context: `setGlobalConfig(config, "analytics")` only applies to the adapters with `contextName: "analytics"`, which don't inherit anything from the default context.

## Relations

### The two `relations`

The name `relations` appears in **two different places** in the API, with **different shapes and purposes** — easy to confuse. In a nutshell:

|                       | `relations` in the **constructor**                                                                                                                                                                                                  | `relations` in **method options**                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Where you define it   | `new Prisma7Adapter(prisma, { relations: ... })`                                                                                                                                                                                    | `repository.get(where, { relations: ... })` — and other methods                                      |
| Shape                 | One **config object** per field (`{ mode, pk, onUpdate?, onDisconnect?, fkHere?, fkThere? }`)                                                                                                                                       | One **`true`/sub-object** per field: `{ posts: true }`                                               |
| Purpose               | **Write** — when a `create`/`update`/`upsert`/`save` payload contains a relation field, tells the adapter how to turn it into a Prisma nested write (`create`/`connect`/`connectOrCreate`/`upsert`/`disconnect`/`deleteMany`/`set`) | **Read** — eager loading: which relations to fetch alongside the result (becomes a Prisma `include`) |
| Depends on the other? | No — it only affects writes                                                                                                                                                                                                         | No — it works even with no `relations` in the constructor                                            |

Neither depends on the other: the method-options `relations` does eager loading even when the constructor has no `relations`, and the constructor `relations` governs write behavior even if you never pass `relations` in options. The two subsections below cover each one.

### `relations` in the constructor (write)

The `relations` config on the constructor describes, for each relation field of your entity, **how the adapter should resolve that field when it shows up in write payloads** (`create`/`update`/`upsert`/`save`).

Each relation is configured by its field name:

```typescript
relations: {
    posts: { mode: "otm", pk: "id", onUpdate: "set" },
    address: { mode: "oto", pk: "id", onUpdate: "upsert", onDisconnect: "delete" },
    author: { mode: "mto", pk: "id" }, // every option has a default
}
```

Only the **scalar fields of the model** (read from `prisma.<modelName>.fields` when the adapter is created) and the relations configured here are written. Any other key in a `create`/`update`/`upsert`/`save` payload — typically a relation field you didn't configure — is left out of the write, instead of being sent to Prisma (which would reject it with `Unknown argument`). Prisma also expects a very specific nested-write shape (`create`/`connectOrCreate`/`upsert`/`disconnect`/`deleteMany`/`set`) for relation fields, so if you want a relation persisted, configure it. `where` filters are not affected.

#### `mode`

Cardinality of the relation, from the point of view of the entity that owns the field:

| `mode` | Meaning      | Field shape you send       | Options                                                                                    |
| ------ | ------------ | -------------------------- | ------------------------------------------------------------------------------------------ |
| `oto`  | one-to-one   | a single object, or `null` | `pk`, `onUpdate` (to-one), `onDisconnect` (`"disconnect"`/`"delete"`), `fkHere`, `fkThere` |
| `mto`  | many-to-one  | a single object, or `null` | `pk`, `onUpdate` (to-one), `onDisconnect` (`"disconnect"`/`"delete"`), `fkHere`, `fkThere` |
| `otm`  | one-to-many  | an array of objects        | `pk`, `onUpdate` (to-many), `fkThere`                                                      |
| `mtm`  | many-to-many | an array of objects        | `pk`, `onUpdate` (to-many), `fkThere`                                                      |

#### `pk`

The field used to identify an existing related record. An item **with** `pk` in the payload is connected to (or upserted into) the existing record; an item **without** it is created.

#### `onUpdate`

How `save`/`update`/`upsert` write the relation on update. The values accepted depend on the `mode`.

**To-one (`oto`/`mto`)**, when the related object has its `pk`:

- **`"connect"`** (default) never creates nor overwrites the related record: it only points the relation to it.
- **`"connectOrCreate"`** creates the related record when it is missing. It is the default when the relation has [`fkThere`](#fkhere-and-fkthere), since the related record is the one that holds the FK.
- **`"upsert"`** is the one that **overwrites** the related record with the fields you sent.
- When the owner record itself is being created (`create`, or the `create` branch of `save`), a related object with `pk` always becomes a `connectOrCreate`.

**To-many (`otm`/`mtm`)**, for the items that already exist (matched by `pk`) and for the ones that were **not** sent:

- **`"add"`** (default) — only creates/connects/upserts the items you send. Existing items that aren't in the payload are left untouched.
- **`"set"`** — same as `"add"`, but also removes what wasn't sent: `otm` runs a `deleteMany` on the items missing from the array, and `mtm` resets the join (`set: []`) before reconnecting.

#### `onDisconnect`

What sending `null` to a to-one relation does on update:

- **`"disconnect"`** (default) — detaches the related record and keeps it. Prisma rejects it when the relation is required.
- **`"delete"`** — deletes the related record. Available for `oto` and `mto`, and always opt-in. Be careful on an `mto`: the related record is shared with other rows, so deleting it affects all of them, and Prisma rejects the write while other rows still reference it (unless the FK has a referential action such as `onDelete: Cascade`).

**Known limitation: `null` on a relation that is already empty.** `null` always becomes a `disconnect` or a `delete`, depending on `onDisconnect`, and Prisma can fail when there is no related record: with `"delete"`, on any to-one relation (`NOT_FOUND`), and with `"disconnect"`, when the FK is in the related entity and is required (`CONSTRAINT_VIOLATION`). This happens when you save a record loaded with an empty relation. To work around it, replace the `null` with `undefined`, which leaves the relation out of the write:

```typescript
const user = await userRepository.findOne({ id: 1 }, { relations: { address: true } }); // address: null

user.balance = 9;
user.address ??= undefined;

await userRepository.save(user);

user.address ??= null; // optional, back to null
```

Only do this when you don't want to detach or delete the related record.

#### Leaving a relation out of writes

A relation that has **no entry** in `relations` is left out of every write (`create`, `update`, `save`...): the object (or array) is simply dropped. It is useful for a relation you **load** but don't want to **persist** through this entity — just don't configure it.

```typescript
// AddressRepository: `user` is loaded but never written
new Prisma7Adapter(prisma, { modelName: "address", pkName: "id" });
```

Since the relation object is dropped, a scalar FK in the payload (`userId`) goes through as is, together with the primary key. That makes it the simplest way around the [`allowOmitPk` problem](#allowomitpk) when you only want to keep the FK: `address.save(addressLoadedWithItsUser)` updates the address and never touches the user.

The same goes for the relations **inside** a related record: only its scalar fields are written, so its own relations are dropped, and changes to them are not saved. Persist them through the repository of that entity.

```typescript
// UserRepository, with relations: { posts: { mode: "otm", pk: "id", fkThere: "authorId" } }
const user = await userRepository.getOrThrow(1, { relations: { posts: { tags: true } } });

user.name = "João";

await userRepository.save(user); // writes the user and its posts, never the tags
```

A loaded related record also carries its FK (`authorId`), so the relation needs [`fkThere`](#fkhere-and-fkthere) here.

#### `fkHere` and `fkThere`

In a one-to-one or many-to-one relation, only one side keeps the foreign key column. For `Address.user`, that's `Address.userId`. Tell the adapter which side each entity is on:

| Entity                 | Relation field | Holds the FK?                                       | Config              |
| ---------------------- | -------------- | --------------------------------------------------- | ------------------- |
| `Address` (owner side) | `user`         | **yes** — `userId` is a column of `Address`         | `fkHere: "userId"`  |
| `User` (inverse side)  | `address`      | no — the FK lives in the related entity (`Address`) | `fkThere: "userId"` |

```typescript
// UserRepository
relations: { address: { mode: "oto", pk: "id", fkThere: "userId" } }

// AddressRepository
relations: { user: { mode: "oto", pk: "id", fkHere: "userId" } }
```

- **`fkThere`** — name of the FK that lives in the **related** entity. A related object loaded with `get`/`find` usually carries it (`address: { id, street, userId }`), but the relation already sets it, and Prisma doesn't accept it inside the nested write. The adapter strips it from the related payload(s) before building the write.
- **`fkHere`** — name of the FK that lives in **this** entity. Prisma doesn't accept the scalar FK together with the relation object, so when the relation field is in the payload the adapter drops this field from `create` and `update`. A payload that carries only the scalar FK (and no relation object) is left as it is.

**Models with more than one FK.** Prisma also doesn't accept the object of a relation next to the scalar FK of **another** one. That is what happens when you load a product with its `category` and save it: it carries the `category` object and `supplierId`. Configure the `fkHere` of both relations, and the adapter sends the FK as a `connect` (or a `disconnect`, when it is `null`):

```typescript
// ProductRepository, with allowOmitPk: true (see the next section)
relations: {
    category: { mode: "mto", pk: "id", fkHere: "categoryId" },
    supplier: { mode: "mto", pk: "id", fkHere: "supplierId" },
}

const product = await productRepository.getOrThrow(1, { relations: { category: true } });

product.name = "New name";

await productRepository.save(product); // supplierId: 7 becomes supplier: { connect: { id: 7 } }
```

- If the relation of the other FK is **not** configured, Prisma rejects the write (`INVALID_DATA`), since the adapter can't know which relation the FK belongs to.
- The `pk` of the relation has to be the field that the FK references (the `references` of `@relation`), since `connect` looks the record up by it.
- With `connect`, an FK that points to a record that doesn't exist throws `NOT_FOUND`, not `FOREIGN_KEY_VIOLATION`.

`fkHere` has one more consequence, for the primary key — read the next section.

#### `allowOmitPk`

`allowOmitPk` is an adapter option (it can also be set in the [global config](#global-config)), but it only matters for relations configured with `fkHere`.

**The problem.** Take an `Address` loaded together with its `user` (`relations: { user: true }`) and sent back to `save`. The payload has the primary key (`id`) **and** a relation that holds its FK in the entity itself. Once the relation object is there, Prisma won't take the scalar FK nor an autoincrement primary key (`Unknown argument 'id'`), so the adapter can't send everything.

**Which primary keys are affected.** Only these two; one of any other type, such as `String` (with or without `uuid()`/`cuid()`), is always sent, and `allowOmitPk` changes nothing for it:

- **`Int` or `BigInt`**, even when your application assigns the ids: Prisma doesn't tell at runtime whether the field has `autoincrement()`, only its type.
- **A primary key that is also the FK of a relation** (its `fkHere`). Configure that relation: otherwise the adapter sends the primary key, and Prisma rejects it.

**What the adapter does with them:**

- **`allowOmitPk: false`** (default) — throws a `VSRepoAdapterError` (`INVALID_DATA`) **before** touching the database, explaining what to do. Payloads without a primary key (e.g. a plain `create`), or without the relation object, are not affected.
- **`allowOmitPk: true`** — drops the primary key from `create` and `update`. Records that already exist are still found through `where: { id }`, so **updates work normally**. The catch is the `create` branch of `save`: if the record doesn't exist yet, it is created with a **database-generated primary key, not the one you sent**.

**When to turn it on.** Only if you really need it, and only if it's not your application that manages the ids — i.e. the database generates them (`autoincrement`, sequences...). If your application assigns the ids, keep it **off**: a record that doesn't exist would be stored under a different id.

**Ways around it, without `allowOmitPk`:**

1. **Leave the relation out of `relations`** when you only want to keep the FK (see [Leaving a relation out of writes](#leaving-a-relation-out-of-writes)). The payload keeps `id` and `userId`, and the related entity is not written.
2. **Send the scalar FK instead of the relation object.** `address.save({ id, city, userId })` keeps both `id` and `userId`, since there's no relation object. Persist the related entity on its own (through its repository) when it also changed — ideally in one `transaction`.
3. **Send only what changed.** `address.update({ id }, { city })` carries neither the primary key nor the relation.
4. **Save from the other side.** `user.save({ ...user, address })` keeps the primary keys (configure `fkThere` there): the FK lives in `Address`, so `User` has no FK of its own to conflict with.
5. **Let the database generate the key for new records.** Don't send `id` when creating: `address.create({ city, user })`.

#### How each write method resolves relations

| Method                                                                      | Relations                                                                                                                                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `create`                                                                    | `create`/`connectOrCreate` only (no upsert — there's nothing to update yet)                                                                   |
| `update` / `upsert` (`update` half) / `save` (upsert branch)                | Full resolution: `create`/`connect`/`connectOrCreate`/`upsert`/`disconnect`/`delete`/`deleteMany`/`set`, per `mode`/`onUpdate`/`onDisconnect` |
| `createMany` / `createManyReturning` / `updateMany` / `updateManyReturning` | Not supported — throws a `VSRepoAdapterError` naming the offending field if the payload contains a configured relation                        |

### `relations` in method options (read)

This is the `relations` you pass in the `options` of a `VSRepository` method (`get`, `find`, `findOne`, etc.). The shape is much simpler: an object where each relation field accepts:

- `true` — load the relation as-is;
- or another `relations` object — for nested eager loading (relations of the relation).

```typescript
const user = await userRepository.get(
    "...", // primary key
    {
        relations: {
            posts: true, // fetch posts along
            author: { profile: true }, // and, inside author, its profile (nested eager loading)
        },
    },
);
```

This object is turned into a Prisma `include` by the adapter. It does **not** use the constructor's `relations` config: it's purely a read-side option and works even with no `relations` in the config.

The `select` and `relations` you pass in the options are turned into a Prisma `select` and a Prisma `include`, respectively. When `select` is provided, the `include` derived from `relations` is discarded (`undefined`), because Prisma doesn't allow combining `include` and `select` in a single query. In other words, if you're already using `select`, the `relations` object becomes redundant — so it's optional. Here's the resolved logic:

```ts
const prismaSelect = options.select && parsePrismaSelect(options.select, options.relationsOptions, provider);
const prismaInclude = prismaSelect
    ? undefined
    : options.relations && parsePrismaInclude(options.relations, options.relationsOptions, provider);
```

### `relationsOptions` in method options (read)

`relations` (or `select`) decides **which** relations are loaded; `relationsOptions` decides **which records** of them come back, filtered, ordered and paginated. Each key is a relation field and accepts `where`, `order` and `pagination` (the last two only on to-many relations), plus a nested `relationsOptions` for the relations of the relation:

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

The adapter puts each relation's options next to it inside the Prisma `include` (or inside the `select`, when it is provided):

| `relationsOptions`                       | Prisma                                                         |
| ---------------------------------------- | -------------------------------------------------------------- |
| `where`                                  | `where` (same operators as the top-level `where`)              |
| `order`                                  | `orderBy`                                                      |
| `pagination.offset` / `pagination.limit` | `skip` / `take`                                                |
| nested `relationsOptions`                | the args of the relations inside the nested `include`/`select` |

The example above is resolved to:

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

Things to know:

- `where` filters the **loaded** records, not the parent ones: every parent still comes back, with only the matching related records. To filter the parents by their relations, use `_some`/`_every`/`_none` in the top-level `where`.
- `pagination` applies **per parent record** (`take: 10` brings up to 10 posts for each user).
- The options of a relation that isn't being loaded are ignored: `relationsOptions` configures a relation, it doesn't load it.
- It works with `select` too (the args go next to the relation's `select`), and in every method that accepts `select`/`relations`. `createManyReturning`, `updateManyReturning`, `deleteManyReturning` and the atomic `*ManyReturning` methods apply it when they re-read the records.

### Soft delete in loaded relations

The `see` of `relationsConfig` and `relationsOptions` (see [Soft-delete in loaded relations](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.md#soft-delete-in-loaded-relations)) reaches the adapter as the `where` of the relation, so everything above applies to it. A soft-deleted to-one relation is loaded as `null`, and its parent is still returned.

**Be careful when saving a record loaded with hidden relations.** For the adapter, a hidden record looks the same as one that you removed from the payload. What happens to it depends on the constructor's [`relations`](#relations-in-the-constructor-write):

| Relation in the constructor          | Hidden record when the loaded record is saved              |
| ------------------------------------ | ---------------------------------------------------------- |
| not configured                       | kept                                                       |
| to-many, `onUpdate: "add"` (default) | kept                                                       |
| `otm`, `onUpdate: "set"`             | **permanently deleted**                                    |
| `mtm`, `onUpdate: "set"`             | unlinked                                                   |
| to-one, `"disconnect"` (default)     | unlinked, or the write is rejected when the FK is required |
| to-one, `onDisconnect: "delete"`     | **permanently deleted**                                    |

To avoid it, leave the relation out of the payload when it doesn't change. To change it, merge the changes with `merge()`/`combine()` and the `to-many` strategy, load it with `see: "all"` before editing, or write in the repository of the relation. See the examples in [Saving records with hidden relations](https://github.com/VSRepository/VSRepository/blob/main/docs/base-methods.md#saving-records-with-hidden-relations).

`see` needs Prisma Client's runtime data model to find the related model. If the client doesn't expose it (see [Validation of dynamic methods](#validation-of-dynamic-methods)), using a `see` other than `"all"` in a relation throws a `VSRepoError` of type `RELATIONS`.

## Atomic and aggregation methods

The adapter implements the 16 abstract methods `VSRepository`'s `increment`/`decrement`/`multiply`/`divide`, their `*Many` and `*ManyReturning` counterparts, and `sum`/`average`/`min`/`max` delegate to:

- `incrementOne`/`decrementOne`/`multiplyOne`/`divideOne` translate directly into Prisma's native single-field atomic write — `data: { [field]: { increment: value } }` (and `decrement`/`multiply`/`divide`) — so the operation is evaluated **server-side** against the row's _current_ value (`UPDATE ... SET field = field + value`), not as a fetch-then-save round trip on the client. Prisma's `update()` already returns the row reflecting the state _after_ the write, so the adapter never issues a follow-up read.
- `incrementMany`/`decrementMany`/`multiplyMany`/`divideMany` apply that same native write to **every** record matching `where`, through Prisma's `updateMany`, also evaluated server-side. They return the affected-row count (`number`) instead of the records.
- `incrementManyReturning`/`decrementManyReturning`/`multiplyManyReturning`/`divideManyReturning` are the same writes through Prisma's `updateManyAndReturn`, returning the updated records instead of the count — an empty array when nothing matches. They accept `select`/`relations`/`relationsOptions` like `updateManyReturning`: without them it's a single `updateManyAndReturn` call; with them, the records are re-read by primary key inside a transaction. Since `updateManyAndReturn` only exists on PostgreSQL, CockroachDB and SQLite, they reject with `NOT_SUPPORTED` on MySQL and SQL Server (see [Provider-specific limitations](#provider-specific-limitations)).
- `sum`/`average`/`min`/`max` translate into Prisma's `aggregate()` with `_sum`/`_avg`/`_min`/`_max: { [field]: true }`. The raw result (`number`, `bigint`, a `Decimal` instance, or `null`) is normalized to `number | null` — `null` is returned as-is (mirroring SQL's `SUM()`/`AVG()`/`MIN()`/`MAX()`, which return `NULL`, not `0`, over an empty set), and a `Decimal`/`DecimalLike` value is converted via its `.toNumber()`.

```typescript
// Atomic — evaluated server-side, no read-modify-write:
await productRepository.increment("stock", 10, { id: productId });
await accountRepository.decrement("balance", 50, { id: accountId });
await productRepository.multiply("price", 1.1, { id: productId }); // e.g. a 10% price bump
await productRepository.divide("price", 2, { id: productId });

// Same, for every record matching `where` — returns the affected-row count:
await productRepository.incrementMany("stock", 10, { category: "books" });

// Same, returning the updated records instead of the count:
const restocked = await productRepository.incrementManyReturning("stock", 10, { category: "books" });

// Aggregation — across every record matching an optional `where` (all if omitted):
const total = await productRepository.sum("price"); // number | null
const avgPrice = await productRepository.average("price", { active: true });
const cheapest = await productRepository.min("price");
const mostExpensive = await productRepository.max("price");
```

## `createMany`/`createManyReturning`/`updateMany`/`updateManyReturning` don't support nested writes

`createMany`, `createManyReturning`, `updateMany` and `updateManyReturning` only accept scalar fields in their `data`. If your payload includes a field configured in `relations` with any value other than `undefined`, the adapter throws a `VSRepoAdapterError` naming the offending field. A relation that isn't configured is left out, as in the other write methods.

> Note on return order: `createManyReturning` doesn't guarantee the returned records follow the order of the input payload (`objs`). Without `select`/`relations` it is a single `createManyAndReturn` call; with them, the result comes from a second `findMany` (re-querying the inserted rows by primary key, inside a transaction). Either way, don't rely on the order matching the input.

## Validation of dynamic methods

The adapter implements `getEntityFields()`, so `VSRepository` can check, when it resolves the dynamic methods, that the fields in their names exist (see `validateDynamicMethods` in `vsrepo`). The model is read from Prisma Client's runtime data model (`_runtimeDataModel`, an internal property of the client, which clients created with `$extends` inherit):

- `scalarFields`: scalars and enums (`Unsupported` columns are left out).
- `relations`: every relation, each with the scalar fields of the related model (`findByPostsSomeTitle`, `findByAddressWithCity`) and its cardinality. The cardinality comes from the `mode` of the relation in the constructor's [`relations`](#relations-in-the-constructor-write) (`oto`/`mto` are to-one, `otm`/`mtm` are to-many) and, for a relation that isn't configured there, from `isList` of the runtime data model. The `prisma-client` generator strips `isList` from it, so a relation that is in neither has no cardinality, and only the check that `Some`/`Every`/`None` need to-many and `With`/`Without` need to-one is skipped for it.
- If the client doesn't expose the runtime data model (it is an internal property, so a future Prisma version could change it), the adapter falls back to `delegate.fields` (public, scalars only) and leaves `relations` out: what depends on the relations isn't validated, instead of reporting problems that can't be proved.

## Provider-specific limitations

Some features this adapter relies on aren't available on every database provider. The adapter checks every feature below upfront and throws a `VSRepoAdapterError` (code `NOT_SUPPORTED`) before touching the database.

| Feature                                                                                                                                 | Supported providers                        | Not supported                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ignoreCase` (translated to Prisma's `mode: "insensitive"`; used by `findByXIgnoreCase` dynamic methods)                                | PostgreSQL, CockroachDB                    | MySQL, SQLite, SQL Server — MySQL and SQL Server are case-insensitive by default (depending on the collation), so no `mode` is needed there; SQLite is only case-insensitive for ASCII characters |
| `createManyReturning` / `updateManyReturning` / atomic `*ManyReturning` (built on Prisma's `createManyAndReturn`/`updateManyAndReturn`) | PostgreSQL, CockroachDB, SQLite            | MySQL, SQL Server                                                                                                                                                                                 |
| `ignoreConflicts: true` on `createMany` / `createManyReturning` (Prisma's `skipDuplicates`)                                             | PostgreSQL, MySQL, CockroachDB             | SQL Server, SQLite                                                                                                                                                                                |
| `escapeLikeWildcards: true` in the config                                                                                               | PostgreSQL, MySQL, CockroachDB, SQL Server | SQLite — it needs an `ESCAPE` clause, which Prisma doesn't send                                                                                                                                   |

The `like` operator isn't supported on any provider — Prisma has no equivalent, so the adapter throws `NOT_SUPPORTED`. Use `contains`, `startsWith` or `endsWith` instead.

The `where` of a relation (`relationsOptions`) is checked the same way as the top-level `where`, so `ignoreCase` inside it follows the first row of the table.

> These limitations come from Prisma itself, not from this adapter — see [Prisma's case sensitivity docs](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference#mode) and [CRUD reference](https://www.prisma.io/docs/orm/v7/prisma-client/queries/crud) for details. The adapter is covered by integration tests on PostgreSQL, MySQL, SQLite, SQL Server and CockroachDB.

## Transactions

**Every** method accepts `options.db` and runs its operation on the client/transaction you pass — the difference is in **how** each one treats it (to open a transaction with no adapter/repository instance at hand, use the static [`execInTransaction`](#starting-a-transaction-without-an-adapter-instance-execintransaction)):

- Most methods (single, one-call Prisma operations) simply run directly on `options?.db`: hand them a transaction client and the call participates in that transaction, starting nothing new.
- `saveMany` and `deleteManyReturning` — and `updateManyReturning`/`createManyReturning`/the atomic `*ManyReturning` methods when you pass `select` or `relations` — need to run **more than one** Prisma operation atomically (`saveMany` saves each record individually; `updateManyReturning`/`createManyReturning`/the atomic `*ManyReturning` methods do an `updateManyAndReturn`/`createManyAndReturn` + `findMany`; `deleteManyReturning` does a `findMany` + `deleteMany`), so they go through `runTransactional`. Without `select`/`relations`, `updateManyReturning`/`createManyReturning`/the atomic `*ManyReturning` methods are a single Prisma call. If `options.db` is already an active transaction client, it's reused — no save point is started (see [Nested transactions](#nested-transactions) if you need one); otherwise, a new transaction is created (on `options.db` if provided, or on the root client otherwise).

A transaction client is told apart from the root `PrismaClient` by the `$connect` method: Prisma's root client exposes it, also when it was created with `$extends`, and the interactive transaction client doesn't. This is what `Prisma7ClientLike`/`Prisma7OrmTypes` encode in their types.

```typescript
await userRepository.transaction(async tx => {
    // Every repository call made with `{ db: tx }` inside this callback
    // shares the same transaction — including calls to `saveMany`/
    // `updateManyReturning`/`createManyReturning`/`deleteManyReturning` and the
    // atomic `*ManyReturning` methods, which
    // will detect `tx` is already a transaction and run directly on it instead
    // of nesting a new one.
    await userRepository.save(user, { db: tx });
    await userRepository.save(otherUsers, { db: tx }); // an array saves several records
});
```

### Nested transactions

`runInTransaction` (and `repository.transaction`) accepts `db`: the client the transaction is opened on (the adapter's one by default). When `db` is **already a transaction client** — the `tx` of an outer callback — Prisma opens a **nested transaction** inside it, as a save point:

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
        // Only the nested transaction was rolled back (to its save point): `user` is still part of `tx`.
    }
});
```

- If the nested callback throws, only its writes are rolled back. The outer transaction stays open and usable; if you let the error go up, the outer one rolls back too.
- If the nested callback ends, its save point is released, but nothing is persisted until the outer transaction commits: if the outer one fails afterwards, the nested writes are rolled back with it.
- The nested transaction ignores its own `isolationLevel`, `timeoutMs` and `maxWait`: it is part of the outer one, so it runs at the isolation level of the outer transaction and within its time limit. Set these [options](#transaction-options-and-maxwait) on the outermost transaction.
- Nesting can go as deep as you need, and a `db` that is a root client simply opens a regular transaction.
- The same applies to the static [`execInTransaction`](#starting-a-transaction-without-an-adapter-instance-execintransaction) when it receives a transaction client.
- `saveMany`, `deleteManyReturning` and the other methods that [go through `runTransactional`](#transactions) reuse the transaction client they receive and don't open a save point of their own.

### Transaction options and `maxWait`

`runInTransaction`, `repository.transaction` and `execInTransaction` take these options when they open a transaction:

| Option                   | Prisma option    | What it does                                                                                                                                                                       |
| ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isolationLevel`         | `isolationLevel` | Isolation level of the transaction (the database default when omitted).                                                                                                            |
| `timeoutMs`              | `timeout`        | Maximum time the transaction can run. When it's exceeded, Prisma closes the transaction and the call fails. Prisma's default is 5000 ms.                                           |
| `adapterOptions.maxWait` | `maxWait`        | Maximum time (in ms) Prisma waits to get a connection and **start** the transaction. When it's exceeded, the call fails before running your callback. Prisma's default is 2000 ms. |

`maxWait` is the one to raise when the connection pool is busy (many concurrent transactions) and you see transactions failing to start, while `timeoutMs` is the one to raise when the work **inside** the callback takes longer than 5 seconds. Both failures are Prisma's `P2028`, which the adapter maps to `TRANSACTION_CLOSED`. Without them, the `transactionOptions` of your `PrismaClient` (or Prisma's defaults) apply.

```typescript
await userRepository.transaction(
    async tx => {
        await userRepository.save(user, { db: tx });
    },
    {
        isolationLevel: VSRepoIsolationLevel.SERIALIZABLE,
        timeoutMs: 10_000, // up to 10 s running
        adapterOptions: { maxWait: 15_000 }, // up to 15 s waiting for a connection to start
    },
);
```

`adapterOptions.maxWait` is typed by [`Prisma7AdapterOptions`](#transaction-options-and-maxwait), which `Prisma7OrmTypes` already includes. Only the methods that open a transaction (`runInTransaction`, `transaction` and `execInTransaction`) honor it.

### Starting a transaction without an adapter instance (`execInTransaction`)

`runInTransaction` is an instance method — it opens the transaction on the client the adapter was built with, unless you pass another one in `db`. When you don't have an adapter/repository instance at hand, use the **static** `execInTransaction` instead: it takes the database client explicitly, so you can open a single transaction at bootstrap, inside a service that only receives the `PrismaClient`, or to group writes from several repositories that haven't been instantiated yet.

### Concurrency in `deleteManyReturning`

`deleteManyReturning` runs a `findMany` on the given `where` (to capture the records it will return) and then deletes **those same records by primary key** with a `deleteMany`, all inside one transaction. Prisma has no native `deleteManyAndReturn`, which is why it takes these two steps. If your `select` leaves the primary key out, the adapter adds it to the query internally and strips it from the returned records.

Since the delete is driven by the primary keys that were actually fetched, a row **inserted after** the `findMany` is never deleted by mistake. A concurrent change between the two steps can still make them diverge, though:

- a returned row that was **deleted by someone else** in the meantime is still returned, even though this call didn't delete it;
- a returned row that **stops matching** the `where` before the `deleteMany` runs is still deleted, since the `where` isn't re-applied.

If you need to guarantee there are no concurrency issues, run this method inside a `repository.transaction()` at a higher isolation level — e.g. `SERIALIZABLE`:

```typescript
import { VSRepoIsolationLevel } from "vsrepo";

await userRepository.transaction(async tx => {
    // Atomic: no concurrent insert/update can slip between the findMany
    // and the deleteMany, since SERIALIZABLE isolates this transaction.
    // Always pass `{ db: tx }` so the call runs inside this transaction.
    const deleted = await userRepository.deleteManyReturning({ id: { in: [...] } }, { db: tx });
}, {
    isolationLevel: VSRepoIsolationLevel.SERIALIZABLE,
});
```

> The isolation level applies only when the repository call actually runs **inside** that transaction (i.e. with `{ db: tx }`). When `deleteManyReturning` starts its own internal transaction (no `options.db` passed), it falls back to the default isolation level.

## Logging

The adapter uses `VSLogger` (from `vsrepo`) internally: each operation logs a `DEBUG` line with the resolved Prisma arg, and construction logs an `INFO` line with the resolved config. Set `logLevel` in the constructor config to control verbosity; it defaults to `VSLogLevel.WARN`.

## Requirements

- `vsrepo` ^3.0.0-dev.16
- `@prisma/client` ^7.10.1
- Node.js `>=22.12`
- A PostgreSQL, CockroachDB, MySQL, SQLite or SQL Server database (all covered by the integration tests)

## Contributing

Contributions are welcome — bug reports, features and documentation alike. See [CONTRIBUTING.md](./CONTRIBUTING.md) for the scope rules (this repository vs. the [VSRepository core](https://github.com/VSRepository/VSRepository)), how to set up the project and how to open a pull request.

## Security

Please don't open a public issue for a vulnerability. See [SECURITY.md](./SECURITY.md) for how to report it privately.
