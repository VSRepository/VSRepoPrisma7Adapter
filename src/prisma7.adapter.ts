import {
    AdapterErrorCode,
    AdapterMethodOptions,
    AdapterQueryOptions,
    DeepPartial,
    getPostgresPlaceholder,
    getSqlitePlaceholder,
    getSqlServerPlaceholder,
    NumericKeys,
    RestrictAdapterMethodOptions,
    SimpleAdapterMethodOptions,
    UnwrapReference,
    VSLogger,
    VSLogLevel,
    VSRepoAdapter,
    VSRepoAdapterError,
    VSRepoEntityFields,
    VSRepoTransactionOptions,
    VSRepoWhere,
    WithIgnoreConflicts,
} from "vsrepo";
import {
    LIKE_ESCAPE_PROVIDERS,
    RETURNING_MANY_PROVIDERS,
    SKIP_DUPLICATES_PROVIDERS,
} from "./constants/provider-capabilities.constant.js";
import { parsePrismaWhere } from "./parsers/where.parser.js";
import { parsePrismaInclude } from "./parsers/include.parser.js";
import { parsePrismaSelect } from "./parsers/select.parser.js";
import { parsePrismaOrderBy } from "./parsers/order-by.parser.js";
import { parsePrismaWriteData } from "./parsers/data.parser.js";
// import { mergeEntities } from "./resolvers/merge-entities.resolver.js";
import { mapPrismaError } from "./resolvers/map-prisma-error.resolver.js";
import { resolveProvider } from "./resolvers/resolve-provider.resolver.js";
import { validatePrismaClient } from "./validators/validate-prisma-client.validator.js";
import { canBeAutoincrement, describePrismaEntityFields, resolvePrismaModelName } from "./utils/entity-fields.util.js";
import { AdapterRelations } from "./types/adapter-relations.type.js";
import { Prisma7AdapterConfig } from "./types/adapter-config.type.js";
import { PrismaProvider } from "./types/prisma-provider.type.js";
import { PrismaArgLike } from "./types/prisma-arg-like.type.js";
import { PrismaRepositoryLike } from "./types/prisma-repository-like.type.js";
import { PlainObject } from "./types/plain-object.type.js";
import { Prisma7ClientLike } from "./types/prisma7-client-like.type.js";
import { isDecimal } from "./validators/is-decimal.validator.js";
import { Prisma7GlobalConfig } from "./types/prisma7-global-config.type.js";
import { TxParam } from "./types/tx-param.type.js";
import { isPrismaRootClient, runPrismaTransaction } from "./utils/run-prisma-transaction.util.js";
import { Prisma7OrmTypes } from "./types/prisma7-orm-types.type.js";

/**
 * `VSRepoAdapter` implementation for Prisma 7.
 *
 * @template T Entity type this adapter operates on.
 *
 * @publicApi
 */
export class VSRepoPrisma7Adapter<T, K extends Prisma7ClientLike = Prisma7ClientLike> extends VSRepoAdapter<T> {
    private readonly modelName: string;
    private readonly pkName: string;
    private readonly relations?: AdapterRelations<T>;
    private readonly logger: VSLogger;
    private readonly provider: PrismaProvider;
    /** Whether the primary key may be dropped from a write payload when Prisma can't take it. */
    private readonly allowOmitPk?: boolean;

    /** Whether Prisma may refuse the primary key next to an `fkHere` relation (see `canBeAutoincrement`). */
    private readonly pkCanBeAutoincrement: boolean;

    private readonly escapeLikeWildcards: boolean;

    private readonly knownKeys: ReadonlySet<string>;

    /** Scalar fields of the related model of each configured relation (see `describePrismaEntityFields`). */
    private readonly relationKeys: ReadonlyMap<string, ReadonlySet<string>>;

    /** What `getEntityFields()` returns, computed once. */
    private readonly entityFields: VSRepoEntityFields;

    private readonly contextName?: string;

    /** Global configs by context name. The default context has no name (`undefined`). */
    private static readonly globalConfigs = new Map<string | undefined, Prisma7GlobalConfig>();

    declare configType?: Prisma7AdapterConfig<T, K>;

