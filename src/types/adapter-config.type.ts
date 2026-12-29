import type { KeysOfType, Primitive, VSLogLevel } from "vsrepo";
import { AdapterRelations } from "./adapter-relations.type.js";
import { Prisma7ClientLike } from "./prisma7-client-like.type.js";
import { PrismaClientModels } from "./prisma-client-models.type.js";
import { PrismaProvider } from "./prisma-provider.type.js";

/**
 * Configuration accepted by `VSRepoPrisma7Adapter`'s constructor, as the
 * second parameter.
 *
 * @publicApi
 */
export interface Prisma7AdapterConfig<T = any, K extends Prisma7ClientLike = Prisma7ClientLike> {
    /** Name of the Prisma Client model/delegate (e.g. `"user"`, as in `prisma.user`). */
    modelName: [PrismaClientModels<K>] extends [never] ? string : PrismaClientModels<K>;
    /**
     * Name of the entity's primary key field (e.g. `"id"`). It must be a scalar
     * field of the Prisma model that identifies a record by itself.
     *
     * Composite primary keys (`@@id([a, b])`) are not supported: don't pass one of
     * their fields here.
     */
    pkName: KeysOfType<T, Primitive> & string;
    /**
     * The entity's relation configuration, needed by the `create`/`update`
     * parsers to correctly resolve relation fields (see `Relation`/`AdapterRelations`).
     * Optional: without it, relation fields are left out of every write, since
     * the adapter only writes the scalar fields of the model and the relations
     * configured here.
     */
    relations?: AdapterRelations<T>;
    /**
     * The Prisma schema provider, used to resolve the raw-query placeholder
     * syntax (`getPlaceholder()`). When omitted, the adapter detects it from
     * the generated Prisma Client (`_engineConfig.activeProvider`, falling
     * back to the driver adapter's `provider`). Provide it manually to
     * override detection.
     */
    provider?: PrismaProvider;
    /** Minimum log level for the adapter's internal `VSLogger`. @default VSLogLevel.WARN */
    logLevel?: VSLogLevel;
    /**
     * Lets the adapter drop the primary key from a write payload when it can't
     * be sent. That happens when the payload has a relation that holds its
     * foreign key in this same entity (`fkHere`, e.g. `Address.user`): Prisma
     * doesn't accept an autoincrement primary key in that kind of nested write.
     * When `false`, such a payload throws `INVALID_DATA`.
     *
     * It only applies to an `Int` or `BigInt` primary key (the adapter can't
     * tell if it is an autoincrement one), or to one that is also the `fkHere`
     * of a relation. One of any other type, such as `String`, is always sent.
     *
     * **Careful:** with this on, `save` with a primary key that doesn't exist
     * yet creates the record with a database-generated key, not the one you
     * sent. Only enable it if you really need it and if the database (not your
     * application) generates the ids. Falls back to the global config
     * (`setGlobalConfig`) when omitted.
     *
     * @default false
     */
    allowOmitPk?: boolean;
    /**
     * Escapes the `LIKE` wildcards (`%`, `_`) and the escape character (`\`, or `[` on SQL Server) in the value of `contains`,
     * `startsWith` and `endsWith`, so they are compared literally (e.g. `contains: "100%"` only finds texts that
     * have the `%` character). Prisma doesn't escape them.
     *
     * Not supported on SQLite, where creating an adapter with it on throws `NOT_SUPPORTED`. Falls back to the global config (`setGlobalConfig`) when omitted.
     *
     * @default false
     */
    escapeLikeWildcards?: boolean;
    /**
     * Name of the context the adapter belongs to, for applications with more than one database. It selects the
     * global config (`setGlobalConfig(config, contextName)`) and is the default `contextName` of the repository.
     *
     * Models are identified by their name, so two databases that have a model with the same name need
     * different contexts.
     *
     * @default undefined (the default context)
     */
    contextName?: string;
}
