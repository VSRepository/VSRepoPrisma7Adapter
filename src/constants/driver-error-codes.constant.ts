import { AdapterErrorCode } from "vsrepo";

/**
 * Maps the `kind` that Prisma's driver adapters give to the errors they recognize, on every database. The ones that also
 * have a Prisma code (e.g. `UniqueConstraintViolation` is `P2002`) get the same `AdapterErrorCode` as it.
 *
 * @see `MappedError` in `@prisma/driver-adapter-utils`
 */
export const DRIVER_ERROR_KIND_MAP: ReadonlyMap<string, AdapterErrorCode> = new Map([
    ["AuthenticationFailed", AdapterErrorCode.INVALID_CREDENTIALS],
    ["CheckConstraintViolation", AdapterErrorCode.CHECK_VIOLATION],
    ["ColumnNotFound", AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND],
    ["ConnectionClosed", AdapterErrorCode.CONNECTION_CLOSED],
    ["DatabaseAccessDenied", AdapterErrorCode.ACCESS_DENIED],
    ["DatabaseDoesNotExist", AdapterErrorCode.CONNECTION_FAILED],
    ["DatabaseNotReachable", AdapterErrorCode.CONNECTION_FAILED],
    ["ForeignKeyConstraintViolation", AdapterErrorCode.FOREIGN_KEY_VIOLATION],
    ["InconsistentColumnData", AdapterErrorCode.CONVERSION_ERROR],
    ["InvalidInputValue", AdapterErrorCode.INVALID_DATA],
    ["LengthMismatch", AdapterErrorCode.VALUE_TOO_LONG],
    ["NullConstraintViolation", AdapterErrorCode.NOT_NULL_VIOLATION],
    ["RestrictViolation", AdapterErrorCode.FOREIGN_KEY_VIOLATION],
    ["SocketTimeout", AdapterErrorCode.TIMEOUT],
    ["TableDoesNotExist", AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND],
    ["TlsConnectionError", AdapterErrorCode.CONNECTION_FAILED],
    ["TooManyConnections", AdapterErrorCode.CONNECTION_POOL_EXHAUSTED],
    ["TransactionAlreadyClosed", AdapterErrorCode.TRANSACTION_CLOSED],
    ["TransactionWriteConflict", AdapterErrorCode.TRANSACTION_CONFLICT],
    ["UniqueConstraintViolation", AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION],
    ["ValueOutOfRange", AdapterErrorCode.CONVERSION_ERROR],
]);

/**
 * Maps the codes of the database for the errors that the driver adapters don't recognize. Their `kind` is the name of
 * the database, which is the key here (CockroachDB uses the one of PostgreSQL).
 */
export const DATABASE_ERROR_CODE_MAP: Readonly<Record<string, ReadonlyMap<string, AdapterErrorCode>>> = {
    postgres: new Map([
        ["23514", AdapterErrorCode.CHECK_VIOLATION],
        ["42501", AdapterErrorCode.ACCESS_DENIED],
        ["55P03", AdapterErrorCode.LOCK_TIMEOUT],
        ["57014", AdapterErrorCode.TIMEOUT],
        ["57P01", AdapterErrorCode.CONNECTION_CLOSED],
    ]),
    mysql: new Map([
        ["1142", AdapterErrorCode.ACCESS_DENIED],
        ["1205", AdapterErrorCode.LOCK_TIMEOUT],
        ["3024", AdapterErrorCode.TIMEOUT],
        ["3819", AdapterErrorCode.CHECK_VIOLATION],
        // MariaDB
        ["1969", AdapterErrorCode.TIMEOUT],
        ["4025", AdapterErrorCode.CHECK_VIOLATION],
    ]),
    mssql: new Map([
        ["229", AdapterErrorCode.ACCESS_DENIED],
        ["1222", AdapterErrorCode.LOCK_TIMEOUT],
    ]),
    sqlite: new Map([["SQLITE_CONSTRAINT_CHECK", AdapterErrorCode.CHECK_VIOLATION]]),
};
