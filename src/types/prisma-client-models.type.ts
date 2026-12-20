import { Prisma7ClientLike } from "./prisma7-client-like.type.js";

/**
 * Extracts the model/delegate names from a Prisma Client instance type,
 * excluding all built-in `$`-prefixed methods (`$connect`, `$transaction`, etc.).
 *
 * @example
 * ```ts
 * import { PrismaClient } from "../generated/prisma/client";
 *
 * // Resolves to: "user" | "post" | "comment" | ...
 * type Models = PrismaClientModels<PrismaClient>;
 * ```
 *
 * @publicApi
 */
export type PrismaClientModels<T extends Prisma7ClientLike> = Exclude<
    keyof T,
    | "$connect"
    | "$disconnect"
    | "$executeRaw"
    | "$executeRawUnsafe"
    | "$extends"
    | "$on"
    | "$queryRaw"
    | "$queryRawUnsafe"
    | "$transaction"
    | symbol
    | number
>;
