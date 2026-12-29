import { VSLogLevel } from "vsrepo";
import { PrismaProvider } from "./prisma-provider.type.js";

/**
 * Defaults applied to adapter instances created after
 * `VSRepoPrisma7Adapter.setGlobalConfig` is called. A field set in an
 * adapter's own config wins over the global one.
 *
 * @publicApi
 */
export type Prisma7GlobalConfig = {
    /**
     * The default Prisma schema provider, used to resolve the raw-query
     * placeholder syntax (`getPlaceholder()`). When omitted, each adapter
     * detects it from the generated Prisma Client (`_engineConfig.activeProvider`,
     * falling back to the driver adapter's `provider`). An adapter-level
     * `provider` overrides this value.
     */
    provider?: PrismaProvider;
    /**
     * The default minimum log level for each adapter's internal `VSLogger`.
     * An adapter-level `logLevel` overrides this value.
     *
     * @default VSLogLevel.WARN
     */
    logLevel?: VSLogLevel;
    /**
     * Whether adapters may drop the primary key from a write payload when it
     * cannot be sent. This happens when the payload has a relation that holds
     * its foreign key in the same entity (`fkHere`, e.g. `Address.user`):
     * Prisma does not accept an autoincrement primary key in that kind of
     * nested write. When disabled, such a payload throws `INVALID_DATA`.
     *
     * It only applies to an `Int` or `BigInt` primary key (the adapter can't
     * tell if it is an autoincrement one), or to one that is also the `fkHere`
     * of a relation. One of any other type, such as `String`, is always sent.
     *
     * **Careful:** when enabled, `save` with a primary key that does not exist
     * yet creates the record with a database-generated key, not the one sent.
     * Only enable this when the database, rather than the application,
     * generates the ids. An adapter-level `allowOmitPk` overrides this value.
     *
     * @default false
     */
    allowOmitPk?: boolean;
    /**
     * Escapes the `LIKE` wildcards (`%`, `_`) and the escape character (`\`, or `[` on SQL Server) in the value of `contains`,
     * `startsWith` and `endsWith`, so they are compared literally (e.g. `contains: "100%"` only finds texts that
     * have the `%` character). Prisma doesn't escape them.
     *
     * Not supported on SQLite, where creating an adapter with it on throws `NOT_SUPPORTED`. An adapter-level `escapeLikeWildcards` overrides this value.
     *
     * @default false
     */
    escapeLikeWildcards?: boolean;
};
