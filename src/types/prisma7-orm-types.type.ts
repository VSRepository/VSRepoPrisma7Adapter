import { Prisma7ClientLike } from "./prisma7-client-like.type.js";
import { TxParam } from "./tx-param.type.js";
/**
 * Prisma-specific options, forwarded by `VSRepository` in `adapterOptions`.
 *
 * @publicApi
 */
export type Prisma7AdapterOptions = {
    /**
     * Maximum time, in milliseconds, Prisma waits to get a connection and **start** a transaction. When it's
     * exceeded, the transaction fails (`P2028`, mapped to `TRANSACTION_CLOSED`) before running your callback.
     * Prisma's default is 2000 ms; without it, the `transactionOptions` of the `PrismaClient` apply.
     *
     * Honored by `runInTransaction`/`transaction()` and `execInTransaction`.
     */
    maxWait?: number;
};

/**
 * Helper used to type a `VSRepository`'s `OrmTypes` generic when using
 * `VSRepoPrisma7Adapter`, tying the repository's `getDbClient()`/`transaction()`
 * return types to the real Prisma Client and transaction client types.
 *
 * @example
 * ```typescript
 * type MyOrmTypes = Prisma7OrmTypes<PrismaClient>;
 *
 * class UserRepository extends VSRepository<User, string, MyOrmTypes> { ... }
 * ```
 *
 * @publicApi
 */
export type Prisma7OrmTypes<
    DB extends Prisma7ClientLike,
    TX extends Omit<Prisma7ClientLike, "$connect"> | undefined = undefined,
> = {
    dbClient: DB;
    dbTransaction: TX extends undefined ? TxParam<DB> : TX;
    adapterOptions?: Prisma7AdapterOptions;
};
