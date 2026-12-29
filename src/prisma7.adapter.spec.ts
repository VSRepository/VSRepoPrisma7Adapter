import { AdapterErrorCode, VSRepoAdapterError, VSLogLevel } from "vsrepo";
import { VSRepoPrisma7Adapter } from "./prisma7.adapter.js";

interface Address {
    id: string;
    street: string;
}

interface Post {
    id: string;
    title: string;
}

interface User {
    id: string;
    name: string;
    email: string;
    age: number;
    score: number;
    address: Address | null;
    posts: Post[];
}

const DELEGATE_METHODS = [
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "create",
    "createMany",
    "createManyAndReturn",
    "update",
    "updateMany",
    "updateManyAndReturn",
    "upsert",
    "delete",
    "deleteMany",
    "count",
    "aggregate",
] as const;

/** Scalar fields exposed by the fake delegate, like `prisma.user.fields` on a generated client. */
const USER_FIELDS = ["id", "name", "email", "age", "score", "addressId"] as const;

function createDelegate(): Record<(typeof DELEGATE_METHODS)[number], ReturnType<typeof vi.fn>> & {
    fields: Record<string, unknown>;
} {
    const delegate: any = { fields: Object.fromEntries(USER_FIELDS.map(name => [name, {}])) };
    for (const method of DELEGATE_METHODS) delegate[method] = vi.fn();
    return delegate;
}

class Decimal {
    constructor(public readonly value: number) {}
    toNumber() {
        return this.value;
    }
    toFixed(dp?: number) {
        return this.value.toFixed(dp);
    }
    toString() {
        return String(this.value);
    }
    decimalPlaces() {
        return 2;
    }
}

function prismaError(name: string, extra: Record<string, unknown> = {}): Error {
    const error = new Error(`${name} message`);
    error.name = name;
    return Object.assign(error, extra);
}

const relationsConfig = {
    address: { mode: "mto", pk: "id" },
    posts: { mode: "otm", onUpdate: "add", pk: "id" },
};

/** `address` holds its FK (`addressId`) in the entity itself. */
const ownerRelationsConfig = {
    address: { mode: "mto", pk: "id", fkHere: "addressId" },
};

/**
 * Builds the adapter on top of a fake Prisma Client: the root client exposes `$connect`
 * (like the real one) and a `$transaction` that hands `tx` (which does NOT expose
 * `$connect`, like Prisma's interactive transaction client) to the callback.
 */
function setup(config: Record<string, unknown> = {}, prismaOverrides: Record<string, unknown> = {}) {
    const user = createDelegate();
    const txUser = createDelegate();
    const tx: any = { user: txUser };

    const prisma: any = {
        user,
        $connect: vi.fn(),
        $executeRaw: vi.fn(),
        $executeRawUnsafe: vi.fn(),
        $queryRaw: vi.fn(),
        $queryRawUnsafe: vi.fn(),
        $transaction: vi.fn(async (fn: (tx: any) => Promise<unknown>) => fn(tx)),
        _engineConfig: { activeProvider: "postgresql" },
        ...prismaOverrides,
    };

    const adapter = new VSRepoPrisma7Adapter<User>(prisma, {
        modelName: "user",
        pkName: "id",
        logLevel: VSLogLevel.NONE,
        ...config,
    });

    return { adapter, prisma, user, tx, txUser };
}

const where = { name: { contains: "jo", ignoreCase: true } };