    constructor(
        private readonly prisma: K,
        config: Prisma7AdapterConfig<T, K>,
    ) {
        super();

        validatePrismaClient(prisma, config.modelName, config.pkName);

        const globalConfig = VSRepoPrisma7Adapter.globalConfigs.get(config.contextName) ?? {};

        this.contextName = config.contextName;
        this.modelName = config.modelName;
        this.pkName = config.pkName;
        this.relations = config.relations;
        this.provider = resolveProvider(prisma, config.provider ?? globalConfig.provider);
        this.logger = new VSLogger(
            config.logLevel ?? globalConfig.logLevel ?? VSLogLevel.WARN,
            `<${(this.prisma as any)[this.modelName].$name}>` + this.constructor.name + "Logger",
        );
        this.allowOmitPk = config.allowOmitPk ?? globalConfig.allowOmitPk;
        this.pkCanBeAutoincrement = canBeAutoincrement(prisma, this.modelName, this.pkName);
        this.escapeLikeWildcards = config.escapeLikeWildcards ?? globalConfig.escapeLikeWildcards ?? false;
        this.assertLikeEscapeSupported();

        this.knownKeys = new Set([
            ...Object.keys((this.prisma as any)[this.modelName].fields),
            ...(this.relations ? Object.keys(this.relations) : []),
        ]);

        const { entityFields, relationKeys } = describePrismaEntityFields(this.prisma, this.modelName, this.relations);

        this.entityFields = entityFields;
        this.relationKeys = relationKeys;

        this.logger.logInfo(
            `${this.constructor.name} initialized (pkName: '${this.pkName}'${
                this.relations ? `, relations: [${Object.keys(this.relations).join(", ")}]` : ""
            }, provider: ${this.provider ? `'${this.provider}'` : "<not detected>"}${this.allowOmitPk ? ", allowOmitPk: true" : ""}${this.escapeLikeWildcards ? ", escapeLikeWildcards: true" : ""})`,
        );
    }

    /**
     * Sets defaults (`provider`, `logLevel`, `allowOmitPk`, `escapeLikeWildcards`) for every adapter
     * created **after** this call. It replaces the previous global config, and
     * the config passed to each adapter's constructor takes precedence.
     *
     * @param contextName Only applies to the adapters with the same `contextName`. Without it, applies to
     * the ones that don't have a `contextName`.
     */
    static override setGlobalConfig(globalConfig: Prisma7GlobalConfig, contextName?: string): void {
        this.globalConfigs.set(contextName, globalConfig);
    }

    /**
     * Opens a transaction straight from a client, with no adapter instance. When `db` is already a transaction
     * client, it opens a nested transaction (a save point) inside it instead.
     */
    static override async execInTransaction<R, P extends Prisma7ClientLike>(
        db: P,
        fn: (tx: TxParam<P>) => Promise<R>,
        options?: Omit<VSRepoTransactionOptions<Prisma7OrmTypes<Prisma7ClientLike>>, "db">,
    ): Promise<R> {
        return await runPrismaTransaction(db, fn, options, "execInTransaction");
    }

    private getPrismaRepository(db?: any): PrismaRepositoryLike {
        return db ? db[this.modelName] : (this.prisma as any)[this.modelName];
    }

    /**
     * Resolves the "read" part of a Prisma arg: select/include/orderBy/pagination. The
     * `relationsOptions` (where/order/pagination of the loaded relations) are applied inside
     * the `select` or `include`, whichever is used (`select` wins over `relations`).
     */
    private resolveReadArg(options: AdapterMethodOptions<T> | undefined): PrismaArgLike {
        if (!options) return {};

        const prismaSelect =
            options.select &&
            parsePrismaSelect(options.select, options.relationsOptions, this.provider, this.escapeLikeWildcards);
        const prismaInclude = prismaSelect
            ? undefined
            : options.relations &&
              parsePrismaInclude(options.relations, options.relationsOptions, this.provider, this.escapeLikeWildcards);

        return {
            select: prismaSelect,
            include: prismaInclude,
            orderBy: parsePrismaOrderBy<T>(options.order),
            skip: options.pagination?.offset,
            take: options.pagination?.limit,
        };
    }

    /**
     * `resolveReadArg` for the methods that take `SimpleAdapterMethodOptions`: only `select`, `relations`
     * and `relationsOptions` are read, never `order`/`pagination`.
     */
    private resolveSimpleReadArg(options: SimpleAdapterMethodOptions<T> | undefined): PrismaArgLike {
        return this.resolveReadArg({
            select: options?.select,
            relations: options?.relations,
            relationsOptions: options?.relationsOptions,
        });
    }

    /**
     * `resolveReadArg` for the methods that read a single record, without `take`: `pagination.limit` has no use
     * there, and Prisma's `findFirst` rejects most values of it.
     */
    private resolveReadOneArg(options: AdapterMethodOptions<T> | undefined): PrismaArgLike {
        const { take: _take, ...arg } = this.resolveReadArg(options);

        return arg;
    }

    /** Parses a `where` for this adapter's provider (rejecting what the provider cannot run). */
    private parseWhere(where: VSRepoWhere<T> | undefined): PlainObject | undefined {
        return parsePrismaWhere(where, this.provider, this.escapeLikeWildcards);
    }

    /** SQLite only escapes a `LIKE` wildcard with an `ESCAPE` clause, which Prisma doesn't send. */
    private assertLikeEscapeSupported(): void {
        if (!this.escapeLikeWildcards || LIKE_ESCAPE_PROVIDERS.has(this.provider)) return;

        throw new VSRepoAdapterError(
            `The 'escapeLikeWildcards' option is not supported by the '${this.provider}' provider, since it needs an ESCAPE ` +
                `clause there, which Prisma doesn't send. Remove it, or set it to false in the ` +
                `config of this adapter if it comes from 'setGlobalConfig'.`,
            AdapterErrorCode.NOT_SUPPORTED,
            null,
        );
    }

