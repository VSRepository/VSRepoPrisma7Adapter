import { AdapterErrorCode, VSRepoAdapterError } from "vsrepo";
import { DriverErrorCause, resolveDriverErrorCode } from "./resolve-driver-error-code.resolver.js";

/**
 * Maps a Prisma `PrismaClientKnownRequestError.code` (e.g. `"P2002"`) to a
 * stable, adapter-agnostic `AdapterErrorCode`. Only codes an application is
 * realistically expected to react to are listed here — anything else falls
 * back to `AdapterErrorCode.UNKNOWN` in `mapPrismaError`.
 *
 * @see https://www.prisma.io/docs/orm/v7/reference/error-reference
 */
const KNOWN_REQUEST_ERROR_CODE_MAP: Record<string, AdapterErrorCode> = {
    // Connection / engine errors (P1xxx)
    P1000: AdapterErrorCode.INVALID_CREDENTIALS,
    P1001: AdapterErrorCode.CONNECTION_FAILED,
    P1002: AdapterErrorCode.TIMEOUT,
    P1003: AdapterErrorCode.CONNECTION_FAILED,
    P1008: AdapterErrorCode.TIMEOUT,
    P1010: AdapterErrorCode.ACCESS_DENIED,
    P1011: AdapterErrorCode.CONNECTION_FAILED,
    P1017: AdapterErrorCode.CONNECTION_CLOSED,
    P1018: AdapterErrorCode.TRANSACTION_CLOSED,

    // Query engine errors (P2xxx)
    P2000: AdapterErrorCode.VALUE_TOO_LONG,
    P2001: AdapterErrorCode.NOT_FOUND,
    P2002: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
    P2003: AdapterErrorCode.FOREIGN_KEY_VIOLATION,
    P2004: AdapterErrorCode.CONSTRAINT_VIOLATION,
    P2005: AdapterErrorCode.CONVERSION_ERROR,
    P2006: AdapterErrorCode.INVALID_DATA,
    P2007: AdapterErrorCode.INVALID_DATA,
    P2010: AdapterErrorCode.INVALID_QUERY,
    P2011: AdapterErrorCode.NOT_NULL_VIOLATION,
    P2012: AdapterErrorCode.INVALID_DATA,
    P2014: AdapterErrorCode.CONSTRAINT_VIOLATION,
    P2015: AdapterErrorCode.NOT_FOUND,
    P2016: AdapterErrorCode.INVALID_QUERY,
    P2017: AdapterErrorCode.NOT_FOUND,
    P2018: AdapterErrorCode.NOT_FOUND,
    P2019: AdapterErrorCode.INVALID_DATA,
    P2020: AdapterErrorCode.CONVERSION_ERROR,
    P2021: AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND,
    P2022: AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND,
    P2023: AdapterErrorCode.CONVERSION_ERROR,
    P2024: AdapterErrorCode.CONNECTION_POOL_EXHAUSTED,
    P2025: AdapterErrorCode.NOT_FOUND,
    P2026: AdapterErrorCode.NOT_SUPPORTED,
    P2028: AdapterErrorCode.TRANSACTION_CLOSED,
    P2030: AdapterErrorCode.NOT_SUPPORTED,
    P2031: AdapterErrorCode.NOT_SUPPORTED,
    P2033: AdapterErrorCode.CONVERSION_ERROR,
    P2029: AdapterErrorCode.INVALID_QUERY,
    P2034: AdapterErrorCode.TRANSACTION_CONFLICT,
    P2037: AdapterErrorCode.CONNECTION_POOL_EXHAUSTED,

    // SQL Server: Prisma passes on the codes of the `mssql` driver as they are
    ECONNCLOSED: AdapterErrorCode.CONNECTION_CLOSED,
    ELOGIN: AdapterErrorCode.INVALID_CREDENTIALS,
    ESOCKET: AdapterErrorCode.CONNECTION_FAILED,
    ETIMEOUT: AdapterErrorCode.TIMEOUT,
};

/**
 * Codes that don't tell what happened, so the error of the driver is looked at first: `P2010` is any failure of a raw
 * query, `P2039` is any error of the database that Prisma doesn't recognize, and `P2003` is also a `CHECK` on SQL Server.
 */
const AMBIGUOUS_CODES: ReadonlySet<string> = new Set(["P2003", "P2010", "P2039"]);

type PrismaLikeError = {
    name?: string;
    code?: string;
    message?: string;
    meta?: { driverAdapterError?: { cause?: DriverErrorCause } };
};

function prismaErrorName(error: unknown): string | undefined {
    if (!(error instanceof Error)) return undefined;
    return error.name || error.constructor?.name;
}

function resolveKnownRequestErrorCode({ code, meta }: PrismaLikeError): AdapterErrorCode {
    if (!code) return AdapterErrorCode.UNKNOWN;

    const driverCode = AMBIGUOUS_CODES.has(code) ? resolveDriverErrorCode(meta?.driverAdapterError?.cause) : undefined;

    return driverCode ?? KNOWN_REQUEST_ERROR_CODE_MAP[code] ?? AdapterErrorCode.UNKNOWN;
}

export function mapPrismaError(error: unknown, operation: string): unknown {
    if (error instanceof VSRepoAdapterError) return error;

    const name = prismaErrorName(error);
    const prismaError = error as PrismaLikeError;

    switch (name) {
        case "PrismaClientKnownRequestError":
            return new VSRepoAdapterError(
                `'${operation}' failed (Prisma code: ${prismaError.code ?? "unknown"})`,
                resolveKnownRequestErrorCode(prismaError),
                error,
            );

        // Prisma doesn't translate the errors raised by the `COMMIT`, such as a serialization conflict
        case "DriverAdapterError": {
            const cause = (error as { cause?: DriverErrorCause }).cause;

            return new VSRepoAdapterError(
                `'${operation}' failed (database driver error: ${cause?.kind ?? "unknown"})`,
                resolveDriverErrorCode(cause) ?? AdapterErrorCode.UNKNOWN,
                error,
            );
        }

        case "PrismaClientInitializationError":
            return new VSRepoAdapterError(
                `'${operation}' failed to initialize/connect to the database`,
                AdapterErrorCode.CONNECTION_FAILED,
                error,
            );

        case "PrismaClientRustPanicError":
            return new VSRepoAdapterError(
                `'${operation}' failed due to an internal Prisma engine panic`,
                AdapterErrorCode.INTERNAL,
                error,
            );

        case "PrismaClientValidationError":
            return new VSRepoAdapterError(
                `'${operation}' received invalid data/arguments`,
                AdapterErrorCode.INVALID_DATA,
                error,
            );

        case "PrismaClientUnknownRequestError":
            return new VSRepoAdapterError(
                `'${operation}' failed with an unrecognized Prisma error`,
                AdapterErrorCode.UNKNOWN,
                error,
            );

        default:
            return error;
    }
}
