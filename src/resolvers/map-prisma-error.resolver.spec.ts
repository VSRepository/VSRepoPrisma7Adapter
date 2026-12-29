import { AdapterErrorCode, VSRepoAdapterError } from "vsrepo";
import { mapPrismaError } from "./map-prisma-error.resolver.js";

/** `cause` is what the driver adapter reports, which Prisma puts in the `meta` of the errors it translates. */
function knownError(code: string, cause?: object): Error {
    const error = new Error("message");
    error.name = "PrismaClientKnownRequestError";
    return Object.assign(error, { code, meta: cause && { driverAdapterError: { cause } } });
}

function driverError(cause?: object): Error {
    const error = new Error("message", { cause });
    error.name = "DriverAdapterError";
    return error;
}

const codeOf = (error: Error) => {
    const mapped = mapPrismaError(error, "save");

    expect(mapped).toBeInstanceOf(VSRepoAdapterError);

    return (mapped as VSRepoAdapterError).code;
};

const sqlServerConflict = (constraint: string) => ({
    kind: "ForeignKeyConstraintViolation",
    originalCode: "EREQUEST",
    originalMessage: `The INSERT statement conflicted with the ${constraint} constraint "name". The conflict occurred in...`,
});

const poolTimeout = (cause?: string) => ({ kind: "mysql", code: 45028, originalCode: "45028", cause });

describe("mapPrismaError", () => {
    it("should keep an error of the application untouched", () => {
        const error = Object.assign(new Error("message"), { code: "P2002" });

        expect(mapPrismaError(error, "save")).toBe(error);
    });

    it.each([
        ["P1003", AdapterErrorCode.CONNECTION_FAILED],
        ["P1018", AdapterErrorCode.TRANSACTION_CLOSED],
        ["P2003", AdapterErrorCode.FOREIGN_KEY_VIOLATION],
        ["P2004", AdapterErrorCode.CHECK_VIOLATION],
        ["P2010", AdapterErrorCode.INVALID_QUERY],
        ["P2029", AdapterErrorCode.INVALID_QUERY],
        ["P2039", AdapterErrorCode.UNKNOWN],
        ["ECONNCLOSED", AdapterErrorCode.CONNECTION_CLOSED],
        ["ELOGIN", AdapterErrorCode.INVALID_CREDENTIALS],
        ["ESOCKET", AdapterErrorCode.CONNECTION_FAILED],
        ["ETIMEOUT", AdapterErrorCode.TIMEOUT],
        ["P9999", AdapterErrorCode.UNKNOWN],
    ])("should map %s without the error of the driver to %s", (code, expected) => {
        expect(codeOf(knownError(code))).toBe(expected);
    });

    describe("raw queries (P2010)", () => {
        it.each([
            ["UniqueConstraintViolation", AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION],
            ["ForeignKeyConstraintViolation", AdapterErrorCode.FOREIGN_KEY_VIOLATION],
            ["CheckConstraintViolation", AdapterErrorCode.CHECK_VIOLATION],
            ["NullConstraintViolation", AdapterErrorCode.NOT_NULL_VIOLATION],
            ["TableDoesNotExist", AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND],
            ["TransactionWriteConflict", AdapterErrorCode.TRANSACTION_CONFLICT],
            ["DatabaseNotReachable", AdapterErrorCode.CONNECTION_FAILED],
        ])("should map %s to %s", (kind, expected) => {
            expect(codeOf(knownError("P2010", { kind }))).toBe(expected);
        });

        it("should stay INVALID_QUERY when the driver has no specific code, as in a syntax error", () => {
            expect(codeOf(knownError("P2010", { kind: "postgres", code: "42601" }))).toBe(
                AdapterErrorCode.INVALID_QUERY,
            );
        });
    });

    describe("errors that Prisma doesn't recognize (P2039)", () => {
        it.each([
            ["a CHECK on PostgreSQL", { kind: "postgres", code: "23514" }, AdapterErrorCode.CHECK_VIOLATION],
            ["a CHECK on MySQL", { kind: "mysql", code: 3819 }, AdapterErrorCode.CHECK_VIOLATION],
            [
                "a CHECK on SQLite",
                { kind: "sqlite", extendedCode: 275, originalCode: "SQLITE_CONSTRAINT_CHECK" },
                AdapterErrorCode.CHECK_VIOLATION,
            ],
            ["a lock timeout on MySQL", { kind: "mysql", code: 1205 }, AdapterErrorCode.LOCK_TIMEOUT],
            ["a lock timeout on SQL Server", { kind: "mssql", code: 1222 }, AdapterErrorCode.LOCK_TIMEOUT],
            ["an exhausted pool on MySQL", poolTimeout(), AdapterErrorCode.CONNECTION_POOL_EXHAUSTED],
            [
                "an unreachable MySQL",
                poolTimeout("connect ECONNREFUSED 127.0.0.1:1"),
                AdapterErrorCode.CONNECTION_FAILED,
            ],
            [
                "a wrong password on MySQL",
                poolTimeout("(conn:14, no: 1045, SQLState: 28000) Access denied"),
                AdapterErrorCode.INVALID_CREDENTIALS,
            ],
            ["an unmapped code", { kind: "postgres", code: "XX000" }, AdapterErrorCode.UNKNOWN],
            ["a code of another database", { kind: "mysql", code: "23514" }, AdapterErrorCode.UNKNOWN],
        ])("should map %s", (_, cause, expected) => {
            expect(codeOf(knownError("P2039", cause))).toBe(expected);
        });
    });

    it("should tell a CHECK from a FOREIGN KEY on SQL Server", () => {
        expect(codeOf(knownError("P2003", sqlServerConflict("CHECK")))).toBe(AdapterErrorCode.CHECK_VIOLATION);
        expect(codeOf(knownError("P2010", sqlServerConflict("CHECK")))).toBe(AdapterErrorCode.CHECK_VIOLATION);
        expect(codeOf(knownError("P2003", sqlServerConflict("FOREIGN KEY")))).toBe(
            AdapterErrorCode.FOREIGN_KEY_VIOLATION,
        );
    });

    it("should tell a CHECK from a FOREIGN KEY on SQL Server in any language of the login", () => {
        const conflict = (constraint: string) => ({
            kind: "ForeignKeyConstraintViolation",
            originalMessage: `Conflito entre a instrução INSERT e a restrição ${constraint}. O conflito ocorreu na...`,
        });

        expect(codeOf(knownError("P2003", conflict('CHECK "name"')))).toBe(AdapterErrorCode.CHECK_VIOLATION);
        expect(codeOf(knownError("P2003", conflict('FOREIGN KEY "a CHECK name"')))).toBe(
            AdapterErrorCode.FOREIGN_KEY_VIOLATION,
        );
        expect(codeOf(knownError("P2003", conflict('REFERENCE "a CHECK name"')))).toBe(
            AdapterErrorCode.FOREIGN_KEY_VIOLATION,
        );
    });

    it("should map the errors that Prisma doesn't translate, keeping the original one", () => {
        const conflict = driverError({ kind: "TransactionWriteConflict" });

        expect(codeOf(conflict)).toBe(AdapterErrorCode.TRANSACTION_CONFLICT);
        expect(mapPrismaError(conflict, "save")).toMatchObject({ originalError: conflict });
        expect(codeOf(driverError({ kind: "postgres", code: "XX000" }))).toBe(AdapterErrorCode.UNKNOWN);
        expect(codeOf(driverError())).toBe(AdapterErrorCode.UNKNOWN);
    });
});