    /**
     * `createManyReturning`, `updateManyReturning` and the atomic `*ManyReturning` methods rely on
     * Prisma's `createManyAndReturn` / `updateManyAndReturn`, which only exist on PostgreSQL,
     * CockroachDB and SQLite.
     */
    private assertReturningManySupported(methodName: string): void {
        if (RETURNING_MANY_PROVIDERS.has(this.provider)) return;

        throw new VSRepoAdapterError(
            `'${methodName}' is not supported by the '${this.provider}' provider, since Prisma only provides ` +
                `createManyAndReturn/updateManyAndReturn on PostgreSQL, CockroachDB and SQLite.`,
            AdapterErrorCode.NOT_SUPPORTED,
            null,
        );
    }

    /**
     * `ignoreConflicts` is translated to Prisma's `skipDuplicates`, which isn't available on
     * SQL Server and SQLite. Rejects with `NOT_SUPPORTED` instead of leaving it to Prisma.
     */
    private assertIgnoreConflictsSupported(methodName: string, ignoreConflicts: boolean | undefined): void {
        if (!ignoreConflicts || SKIP_DUPLICATES_PROVIDERS.has(this.provider)) return;

        throw new VSRepoAdapterError(
            `The 'ignoreConflicts' option of '${methodName}' is not supported by the '${this.provider}' provider, since Prisma only ` +
                `supports skipDuplicates on PostgreSQL, MySQL and CockroachDB. Remove 'ignoreConflicts' to run it without skipping conflicts.`,
            AdapterErrorCode.NOT_SUPPORTED,
            null,
        );
    }

    /**
     * Strips relation fields from a payload — used by `createMany`/`updateMany`/
     * `updateManyReturning`, since those Prisma operations don't support nested
     * writes (scalar fields only). Throws a `VSRepoAdapterError` (code
     * `NOT_SUPPORTED`) instead of silently ignoring the field, when a configured
     * relation field is present in the payload. The other fields that aren't
     * scalars of the model are left out, as in the other write methods.
     */
    private stripRelationFields(obj: PlainObject): PlainObject {
        const data: PlainObject = {};

        for (const [key, value] of Object.entries(obj)) {
            if (value === undefined) continue;

            if (this.relations && Object.hasOwn(this.relations, key)) {
                throw new VSRepoAdapterError(
                    `Field '${key}' is a configured relation, but Prisma's *Many operations don't support nested relation writes.`,
                    AdapterErrorCode.NOT_SUPPORTED,
                    null,
                );
            }

            if (this.knownKeys.has(key)) data[key] = value;
        }

        return data;
    }

    /**
     * Tells apart a root Prisma Client from an active transaction client: only
     * the root client (also when created with `$extends`) exposes `$connect`,
     * Prisma's interactive transaction client doesn't (see `Prisma7ClientLike`).
     */
    private isRootClient(db: any): boolean {
        return isPrismaRootClient(db);
    }

    /**
     * Runs `fn` against a transaction, reusing `db` when it's already a
     * transaction client (see `isRootClient`) instead of nesting a new one —
     * this is what lets `saveMany`/`deleteManyReturning` participate in a
     * transaction already started via `VSRepository.transaction()`.
     * When `db` isn't provided, or is a root client, a new transaction is
     * started on it (or on `this.prisma` when `db` isn't provided at all).
     */
    private async runTransactional<R>(db: any, fn: (tx: any) => Promise<R>): Promise<R> {
        if (db && !this.isRootClient(db)) {
            this.logger.logDebug("Reusing an already-active transaction client");
            return fn(db);
        }

        return (db ?? this.prisma).$transaction(fn);
    }

    /**
     * Runs a single-field atomic update (`increment`/`decrement`/`multiply`/
     * `divide`) via Prisma's native `{ field: { <op>: value } }` write —
     * evaluated server-side against the row's current value, never as a
     * client-side read-modify-write. `value` is passed through as-is:
     * Prisma accepts a `number`, `bigint`, or any `Decimal`/`DecimalJsLike`
     * value (which covers a `DecimalLike` like `Prisma.Decimal`)
     * depending on the target column's type.
     *
     * Prisma's `update()` already returns the row reflecting the state
     * *after* the write, so no follow-up read is needed here.
     */
    private async atomicUpdate<K extends NumericKeys<T>>(
        operation: "increment" | "decrement" | "multiply" | "divide",
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        const methodName = `${operation}One`;

        try {
            const arg = {
                ...this.resolveSimpleReadArg(options),
                where: this.parseWhere(where),
                data: { [field]: { [operation]: value } },
            };
            this.logger.logDebug(`Resolved Prisma arg for ${methodName}:`, arg);

            const result = await this.getPrismaRepository(options?.db).update(arg);

            return result;
        } catch (error) {
            throw mapPrismaError(error, methodName);
        }
    }

