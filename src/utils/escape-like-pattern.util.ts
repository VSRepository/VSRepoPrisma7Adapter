import { PrismaProvider } from "../types/prisma-provider.type.js";

/**
 * Escapes the `LIKE` wildcards in `value`, so they are matched literally without an `ESCAPE` clause: with brackets on
 * SQL Server, where `[` is a wildcard too and `\` isn't special, and with `\` on the other `LIKE_ESCAPE_PROVIDERS`.
 */
export function escapeLikePattern(value: string, provider?: PrismaProvider): string {
    return provider === "sqlserver" ? value.replace(/[[%_]/g, "[$&]") : value.replace(/[\\%_]/g, "\\$&");
}
