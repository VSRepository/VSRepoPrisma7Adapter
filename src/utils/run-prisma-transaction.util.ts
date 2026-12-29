import { AdapterErrorCode, VSRepoAdapterError, VSRepoTransactionOptions } from "vsrepo";
import { mapPrismaError } from "../resolvers/map-prisma-error.resolver.js";
import { Prisma7OrmTypes } from "../types/prisma7-orm-types.type.js";
import { Prisma7ClientLike } from "../types/prisma7-client-like.type.js";

/**
 * Tells apart a root Prisma Client from an active transaction client: only the root client exposes `$connect`,
 * Prisma's interactive transaction client doesn't (see `Prisma7ClientLike`). `$on` can't be used for this, since a
 * root client created with `$extends` doesn't have it.
 */
export function isPrismaRootClient(db: any): boolean {
    return typeof db?.$connect === "function";
}

/**
 * Opens a transaction on `db` and runs `fn` in it. It's what `runInTransaction` and `execInTransaction` share.
 *
 * - `db` is a root client: opens a regular transaction.
 * - `db` is already a transaction client (the `tx` of an outer callback): opens a **nested transaction**. Prisma
 *   runs it as a save point inside the outer transaction. If `fn` throws, only the save point is rolled back, and the
 *   outer transaction stays usable. If `fn` ends, nothing is persisted until the outer transaction commits.
 */
export async function runPrismaTransaction<R>(
    db: any,
    fn: (tx: any) => Promise<R>,
    options: Omit<VSRepoTransactionOptions<Prisma7OrmTypes<Prisma7ClientLike>>, "db"> | undefined,
    operation: string,
): Promise<R> {
    try {
        if (typeof db?.$transaction !== "function") {
            throw new VSRepoAdapterError(
                `'${operation}' needs a Prisma client with '$transaction'. A transaction client of a Prisma version without nested transactions can't open another one`,
                AdapterErrorCode.NOT_SUPPORTED,
                null,
            );
        }

        return await db.$transaction(fn, {
            isolationLevel: options?.isolationLevel,
            timeout: options?.timeoutMs,
            maxWait: options?.adapterOptions?.maxWait,
        });
    } catch (error) {
        throw mapPrismaError(error, operation);
    }
}
