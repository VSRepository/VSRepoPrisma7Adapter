import { PrismaProvider } from "../types/prisma-provider.type.js";

/**
 * Providers where Prisma accepts the `mode: "insensitive"` filter, which is
 * what `ignoreCase` is translated to (see the README's provider support table).
 */
export const INSENSITIVE_MODE_PROVIDERS: ReadonlySet<PrismaProvider> = new Set<PrismaProvider>([
    "postgresql",
    "cockroachdb",
]);

/**
 * Providers that expose `createManyAndReturn` and `updateManyAndReturn`, which
 * `createManyReturning`, `updateManyReturning` and the atomic `*ManyReturning`
 * methods are built on.
 */
export const RETURNING_MANY_PROVIDERS: ReadonlySet<PrismaProvider> = new Set<PrismaProvider>([
    "postgresql",
    "cockroachdb",
    "sqlite",
]);

/**
 * Providers that support Prisma's `skipDuplicates` (`INSERT ... ON CONFLICT DO NOTHING`
 * or equivalent), which is what `ignoreConflicts` is translated to on `createMany` and
 * `createManyReturning`.
 */
export const SKIP_DUPLICATES_PROVIDERS: ReadonlySet<PrismaProvider> = new Set<PrismaProvider>([
    "postgresql",
    "mysql",
    "cockroachdb",
]);

/**
 * Providers where a `LIKE` wildcard can be escaped without an `ESCAPE` clause, which Prisma doesn't send: with `\`, or
 * with brackets on SQL Server. `escapeLikeWildcards` only works on them.
 */
export const LIKE_ESCAPE_PROVIDERS: ReadonlySet<PrismaProvider> = new Set<PrismaProvider>([
    "postgresql",
    "mysql",
    "cockroachdb",
    "sqlserver",
]);
