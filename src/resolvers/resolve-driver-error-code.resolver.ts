import { AdapterErrorCode } from "vsrepo";
import { DATABASE_ERROR_CODE_MAP, DRIVER_ERROR_KIND_MAP } from "../constants/driver-error-codes.constant.js";

/** What the adapter reads of the `cause` of a `DriverAdapterError` (`MappedError`, in `@prisma/driver-adapter-utils`). */
export type DriverErrorCause = {
    kind: string;
    /** Code of the database. SQLite doesn't have it, only `originalCode`. */
    code?: string | number;
    originalCode?: string;
    originalMessage?: string;
    /** On MySQL, why the pool couldn't open a connection. */
    cause?: string;
};

/** MySQL: the pool gave up on getting a connection, for whatever reason. */
const MYSQL_POOL_TIMEOUT = "45028";

/**
 * SQL Server uses the same error (547) for `FOREIGN KEY` and `CHECK`, and only the message tells them apart. The message
 * is in the language of the login, but these keywords are never translated. When in doubt, it's a `FOREIGN KEY`, as
 * Prisma reports it.
 */
function isSqlServerCheckViolation({ kind, originalMessage = "" }: DriverErrorCause): boolean {
    return (
        kind === "ForeignKeyConstraintViolation" &&
        /\bCHECK\b/.test(originalMessage) &&
        !/\b(FOREIGN KEY|REFERENCE)\b/.test(originalMessage)
    );
}

function resolveMySqlPoolTimeout({ cause }: DriverErrorCause): AdapterErrorCode {
    if (!cause) return AdapterErrorCode.CONNECTION_POOL_EXHAUSTED;

    return /\bno: 1045\b/.test(cause) ? AdapterErrorCode.INVALID_CREDENTIALS : AdapterErrorCode.CONNECTION_FAILED;
}

/** Returns the code of an error raised by the database driver, or `undefined` when no specific code matches. */
export function resolveDriverErrorCode(cause: DriverErrorCause | undefined): AdapterErrorCode | undefined {
    if (!cause) return undefined;
    if (isSqlServerCheckViolation(cause)) return AdapterErrorCode.CHECK_VIOLATION;

    const databaseCode = String(cause.code ?? cause.originalCode);

    if (cause.kind === "mysql" && databaseCode === MYSQL_POOL_TIMEOUT) return resolveMySqlPoolTimeout(cause);

    return DRIVER_ERROR_KIND_MAP.get(cause.kind) ?? DATABASE_ERROR_CODE_MAP[cause.kind]?.get(databaseCode);
}