    private async atomicUpdateMany<K extends NumericKeys<T>>(
        operation: "increment" | "decrement" | "multiply" | "divide",
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        const methodName = `${operation}Many`;

        try {
            const arg = {
                where: this.parseWhere(where),
                data: { [field]: { [operation]: value } },
            };
            this.logger.logDebug(`Resolved Prisma arg for ${methodName}:`, arg);

            const result = await this.getPrismaRepository(options?.db).updateMany(arg);

            return result.count;
        } catch (error) {
            throw mapPrismaError(error, methodName);
        }
    }

    /**
     * Same atomic write as `atomicUpdateMany`, returning the updated records
     * instead of the affected-row count — the `updateManyReturning` flow with
     * `{ field: { <op>: value } }` as the data: a single `updateManyAndReturn`
     * when no `select`/`relations` are asked for, otherwise the update runs
     * inside a transaction and the records are re-read by primary key with the
     * read options applied. Rejects with `NOT_SUPPORTED` on providers without
     * `updateManyAndReturn` (MySQL and SQL Server).
     */
    private async atomicUpdateManyReturning<K extends NumericKeys<T>>(
        operation: "increment" | "decrement" | "multiply" | "divide",
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        const methodName = `${operation}ManyReturning`;

        try {
            this.assertReturningManySupported(methodName);

            const readArg = this.resolveSimpleReadArg(options);
            const arg = {
                where: this.parseWhere(where),
                data: { [field]: { [operation]: value } },
            };

            this.logger.logDebug(`Resolved Prisma args for ${methodName}:`, { ...readArg, ...arg });

            let result: any;

            if (!readArg.select && !readArg.include) {
                result = await this.getPrismaRepository(options?.db).updateManyAndReturn(arg);
            } else {
                result = await this.runTransactional(options?.db, async tx => {
                    const repo = this.getPrismaRepository(tx);
                    const updated = await repo.updateManyAndReturn({ ...arg, select: { [this.pkName]: true } });

                    if (updated.length === 0) return [];

                    const idsUpdated = updated.map((_: any) => _[this.pkName]);

                    return await repo.findMany({
                        ...readArg,
                        where: { [this.pkName]: { in: idsUpdated } },
                    });
                });
            }

            return result;
        } catch (error) {
            throw mapPrismaError(error, methodName);
        }
    }

    /**
     * Converts a raw value returned by Prisma's `aggregate()` (`number`,
     * `bigint`, a `Decimal` instance, or `null` when no record matches)
     * into the `number | null` shape required by the `VSRepoAdapter`
     * aggregate contract.
     */
    private toNullableNumber(value: unknown): number | null {
        if (value === null || value === undefined) return null;
        if (typeof value === "bigint") return Number(value);
        if (isDecimal(value)) {
            return value.toNumber();
        }
        return Number(value);
    }