describe("VSRepoPrisma7Adapter", () => {
    describe("constructor", () => {
        it("should throw MISSING_DB_CLIENT when the prisma client is null", () => {
            const create = () => new VSRepoPrisma7Adapter<User>(null as any, { modelName: "user", pkName: "id" });

            expect(create).toThrow(VSRepoAdapterError);
            expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.MISSING_DB_CLIENT }));
        });

        it("should throw MODEL_NOT_FOUND when the model delegate does not exist", () => {
            const create = () => setup({ modelName: "unknown" });

            expect(create).toThrow(VSRepoAdapterError);
            expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.MODEL_NOT_FOUND }));
        });

        it("should throw FIELD_NOT_FOUND when pkName is not a field of the model", () => {
            const create = () => setup({ pkName: "uuid" });

            expect(create).toThrow(VSRepoAdapterError);
            expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.FIELD_NOT_FOUND }));
        });

        it("should throw MODEL_NOT_FOUND when the model delegate has no fields metadata", () => {
            const { user } = setup();
            delete (user as any).fields;

            const create = () =>
                new VSRepoPrisma7Adapter<User>({ user, _engineConfig: { activeProvider: "postgresql" } } as any, {
                    modelName: "user",
                    pkName: "id",
                });

            expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.MODEL_NOT_FOUND }));
        });

        it("should throw NOT_SUPPORTED when the provider cannot be detected nor was configured", () => {
            const create = () => setup({}, { _engineConfig: undefined });

            expect(create).toThrow(VSRepoAdapterError);
            expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.NOT_SUPPORTED }));
        });

        it("should accept an explicit provider when it cannot be detected", () => {
            const { adapter } = setup({ provider: "mysql" }, { _engineConfig: undefined });

            expect(adapter.getPlaceholder(0)).toBe("?");
        });
    });

    describe("escapeLikeWildcards", () => {
        const isOn = (config: Record<string, unknown> = {}): boolean =>
            (setup(config).adapter as any).escapeLikeWildcards;

        afterEach(() => VSRepoPrisma7Adapter.setGlobalConfig({}));

        it("should be off by default and use the global config, which the adapter can override", () => {
            expect(isOn()).toBe(false);
            expect(isOn({ escapeLikeWildcards: true })).toBe(true);

            VSRepoPrisma7Adapter.setGlobalConfig({ escapeLikeWildcards: true });

            expect(isOn()).toBe(true);
            expect(isOn({ escapeLikeWildcards: false })).toBe(false);
        });

        it("should throw NOT_SUPPORTED on SQLite, unless it is off", () => {
            const provider = "sqlite";
            VSRepoPrisma7Adapter.setGlobalConfig({ escapeLikeWildcards: true });

            expect(() => setup({ provider })).toThrow(
                expect.objectContaining({ code: AdapterErrorCode.NOT_SUPPORTED }),
            );
            expect(isOn({ provider, escapeLikeWildcards: false })).toBe(false);
        });
    });

    describe("contextName", () => {
        const levelOf = (config: Record<string, unknown> = {}): VSLogLevel =>
            (setup({ logLevel: undefined, ...config }).adapter as any).logger.getLogLevel();

        afterEach(() => {
            VSRepoPrisma7Adapter.setGlobalConfig({});
            VSRepoPrisma7Adapter.setGlobalConfig({}, "analytics");
        });

        it("should be returned by getContextName", () => {
            expect(setup().adapter.getContextName()).toBeUndefined();
            expect(setup({ contextName: "analytics" }).adapter.getContextName()).toBe("analytics");
        });

        it("should keep the global config of each context apart", () => {
            VSRepoPrisma7Adapter.setGlobalConfig({ logLevel: VSLogLevel.ERROR });
            VSRepoPrisma7Adapter.setGlobalConfig({ logLevel: VSLogLevel.NONE }, "analytics");

            expect(levelOf()).toBe(VSLogLevel.ERROR);
            expect(levelOf({ contextName: "analytics" })).toBe(VSLogLevel.NONE);
        });

        it("should not inherit from the default context", () => {
            VSRepoPrisma7Adapter.setGlobalConfig({ logLevel: VSLogLevel.ERROR });

            expect(levelOf({ contextName: "other" })).toBe(VSLogLevel.WARN);
        });
    });

    describe("simple accessors", () => {
        it("should return the configured pk name", () => {
            const { adapter } = setup({ pkName: "email" });

            expect(adapter.getPkName()).toBe("email");
        });

        it("should return the underlying prisma client", () => {
            const { adapter, prisma } = setup();

            expect(adapter.getDbClient()).toBe(prisma);
        });
    });

    describe("getPlaceholder", () => {
        it.each([
            ["postgresql", 0, "$1"],
            ["postgresql", 2, "$3"],
            ["cockroachdb", 1, "$2"],
            ["mysql", 0, "?"],
            ["mysql", 3, "?"],
            ["sqlite", 5, "?"],
            ["sqlserver", 0, "@P1"],
            ["sqlserver", 2, "@P3"],
        ] as const)("should resolve '%s' at index %i to '%s'", (provider, index, expected) => {
            const { adapter } = setup({ provider });

            expect(adapter.getPlaceholder(index)).toBe(expected);
        });

        it("should detect the provider from _engineConfig.activeProvider", () => {
            const { adapter } = setup({}, { _engineConfig: { activeProvider: "sqlserver" } });

            expect(adapter.getPlaceholder(0)).toBe("@P1");
        });

        it("should detect the provider from the driver adapter as a fallback", () => {
            const { adapter } = setup({}, { _engineConfig: { adapter: { provider: "sqlite" } } });

            expect(adapter.getPlaceholder(0)).toBe("?");
        });

        it("should prefer the configured provider over the detected one", () => {
            const { adapter } = setup({ provider: "sqlserver" });

            expect(adapter.getPlaceholder(0)).toBe("@P1");
        });
    });

    describe("fields that aren't written by the *Many methods", () => {
        it.each([
            ["with no relation configured", undefined],
            ["with another relation configured", { address: relationsConfig.address }],
        ])("should leave out an unconfigured relation and unknown fields, %s", async (_, relations) => {
            const { adapter, user } = setup({ relations });
            user.createMany!.mockResolvedValue({ count: 1 });
            user.updateMany!.mockResolvedValue({ count: 1 });
            const obj = { name: "Jane", posts: [{ title: "A" }], unknown: 1 };

            await adapter.createMany([obj]);
            await adapter.createManyReturning([obj]);
            await adapter.updateMany({ id: "1" }, obj);
            await adapter.updateManyReturning({ id: "1" }, obj);

            expect(user.createMany!.mock.calls[0]![0].data).toEqual([{ name: "Jane" }]);
            expect(user.createManyAndReturn!.mock.calls[0]![0].data).toEqual([{ name: "Jane" }]);
            expect(user.updateMany!.mock.calls[0]![0].data).toEqual({ name: "Jane" });
            expect(user.updateManyAndReturn!.mock.calls[0]![0].data).toEqual({ name: "Jane" });
        });
    });

    describe("findOne / findOneOrThrow / findMany", () => {
        it("should call findFirst with the parsed where and return the result", async () => {
            const { adapter, user } = setup();
            user.findFirst!.mockResolvedValue({ id: "1" });

            const result = await adapter.findOne({ name: { contains: "jo", ignoreCase: true } });

            expect(result).toEqual({ id: "1" });
            expect(user.findFirst).toHaveBeenCalledWith({
                where: { name: { contains: "jo", mode: "insensitive" } },
            });
        });

        it("should return null when findFirst finds nothing", async () => {
            const { adapter, user } = setup();
            user.findFirst!.mockResolvedValue(null);

            await expect(adapter.findOne({ id: "x" })).resolves.toBeNull();
        });

        it("should call findFirstOrThrow for findOneOrThrow", async () => {
            const { adapter, user } = setup();
            user.findFirstOrThrow!.mockResolvedValue({ id: "1" });

            const result = await adapter.findOneOrThrow({ id: "1" });

            expect(result).toEqual({ id: "1" });
            expect(user.findFirstOrThrow).toHaveBeenCalledWith({ where: { id: "1" } });
        });

        it.each([5, 1, 0, -1])("should never send take to findFirst, with pagination.limit %i", async limit => {
            const { adapter, user } = setup();
            const options = { order: { name: "asc" }, pagination: { limit, offset: 2 } } as const;

            await adapter.findOne({ age: 1 }, options);
            await adapter.findOneOrThrow({ age: 1 }, options);

            const arg = { where: { age: 1 }, orderBy: { name: "asc" }, skip: 2 };
            expect(user.findFirst!.mock.calls[0]![0]).toStrictEqual({ ...arg, select: undefined, include: undefined });
            expect(user.findFirstOrThrow!.mock.calls[0]![0]).toStrictEqual({
                ...arg,
                select: undefined,
                include: undefined,
            });
        });

        it("should map a P2025 error from findOneOrThrow to NOT_FOUND", async () => {
            const { adapter, user } = setup();
            user.findFirstOrThrow!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2025" }));

            await expect(adapter.findOneOrThrow({ id: "1" })).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_FOUND,
            });
        });

        it("should call findMany with the parsed where", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([{ id: "1" }, { id: "2" }]);

            const result = await adapter.findMany({ OR: [{ id: "1" }, { id: "2" }] });

            expect(result).toHaveLength(2);
            expect(user.findMany).toHaveBeenCalledWith({ where: { OR: [{ id: "1" }, { id: "2" }] } });
        });

        it("should accept an undefined where", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany();

            expect(user.findMany).toHaveBeenCalledWith({ where: undefined });
        });

        it("should translate select, order and pagination options", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany(
                { age: { gt: 18 } },
                {
                    select: { id: true, name: true },
                    order: { name: "ASC" },
                    pagination: { offset: 10, limit: 5 },
                },
            );

            expect(user.findMany).toHaveBeenCalledWith({
                where: { age: { gt: 18 } },
                select: { id: true, name: true },
                orderBy: { name: "asc" },
                skip: 10,
                take: 5,
            });
        });

        it("should translate relations into include", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { relations: { posts: true, address: true } });

            expect(user.findMany).toHaveBeenCalledWith({
                where: {},
                include: { posts: true, address: true },
            });
        });

        it("should ignore relations when select is provided", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { select: { id: true }, relations: { posts: true } });

            const arg = user.findMany!.mock.calls[0]![0];
            expect(arg.select).toEqual({ id: true });
            expect(arg.include).toBeUndefined();
        });

        it("should use options.db instead of the root client", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.findFirst!.mockResolvedValue({ id: "1" });

            const result = await adapter.findOne({ id: "1" }, { db: tx });

            expect(result).toEqual({ id: "1" });
            expect(txUser.findFirst).toHaveBeenCalledTimes(1);
            expect(user.findFirst).not.toHaveBeenCalled();
        });

        it("should reject with a VSRepoAdapterError when the where uses an unsupported operator", async () => {
            const { adapter, user } = setup();

            await expect(adapter.findMany({ name: { like: "jo%" } })).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_SUPPORTED,
            });
            expect(user.findMany).not.toHaveBeenCalled();
        });

        describe("ignoreCase", () => {
            it.each(["postgresql", "cockroachdb"] as const)("should translate ignoreCase on %s", async provider => {
                const { adapter, user } = setup({ provider });
                user.findMany!.mockResolvedValue([]);

                await adapter.findMany({ name: { contains: "jo", ignoreCase: true } });

                expect(user.findMany).toHaveBeenCalledWith({
                    where: { name: { contains: "jo", mode: "insensitive" } },
                });
            });

            it.each(["mysql", "sqlite", "sqlserver"] as const)(
                "should reject ignoreCase on %s with NOT_SUPPORTED before touching the database",
                async provider => {
                    const { adapter, user } = setup({ provider });

                    await expect(
                        adapter.findMany({ name: { contains: "jo", ignoreCase: true } }),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.NOT_SUPPORTED });
                    expect(user.findMany).not.toHaveBeenCalled();
                },
            );

            it("should keep working on providers without insensitive mode when ignoreCase is not used", async () => {
                const { adapter, user } = setup({ provider: "mysql" });
                user.findMany!.mockResolvedValue([]);

                await adapter.findMany({ name: { contains: "jo", ignoreCase: false } });

                expect(user.findMany).toHaveBeenCalledWith({ where: { name: { contains: "jo" } } });
            });

            it.each([
                ["findOne", (a: any) => a.findOne(where)],
                ["findOneOrThrow", (a: any) => a.findOneOrThrow(where)],
                ["count", (a: any) => a.count(where)],
                ["exists", (a: any) => a.exists(where)],
                // ["merge", (a: any) => a.merge(where, { name: "x" })],
                ["update", (a: any) => a.update(where, { name: "x" })],
                ["updateMany", (a: any) => a.updateMany(where, { name: "x" })],
                ["updateManyReturning", (a: any) => a.updateManyReturning(where, { name: "x" })],
                ["delete", (a: any) => a.delete(where)],
                ["deleteMany", (a: any) => a.deleteMany(where)],
                ["deleteManyReturning", (a: any) => a.deleteManyReturning(where)],
                ["incrementOne", (a: any) => a.incrementOne("age", 1, where)],
                ["incrementMany", (a: any) => a.incrementMany("age", 1, where)],
                ["incrementManyReturning", (a: any) => a.incrementManyReturning("age", 1, where)],
                ["sum", (a: any) => a.sum("age", where)],
            ])("should be enforced by %s", async (_method, run) => {
                const { adapter, user, txUser } = setup({ provider: "sqlite" });

                await expect(run(adapter)).rejects.toMatchObject({ code: AdapterErrorCode.NOT_SUPPORTED });

                for (const delegate of [user, txUser]) {
                    for (const [name, fn] of Object.entries(delegate))
                        if (name !== "fields") expect(fn).not.toHaveBeenCalled();
                }
            });
        });

        it("should let application errors pass through unchanged", async () => {
            const { adapter, user } = setup();
            const original = new Error("boom");
            user.findMany!.mockRejectedValue(original);

            const error = await adapter.findMany().catch(e => e);

            expect(error).not.toBeInstanceOf(VSRepoAdapterError);
            expect(error).toBe(original);
        });

        it("should map an unrecognized Prisma error name to UNKNOWN", async () => {
            const { adapter, user } = setup();
            const original = prismaError("PrismaClientUnknownRequestError");
            user.findMany!.mockRejectedValue(original);

            const error = await adapter.findMany().catch(e => e);

            expect(error).toBeInstanceOf(VSRepoAdapterError);
            expect(error.code).toBe(AdapterErrorCode.UNKNOWN);
            expect(error.originalError).toBe(original);
        });
    });

    describe("create", () => {
        it("should call create with the data", async () => {
            const { adapter, user } = setup();
            user.create!.mockResolvedValue({ id: "1", name: "John" });

            const result = await adapter.create({ name: "John" });

            expect(result).toEqual({ id: "1", name: "John" });
            expect(user.create).toHaveBeenCalledWith({ data: { name: "John" } });
        });

        it("should resolve relations into nested writes", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.create!.mockResolvedValue({});

            await adapter.create({ name: "John", posts: [{ title: "A" }, { id: "9", title: "B" }] });

            expect(user.create).toHaveBeenCalledWith({
                data: {
                    name: "John",
                    posts: {
                        create: [{ title: "A" }],
                        connectOrCreate: [{ where: { id: "9" }, create: { id: "9", title: "B" } }],
                    },
                },
            });
        });

        it("should apply the read options", async () => {
            const { adapter, user } = setup();
            user.create!.mockResolvedValue({});

            await adapter.create({ name: "John" }, { select: { id: true } });

            expect(user.create).toHaveBeenCalledWith({ data: { name: "John" }, select: { id: true } });
        });

        it("should map a unique constraint error", async () => {
            const { adapter, user } = setup();
            user.create!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2002" }));

            await expect(adapter.create({ email: "a@a.com" })).rejects.toMatchObject({
                code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
            });
        });
    });

    describe("save", () => {
        it("should create when the pk is not provided", async () => {
            const { adapter, user } = setup();
            user.create!.mockResolvedValue({ id: "1", name: "John" });

            const result = await adapter.save({ name: "John" });

            expect(result).toEqual({ id: "1", name: "John" });
            expect(user.create).toHaveBeenCalledWith({ data: { name: "John" } });
            expect(user.upsert).not.toHaveBeenCalled();
        });

        it("should upsert by pk (omitting the pk from the update) when the pk is provided", async () => {
            const { adapter, user } = setup();
            user.upsert!.mockResolvedValue({ id: "1", name: "John" });

            await adapter.save({ id: "1", name: "John" });

            expect(user.upsert).toHaveBeenCalledWith({
                where: { id: "1" },
                create: { id: "1", name: "John" },
                update: { name: "John" },
            });
            expect(user.create).not.toHaveBeenCalled();
        });

        it("should use the configured pkName", async () => {
            const { adapter, user } = setup({ pkName: "email" });
            user.upsert!.mockResolvedValue({});

            await adapter.save({ email: "a@a.com", name: "John" });

            expect(user.upsert).toHaveBeenCalledWith({
                where: { email: "a@a.com" },
                create: { email: "a@a.com", name: "John" },
                update: { name: "John" },
            });
        });

        it("should resolve relations on create and on update", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.upsert!.mockResolvedValue({});

            await adapter.save({ id: "1", address: { id: "10", street: "Rua A" } });

            const address = { id: "10", street: "Rua A" };
            expect(user.upsert).toHaveBeenCalledWith({
                where: { id: "1" },
                create: { id: "1", address: { connectOrCreate: { where: { id: "10" }, create: address } } },
                update: { address: { connect: { id: "10" } } },
            });
        });

        describe("relation that holds its FK in the entity (fkHere)", () => {
            const payload: any = { id: "1", name: "John", addressId: "10", address: { id: "10", street: "Rua A" } };

            afterEach(() => {
                VSRepoPrisma7Adapter.setGlobalConfig({});
            });

            it("should drop the FK and save without the pk check when the payload has no pk", async () => {
                const { adapter, user } = setup({ relations: ownerRelationsConfig });
                user.create!.mockResolvedValue({});

                await adapter.save({ name: "John", addressId: "10", address: { street: "Rua A" } } as any);

                expect(user.create).toHaveBeenCalledWith({
                    data: { name: "John", address: { create: { street: "Rua A" } } },
                });
            });

            it("should reject INVALID_DATA, without calling Prisma, when the payload has the pk and allowOmitPk is off", async () => {
                const { adapter, user } = setup({ relations: ownerRelationsConfig });

                await expect(adapter.save(payload)).rejects.toThrow(VSRepoAdapterError);
                await expect(adapter.save(payload)).rejects.toMatchObject({ code: AdapterErrorCode.INVALID_DATA });
                await expect(adapter.save(payload)).rejects.toThrow(/allowOmitPk/);
                expect(user.upsert).not.toHaveBeenCalled();
            });

            it("should drop the pk from create when allowOmitPk is set in the adapter config", async () => {
                const { adapter, user } = setup({ relations: ownerRelationsConfig, allowOmitPk: true });
                user.upsert!.mockResolvedValue({});

                await adapter.save(payload);

                expect(user.upsert).toHaveBeenCalledWith({
                    where: { id: "1" },
                    create: {
                        name: "John",
                        address: {
                            connectOrCreate: { where: { id: "10" }, create: { id: "10", street: "Rua A" } },
                        },
                    },
                    update: {
                        name: "John",
                        address: { connect: { id: "10" } },
                    },
                });
            });

            it("should send a pk whose type doesn't allow an autoincrement, without allowOmitPk", async () => {
                const user = createDelegate();
                user.fields = { ...user.fields, id: { typeName: "String" } } as any;
                user.upsert!.mockResolvedValue({});
                const { adapter } = setup({ relations: ownerRelationsConfig }, { user });

                await adapter.save(payload);

                expect(user.upsert).toHaveBeenCalledWith({
                    where: { id: "1" },
                    create: expect.objectContaining({ id: "1", name: "John" }),
                    update: { name: "John", address: { connect: { id: "10" } } },
                });
            });

            it("should leave the pk out of the update only when it repeats the one of the where", async () => {
                const user = createDelegate();
                user.fields = { ...user.fields, id: { typeName: "String" } } as any;
                user.update!.mockResolvedValue({});
                const { adapter } = setup({ relations: ownerRelationsConfig }, { user });

                await adapter.update({ id: "1" }, payload);
                await adapter.update({ id: "2" }, payload);

                const data = user.update!.mock.calls.map(([arg]) => arg.data);
                expect(data[0]).toEqual({ name: "John", address: { connect: { id: "10" } } });
                expect(data[1]).toEqual({ id: "1", name: "John", address: { connect: { id: "10" } } });
            });

            it("should use allowOmitPk from the global config when the adapter config doesn't set it", async () => {
                VSRepoPrisma7Adapter.setGlobalConfig({ allowOmitPk: true });
                const { adapter, user } = setup({ relations: ownerRelationsConfig });
                user.upsert!.mockResolvedValue({});

                await adapter.save(payload);

                expect(user.upsert).toHaveBeenCalledTimes(1);
                expect(user.upsert!.mock.calls[0]![0].create).not.toHaveProperty("id");
            });

            it("should let the adapter config override the global allowOmitPk", async () => {
                VSRepoPrisma7Adapter.setGlobalConfig({ allowOmitPk: true });
                const { adapter, user } = setup({ relations: ownerRelationsConfig, allowOmitPk: false });

                await expect(adapter.save(payload)).rejects.toMatchObject({ code: AdapterErrorCode.INVALID_DATA });
                expect(user.upsert).not.toHaveBeenCalled();
            });

            it("should also reject a create with the pk when allowOmitPk is off", async () => {
                const { adapter, user } = setup({ relations: ownerRelationsConfig });

                await expect(adapter.create(payload)).rejects.toMatchObject({ code: AdapterErrorCode.INVALID_DATA });
                expect(user.create).not.toHaveBeenCalled();
            });

            it("should drop the pk from create when allowOmitPk is on", async () => {
                const { adapter, user } = setup({ relations: ownerRelationsConfig, allowOmitPk: true });
                user.create!.mockResolvedValue({});

                await adapter.create(payload);

                expect(user.create).toHaveBeenCalledWith({
                    data: {
                        name: "John",
                        address: {
                            connectOrCreate: { where: { id: "10" }, create: { id: "10", street: "Rua A" } },
                        },
                    },
                });
            });
        });

        it("should apply the read options and use options.db", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.create!.mockResolvedValue({});

            await adapter.save({ name: "John" }, { db: tx, select: { id: true } });

            expect(txUser.create).toHaveBeenCalledWith({ data: { name: "John" }, select: { id: true } });
            expect(user.create).not.toHaveBeenCalled();
        });

        it("should map errors", async () => {
            const { adapter, user } = setup();
            user.upsert!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2003" }));

            await expect(adapter.save({ id: "1" })).rejects.toMatchObject({
                code: AdapterErrorCode.FOREIGN_KEY_VIOLATION,
            });
        });
    });

    describe("saveMany", () => {
        it("should save every record inside a new transaction", async () => {
            const { adapter, prisma, user, txUser } = setup();
            txUser.create!.mockResolvedValueOnce({ id: "1" });
            txUser.upsert!.mockResolvedValueOnce({ id: "2" });

            const result = await adapter.saveMany([{ name: "John" }, { id: "2", name: "Jane" }]);

            expect(result).toEqual([{ id: "1" }, { id: "2" }]);
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(txUser.create).toHaveBeenCalledWith({ data: { name: "John" } });
            expect(txUser.upsert).toHaveBeenCalledWith({
                where: { id: "2" },
                create: { id: "2", name: "Jane" },
                update: { name: "Jane" },
            });
            expect(user.create).not.toHaveBeenCalled();
            expect(user.upsert).not.toHaveBeenCalled();
        });

        it("should return an empty array for an empty input", async () => {
            const { adapter } = setup();

            await expect(adapter.saveMany([])).resolves.toEqual([]);
        });

        it("should reuse an active transaction client instead of opening a new transaction", async () => {
            const { adapter, prisma, txUser, tx } = setup();
            txUser.create!.mockResolvedValue({ id: "1" });

            await adapter.saveMany([{ name: "John" }], { db: tx });

            expect(prisma.$transaction).not.toHaveBeenCalled();
            expect(txUser.create).toHaveBeenCalledTimes(1);
        });

        it("should open a new transaction when options.db is a root client", async () => {
            const { adapter, prisma, tx, txUser } = setup();
            const otherRoot: any = {
                user: createDelegate(),
                $connect: vi.fn(),
                $transaction: vi.fn(async (fn: any) => fn(tx)),
            };
            txUser.create!.mockResolvedValue({ id: "1" });

            await adapter.saveMany([{ name: "John" }], { db: otherRoot });

            expect(otherRoot.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it("should map errors raised while saving", async () => {
            const { adapter, txUser } = setup();
            txUser.create!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2002" }));

            await expect(adapter.saveMany([{ name: "John" }])).rejects.toMatchObject({
                code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
            });
        });
    });

    describe("upsert", () => {
        it("should call prisma upsert with parsed where, create and update", async () => {
            const { adapter, user } = setup();
            user.upsert!.mockResolvedValue({ id: "1" });

            const result = await adapter.upsert(
                { email: "a@a.com" },
                { email: "a@a.com", name: "John" },
                { name: "Jane" },
            );

            expect(result).toEqual({ id: "1" });
            expect(user.upsert).toHaveBeenCalledWith({
                where: { email: "a@a.com" },
                create: { email: "a@a.com", name: "John" },
                update: { name: "Jane" },
            });
        });

        it("should resolve relations separately for create and update", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.upsert!.mockResolvedValue({});

            await adapter.upsert({ id: "1" }, { posts: [{ title: "A" }] }, { posts: [{ title: "B" }] });

            const arg = user.upsert!.mock.calls[0]![0];
            expect(arg.create).toEqual({ posts: { create: [{ title: "A" }], connectOrCreate: [] } });
            expect(arg.update).toEqual({ posts: { create: [{ title: "B" }], upsert: [] } });
        });
    });

    describe("update", () => {
        it("should call prisma update with the parsed where and data", async () => {
            const { adapter, user } = setup();
            user.update!.mockResolvedValue({ id: "1", name: "Jane" });

            const result = await adapter.update({ id: "1" }, { name: "Jane" });

            expect(result).toEqual({ id: "1", name: "Jane" });
            expect(user.update).toHaveBeenCalledWith({ where: { id: "1" }, data: { name: "Jane" } });
        });

        it("should resolve relations using the update strategy", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.update!.mockResolvedValue({});
            const address = { id: "10", street: "Rua A" };

            await adapter.update({ id: "1" }, { address, posts: [{ title: "A" }] });

            expect(user.update).toHaveBeenCalledWith({
                where: { id: "1" },
                data: {
                    address: { connect: { id: "10" } },
                    posts: { create: [{ title: "A" }], upsert: [] },
                },
            });
        });

        it("should disconnect a to-one relation set to null", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.update!.mockResolvedValue({});

            await adapter.update({ id: "1" }, { address: null });

            expect(user.update).toHaveBeenCalledWith({
                where: { id: "1" },
                data: { address: { disconnect: true } },
            });
        });

        it("should leave out of the write a key that is neither a model field nor a configured relation", async () => {
            const { adapter, user } = setup();
            user.update!.mockResolvedValue({});

            await adapter.update({ id: "1" }, { name: "John", address: { id: "10", street: "Rua A" } } as any);

            expect(user.update).toHaveBeenCalledWith({ where: { id: "1" }, data: { name: "John" } });
        });

        it("should still write a relation that is configured, even though it is not a model field", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.update!.mockResolvedValue({});

            await adapter.update({ id: "1" }, { name: "John", address: { id: "10", street: "Rua A" } } as any);

            expect(user.update).toHaveBeenCalledWith({
                where: { id: "1" },
                data: { name: "John", address: { connect: { id: "10" } } },
            });
        });

        it("should map P2025 to NOT_FOUND", async () => {
            const { adapter, user } = setup();
            user.update!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2025" }));

            await expect(adapter.update({ id: "1" }, { name: "x" })).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_FOUND,
            });
        });
    });

    describe("updateMany", () => {
        it("should call updateMany with the parsed where and data", async () => {
            const { adapter, user } = setup();
            user.updateMany!.mockResolvedValue({ count: 3 });

            const result = await adapter.updateMany({ age: { lt: 18 } }, { name: "Minor" });

            expect(result).toEqual(3);
            expect(user.updateMany).toHaveBeenCalledWith({ where: { age: { lt: 18 } }, data: { name: "Minor" } });
        });

        it("should drop undefined fields when relations are configured", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });
            user.updateMany!.mockResolvedValue({ count: 1 });

            await adapter.updateMany({ id: "1" }, { name: "Jane", email: undefined });

            expect(user.updateMany).toHaveBeenCalledWith({ where: { id: "1" }, data: { name: "Jane" } });
        });

        it("should reject with NOT_SUPPORTED when the payload has a configured relation field", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });

            const error = await adapter.updateMany({ id: "1" }, { posts: [{ title: "A" }] }).catch(e => e);

            expect(error).toBeInstanceOf(VSRepoAdapterError);
            expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
            expect(error.message).toContain("'posts'");
            expect(user.updateMany).not.toHaveBeenCalled();
        });
    });

    describe("updateManyReturning", () => {
        it("should update inside a transaction and re-read the updated records", async () => {
            const { adapter, prisma, user, txUser } = setup();
            user.updateManyAndReturn!.mockResolvedValue([{ id: "1" }, { id: "2" }]);
            user.findMany!.mockResolvedValue([
                { id: "1", name: "X" },
                { id: "2", name: "X" },
            ]);

            const result = await adapter.updateManyReturning({ age: { gt: 18 } }, { name: "X" });

            expect(result).toHaveLength(2);
            expect(prisma.$transaction).toHaveBeenCalledTimes(0);
            expect(user.updateManyAndReturn).toHaveBeenCalledWith({
                where: { age: { gt: 18 } },
                data: { name: "X" },
            });
            expect(txUser.updateManyAndReturn).not.toHaveBeenCalled();
            expect(txUser.findMany).not.toHaveBeenCalled();
        });

        it("should pass the read options to the final re-read, not to the update", async () => {
            const { adapter, txUser } = setup();
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([]);

            await adapter.updateManyReturning(
                {},
                { name: "X" },
                {
                    relations: { posts: true },
                },
            );

            const updateArg = txUser.updateManyAndReturn!.mock.calls[0]![0];
            expect(updateArg).toEqual({ where: {}, data: { name: "X" }, select: { id: true } });
            for (const key of ["include", "orderBy", "skip", "take"]) {
                expect(updateArg).not.toHaveProperty(key);
            }

            expect(txUser.findMany).toHaveBeenCalledWith({
                include: { posts: true },
                where: { id: { in: ["1"] } },
            });
        });

        it.each(["mysql", "sqlserver"] as const)(
            "should reject with NOT_SUPPORTED on %s without opening a transaction",
            async provider => {
                const { adapter, prisma, user, txUser } = setup({ provider });

                const error = await adapter.updateManyReturning({}, { name: "X" }).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                expect(error.message).toContain("updateManyReturning");
                expect(error.message).toContain(provider);
                expect(prisma.$transaction).not.toHaveBeenCalled();
                expect(user.updateManyAndReturn).not.toHaveBeenCalled();
                expect(txUser.updateManyAndReturn).not.toHaveBeenCalled();
            },
        );

        it.each(["postgresql", "cockroachdb", "sqlite"] as const)("should run on %s", async provider => {
            const { adapter, txUser } = setup({ provider });
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([{ id: "1" }]);

            await expect(adapter.updateManyReturning({}, { name: "X" }, { select: { id: true } })).resolves.toEqual([
                { id: "1" },
            ]);
        });

        it("should reuse an active transaction client", async () => {
            const { adapter, prisma, txUser, tx } = setup();
            txUser.updateManyAndReturn!.mockResolvedValue([]);
            txUser.findMany!.mockResolvedValue([]);

            await adapter.updateManyReturning({}, { name: "X" }, { db: tx });

            expect(prisma.$transaction).not.toHaveBeenCalled();
            expect(txUser.updateManyAndReturn).toHaveBeenCalledTimes(1);
        });

        it("should reject with NOT_SUPPORTED when the payload has a configured relation field", async () => {
            const { adapter } = setup({ relations: relationsConfig });

            await expect(adapter.updateManyReturning({ id: "1" }, { address: { id: "1" } })).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_SUPPORTED,
            });
        });

        it("should map errors", async () => {
            const { adapter, user } = setup();
            user.updateManyAndReturn!.mockRejectedValue(prismaError("PrismaClientValidationError"));

            await expect(adapter.updateManyReturning({}, { name: "X" })).rejects.toMatchObject({
                code: AdapterErrorCode.INVALID_DATA,
            });
        });
    });

    describe("createMany", () => {
        it("should call createMany with the data and skipDuplicates", async () => {
            const { adapter, user } = setup();
            user.createMany!.mockResolvedValue({ count: 2 });

            const result = await adapter.createMany([{ name: "A" }, { name: "B" }], { ignoreConflicts: true });

            expect(result).toEqual(2);
            expect(user.createMany).toHaveBeenCalledWith({
                data: [{ name: "A" }, { name: "B" }],
                skipDuplicates: true,
            });
        });

        it("should leave skipDuplicates undefined by default", async () => {
            const { adapter, user } = setup();
            user.createMany!.mockResolvedValue({ count: 1 });

            await adapter.createMany([{ name: "A" }]);

            expect(user.createMany!.mock.calls[0]![0].skipDuplicates).toBeUndefined();
        });

        it.each(["postgresql", "mysql", "cockroachdb"] as const)(
            "should accept ignoreConflicts on %s",
            async provider => {
                const { adapter, user } = setup({ provider });
                user.createMany!.mockResolvedValue({ count: 1 });

                await adapter.createMany([{ name: "A" }], { ignoreConflicts: true });

                expect(user.createMany).toHaveBeenCalledWith({ data: [{ name: "A" }], skipDuplicates: true });
            },
        );

        it.each(["sqlite", "sqlserver"] as const)(
            "should reject ignoreConflicts with NOT_SUPPORTED on %s before touching the database",
            async provider => {
                const { adapter, user } = setup({ provider });

                const error = await adapter.createMany([{ name: "A" }], { ignoreConflicts: true }).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                expect(error.message).toContain("createMany");
                expect(error.message).toContain("ignoreConflicts");
                expect(error.message).toContain(provider);
                expect(user.createMany).not.toHaveBeenCalled();
            },
        );

        it.each(["sqlite", "sqlserver"] as const)(
            "should still run createMany on %s when ignoreConflicts is not used",
            async provider => {
                const { adapter, user } = setup({ provider });
                user.createMany!.mockResolvedValue({ count: 1 });

                await expect(adapter.createMany([{ name: "A" }])).resolves.toEqual(1);
            },
        );

        it("should reject with NOT_SUPPORTED when a record has a configured relation field", async () => {
            const { adapter, user } = setup({ relations: relationsConfig });

            await expect(adapter.createMany([{ name: "A" }, { posts: [{ title: "x" }] }])).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_SUPPORTED,
            });
            expect(user.createMany).not.toHaveBeenCalled();
        });
    });

    describe("createManyReturning", () => {
        it("should create inside a transaction and re-read the created records", async () => {
            const { adapter, prisma, txUser } = setup();
            txUser.createManyAndReturn!.mockResolvedValue([{ id: "1" }, { id: "2" }]);
            txUser.findMany!.mockResolvedValue([
                { id: "1", name: "A" },
                { id: "2", name: "B" },
            ]);

            const result = await adapter.createManyReturning([{ name: "A" }, { name: "B" }], {
                ignoreConflicts: true,
                select: { id: true, name: true },
            });

            expect(result).toEqual([
                { id: "1", name: "A" },
                { id: "2", name: "B" },
            ]);
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(txUser.createManyAndReturn).toHaveBeenCalledWith({
                data: [{ name: "A" }, { name: "B" }],
                skipDuplicates: true,
                include: undefined,
                select: { id: true },
            });
            expect(txUser.findMany).toHaveBeenCalledWith({
                where: { id: { in: ["1", "2"] } },
                select: { id: true, name: true },
            });
        });

        it("should reject ignoreConflicts with NOT_SUPPORTED on sqlite before touching the database", async () => {
            const { adapter, prisma, user, txUser } = setup({ provider: "sqlite" });

            const error = await adapter.createManyReturning([{ name: "A" }], { ignoreConflicts: true }).catch(e => e);

            expect(error).toBeInstanceOf(VSRepoAdapterError);
            expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
            expect(error.message).toContain("createManyReturning");
            expect(error.message).toContain("ignoreConflicts");
            expect(error.message).toContain("sqlite");
            expect(prisma.$transaction).not.toHaveBeenCalled();
            expect(user.createManyAndReturn).not.toHaveBeenCalled();
            expect(txUser.createManyAndReturn).not.toHaveBeenCalled();
        });

        it("should pass the read options only to the final re-read", async () => {
            const { adapter, txUser } = setup();
            txUser.createManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([]);

            await adapter.createManyReturning([{ name: "A" }], { relations: { posts: true } });

            expect(txUser.createManyAndReturn!.mock.calls[0]![0].include).toBeUndefined();
            expect(txUser.findMany).toHaveBeenCalledWith({
                include: { posts: true },
                where: { id: { in: ["1"] } },
            });
        });

        it.each(["mysql", "sqlserver"] as const)(
            "should reject with NOT_SUPPORTED on %s without opening a transaction",
            async provider => {
                const { adapter, prisma, user, txUser } = setup({ provider });

                const error = await adapter.createManyReturning([{ name: "A" }]).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                expect(error.message).toContain("createManyReturning");
                expect(error.message).toContain(provider);
                expect(prisma.$transaction).not.toHaveBeenCalled();
                expect(user.createManyAndReturn).not.toHaveBeenCalled();
                expect(txUser.createManyAndReturn).not.toHaveBeenCalled();
            },
        );

        it.each(["postgresql", "cockroachdb", "sqlite"] as const)("should run on %s", async provider => {
            const { adapter, txUser } = setup({ provider });
            txUser.createManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([{ id: "1" }]);

            await expect(adapter.createManyReturning([{ name: "A" }], { select: { id: true } })).resolves.toEqual([
                { id: "1" },
            ]);
        });

        it("should reuse an active transaction client", async () => {
            const { adapter, prisma, txUser, tx } = setup();
            txUser.createManyAndReturn!.mockResolvedValue([]);
            txUser.findMany!.mockResolvedValue([]);

            await adapter.createManyReturning([{ name: "A" }], { db: tx });

            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it("should reject with NOT_SUPPORTED when a record has a configured relation field", async () => {
            const { adapter } = setup({ relations: relationsConfig });

            await expect(adapter.createManyReturning([{ address: { id: "1" } }])).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_SUPPORTED,
            });
        });

        it("should map errors", async () => {
            const { adapter, user } = setup();
            user.createManyAndReturn!.mockRejectedValue(
                prismaError("PrismaClientKnownRequestError", { code: "P2002" }),
            );

            await expect(adapter.createManyReturning([{ name: "A" }])).rejects.toMatchObject({
                code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
            });
        });
    });

    describe("delete / deleteMany", () => {
        it("should call delete with the parsed where", async () => {
            const { adapter, user } = setup();
            user.delete!.mockResolvedValue({ id: "1" });

            const result = await adapter.delete({ id: "1" });

            expect(result).toEqual({ id: "1" });
            expect(user.delete).toHaveBeenCalledWith({ where: { id: "1" } });
        });

        it("should map P2025 on delete to NOT_FOUND", async () => {
            const { adapter, user } = setup();
            user.delete!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2025" }));

            await expect(adapter.delete({ id: "1" })).rejects.toMatchObject({ code: AdapterErrorCode.NOT_FOUND });
        });

        it("should call deleteMany with the parsed where and return the count", async () => {
            const { adapter, user } = setup();
            user.deleteMany!.mockResolvedValue({ count: 4 });

            const result = await adapter.deleteMany({ age: { lt: 18 } });

            expect(result).toEqual(4);
            expect(user.deleteMany).toHaveBeenCalledWith({ where: { age: { lt: 18 } } });
        });
    });

    describe("deleteManyReturning", () => {
        it("should find, then delete by pk inside a transaction, and return the records", async () => {
            const { adapter, prisma, user, txUser } = setup();
            txUser.findMany!.mockResolvedValue([
                { id: "1", name: "A" },
                { id: "2", name: "B" },
            ]);
            txUser.deleteMany!.mockResolvedValue({ count: 2 });

            const result = await adapter.deleteManyReturning({ age: { lt: 18 } });

            expect(result).toEqual([
                { id: "1", name: "A" },
                { id: "2", name: "B" },
            ]);
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(txUser.findMany).toHaveBeenCalledWith({ where: { age: { lt: 18 } } });
            expect(txUser.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["1", "2"] } } });
            expect(user.findMany).not.toHaveBeenCalled();
        });

        it("should not delete anything when no record matches", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockResolvedValue([]);

            const result = await adapter.deleteManyReturning({ id: "x" });

            expect(result).toEqual([]);
            expect(txUser.deleteMany).not.toHaveBeenCalled();
        });

        it("should temporarily select the pk and strip it from the result when select omits it", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockResolvedValue([
                { id: "1", name: "A" },
                { id: "2", name: "B" },
            ]);
            txUser.deleteMany!.mockResolvedValue({ count: 2 });

            const result = await adapter.deleteManyReturning({}, { select: { name: true } });

            expect(txUser.findMany).toHaveBeenCalledWith({ where: {}, select: { name: true, id: true } });
            expect(txUser.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["1", "2"] } } });
            expect(result).toEqual([{ name: "A" }, { name: "B" }]);
        });

        it("should keep the pk in the result when select includes it", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockResolvedValue([{ id: "1", name: "A" }]);
            txUser.deleteMany!.mockResolvedValue({ count: 1 });

            const result = await adapter.deleteManyReturning({}, { select: { id: true, name: true } });

            expect(result).toEqual([{ id: "1", name: "A" }]);
        });

        it("should keep the pk in the result when relations (include) are requested", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockResolvedValue([{ id: "1", posts: [] }]);
            txUser.deleteMany!.mockResolvedValue({ count: 1 });

            const result = await adapter.deleteManyReturning({}, { relations: { posts: true } });

            expect(txUser.findMany).toHaveBeenCalledWith({ where: {}, include: { posts: true } });
            expect(result).toEqual([{ id: "1", posts: [] }]);
        });

        it("should reuse an active transaction client", async () => {
            const { adapter, prisma, txUser, tx } = setup();
            txUser.findMany!.mockResolvedValue([{ id: "1" }]);
            txUser.deleteMany!.mockResolvedValue({ count: 1 });

            await adapter.deleteManyReturning({ id: "1" }, { db: tx });

            expect(prisma.$transaction).not.toHaveBeenCalled();
            expect(txUser.deleteMany).toHaveBeenCalledTimes(1);
        });

        it("should map errors", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockRejectedValue(prismaError("PrismaClientInitializationError"));

            await expect(adapter.deleteManyReturning({})).rejects.toMatchObject({
                code: AdapterErrorCode.CONNECTION_FAILED,
            });
        });
    });

    describe("count / exists", () => {
        it("should call count with the parsed where", async () => {
            const { adapter, user } = setup();
            user.count!.mockResolvedValue(7);

            const result = await adapter.count({ age: { gte: 18 } });

            expect(result).toBe(7);
            expect(user.count).toHaveBeenCalledWith({ where: { age: { gte: 18 } } });
        });

        it("should accept an undefined where on count", async () => {
            const { adapter, user } = setup();
            user.count!.mockResolvedValue(0);

            await expect(adapter.count()).resolves.toBe(0);
        });

        it("should return true when a record exists, selecting only the pk", async () => {
            const { adapter, user } = setup();
            user.findFirst!.mockResolvedValue({ id: "1" });

            const result = await adapter.exists({ email: "a@a.com" });

            expect(result).toBe(true);
            expect(user.findFirst).toHaveBeenCalledWith({ where: { email: "a@a.com" }, select: { id: true } });
        });

        it("should return false when no record exists", async () => {
            const { adapter, user } = setup();
            user.findFirst!.mockResolvedValue(null);

            await expect(adapter.exists({ email: "x" })).resolves.toBe(false);
        });

        it("should select the configured pk on exists", async () => {
            const { adapter, user } = setup({ pkName: "email" });
            user.findFirst!.mockResolvedValue(null);

            await adapter.exists();

            expect(user.findFirst).toHaveBeenCalledWith({ where: undefined, select: { email: true } });
        });
    });

    // describe("merge", () => {
    //     it("should return null when the record is not found", async () => {
    //         const { adapter, user } = setup();
    //         user.findFirst!.mockResolvedValue(null);

    //         await expect(adapter.merge({ id: "1" }, { name: "Jane" })).resolves.toBeNull();
    //     });

    //     it("should fetch the record and merge it with obj without persisting", async () => {
    //         const { adapter, user } = setup();
    //         user.findFirst!.mockResolvedValue({ id: "1", name: "John", age: 30 });

    //         const result = await adapter.merge({ id: "1" }, { name: "Jane" });

    //         expect(result).toEqual({ id: "1", name: "Jane", age: 30 });
    //         expect(user.findFirst).toHaveBeenCalledWith({ where: { id: "1" } });
    //         expect(user.update).not.toHaveBeenCalled();
    //         expect(user.upsert).not.toHaveBeenCalled();
    //     });

    //     it("should merge only the configured relations", async () => {
    //         const { adapter, user } = setup({ relations: relationsConfig });
    //         user.findFirst!.mockResolvedValue({
    //             id: "1",
    //             address: { id: "10", street: "Rua A" },
    //             posts: [{ id: "1", title: "A" }],
    //         });

    //         const result = await adapter.merge({ id: "1" }, {
    //             address: { street: "Rua B" },
    //             posts: [{ id: "2", title: "B" }],
    //         });

    //         expect(result).toEqual({
    //             id: "1",
    //             address: { id: "10", street: "Rua B" },
    //             posts: [
    //                 { id: "1", title: "A" },
    //                 { id: "2", title: "B" },
    //             ],
    //         });
    //     });

    //     it("should apply the read options when fetching", async () => {
    //         const { adapter, user } = setup();
    //         user.findFirst!.mockResolvedValue({ id: "1" });

    //         await adapter.merge({ id: "1" }, { name: "Jane" }, { relations: { posts: true } });

    //         expect(user.findFirst).toHaveBeenCalledWith({ where: { id: "1" }, include: { posts: true } });
    //     });
    // });

    describe("query", () => {
        it("should run a non-modifying query through $queryRawUnsafe", async () => {
            const { adapter, prisma } = setup();
            prisma.$queryRawUnsafe.mockResolvedValue([{ one: 1 }]);

            const result = await adapter.query("SELECT 1", { modifying: false, args: ["a", 2] });

            expect(result).toEqual([{ one: 1 }]);
            expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith("SELECT 1", "a", 2);
            expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
        });

        it("should run a modifying query through $executeRawUnsafe", async () => {
            const { adapter, prisma } = setup();
            prisma.$executeRawUnsafe.mockResolvedValue(3);

            const result = await adapter.query("DELETE FROM users WHERE age < $1", { modifying: true, args: [18] });

            expect(result).toBe(3);
            expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith("DELETE FROM users WHERE age < $1", 18);
            expect(prisma.$queryRawUnsafe).not.toHaveBeenCalled();
        });

        it("should default to a non-modifying query without args when no options are given", async () => {
            const { adapter, prisma } = setup();
            prisma.$queryRawUnsafe.mockResolvedValue([]);

            await adapter.query("SELECT 1");

            expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith("SELECT 1");
            expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
        });

        it("should use options.db instead of the root client", async () => {
            const { adapter, prisma } = setup();
            const db: any = { $queryRawUnsafe: vi.fn().mockResolvedValue([]) };

            await adapter.query("SELECT 1", { modifying: false, db });

            expect(db.$queryRawUnsafe).toHaveBeenCalledTimes(1);
            expect(prisma.$queryRawUnsafe).not.toHaveBeenCalled();
        });

        it("should map errors", async () => {
            const { adapter, prisma } = setup();
            prisma.$queryRawUnsafe.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2010" }));

            await expect(adapter.query("SELECT")).rejects.toMatchObject({ code: AdapterErrorCode.INVALID_QUERY });
        });
    });

    describe("runInTransaction", () => {
        it("should run fn inside prisma.$transaction and return its result", async () => {
            const { adapter, prisma, tx } = setup();
            const fn = vi.fn().mockResolvedValue("done");

            const result = await adapter.runInTransaction(fn);

            expect(result).toBe("done");
            expect(fn).toHaveBeenCalledWith(tx);
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it("should forward isolationLevel and timeoutMs as timeout", async () => {
            const { adapter, prisma } = setup();
            const fn = vi.fn().mockResolvedValue(undefined);

            await adapter.runInTransaction(fn, { isolationLevel: "Serializable", timeoutMs: 5000 });

            expect(prisma.$transaction).toHaveBeenCalledWith(fn, { isolationLevel: "Serializable", timeout: 5000 });
        });

        it("should map errors raised by the transaction", async () => {
            const { adapter, prisma } = setup();
            prisma.$transaction.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2034" }));

            await expect(adapter.runInTransaction(async () => 1)).rejects.toMatchObject({
                code: AdapterErrorCode.TRANSACTION_CONFLICT,
            });
        });

        it("should map errors thrown by fn", async () => {
            const { adapter } = setup();

            await expect(
                adapter.runInTransaction(async () => {
                    throw prismaError("PrismaClientKnownRequestError", { code: "P2002" });
                }),
            ).rejects.toMatchObject({ code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION });
        });

        it("should preserve application errors thrown by fn", async () => {
            const { adapter } = setup();
            const original = new Error("not allowed");

            await expect(
                adapter.runInTransaction(async () => {
                    throw original;
                }),
            ).rejects.toBe(original);
        });
    });

    describe("nested transactions", () => {
        /** Transaction client that, like Prisma's real one, has `$transaction` at runtime but no `$connect`. */
        function nestedTx() {
            const inner: any = { user: createDelegate() };
            const tx: any = { user: createDelegate(), $transaction: vi.fn(async (fn: any) => fn(inner)) };

            return { tx, inner };
        }

        it("should forward maxWait from adapterOptions to prisma.$transaction", async () => {
            const { adapter, prisma } = setup();
            const fn = vi.fn().mockResolvedValue(undefined);

            await adapter.runInTransaction(fn, { timeoutMs: 5000, adapterOptions: { maxWait: 10_000 } });

            expect(prisma.$transaction).toHaveBeenCalledWith(fn, {
                isolationLevel: undefined,
                timeout: 5000,
                maxWait: 10_000,
            });
        });

        it("should open a nested transaction in db when it's already a transaction client", async () => {
            const { adapter, prisma } = setup();
            const { tx, inner } = nestedTx();
            const fn = vi.fn().mockResolvedValue("done");

            const result = await adapter.runInTransaction(fn, { db: tx });

            expect(result).toBe("done");
            expect(fn).toHaveBeenCalledWith(inner);
            expect(tx.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it("should open a regular transaction, with its options, when db is a root client", async () => {
            const { adapter, prisma, tx } = setup();
            const otherRoot: any = { $connect: vi.fn(), $transaction: vi.fn(async (fn: any) => fn(tx)) };
            const fn = vi.fn().mockResolvedValue(undefined);

            await adapter.runInTransaction(fn, { db: otherRoot, timeoutMs: 1000 });

            expect(otherRoot.$transaction).toHaveBeenCalledWith(fn, {
                isolationLevel: undefined,
                timeout: 1000,
                maxWait: undefined,
            });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it("should map a Prisma error raised by the nested transaction", async () => {
            const { adapter } = setup();
            const { tx } = nestedTx();

            await expect(
                adapter.runInTransaction(
                    async () => {
                        throw prismaError("PrismaClientKnownRequestError", { code: "P2002" });
                    },
                    { db: tx },
                ),
            ).rejects.toMatchObject({ code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION });
        });

        it("should preserve an application error thrown by the nested callback", async () => {
            const { adapter } = setup();
            const { tx } = nestedTx();
            const original = new Error("not allowed");

            await expect(
                adapter.runInTransaction(
                    async () => {
                        throw original;
                    },
                    { db: tx },
                ),
            ).rejects.toBe(original);
        });

        it("should throw NOT_SUPPORTED when the transaction client has no $transaction", async () => {
            const { adapter } = setup();
            const fn = vi.fn();

            await expect(adapter.runInTransaction(fn, { db: { user: createDelegate() } })).rejects.toMatchObject({
                code: AdapterErrorCode.NOT_SUPPORTED,
            });
            expect(fn).not.toHaveBeenCalled();
        });

        it("execInTransaction should open a nested transaction when it receives a transaction client", async () => {
            const { tx, inner } = nestedTx();
            const fn = vi.fn().mockResolvedValue("done");

            const result = await VSRepoPrisma7Adapter.execInTransaction(tx, fn);

            expect(result).toBe("done");
            expect(fn).toHaveBeenCalledWith(inner);
            expect(tx.$transaction).toHaveBeenCalledWith(fn, {});
        });

        it("execInTransaction should forward maxWait", async () => {
            const { prisma } = setup();
            const fn = vi.fn().mockResolvedValue(undefined);

            await VSRepoPrisma7Adapter.execInTransaction(prisma, fn, { adapterOptions: { maxWait: 3000 } });

            expect(prisma.$transaction).toHaveBeenCalledWith(fn, {
                isolationLevel: undefined,
                timeout: undefined,
                maxWait: 3000,
            });
        });
    });

    describe("execInTransaction", () => {
        it("should run fn inside prisma.$transaction and return its result", async () => {
            const { prisma, tx } = setup();
            const fn = vi.fn().mockResolvedValue("done");

            const result = await VSRepoPrisma7Adapter.execInTransaction(prisma, fn);

            expect(result).toBe("done");
            expect(fn).toHaveBeenCalledWith(tx);
            expect(prisma.$transaction).toHaveBeenCalledWith(fn, { isolationLevel: undefined, timeout: undefined });
        });

        it("should map Prisma errors raised by the transaction", async () => {
            const { prisma } = setup();
            prisma.$transaction.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2034" }));

            const error = await VSRepoPrisma7Adapter.execInTransaction(prisma, async () => 1).catch(e => e);

            expect(error).toBeInstanceOf(VSRepoAdapterError);
            expect(error.code).toBe(AdapterErrorCode.TRANSACTION_CONFLICT);
            expect(error.message).toContain("execInTransaction");
        });

        it("should preserve application errors thrown by fn", async () => {
            const { prisma } = setup();
            const original = new Error("not allowed");

            const error = await VSRepoPrisma7Adapter.execInTransaction(prisma, async () => {
                throw original;
            }).catch(e => e);

            expect(error).not.toBeInstanceOf(VSRepoAdapterError);
            expect(error).toBe(original);
        });
    });

    describe("atomic updates (one)", () => {
        it.each([
            ["incrementOne", "increment"],
            ["decrementOne", "decrement"],
            ["multiplyOne", "multiply"],
            ["divideOne", "divide"],
        ] as const)("%s should call update with { field: { %s: value } }", async (method, operation) => {
            const { adapter, user } = setup();
            user.update!.mockResolvedValue({ id: "1", age: 10 });

            const result = await adapter[method]("age", 2, { id: "1" });

            expect(result).toEqual({ id: "1", age: 10 });
            expect(user.update).toHaveBeenCalledWith({
                where: { id: "1" },
                data: { age: { [operation]: 2 } },
            });
        });

        it("should pass the value through as-is (e.g. a Decimal)", async () => {
            const { adapter, user } = setup();
            user.update!.mockResolvedValue({});
            const value = new Decimal(1.5);

            await adapter.incrementOne("score", value as any, { id: "1" });

            expect(user.update!.mock.calls[0]![0].data.score.increment).toBe(value);
        });

        it("should apply the read options and use options.db", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.update!.mockResolvedValue({});

            await adapter.incrementOne("age", 1, { id: "1" }, { db: tx, select: { id: true } });

            expect(txUser.update).toHaveBeenCalledWith({
                where: { id: "1" },
                data: { age: { increment: 1 } },
                select: { id: true },
            });
            expect(user.update).not.toHaveBeenCalled();
        });

        it("should map errors using the method name", async () => {
            const { adapter, user } = setup();
            user.update!.mockRejectedValue(prismaError("PrismaClientKnownRequestError", { code: "P2025" }));

            const error = await adapter.decrementOne("age", 1, { id: "1" }).catch(e => e);

            expect(error).toBeInstanceOf(VSRepoAdapterError);
            expect(error.code).toBe(AdapterErrorCode.NOT_FOUND);
            expect(error.message).toContain("decrementOne");
        });
    });

    describe("atomic updates (many)", () => {
        it.each([
            ["incrementMany", "increment"],
            ["decrementMany", "decrement"],
            ["multiplyMany", "multiply"],
            ["divideMany", "divide"],
        ] as const)("%s should call updateMany with { field: { %s: value } }", async (method, operation) => {
            const { adapter, user } = setup();
            user.updateMany!.mockResolvedValue({ count: 5 });

            const result = await adapter[method]("age", 2, { age: { gt: 18 } });

            expect(result).toEqual(5);
            expect(user.updateMany).toHaveBeenCalledWith({
                where: { age: { gt: 18 } },
                data: { age: { [operation]: 2 } },
            });
        });

        it("should use options.db", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.updateMany!.mockResolvedValue({ count: 1 });

            await adapter.incrementMany("age", 1, {}, { db: tx });

            expect(txUser.updateMany).toHaveBeenCalledTimes(1);
            expect(user.updateMany).not.toHaveBeenCalled();
        });

        it("should map errors using the method name", async () => {
            const { adapter, user } = setup();
            user.updateMany!.mockRejectedValue(prismaError("PrismaClientValidationError"));

            const error = await adapter.multiplyMany("age", 2, {}).catch(e => e);

            expect(error.code).toBe(AdapterErrorCode.INVALID_DATA);
            expect(error.message).toContain("multiplyMany");
        });
    });

    describe("atomic updates (many returning)", () => {
        it.each([
            ["incrementManyReturning", "increment"],
            ["decrementManyReturning", "decrement"],
            ["multiplyManyReturning", "multiply"],
            ["divideManyReturning", "divide"],
        ] as const)(
            "%s should call updateManyAndReturn with { field: { %s: value } } and return the records",
            async (method, operation) => {
                const { adapter, prisma, user, txUser } = setup();
                user.updateManyAndReturn!.mockResolvedValue([
                    { id: "1", age: 12 },
                    { id: "2", age: 22 },
                ]);

                const result = await adapter[method]("age", 2, { age: { gt: 18 } });

                expect(result).toEqual([
                    { id: "1", age: 12 },
                    { id: "2", age: 22 },
                ]);
                expect(user.updateManyAndReturn).toHaveBeenCalledWith({
                    where: { age: { gt: 18 } },
                    data: { age: { [operation]: 2 } },
                });
                expect(prisma.$transaction).not.toHaveBeenCalled();
                expect(user.findMany).not.toHaveBeenCalled();
                expect(txUser.updateManyAndReturn).not.toHaveBeenCalled();
            },
        );

        it("should return an empty array when nothing matches", async () => {
            const { adapter, user } = setup();
            user.updateManyAndReturn!.mockResolvedValue([]);

            await expect(adapter.incrementManyReturning("age", 1, { id: "nope" })).resolves.toEqual([]);
        });

        it("should pass the value through as-is (e.g. a Decimal)", async () => {
            const { adapter, user } = setup();
            user.updateManyAndReturn!.mockResolvedValue([]);
            const value = new Decimal(1.5);

            await adapter.multiplyManyReturning("score", value as any, {});

            expect(user.updateManyAndReturn!.mock.calls[0]![0].data.score.multiply).toBe(value);
        });

        it("should pass the read options to the final re-read, not to the update", async () => {
            const { adapter, prisma, txUser } = setup();
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([{ id: "1", age: 11, posts: [] }]);

            const result = await adapter.incrementManyReturning(
                "age",
                1,
                { age: { gt: 18 } },
                { relations: { posts: true } },
            );

            expect(result).toEqual([{ id: "1", age: 11, posts: [] }]);
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            const updateArg = txUser.updateManyAndReturn!.mock.calls[0]![0];
            expect(updateArg).toEqual({
                where: { age: { gt: 18 } },
                data: { age: { increment: 1 } },
                select: { id: true },
            });
            for (const key of ["include", "orderBy", "skip", "take"]) {
                expect(updateArg).not.toHaveProperty(key);
            }
            expect(txUser.findMany).toHaveBeenCalledWith({
                include: { posts: true },
                where: { id: { in: ["1"] } },
            });
        });

        it("should apply select on the re-read and skip it when nothing matches", async () => {
            const { adapter, txUser } = setup();
            txUser.updateManyAndReturn!.mockResolvedValueOnce([{ id: "1" }]).mockResolvedValueOnce([]);
            txUser.findMany!.mockResolvedValue([{ id: "1", age: 11 }]);

            await expect(
                adapter.decrementManyReturning("age", 1, {}, { select: { id: true, age: true } }),
            ).resolves.toEqual([{ id: "1", age: 11 }]);
            expect(txUser.findMany).toHaveBeenCalledWith({
                select: { id: true, age: true },
                where: { id: { in: ["1"] } },
            });

            await expect(
                adapter.decrementManyReturning("age", 1, { id: "nope" }, { select: { id: true } }),
            ).resolves.toEqual([]);
            expect(txUser.findMany).toHaveBeenCalledTimes(1);
        });

        it.each(["mysql", "sqlserver"] as const)(
            "should reject with NOT_SUPPORTED on %s without opening a transaction",
            async provider => {
                const { adapter, prisma, user, txUser } = setup({ provider });

                const error = await adapter.incrementManyReturning("age", 1, {}).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                expect(error.message).toContain("incrementManyReturning");
                expect(error.message).toContain(provider);
                expect(prisma.$transaction).not.toHaveBeenCalled();
                expect(user.updateManyAndReturn).not.toHaveBeenCalled();
                expect(txUser.updateManyAndReturn).not.toHaveBeenCalled();
            },
        );

        it.each([
            "incrementManyReturning",
            "decrementManyReturning",
            "multiplyManyReturning",
            "divideManyReturning",
        ] as const)("%s should reject with NOT_SUPPORTED on mysql, naming the method", async method => {
            const { adapter, user } = setup({ provider: "mysql" });

            const error = await adapter[method]("age", 1, {}).catch(e => e);

            expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
            expect(error.message).toContain(method);
            expect(user.updateManyAndReturn).not.toHaveBeenCalled();
        });

        it.each(["postgresql", "cockroachdb", "sqlite"] as const)("should run on %s", async provider => {
            const { adapter, txUser } = setup({ provider });
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([{ id: "1", age: 11 }]);

            await expect(
                adapter.incrementManyReturning("age", 1, {}, { select: { id: true, age: true } }),
            ).resolves.toEqual([{ id: "1", age: 11 }]);
        });

        it("should reuse an active transaction client", async () => {
            const { adapter, prisma, txUser, tx } = setup();
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([{ id: "1" }]);

            await adapter.incrementManyReturning("age", 1, {}, { db: tx, select: { id: true } });

            expect(prisma.$transaction).not.toHaveBeenCalled();
            expect(txUser.updateManyAndReturn).toHaveBeenCalledTimes(1);
            expect(txUser.findMany).toHaveBeenCalledTimes(1);
        });

        it("should use options.db without select/relations", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);

            await adapter.divideManyReturning("age", 2, {}, { db: tx });

            expect(txUser.updateManyAndReturn).toHaveBeenCalledTimes(1);
            expect(user.updateManyAndReturn).not.toHaveBeenCalled();
        });

        it("should map errors using the method name", async () => {
            const { adapter, user } = setup();
            user.updateManyAndReturn!.mockRejectedValue(prismaError("PrismaClientValidationError"));

            const error = await adapter.multiplyManyReturning("age", 2, {}).catch(e => e);

            expect(error.code).toBe(AdapterErrorCode.INVALID_DATA);
            expect(error.message).toContain("multiplyManyReturning");
        });
    });

    describe("aggregations", () => {
        it.each([
            ["sum", "_sum"],
            ["average", "_avg"],
            ["min", "_min"],
            ["max", "_max"],
        ] as const)("%s should call aggregate with { %s: { field: true } }", async (method, aggKey) => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ [aggKey]: { age: 42 } });

            const result = await adapter[method]("age", { age: { gt: 18 } });

            expect(result).toBe(42);
            expect(user.aggregate).toHaveBeenCalledWith({
                where: { age: { gt: 18 } },
                [aggKey]: { age: true },
            });
        });

        it("should accept an undefined where", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ _sum: { age: 1 } });

            await adapter.sum("age");

            expect(user.aggregate).toHaveBeenCalledWith({ where: undefined, _sum: { age: true } });
        });

        it("should return null when Prisma returns null for the aggregation", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ _sum: { age: null } });

            await expect(adapter.sum("age")).resolves.toBeNull();
        });

        it("should return null when the aggregation key is missing from the result", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({});

            await expect(adapter.max("age")).resolves.toBeNull();
        });

        it("should convert a bigint to number", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ _sum: { age: 10n } });

            await expect(adapter.sum("age")).resolves.toBe(10);
        });

        it("should convert a Decimal to number", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ _avg: { score: new Decimal(3.5) } });

            await expect(adapter.average("score")).resolves.toBe(3.5);
        });

        it("should keep 0 as 0 (not null)", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockResolvedValue({ _sum: { age: 0 } });

            await expect(adapter.sum("age")).resolves.toBe(0);
        });

        it("should use options.db", async () => {
            const { adapter, user, txUser, tx } = setup();
            txUser.aggregate!.mockResolvedValue({ _min: { age: 1 } });

            await adapter.min("age", {}, { db: tx });

            expect(txUser.aggregate).toHaveBeenCalledTimes(1);
            expect(user.aggregate).not.toHaveBeenCalled();
        });

        it("should map errors", async () => {
            const { adapter, user } = setup();
            user.aggregate!.mockRejectedValue(prismaError("PrismaClientInitializationError"));

            await expect(adapter.sum("age")).rejects.toMatchObject({ code: AdapterErrorCode.CONNECTION_FAILED });
        });
    });

    describe("relationsOptions", () => {
        const relationsOptions = {
            posts: {
                where: { title: { startsWith: "a" } },
                order: { title: "DESC" as const },
                pagination: { offset: 5, limit: 10 },
            },
        };
        const postsArgs = { where: { title: { startsWith: "a" } }, orderBy: { title: "desc" }, skip: 5, take: 10 };

        it("should apply the relationsOptions inside the include", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { relations: { posts: true, address: true }, relationsOptions });

            expect(user.findMany).toHaveBeenCalledWith({
                where: {},
                include: { posts: postsArgs, address: true },
            });
        });

        it("should apply the relationsOptions to nested relations", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany(
                {},
                {
                    relations: { posts: { comments: true } } as any,
                    relationsOptions: {
                        posts: {
                            pagination: { limit: 3 },
                            relationsOptions: { comments: { pagination: { limit: 2 } } },
                        },
                    } as any,
                },
            );

            expect(user.findMany).toHaveBeenCalledWith({
                where: {},
                include: { posts: { take: 3, include: { comments: { take: 2 } } } },
            });
        });

        it("should apply the relationsOptions inside the select, which wins over relations", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany(
                {},
                { select: { id: true, posts: true }, relations: { address: true }, relationsOptions },
            );

            const arg = user.findMany!.mock.calls[0]![0];
            expect(arg.select).toEqual({ id: true, posts: postsArgs });
            expect(arg.include).toBeUndefined();
        });

        it("should keep the nested select of a selected relation next to its args", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { select: { id: true, posts: { title: true } }, relationsOptions });

            expect(user.findMany!.mock.calls[0]![0].select).toEqual({
                id: true,
                posts: { ...postsArgs, select: { title: true } },
            });
        });

        it("should not mix the relationsOptions with the order and pagination of the root", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany(
                {},
                {
                    relations: { posts: true },
                    relationsOptions,
                    order: { name: "asc" },
                    pagination: { offset: 1, limit: 2 },
                },
            );

            expect(user.findMany).toHaveBeenCalledWith({
                where: {},
                include: { posts: postsArgs },
                orderBy: { name: "asc" },
                skip: 1,
                take: 2,
            });
        });

        it("should ignore the relationsOptions of relations that are not being loaded", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { relations: { address: true }, relationsOptions });

            expect(user.findMany).toHaveBeenCalledWith({ where: {}, include: { address: true } });
        });

        it("should do nothing when no relation is loaded", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany({}, { relationsOptions });

            const arg = user.findMany!.mock.calls[0]![0];
            expect(arg.include).toBeUndefined();
            expect(arg.select).toBeUndefined();
        });

        it("should accept a where on a to-one relation that can be null", async () => {
            const { adapter, user } = setup();
            user.findMany!.mockResolvedValue([]);

            await adapter.findMany(
                {},
                { relations: { address: true }, relationsOptions: { address: { where: { street: "Rua A" } } } },
            );

            expect(user.findMany).toHaveBeenCalledWith({
                where: {},
                include: { address: { where: { street: "Rua A" } } },
            });
        });

        it.each([
            ["findOne", "findFirst", (a: any, o: any) => a.findOne({ id: "1" }, o)],
            ["findOneOrThrow", "findFirstOrThrow", (a: any, o: any) => a.findOneOrThrow({ id: "1" }, o)],
        ])("should apply the relationsOptions on %s", async (_method, delegateMethod, run) => {
            const { adapter, user } = setup();
            (user as any)[delegateMethod].mockResolvedValue({ id: "1" });

            await run(adapter, { relations: { posts: true }, relationsOptions });

            expect((user as any)[delegateMethod]).toHaveBeenCalledWith({
                where: { id: "1" },
                include: { posts: postsArgs },
            });
        });

        it.each([
            ["create", "create", (a: any, o: any) => a.create({ name: "x" }, o)],
            ["save (create)", "create", (a: any, o: any) => a.save({ name: "x" }, o)],
            ["save (upsert)", "upsert", (a: any, o: any) => a.save({ id: "1", name: "x" }, o)],
            ["update", "update", (a: any, o: any) => a.update({ id: "1" }, { name: "x" }, o)],
            ["delete", "delete", (a: any, o: any) => a.delete({ id: "1" }, o)],
            ["incrementOne", "update", (a: any, o: any) => a.incrementOne("age", 1, { id: "1" }, o)],
        ])("should apply the relationsOptions on %s", async (_method, delegateMethod, run) => {
            const { adapter, user } = setup();
            (user as any)[delegateMethod].mockResolvedValue({ id: "1" });

            await run(adapter, { relations: { posts: true }, relationsOptions });

            expect((user as any)[delegateMethod].mock.calls[0][0].include).toEqual({ posts: postsArgs });
        });

        it("should apply the relationsOptions on the re-read of createManyReturning, updateManyReturning and the atomic *ManyReturning", async () => {
            const { adapter, txUser } = setup();
            txUser.createManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.updateManyAndReturn!.mockResolvedValue([{ id: "1" }]);
            txUser.findMany!.mockResolvedValue([]);

            await adapter.createManyReturning([{ name: "A" }], { relations: { posts: true }, relationsOptions });
            await adapter.updateManyReturning({}, { name: "B" }, { relations: { posts: true }, relationsOptions });
            await adapter.incrementManyReturning("age", 1, {}, { relations: { posts: true }, relationsOptions });

            expect(txUser.findMany).toHaveBeenNthCalledWith(1, {
                include: { posts: postsArgs },
                where: { id: { in: ["1"] } },
            });
            expect(txUser.findMany).toHaveBeenNthCalledWith(2, {
                include: { posts: postsArgs },
                where: { id: { in: ["1"] } },
            });
            expect(txUser.findMany).toHaveBeenNthCalledWith(3, {
                include: { posts: postsArgs },
                where: { id: { in: ["1"] } },
            });
            expect(txUser.createManyAndReturn!.mock.calls[0]![0].include).toBeUndefined();
            for (const [arg] of txUser.updateManyAndReturn!.mock.calls) {
                expect(arg.include).toBeUndefined();
            }
        });

        it("should apply the relationsOptions on the re-read of deleteManyReturning", async () => {
            const { adapter, txUser } = setup();
            txUser.findMany!.mockResolvedValue([{ id: "1", posts: [] }]);
            txUser.deleteMany!.mockResolvedValue({ count: 1 });

            await adapter.deleteManyReturning({}, { relations: { posts: true }, relationsOptions });

            expect(txUser.findMany).toHaveBeenCalledWith({ where: {}, include: { posts: postsArgs } });
        });

        it("should not read the relationsOptions on count, exists, updateMany and deleteMany", async () => {
            const { adapter, user } = setup();
            user.count!.mockResolvedValue(1);
            user.updateMany!.mockResolvedValue({ count: 1 });
            user.deleteMany!.mockResolvedValue({ count: 1 });

            await adapter.count({});
            await adapter.exists({});
            await adapter.updateMany({}, { name: "x" }, { relationsOptions } as any);
            await adapter.deleteMany({}, { relationsOptions } as any);

            for (const method of ["count", "updateMany", "deleteMany"] as const) {
                for (const [arg] of user[method]!.mock.calls) {
                    expect(arg).not.toHaveProperty("include");
                    expect(arg).not.toHaveProperty("select");
                    expect(arg).not.toHaveProperty("relationsOptions");
                }
            }
        });

        describe("where of a relation", () => {
            const insensitiveOptions = { posts: { where: { title: { contains: "a", ignoreCase: true } } } };

            it.each(["postgresql", "cockroachdb"] as const)("should translate ignoreCase on %s", async provider => {
                const { adapter, user } = setup({ provider });
                user.findMany!.mockResolvedValue([]);

                await adapter.findMany({}, { relations: { posts: true }, relationsOptions: insensitiveOptions });

                expect(user.findMany).toHaveBeenCalledWith({
                    where: {},
                    include: { posts: { where: { title: { contains: "a", mode: "insensitive" } } } },
                });
            });

            it.each(["mysql", "sqlite", "sqlserver"] as const)(
                "should reject ignoreCase on %s with NOT_SUPPORTED before touching the database",
                async provider => {
                    const { adapter, user } = setup({ provider });

                    await expect(
                        adapter.findMany({}, { relations: { posts: true }, relationsOptions: insensitiveOptions }),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.NOT_SUPPORTED });
                    expect(user.findMany).not.toHaveBeenCalled();
                },
            );

            it("should not reject an unsupported where of a relation that is not being loaded", async () => {
                const { adapter, user } = setup({ provider: "sqlite" });
                user.findMany!.mockResolvedValue([]);

                await adapter.findMany({}, { relations: { address: true }, relationsOptions: insensitiveOptions });

                expect(user.findMany).toHaveBeenCalledWith({ where: {}, include: { address: true } });
            });
        });
    });
});