    /**
     * Runs a single-field aggregation (`sum`/`avg`/`min`/`max`) via Prisma's
     * `aggregate()`, across every record matching `where` (all records if
     * empty). Returns `null` when no record matches — mirroring SQL's
     * `SUM()`/`AVG()`/`MIN()`/`MAX()`, which return `NULL` (not `0`) over an
     * empty set — instead of Prisma's own `_sum`/`_avg`/`_min`/`_max: null`
     * shape.
     */
    private async aggregate(
        operation: "sum" | "avg" | "min" | "max",
        field: NumericKeys<T>,
        where?: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number | null> {
        const aggKey = `_${operation}`;

        try {
            const arg = {
                where: this.parseWhere(where) as any,
                [aggKey]: { [field]: true },
            };
            this.logger.logDebug(`Resolved Prisma arg for ${operation}:`, arg);

            const aggResult = await this.getPrismaRepository(options?.db).aggregate(arg);

            return this.toNullableNumber(aggResult?.[aggKey]?.[field as string]);
        } catch (error) {
            throw mapPrismaError(error, operation);
        }
    }

    /** Returns the underlying ORM client instance used outside of transactions. */
    getDbClient(): K {
        return this.prisma;
    }

    /**
     * Runs `fn` inside a native transaction of the underlying ORM/database. `options.db` chooses the client it's
     * opened on (the adapter's one by default): when it's already a transaction client, a nested transaction (a
     * save point) is opened inside it.
     */
    async runInTransaction<R>(
        fn: (tx: TxParam<K>) => Promise<R>,
        options?: VSRepoTransactionOptions<Prisma7OrmTypes<Prisma7ClientLike>>,
    ): Promise<R> {
        const { db, ...transactionOptions } = options ?? {};

        return await runPrismaTransaction(db ?? this.prisma, fn, transactionOptions, "runInTransaction");
    }

    private async execMethod<R>(fn: () => Promise<R>, methodName: string, arg: object): Promise<R> {
        try {
            this.logger.logDebug(`Resolved Prisma arg for ${methodName}:`, arg);

            const result = await fn();

            return result;
        } catch (error) {
            throw mapPrismaError(error, methodName);
        }
    }

    /** Runs `parsePrismaWriteData` with this adapter's `pkName`, `relations` and `allowOmitPk`. */
    private parseData(obj: any, omitPkInUpdate?: boolean) {
        return parsePrismaWriteData(
            obj,
            this.pkName,
            this.knownKeys,
            this.relations,
            omitPkInUpdate,
            this.allowOmitPk,
            this.relationKeys,
            (relationName, fields) =>
                this.logger.logDebug(`Fields left out of the nested write of '${relationName}':`, fields),
            this.pkCanBeAutoincrement,
        );
    }

    /** Fetches a single record matching `where`. */
    async findOne(where?: VSRepoWhere<T>, options?: AdapterMethodOptions<T>): Promise<T | null> {
        const arg = { ...this.resolveReadOneArg(options), where: this.parseWhere(where) };

        return this.execMethod(() => this.getPrismaRepository(options?.db).findFirst(arg), "findOne", arg);
    }

    /** Fetches a single record matching `where`, throwing if none is found. */
    async findOneOrThrow(where?: VSRepoWhere<T>, options?: AdapterMethodOptions<T>): Promise<T> {
        const arg = { ...this.resolveReadOneArg(options), where: this.parseWhere(where) };

        return this.execMethod(
            () => this.getPrismaRepository(options?.db).findFirstOrThrow(arg),
            "findOneOrThrow",
            arg,
        );
    }

    /** Fetches all records matching `where`. */
    async findMany(where?: VSRepoWhere<T>, options?: AdapterMethodOptions<T>): Promise<T[]> {
        const arg = { ...this.resolveReadArg(options), where: this.parseWhere(where) };

        return this.execMethod(() => this.getPrismaRepository(options?.db).findMany(arg), "findMany", arg);
    }

    /** Creates or updates (upsert) a single record. */
    async save(obj: DeepPartial<T>, options?: SimpleAdapterMethodOptions<T>): Promise<T> {
        const objAny = obj as PlainObject;
        const pkValue = objAny[this.pkName];
        const readArg = this.resolveSimpleReadArg(options);
        const repo = this.getPrismaRepository(options?.db);
        const { create, update } = this.parseData(objAny, true);

        if (pkValue === undefined) {
            const arg = { ...readArg, data: create };

            return this.execMethod(() => repo.create(arg), "save (create)", arg);
        }

        const arg = { ...readArg, where: { [this.pkName]: pkValue }, create, update };

        return this.execMethod(() => repo.upsert(arg), "save (upsert)", arg);
    }

    /**
     * Creates or updates (upsert) multiple records. Prisma has no native bulk
     * upsert, so each record is saved individually inside a transaction —
     * reusing `options.db` when it's already a transaction client.
     */
    async saveMany(objs: DeepPartial<T>[], options?: SimpleAdapterMethodOptions<T>): Promise<T[]> {
        try {
            this.logger.logDebug(`Saving ${objs.length} record(s) individually inside a transaction`);

            const result = await this.runTransactional(options?.db, async tx => {
                const optionsResolved = { ...options, db: tx };
                const saved: T[] = [];
                for (let i = 0; i < objs.length; i++) {
                    const obj = objs[i]!;
                    saved.push(await this.save(obj, optionsResolved));
                }
                return saved;
            });

            return result;
        } catch (error) {
            throw mapPrismaError(error, "saveMany");
        }
    }

    /** Deletes a single record matching `where`. */
    async delete(where: VSRepoWhere<T>, options?: SimpleAdapterMethodOptions<T>): Promise<T> {
        const arg = {
            ...this.resolveSimpleReadArg(options),
            where: this.parseWhere(where),
        };

        return this.execMethod(() => this.getPrismaRepository(options?.db).delete(arg), "delete", arg);
    }

    /** Deletes every record matching `where`, returning the count of affected rows. */
    async deleteMany(where: VSRepoWhere<T>, options?: RestrictAdapterMethodOptions<T>): Promise<number> {
        const arg = { where: this.parseWhere(where) };

        return this.execMethod(
            async () => {
                const result = await this.getPrismaRepository(options?.db).deleteMany(arg);
                return result.count;
            },
            "deleteMany",
            arg,
        );
    }

    /**
     * Deletes every record matching `where` and returns the deleted records.
     *
     * In the absence of a native `deleteManyAndReturn`, this fetches matching records
     * via `findMany` first, extracts their primary keys, and then deletes them by ID
     * using `{ [pkName]: { in: pks } }` inside a transaction.
     *
     * Key behaviors:
     * - **Primary Key Handling:** If `options.select` omits the primary key, it is
     *   temporarily added to the query so the subsequent batch delete can target
     *   those exact IDs, and stripped from the returned objects afterward.
     * - **Concurrency & Isolation:** Deleting strictly by the fetched IDs ensures only
     *   the exact returned rows are removed (avoiding deleting newly inserted rows that
     *   match `where`). However, if a row is modified or deleted concurrently between
     *   the read and the delete step, race conditions can still occur unless wrapped
     *   in a transaction with an appropriate isolation level (e.g., `SERIALIZABLE`).
     */
    async deleteManyReturning(where: VSRepoWhere<T>, options?: SimpleAdapterMethodOptions<T>): Promise<T[]> {
        try {
            const prismaWhere = this.parseWhere(where);
            const findArg = {
                ...this.resolveSimpleReadArg(options),
                where: prismaWhere,
            };

            const userRequestedPk = findArg.include || !findArg.select || !!(findArg.select as any)[this.pkName];

            if (!userRequestedPk) {
                (findArg.select as any)[this.pkName] = true;
            }

            this.logger.logDebug("Resolved Prisma args for deleteManyReturning:", findArg);

            const result = await this.runTransactional(options?.db, async tx => {
                const repo = this.getPrismaRepository(tx);
                const records = await repo.findMany(findArg);

                if (records.length === 0) return [];

                const pks = records.map((rec: any) => rec[this.pkName]);

                await repo.deleteMany({ where: { [this.pkName]: { in: pks } } });

                return records;
            });

            if (!userRequestedPk) {
                for (const obj of result) {
                    delete obj[this.pkName];
                }
            }

            return result;
        } catch (error) {
            throw mapPrismaError(error, "deleteManyReturning");
        }
    }

    /** Updates a single record matching `where`. */
    async update(where: VSRepoWhere<T>, obj: DeepPartial<T>, options?: SimpleAdapterMethodOptions<T>): Promise<T> {
        const { update } = this.parseData(obj);
        const arg = {
            ...this.resolveSimpleReadArg(options),
            where: this.parseWhere(where),
            data: update,
        };

        return this.execMethod(() => this.getPrismaRepository(options?.db).update(arg), "update", arg);
    }

    /** Updates every record matching `where`, returning the count of affected rows. */
    async updateMany(
        where: VSRepoWhere<T>,
        obj: DeepPartial<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        const data = this.stripRelationFields(obj as PlainObject);
        const arg = { where: this.parseWhere(where), data };

        return this.execMethod(
            async () => {
                const result = await this.getPrismaRepository(options?.db).updateMany(arg);
                return result.count;
            },
            "updateMany",
            arg,
        );
    }

    /**
     * Updates every record matching `where`, returning the updated records.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `updateManyAndReturn` (MySQL and SQL Server).
     */
    async updateManyReturning(
        where: VSRepoWhere<T>,
        obj: DeepPartial<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        try {
            this.assertReturningManySupported("updateManyReturning");

            const readArg = this.resolveSimpleReadArg(options);
            const arg = { where: this.parseWhere(where), data: this.stripRelationFields(obj as PlainObject) };

            this.logger.logDebug("Resolved Prisma args for updateManyReturning:", { ...readArg, ...arg });

            let result: any;

            if (!readArg.select && !readArg.include) {
                result = await this.getPrismaRepository(options?.db).updateManyAndReturn(arg);
            } else {
                result = await this.runTransactional(options?.db, async tx => {
                    const repo = this.getPrismaRepository(tx);
                    const updated = await repo.updateManyAndReturn({ ...arg, select: { [this.pkName]: true } });

                    if (updated.length === 0) return [];

                    const idsUpdated = updated.map((_: any) => _[this.pkName]);

                    return await repo.findMany({
                        ...readArg,
                        where: { [this.pkName]: { in: idsUpdated } },
                    });
                });
            }

            return result;
        } catch (error) {
            throw mapPrismaError(error, "updateManyReturning");
        }
    }

    /** Returns the number of records matching `where`. */
    async count(where?: VSRepoWhere<T>, options?: RestrictAdapterMethodOptions<T>): Promise<number> {
        const arg = { where: this.parseWhere(where) };

        return this.execMethod(() => this.getPrismaRepository(options?.db).count(arg), "count", arg);
    }

    /** Checks whether at least one record matching `where` exists. */
    async exists(where?: VSRepoWhere<T>, options?: RestrictAdapterMethodOptions<T>): Promise<boolean> {
        const arg = { where: this.parseWhere(where), select: { [this.pkName]: true } };

        return this.execMethod(
            async () => {
                const result = await this.getPrismaRepository(options?.db).findFirst(arg);
                return result !== null;
            },
            "exists",
            arg,
        );
    }

    /** Executes a raw query/statement against the underlying database. */
    async query<R = any>(query: string, options?: AdapterQueryOptions): Promise<R> {
        const modifying = options?.modifying ?? false;
        const db = options?.db ?? this.prisma;
        const args = options?.args ?? [];

        try {
            this.logger.logDebug("Running raw query:", { query, args, modifying });

            const result = modifying
                ? await db.$executeRawUnsafe(query, ...args)
                : await db.$queryRawUnsafe(query, ...args);

            return result;
        } catch (error) {
            throw mapPrismaError(error, "query");
        }
    }

    /** Creates a single record. */
    async create(obj: DeepPartial<T>, options?: SimpleAdapterMethodOptions<T>): Promise<T> {
        const { create } = this.parseData(obj);
        const arg = {
            ...this.resolveSimpleReadArg(options),
            data: create,
        };

        return this.execMethod(() => this.getPrismaRepository(options?.db).create(arg), "create", arg);
    }

    /**
     * Creates multiple records in a single operation.
     *
     * Rejects with `NOT_SUPPORTED` when `ignoreConflicts` is used on a provider without
     * `skipDuplicates` (SQL Server and SQLite).
     */
    async createMany(
        objs: DeepPartial<T>[],
        options?: WithIgnoreConflicts<RestrictAdapterMethodOptions<T>>,
    ): Promise<number> {
        this.assertIgnoreConflictsSupported("createMany", options?.ignoreConflicts);

        const data = objs.map(obj => this.stripRelationFields(obj as PlainObject));
        const arg = { data, skipDuplicates: options?.ignoreConflicts };

        return this.execMethod(
            async () => {
                const result = await this.getPrismaRepository(options?.db).createMany(arg);
                return result.count;
            },
            "createMany",
            arg,
        );
    }

    /**
     * Creates multiple records in a single operation, returning the created records.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `createManyAndReturn` (MySQL and SQL Server),
     * and when `ignoreConflicts` is used on a provider without `skipDuplicates` (SQL Server and SQLite).
     */
    async createManyReturning(
        objs: DeepPartial<T>[],
        options?: WithIgnoreConflicts<SimpleAdapterMethodOptions<T>>,
    ): Promise<T[]> {
        try {
            this.assertReturningManySupported("createManyReturning");
            this.assertIgnoreConflictsSupported("createManyReturning", options?.ignoreConflicts);

            const readArg = this.resolveSimpleReadArg(options);
            const arg = {
                data: objs.map(obj => this.stripRelationFields(obj as PlainObject)),
                skipDuplicates: options?.ignoreConflicts,
            };

            this.logger.logDebug("Resolved Prisma args for createManyReturning:", { ...readArg, ...arg });

            let result: any;

            if (!readArg.select && !readArg.include) {
                result = await this.getPrismaRepository(options?.db).createManyAndReturn(arg);
            } else {
                result = await this.runTransactional(options?.db, async tx => {
                    const repo = this.getPrismaRepository(tx);
                    const created = await repo.createManyAndReturn({ ...arg, select: { [this.pkName]: true } });

                    if (created.length === 0) return [];

                    const idsCreated = created.map((_: any) => _[this.pkName]);

                    return await repo.findMany({
                        ...readArg,
                        where: { [this.pkName]: { in: idsCreated } },
                    });
                });
            }

            return result;
        } catch (error) {
            throw mapPrismaError(error, "createManyReturning");
        }
    }

    // /**
    //  * Fetches the record matching `where` and returns it merged with `obj`,
    //  * WITHOUT persisting anything. Only the configured `relations` are merged;
    //  * every other value is replaced. It's on the caller to decide what to do
    //  * with the result (e.g. call `save` next).
    //  */
    // async merge<K extends DeepPartial<T>>(
    //     where: VSRepoWhere<T>,
    //     obj: K,
    //     options?: SimpleAdapterMethodOptions<T>,
    // ): Promise<(K & T) | null> {
    //     const arg = {
    //         ...this.resolveReadArg({ select: options?.select, relations: options?.relations }),
    //         where: this.parseWhere(where),
    //     };

    //     return this.execMethod(
    //         async () => {
    //             const result = await this.getPrismaRepository(options?.db).findFirst(arg);
    //             if (!result) return null;

    //             return mergeEntities(result, obj as PlainObject, this.relations) as K & T;
    //         },
    //         "merge",
    //         arg,
    //     );
    // }

    /** Creates a record if none matches `where`, otherwise updates it. */
    async upsert(
        where: VSRepoWhere<T>,
        create: DeepPartial<T>,
        update: DeepPartial<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        const parsedCreate = this.parseData(create).create;
        const parsedUpdate = this.parseData(update).update;

        const arg = {
            ...this.resolveSimpleReadArg(options),
            where: this.parseWhere(where),
            create: parsedCreate,
            update: parsedUpdate,
        };

        return this.execMethod(() => this.getPrismaRepository(options?.db).upsert(arg), "upsert", arg);
    }

    /**
     * Atomically adds `value` to `field` on the record matching `where`,
     * via Prisma's native `{ field: { increment: value } }` write.
     */
    async incrementOne<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        return this.atomicUpdate("increment", field, value, where, options);
    }

    /**
     * Atomically subtracts `value` to `field` on the record matching `where`,
     * via Prisma's native `{ field: { decrement: value } }` write.
     */
    async decrementOne<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        return this.atomicUpdate("decrement", field, value, where, options);
    }

    /**
     * Atomically multiplies `value` to `field` on the record matching `where`,
     * via Prisma's native `{ field: { multiply: value } }` write.
     */
    async multiplyOne<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        return this.atomicUpdate("multiply", field, value, where, options);
    }

    /**
     * Atomically divides `value` to `field` on the record matching `where`,
     * via Prisma's native `{ field: { divide: value } }` write.
     */
    async divideOne<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T> {
        return this.atomicUpdate("divide", field, value, where, options);
    }

    /**
     * Atomically adds `value` to `field` on every record matching `where`,
     * via Prisma's native `{ field: { increment: value } }` write.
     */
    async incrementMany<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        return this.atomicUpdateMany("increment", field, value, where, options);
    }

    /**
     * Same as {@link VSRepoPrisma7Adapter.incrementMany}, but returns the updated
     * records instead of the count of affected rows.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `updateManyAndReturn` (MySQL and SQL Server).
     */
    async incrementManyReturning<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        return this.atomicUpdateManyReturning("increment", field, value, where, options);
    }

    /**
     * Atomically subtracts `value` from `field` on every record matching `where`,
     * via Prisma's native `{ field: { decrement: value } }` write.
     */
    async decrementMany<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        return this.atomicUpdateMany("decrement", field, value, where, options);
    }

    /**
     * Same as {@link VSRepoPrisma7Adapter.decrementMany}, but returns the updated
     * records instead of the count of affected rows.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `updateManyAndReturn` (MySQL and SQL Server).
     */
    async decrementManyReturning<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        return this.atomicUpdateManyReturning("decrement", field, value, where, options);
    }

    /**
     * Atomically multiplies `field` by `value` on every record matching `where`,
     * via Prisma's native `{ field: { multiply: value } }` write.
     */
    async multiplyMany<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        return this.atomicUpdateMany("multiply", field, value, where, options);
    }

    /**
     * Same as {@link VSRepoPrisma7Adapter.multiplyMany}, but returns the updated
     * records instead of the count of affected rows.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `updateManyAndReturn` (MySQL and SQL Server).
     */
    async multiplyManyReturning<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        return this.atomicUpdateManyReturning("multiply", field, value, where, options);
    }

    /**
     * Atomically divides `field` by `value` on every record matching `where`,
     * via Prisma's native `{ field: { divide: value } }` write.
     */
    async divideMany<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number> {
        return this.atomicUpdateMany("divide", field, value, where, options);
    }

    /**
     * Same as {@link VSRepoPrisma7Adapter.divideMany}, but returns the updated
     * records instead of the count of affected rows.
     *
     * Rejects with `NOT_SUPPORTED` on providers without `updateManyAndReturn` (MySQL and SQL Server).
     */
    async divideManyReturning<K extends NumericKeys<T>>(
        field: K,
        value: NonNullable<UnwrapReference<T[K]>>,
        where: VSRepoWhere<T>,
        options?: SimpleAdapterMethodOptions<T>,
    ): Promise<T[]> {
        return this.atomicUpdateManyReturning("divide", field, value, where, options);
    }

    /**
     * Returns the sum of `field` across every record matching `where` (all
     * records if `where` is empty), or `null` if no record matches.
     */
    async sum(
        field: NumericKeys<T>,
        where?: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number | null> {
        return this.aggregate("sum", field, where, options);
    }

    /** Same as {@link VSRepoPrisma7Adapter.sum}, but the arithmetic mean instead of the total. */
    async average(
        field: NumericKeys<T>,
        where?: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number | null> {
        return this.aggregate("avg", field, where, options);
    }

    /** Same as {@link VSRepoPrisma7Adapter.sum}, but the minimum value instead of the total. */
    async min(
        field: NumericKeys<T>,
        where?: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number | null> {
        return this.aggregate("min", field, where, options);
    }

    /** Same as {@link VSRepoPrisma7Adapter.sum}, but the maximum value instead of the total. */
    async max(
        field: NumericKeys<T>,
        where?: VSRepoWhere<T>,
        options?: RestrictAdapterMethodOptions<T>,
    ): Promise<number | null> {
        return this.aggregate("max", field, where, options);
    }

    /**
     * Returns the model's primary key
     *
     * @publicApi
     */
    override getPkName(): string {
        return this.pkName;
    }

    /**
     * Returns the scalar fields and relations of the model, from Prisma Client's runtime data model, so `VSRepository`
     * can validate the field names of dynamic methods. The cardinality of a relation is the one of its `relations`
     * config, then `isList`; without either it is left out. If the client doesn't expose the runtime data model, only
     * the scalar fields are returned (from `delegate.fields`), and what depends on the relations isn't validated.
     */
    override getEntityFields(): VSRepoEntityFields {
        return this.entityFields;
    }

    /** Returns the name of the model in the Prisma schema (e.g. `"User"`, for the delegate `prisma.user`). */
    getEntityReference(): string {
        return resolvePrismaModelName(this.prisma, this.modelName);
    }

    /** Returns the `contextName` of the config, which the repository uses when it doesn't have one. */
    override getContextName(): string | undefined {
        return this.contextName;
    }

    /**
     * Returns the placeholder corresponding to the index, based on the database dialect.
     *
     * @publicApi
     */
    getPlaceholder(index: number): string {
        switch (this.provider) {
            case "postgresql":
            case "cockroachdb":
                return getPostgresPlaceholder(index);
            case "mysql":
            case "sqlite":
                return getSqlitePlaceholder(index);
            case "sqlserver":
                return getSqlServerPlaceholder(index);
        }
    }
}
