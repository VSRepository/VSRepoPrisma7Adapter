import "dotenv/config";
import {
    AdapterErrorCode,
    DynamicMethod,
    EnableSoftDelete,
    VSLogLevel,
    VSRepoAdapterError,
    VSRepoIsolationLevel,
    VSRepository,
} from "vsrepo";
import type { MethodOptions, SeeMode, VSRepoFieldWhere, VSRepoRelationsConfig, VSRepoWhere } from "vsrepo";
import "reflect-metadata";
import { VSRepoPrisma7Adapter } from "../../src/prisma7.adapter.js";
import { PrismaProvider } from "../../src/types/prisma-provider.type.js";
import type { AdapterRelations, ToOneStrategy } from "../../src/index.js";

/**
 * What each database/driver can (or cannot) do through Prisma. Used to run the
 * same scenarios everywhere while asserting the right outcome per provider.
 */
export interface ProviderCapabilities {
    /** `createManyAndReturn` / `updateManyAndReturn` (PostgreSQL, CockroachDB and SQLite only). */
    returningMany: boolean;
    /** `createMany({ skipDuplicates })` (not supported by SQLite nor SQL Server). */
    skipDuplicates: boolean;
    /** Prisma's `mode: "insensitive"` filter, i.e. `ignoreCase` (PostgreSQL only, see the README). */
    insensitiveMode: boolean;
    /** `escapeLikeWildcards`: whether a wildcard can be escaped without an `ESCAPE` clause (not on SQLite). */
    likeEscape: boolean;
    /**
     * Whether a read made OUTSIDE an open transaction returns immediately without seeing its
     * uncommitted writes. False on SQLite (single connection: it sees them), on SQL Server
     * (READ COMMITTED: the read blocks on the transaction's locks) and on CockroachDB
     * (SERIALIZABLE: the read waits for the writer's intents).
     */
    isolatedReadsDuringTransaction: boolean;
    /**
     * Whether the database accepts an explicit value for an auto-generated primary key. False on
     * SQL Server (`IDENTITY_INSERT` is OFF), where creating a related record with a chosen `id` fails
     * with Prisma's `P2039` (mapped to `UNKNOWN`) before any unique-constraint check can happen.
     */
    explicitPkInsert: boolean;
}

export interface AdapterIntegrationConfig {
    /** Name shown in the test report. */
    name: string;
    /** Provider the adapter is expected to detect from the client. */
    provider: PrismaProvider;
    /** Lazily loads the Prisma Client, so a disabled provider never opens a connection. */
    load: () => Promise<any>;
    capabilities: ProviderCapabilities;
    /** Quotes a table/column name for raw SQL (`"User"`, `` `User` ``, `[User]`). */
    quote: (identifier: string) => string;
    /** Expected raw-query placeholder for an index. */
    placeholder: (index: number) => string;
}

interface AddressRow {
    id: number;
    street: string;
    city: string;
    country: string;
    userId: number;
    deletedAt?: Date | null;
    user?: UserRow;
}

interface PostRow {
    id: number;
    title: string;
    content: string | null;
    published: boolean;
    price: any;
    authorId: number;
    deletedAt?: Date | null;
    author?: UserRow;
    tags?: TagRow[];
}

interface TagRow {
    id: number;
    name: string;
}

interface UserRow {
    id: number;
    email: string;
    name: string | null;
    balance: number;
    bonusPoints: number | null;
    posts?: PostRow[];
    address?: AddressRow | null;
}

const userRelations: AdapterRelations<UserRow> = {
    address: { mode: "oto", pk: "id", fkThere: "userId", onUpdate: "upsert", onDisconnect: "delete" },
    posts: { mode: "otm", pk: "id", onUpdate: "set" },
};

/** `Address` holds the FK (`userId`) in the entity itself, so it is the owner side of the relation. */
const addressRelations: AdapterRelations<AddressRow> = {
    user: { mode: "oto", pk: "id", fkHere: "userId" },
};

/** Same as `postRelations`, but the `author` relation upserts the related record (`onUpdate: "upsert"`). */
const postUpsertRelations: AdapterRelations<PostRow> = {
    author: { mode: "mto", pk: "id", fkHere: "authorId", onUpdate: "upsert" },
};

const postRelations: AdapterRelations<PostRow> = {
    author: { mode: "mto", pk: "id", fkHere: "authorId" },
    tags: { mode: "mtm", pk: "id", onUpdate: "set" },
};

class UserRepository extends VSRepository<UserRow, number> {
    constructor(adapter: VSRepoPrisma7Adapter<UserRow>, relationsConfig?: VSRepoRelationsConfig<UserRow>) {
        super({ adapter, relationsConfig });
    }
}

@EnableSoftDelete("deletedAt")
class PostRepository extends VSRepository<PostRow, number> {
    @DynamicMethod()
    declare findByPriceGreaterThanEqual: (price: any) => Promise<PostRow[]>;

    constructor(adapter: VSRepoPrisma7Adapter<PostRow>, relationsConfig?: VSRepoRelationsConfig<PostRow>) {
        super({ adapter, relationsConfig });
    }
}

@EnableSoftDelete("deletedAt")
class AddressRepository extends VSRepository<AddressRow, number> {
    constructor(adapter: VSRepoPrisma7Adapter<AddressRow>) {
        super({ adapter });
    }
}

/** Deterministic text ordering (`null` sorts as the text "null", after any name). */
const compareText = (a: unknown, b: unknown): number => String(a).localeCompare(String(b));

export function defineAdapterIntegrationSuite(config: AdapterIntegrationConfig): void {
    const { capabilities, quote, placeholder } = config;

    describe(`VSRepoPrisma7Adapter — ${config.name}`, () => {
        let prisma: any;
        let users: VSRepoPrisma7Adapter<UserRow>;
        let posts: VSRepoPrisma7Adapter<PostRow>;
        let postsUpsert: VSRepoPrisma7Adapter<PostRow>;
        let addresses: VSRepoPrisma7Adapter<AddressRow>;
        let addressesOmitPk: VSRepoPrisma7Adapter<AddressRow>;
        /** `Address` adapter whose `user` relation (one-to-one, required FK) uses the given `onUpdate`. */
        let addressesWith: (onUpdate: ToOneStrategy) => VSRepoPrisma7Adapter<AddressRow>;
        let sequence = 0;

        beforeAll(async () => {
            prisma = await config.load();

            users = new VSRepoPrisma7Adapter<UserRow>(prisma, {
                modelName: "user",
                pkName: "id",
                relations: userRelations,
                logLevel: VSLogLevel.NONE,
            });

            posts = new VSRepoPrisma7Adapter<PostRow>(prisma, {
                modelName: "post",
                pkName: "id",
                relations: postRelations,
                logLevel: VSLogLevel.NONE,
            });

            postsUpsert = new VSRepoPrisma7Adapter<PostRow>(prisma, {
                modelName: "post",
                pkName: "id",
                relations: postUpsertRelations,
                logLevel: VSLogLevel.NONE,
            });

            addresses = new VSRepoPrisma7Adapter<AddressRow>(prisma, {
                modelName: "address",
                pkName: "id",
                relations: addressRelations,
                logLevel: VSLogLevel.NONE,
            });

            addressesWith = onUpdate =>
                new VSRepoPrisma7Adapter<AddressRow>(prisma, {
                    modelName: "address",
                    pkName: "id",
                    relations: { user: { mode: "oto", pk: "id", fkHere: "userId", onUpdate } },
                    logLevel: VSLogLevel.NONE,
                });

            addressesOmitPk = new VSRepoPrisma7Adapter<AddressRow>(prisma, {
                modelName: "address",
                pkName: "id",
                relations: addressRelations,
                allowOmitPk: true,
                logLevel: VSLogLevel.NONE,
            });
        });

        afterAll(async () => {
            await prisma?.$disconnect();
        });

        beforeEach(async () => {
            await prisma.address.deleteMany();
            await prisma.post.deleteMany();
            await prisma.tag.deleteMany();
            await prisma.user.deleteMany();
        });

        /** Seeds straight through Prisma, so the adapter under test is never used to prepare data. */
        function seedUser(data: Record<string, unknown> = {}): Promise<UserRow> {
            sequence++;
            return prisma.user.create({ data: { email: `user${sequence}@mail.com`, ...data } });
        }

        function seedPost(authorId: number, data: Record<string, unknown> = {}): Promise<PostRow> {
            sequence++;
            return prisma.post.create({ data: { title: `post ${sequence}`, authorId, ...data } });
        }

        /** Alice(10) Bob(20) Carol(30) Dave(40, bonus 5) Eve(50, no name). */
        async function seedDirectory(): Promise<Record<string, UserRow>> {
            const alice = await seedUser({ name: "Alice", email: "alice@mail.com", balance: 10 });
            const bob = await seedUser({ name: "Bob", email: "bob@mail.com", balance: 20 });
            const carol = await seedUser({ name: "Carol", email: "carol@mail.com", balance: 30 });
            const dave = await seedUser({ name: "Dave", email: "dave@mail.com", balance: 40, bonusPoints: 5 });
            const eve = await seedUser({ email: "eve@mail.com", balance: 50 });

            return { alice, bob, carol, dave, eve };
        }

        const names = (rows: Array<{ name: string | null }>) => rows.map(r => r.name).sort(compareText);

        describe("provider detection", () => {
            it(`should detect '${config.provider}' from the Prisma Client`, () => {
                expect(users.getPlaceholder(0)).toBe(placeholder(0));
                expect(users.getPlaceholder(2)).toBe(placeholder(2));
            });

            it("should expose the pk name and the underlying client", () => {
                expect(users.getPkName()).toBe("id");
                expect(users.getDbClient()).toBe(prisma);
            });
        });

        describe("getEntityFields", () => {
            it("should describe the model from the runtime data model of the real client", () => {
                const fields = users.getEntityFields();

                expect(fields.scalarFields).toEqual(
                    expect.arrayContaining(["id", "email", "name", "balance", "bonusPoints"]),
                );
                expect(fields.scalarFields).not.toContain("posts");
                expect(fields.scalarFields).not.toContain("address");

                expect(Object.keys(fields.relations ?? {}).sort()).toEqual(["address", "posts"]);
                expect(fields.relations?.posts?.kind).toBe("to-many");
                expect(fields.relations?.address?.kind).toBe("to-one");
            });

            it("should list the scalar fields of the related model, FK included and relations left out", () => {
                const postFields = users.getEntityFields().relations?.posts?.scalarFields?.();

                expect(postFields).toEqual(expect.arrayContaining(["id", "title", "authorId"]));
                expect(postFields).not.toContain("author");
                expect(postFields).not.toContain("tags");
            });

            it("should describe the relations of an adapter without a relations config, with the cardinality only if the client has it", () => {
                const unconfigured = new VSRepoPrisma7Adapter<UserRow>(prisma, {
                    modelName: "user",
                    pkName: "id",
                    logLevel: VSLogLevel.NONE,
                });
                const relations = unconfigured.getEntityFields().relations;

                expect(Object.keys(relations ?? {}).sort()).toEqual(["address", "posts"]);
                expect(relations?.posts?.scalarFields?.()).toEqual(expect.arrayContaining(["id", "title", "authorId"]));
                // `isList` is stripped by the `prisma-client` generator: left out, never guessed.
                expect([undefined, "to-many"]).toContain(relations?.posts?.kind);
                expect([undefined, "to-one"]).toContain(relations?.address?.kind);
            });

            it("should handle the circular relations of the other models", () => {
                const relations = posts.getEntityFields().relations;

                expect(relations?.author?.kind).toBe("to-one");
                expect(relations?.author?.scalarFields?.()).toContain("email");
                expect(relations?.tags?.kind).toBe("to-many");
                expect(addresses.getEntityFields().relations?.user?.kind).toBe("to-one");
            });
        });

        describe("reads", () => {
            it("should create a record and apply database defaults", async () => {
                const created = await users.create({ email: "john@mail.com", name: "John" });

                expect(created.id).toEqual(expect.any(Number));
                expect(created).toMatchObject({ email: "john@mail.com", name: "John", balance: 0, bonusPoints: null });
            });

            it("should find one by pk and return null when it does not exist", async () => {
                const john = await seedUser({ name: "John" });

                await expect(users.findOne({ id: john.id })).resolves.toMatchObject({ name: "John" });
                await expect(users.findOne({ id: john.id + 9999 })).resolves.toBeNull();
            });

            it("should throw NOT_FOUND on findOneOrThrow when nothing matches", async () => {
                await expect(users.findOneOrThrow({ email: "nobody@mail.com" })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_FOUND,
                });
            });

            it("should find many, count and check existence", async () => {
                await seedDirectory();

                await expect(users.findMany()).resolves.toHaveLength(5);
                await expect(users.count()).resolves.toBe(5);
                await expect(users.count({ balance: { gte: 30 } })).resolves.toBe(3);
                await expect(users.exists({ email: "alice@mail.com" })).resolves.toBe(true);
                await expect(users.exists({ email: "nobody@mail.com" })).resolves.toBe(false);
            });

            it("should only return the selected fields", async () => {
                await seedUser({ name: "John", email: "john@mail.com" });

                const [row] = await users.findMany({}, { select: { id: true, name: true } });

                expect(Object.keys(row!).sort(compareText)).toEqual(["id", "name"]);
            });

            it("should order and paginate", async () => {
                await seedDirectory();

                const page = await users.findMany(
                    { name: { not: null } },
                    {
                        order: { balance: "DESC" },
                        pagination: { offset: 1, limit: 2 },
                    },
                );

                expect(page.map(u => u.name)).toEqual(["Carol", "Bob"]);
            });

            it("should order by several fields", async () => {
                await seedUser({ name: "B", email: "b1@mail.com", balance: 1 });
                await seedUser({ name: "A", email: "a2@mail.com", balance: 1 });
                await seedUser({ name: "C", email: "c3@mail.com", balance: 0 });

                const rows = await users.findMany({}, { order: [{ balance: "asc" }, { name: "desc" }] });

                expect(rows.map(r => r.name)).toEqual(["C", "B", "A"]);
            });

            it("should order by several fields of the same object", async () => {
                await seedUser({ name: "B", email: "b1@mail.com", balance: 1 });
                await seedUser({ name: "A", email: "a2@mail.com", balance: 1 });
                await seedUser({ name: "C", email: "c3@mail.com", balance: 0 });

                const rows = await users.findMany({}, { order: { balance: "asc", name: "desc" } });

                expect(rows.map(r => r.name)).toEqual(["C", "B", "A"]);
            });

            it("should include relations", async () => {
                const john = await seedUser({
                    name: "John",
                    address: { create: { street: "Rua A", city: "Aracaju", country: "BR" } },
                });
                await seedPost(john.id, { title: "first" });

                const found = await users.findOne(
                    { id: john.id },
                    {
                        relations: { posts: true, address: true },
                    },
                );

                expect(found!.posts).toHaveLength(1);
                expect(found!.address).toMatchObject({ street: "Rua A" });
            });

            it("should include nested relations", async () => {
                const john = await seedUser({ name: "John" });
                const post = await seedPost(john.id);
                await prisma.tag.create({ data: { name: "ts", posts: { connect: { id: post.id } } } });

                const found = await users.findOne({ id: john.id }, { relations: { posts: { tags: true } } });

                expect(found!.posts![0]!.tags).toHaveLength(1);
            });
        });

        describe("relationsOptions", () => {
            const titles = (rows: Array<{ title: string }> | undefined) => (rows ?? []).map(r => r.title);

            /** John with posts a..e (b is the only unpublished one), created in this order. */
            async function seedJohnWithPosts(): Promise<UserRow> {
                const john = await seedUser({ name: "John" });

                for (const [title, published] of [
                    ["a", true],
                    ["b", false],
                    ["c", true],
                    ["d", true],
                    ["e", true],
                ] as const) {
                    await seedPost(john.id, { title, published });
                }

                return john;
            }

            it("should filter the loaded to-many relation with where", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    { relations: { posts: true }, relationsOptions: { posts: { where: { published: true } } } },
                );

                expect(titles(found!.posts).sort()).toEqual(["a", "c", "d", "e"]);
            });

            it("should order the loaded to-many relation", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    { relations: { posts: true }, relationsOptions: { posts: { order: { title: "desc" } } } },
                );

                expect(titles(found!.posts)).toEqual(["e", "d", "c", "b", "a"]);
            });

            it("should order the loaded to-many relation by several fields of the same object", async () => {
                const john = await seedUser({ name: "John" });
                await seedPost(john.id, { title: "b", content: "1" });
                await seedPost(john.id, { title: "a", content: "1" });
                await seedPost(john.id, { title: "c", content: "0" });

                const found = await users.findOne(
                    { id: john.id },
                    {
                        relations: { posts: true },
                        relationsOptions: { posts: { order: { content: "asc", title: "desc" } } },
                    },
                );

                expect(titles(found!.posts)).toEqual(["c", "b", "a"]);
            });

            it("should paginate the loaded to-many relation", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    {
                        relations: { posts: true },
                        relationsOptions: { posts: { order: { title: "asc" }, pagination: { offset: 1, limit: 2 } } },
                    },
                );

                expect(titles(found!.posts)).toEqual(["b", "c"]);
            });

            it("should combine where, order and pagination", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    {
                        relations: { posts: true },
                        relationsOptions: {
                            posts: {
                                where: { published: true },
                                order: { title: "desc" },
                                pagination: { offset: 1, limit: 2 },
                            },
                        },
                    },
                );

                expect(titles(found!.posts)).toEqual(["d", "c"]);
            });

            it("should paginate per parent record", async () => {
                const alice = await seedUser({ name: "Alice" });
                const bob = await seedUser({ name: "Bob" });
                await seedPost(alice.id, { title: "a1" });
                await seedPost(alice.id, { title: "a2" });
                await seedPost(bob.id, { title: "b1" });
                await seedPost(bob.id, { title: "b2" });

                const found = await users.findMany(
                    {},
                    {
                        relations: { posts: true },
                        relationsOptions: { posts: { order: { title: "asc" }, pagination: { limit: 1 } } },
                    },
                );

                const byName = Object.fromEntries(found.map(u => [u.name, titles(u.posts)]));
                expect(byName).toEqual({ Alice: ["a1"], Bob: ["b1"] });
            });

            it("should keep the parent records whose related records don't match the where", async () => {
                const john = await seedUser({ name: "John" });
                const mary = await seedUser({ name: "Mary" });
                await seedPost(john.id, { title: "a", published: true });
                await seedPost(mary.id, { title: "b", published: false });

                const found = await users.findMany(
                    {},
                    { relations: { posts: true }, relationsOptions: { posts: { where: { published: true } } } },
                );

                const byName = Object.fromEntries(found.map(u => [u.name, titles(u.posts)]));
                expect(byName).toEqual({ John: ["a"], Mary: [] });
            });

            it("should apply the options of nested relations", async () => {
                const john = await seedUser({ name: "John" });
                const a = await seedPost(john.id, { title: "a", published: true });
                const b = await seedPost(john.id, { title: "b", published: false });
                const c = await seedPost(john.id, { title: "c", published: true });
                await prisma.tag.create({
                    data: { name: "ts", posts: { connect: [{ id: a.id }, { id: b.id }, { id: c.id }] } },
                });
                await prisma.tag.create({ data: { name: "js", posts: { connect: [{ id: a.id }] } } });

                const found = await users.findOne(
                    { id: john.id },
                    {
                        relations: { posts: { tags: true } },
                        relationsOptions: {
                            posts: {
                                where: { published: true },
                                order: { title: "asc" },
                                relationsOptions: { tags: { where: { name: "ts" } } },
                            },
                        },
                    },
                );

                expect(found!.posts!.map(p => [p.title, p.tags!.map(t => t.name)])).toEqual([
                    ["a", ["ts"]],
                    ["c", ["ts"]],
                ]);
            });

            it("should apply the options to relations selected with select", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    {
                        select: { id: true, posts: { title: true } },
                        relationsOptions: {
                            posts: { where: { published: true }, order: { title: "desc" }, pagination: { limit: 2 } },
                        },
                    },
                );

                expect(found!.posts).toEqual([{ title: "e" }, { title: "d" }]);
            });

            it("should apply the options to a relation selected with `true`", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    {
                        select: { id: true, posts: true },
                        relationsOptions: { posts: { order: { title: "asc" }, pagination: { limit: 2 } } },
                    },
                );

                expect(titles(found!.posts)).toEqual(["a", "b"]);
            });

            it("should ignore the options of relations that are not being loaded", async () => {
                const john = await seedJohnWithPosts();

                const found = await users.findOne(
                    { id: john.id },
                    { relations: { address: true }, relationsOptions: { posts: { pagination: { limit: 1 } } } },
                );

                expect(found).toMatchObject({ id: john.id, address: null });
                expect(found!.posts).toBeUndefined();
            });

            it("should not change the parent records returned by the top-level where, order and pagination", async () => {
                const alice = await seedUser({ name: "Alice" });
                const bob = await seedUser({ name: "Bob" });
                const carol = await seedUser({ name: "Carol" });
                for (const user of [alice, bob, carol]) await seedPost(user.id, { title: `${user.name}-1` });

                const found = await users.findMany(
                    {},
                    {
                        relations: { posts: true },
                        relationsOptions: { posts: { where: { title: { endsWith: "-1" } } } },
                        order: { name: "desc" },
                        pagination: { offset: 1, limit: 1 },
                    },
                );

                expect(found.map(u => u.name)).toEqual(["Bob"]);
                expect(titles(found[0]!.posts)).toEqual(["Bob-1"]);
            });

            it("should filter an optional to-one relation with where, leaving it null when it doesn't match", async () => {
                await seedUser({
                    name: "John",
                    address: { create: { street: "Rua A", city: "Aracaju", country: "BR" } },
                });
                await seedUser({
                    name: "Mary",
                    address: { create: { street: "Rua B", city: "Recife", country: "BR" } },
                });

                const found = await users.findMany(
                    {},
                    {
                        relations: { address: true },
                        relationsOptions: { address: { where: { city: "Aracaju" } } },
                    },
                );

                const byName = Object.fromEntries(found.map(u => [u.name, u.address?.city ?? null]));
                expect(byName).toEqual({ John: "Aracaju", Mary: null });
            });

            it("should apply the options when the read options come from a write", async () => {
                const john = await seedUser({ name: "John" });
                await seedPost(john.id, { title: "a", published: true });
                await seedPost(john.id, { title: "b", published: false });

                const updated = await users.update(
                    { id: john.id },
                    { name: "Johnny" },
                    { relations: { posts: true }, relationsOptions: { posts: { where: { published: false } } } },
                );

                expect(updated.name).toBe("Johnny");
                expect(titles(updated.posts)).toEqual(["b"]);
            });

            if (capabilities.insensitiveMode) {
                it("should translate ignoreCase in the where of a relation", async () => {
                    const john = await seedJohnWithPosts();

                    const found = await users.findOne(
                        { id: john.id },
                        {
                            relations: { posts: true },
                            relationsOptions: { posts: { where: { title: { equals: "A", ignoreCase: true } } } },
                        },
                    );

                    expect(titles(found!.posts)).toEqual(["a"]);
                });
            } else {
                it("should reject ignoreCase in the where of a relation with NOT_SUPPORTED", async () => {
                    const john = await seedJohnWithPosts();

                    await expect(
                        users.findOne(
                            { id: john.id },
                            {
                                relations: { posts: true },
                                relationsOptions: { posts: { where: { title: { equals: "A", ignoreCase: true } } } },
                            },
                        ),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.NOT_SUPPORTED });
                });
            }
        });

        describe("soft delete in loaded relations", () => {
            /** `writeRelations` is the `relations` of the constructor of the `user` adapter. */
            const createRepositories = (
                config: {
                    user?: VSRepoRelationsConfig<UserRow>;
                    post?: VSRepoRelationsConfig<PostRow>;
                } = {},
                writeRelations?: AdapterRelations<UserRow>,
            ) => {
                const adapterConfig = { pkName: "id", logLevel: VSLogLevel.NONE } as const;

                // Only has to be registered, so `address` can be filtered
                new AddressRepository(
                    new VSRepoPrisma7Adapter<AddressRow>(prisma, { ...adapterConfig, modelName: "address" }),
                );

                return {
                    userRepository: new UserRepository(
                        new VSRepoPrisma7Adapter<UserRow>(prisma, {
                            ...adapterConfig,
                            modelName: "user",
                            relations: writeRelations,
                        }),
                        config.user,
                    ),
                    postRepository: new PostRepository(
                        new VSRepoPrisma7Adapter<PostRow>(prisma, { ...adapterConfig, modelName: "post" }),
                        config.post,
                    ),
                };
            };

            const active = { posts: { see: "active" }, address: { see: "active" } } as const;

            const loadPosts = (see: SeeMode): MethodOptions<UserRow> => ({
                relations: { posts: true },
                relationsOptions: { posts: { see } },
            });

            const titlesOf = (user: UserRow | null) => user!.posts!.map(p => p.title).sort(compareText);

            /** Titles of every stored post, without any filter. */
            const storedTitles = async () =>
                (await prisma.post.findMany()).map((p: PostRow) => p.title).sort(compareText);

            // Ana has "Alpha" and "beta" (soft-deleted) and a soft-deleted address; Bob has "Gamma" and an active address
            beforeEach(async () => {
                const address = { street: "Rua A", country: "BR" };
                const deletedAt = new Date();
                const ana = await seedUser({
                    name: "Ana",
                    address: { create: { ...address, city: "Aracaju", deletedAt } },
                });
                const bob = await seedUser({ name: "Bob", address: { create: { ...address, city: "Recife" } } });

                await seedPost(ana.id, { title: "Alpha" });
                await seedPost(ana.id, { title: "beta", deletedAt });
                await seedPost(bob.id, { title: "Gamma" });
            });

            it("should load every related record by default", async () => {
                const { userRepository } = createRepositories();

                const ana = await userRepository.findOne(
                    { name: "Ana" },
                    { relations: { posts: true, address: true } },
                );

                expect(titlesOf(ana)).toEqual(["Alpha", "beta"]);
                expect(ana!.address!.city).toBe("Aracaju");
            });

            it("should apply relationsConfig without touching the parents", async () => {
                const { userRepository } = createRepositories({ user: active });

                const result = await userRepository.find(
                    {},
                    { relations: { posts: true, address: true }, order: { name: "asc" } },
                );

                expect(result.map(u => [u.name, titlesOf(u), u.address?.city ?? null])).toEqual([
                    ["Ana", ["Alpha"], null],
                    ["Bob", ["Gamma"], "Recife"],
                ]);
            });

            it("should let the call override relationsConfig", async () => {
                const { userRepository } = createRepositories({ user: active });
                const titles = async (see: SeeMode) =>
                    titlesOf(await userRepository.findOne({ name: "Ana" }, loadPosts(see)));

                expect(await titles("active")).toEqual(["Alpha"]);
                expect(await titles("removed")).toEqual(["beta"]);
                expect(await titles("all")).toEqual(["Alpha", "beta"]);
            });

            it("should apply to the relations loaded through select", async () => {
                const { userRepository } = createRepositories({ user: active });

                const ana = await userRepository.findOne(
                    { name: "Ana" },
                    { select: { name: true, posts: { title: true }, address: { city: true } } },
                );

                expect(ana).toEqual({ name: "Ana", posts: [{ title: "Alpha" }], address: null });
            });

            it("should be combined with the where, order and pagination of the relation", async () => {
                const { userRepository } = createRepositories({ user: active });
                const ana = await userRepository.findOne({ name: "Ana" });

                for (const title of ["a1", "a2"]) await seedPost(ana!.id, { title, content: "extra" });
                await seedPost(ana!.id, { title: "a3", content: "extra", deletedAt: new Date() });

                const result = await userRepository.findOne(
                    { name: "Ana" },
                    {
                        relations: { posts: true },
                        // "a3" would be the first one if it wasn't soft-deleted
                        relationsOptions: {
                            posts: { where: { content: "extra" }, order: { title: "desc" }, pagination: { limit: 1 } },
                        },
                    },
                );

                expect(titlesOf(result)).toEqual(["a2"]);
            });

            it("should apply the relationsConfig of the related repository to a nested relation", async () => {
                const { postRepository } = createRepositories({ user: active });

                const alpha = await postRepository.findOne(
                    { title: "Alpha" },
                    { relations: { author: { posts: true } } },
                );

                expect(alpha!.author!.name).toBe("Ana");
                expect(titlesOf(alpha!.author!)).toEqual(["Alpha"]);
            });

            it("should load the hidden records in merge() unless applyOnMerge is on", async () => {
                const merge = async (applyOnMerge?: boolean) => {
                    const { userRepository } = createRepositories({
                        user: { posts: { see: "active", applyOnMerge } },
                    });

                    return titlesOf(
                        await userRepository.merge({ name: "Ana" }, { name: "x" }, { relations: { posts: true } }),
                    );
                };

                expect(await merge()).toEqual(["Alpha", "beta"]);
                expect(await merge(true)).toEqual(["Alpha"]);
            });

            if (capabilities.returningMany) {
                it("should return the records of softDeleteManyReturning and restoreManyReturning", async () => {
                    const { postRepository } = createRepositories();
                    const where = { title: { in: ["Alpha", "beta"] } };
                    const titles = (found: PostRow[]) => found.map(p => p.title).sort(compareText);

                    const removed = await postRepository.softDeleteManyReturning(where, { see: "active" });
                    expect(titles(removed)).toEqual(["Alpha"]);
                    expect(removed[0]!.deletedAt).toBeInstanceOf(Date);

                    expect(titles(await postRepository.softDeleteManyReturning(where))).toEqual(["Alpha", "beta"]);
                    expect(await postRepository.count()).toBe(1);

                    const restored = await postRepository.restoreManyReturning(
                        {},
                        { see: "removed", relations: { author: true } },
                    );
                    expect(titles(restored)).toEqual(["Alpha", "beta"]);
                    expect(restored.every(p => p.deletedAt === null && p.author?.name === "Ana")).toBe(true);
                    expect(await postRepository.count()).toBe(3);
                });
            } else {
                it("should reject softDeleteManyReturning with NOT_SUPPORTED without writing anything", async () => {
                    const { postRepository } = createRepositories();

                    await expect(postRepository.softDeleteManyReturning({})).rejects.toMatchObject({
                        code: AdapterErrorCode.NOT_SUPPORTED,
                    });
                    expect(await postRepository.count()).toBe(2);
                });
            }

            it("should not replace a filter on the soft-delete field", async () => {
                const { postRepository } = createRepositories();
                const old = { deletedAt: { lte: new Date(Date.now() + 60_000) } };

                expect(await postRepository.count(old)).toBe(0);
                expect(await postRepository.count(old, { see: "removed" })).toBe(1);
                expect(await postRepository.deleteMany(old)).toBe(0);
                expect(await storedTitles()).toEqual(["Alpha", "beta", "Gamma"]);
                expect(await postRepository.deleteMany(old, { see: "all" })).toBe(1);
                expect(await storedTitles()).toEqual(["Alpha", "Gamma"]);
            });

            it("should write by a unique field together with the soft-delete filter", async () => {
                const { postRepository } = createRepositories();
                const { id, authorId } = (await postRepository.findOne({ title: "Alpha" }))!;
                const { id: removedId } = (await postRepository.findOne({ title: "beta" }, { see: "all" }))!;

                expect((await postRepository.patch(id, { title: "a1" })).title).toBe("a1");
                expect((await postRepository.upsert({ id }, { title: "new", authorId }, { title: "a2" })).title).toBe(
                    "a2",
                );
                await expect(postRepository.patch(removedId, { title: "b1" })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_FOUND,
                });
                expect((await postRepository.remove(id)).title).toBe("a2");
                expect(await storedTitles()).toEqual(["beta", "Gamma"]);
            });

            it("should ignore the soft-deleted records in the relation filters", async () => {
                const { userRepository } = createRepositories({ user: active });
                const find = async (where: VSRepoWhere<UserRow>, options?: MethodOptions<UserRow>) =>
                    names(await userRepository.find(where, options));
                const all = { relationsOptions: { posts: { whereSee: "all" }, address: { whereSee: "all" } } } as const;

                expect(await find({ posts: { _some: { title: "beta" } } })).toEqual([]);
                expect(await find({ posts: { _some: { title: "beta" } } }, all)).toEqual(["Ana"]);
                expect(await find({ posts: { _none: { title: "beta" } } })).toEqual(["Ana", "Bob"]);
                expect(await find({ posts: { _every: { title: "Alpha" } } })).toEqual(["Ana"]);
                expect(await find({ posts: { _every: { title: "Alpha" } } }, all)).toEqual([]);
                expect(await find({ address: { _with: {} } })).toEqual(["Bob"]);
                expect(await find({ address: { _without: {} } })).toEqual(["Ana"]);
                expect(await find({ address: { _with: { city: "Aracaju" } } }, all)).toEqual(["Ana"]);
            });

            it("should ignore the soft-deleted records in the relation filters of count and updateMany", async () => {
                const { userRepository } = createRepositories({ user: active });

                expect(await userRepository.count({ address: { _with: {} } })).toBe(1);
                expect(
                    await userRepository.count(
                        { address: { _with: {} } },
                        { relationsOptions: { address: { whereSee: "all" } } },
                    ),
                ).toBe(2);
                expect(await userRepository.updateMany({ address: { _without: {} } }, { balance: 99 })).toBe(1);
                expect((await userRepository.findOne({ name: "Ana" }))!.balance).toBe(99);
            });

            it("should filter by a relation and load it with different visibilities", async () => {
                const { userRepository } = createRepositories();

                const ana = await userRepository.findOne(
                    { posts: { _some: { title: "beta" } } },
                    { relations: { posts: true }, relationsOptions: { posts: { see: "active", whereSee: "all" } } },
                );

                expect(titlesOf(ana)).toEqual(["Alpha"]);
            });

            describe("saving a record loaded with hidden relations", () => {
                /** Loads Ana with only the active records of `relation`, changes her name and saves her. */
                const loadAndSave = async (
                    relation: "posts" | "address",
                    writeRelations?: AdapterRelations<UserRow>,
                ) => {
                    const { userRepository } = createRepositories({ user: active }, writeRelations);
                    const ana = await userRepository.findOne({ name: "Ana" }, { relations: { [relation]: true } });

                    await userRepository.save({ ...ana!, name: "Ana Maria" });
                };

                const storedAna = () =>
                    prisma.user.findFirst({ where: { name: { startsWith: "Ana" } }, include: { address: true } });

                it("should keep the hidden records of a relation that isn't configured for writes", async () => {
                    await loadAndSave("address");

                    expect(await storedAna()).toMatchObject({ name: "Ana Maria", address: { city: "Aracaju" } });
                });

                it("should keep the hidden records of a to-many relation with the default onUpdate", async () => {
                    await loadAndSave("posts", { posts: { mode: "otm", pk: "id", fkThere: "authorId" } });

                    expect((await storedAna()).name).toBe("Ana Maria");
                    expect(await storedTitles()).toEqual(["Alpha", "beta", "Gamma"]);
                });

                it("should delete the hidden records of a to-many relation with onUpdate 'set'", async () => {
                    await loadAndSave("posts", {
                        posts: { mode: "otm", pk: "id", fkThere: "authorId", onUpdate: "set" },
                    });

                    expect(await storedTitles()).toEqual(["Alpha", "Gamma"]);
                });

                it("should unlink, without deleting, the hidden records of a many-to-many relation with onUpdate 'set'", async () => {
                    const gamma = await prisma.post.findFirst({ where: { title: "Gamma" } });
                    const tag = await prisma.tag.create({ data: { name: "t", posts: { connect: { id: gamma.id } } } });

                    // What a `see` that hides the tag leaves in the loaded record
                    await posts.save({ id: gamma.id, title: "Gamma", authorId: gamma.authorId, tags: [] });

                    const stored = await prisma.tag.findUnique({ where: { id: tag.id }, include: { posts: true } });
                    expect(stored).toMatchObject({ name: "t", posts: [] });
                });

                it("should reject the disconnect of a hidden to-one relation whose FK is required", async () => {
                    await expect(
                        loadAndSave("address", { address: { mode: "oto", pk: "id", fkThere: "userId" } }),
                    ).rejects.toBeInstanceOf(VSRepoAdapterError);

                    expect(await storedAna()).toMatchObject({ name: "Ana", address: { city: "Aracaju" } });
                });

                describe("keeping the hidden records", () => {
                    const destructive: AdapterRelations<UserRow> = {
                        posts: { mode: "otm", pk: "id", fkThere: "authorId", onUpdate: "set" },
                        address: { mode: "oto", pk: "id", fkThere: "userId", onDisconnect: "delete" },
                    };

                    /** Ana as a client that only sees the active records sends her back. */
                    const editedByClient = async (relation: "posts" | "address") => {
                        const { userRepository } = createRepositories({ user: active }, destructive);
                        const ana = await userRepository.findOne({ name: "Ana" }, { relations: { [relation]: true } });

                        return { ...(JSON.parse(JSON.stringify(ana)) as UserRow), name: "Ana Maria" };
                    };

                    it("should keep them in a list merged with the 'to-many' strategy", async () => {
                        const { userRepository } = createRepositories({ user: active }, destructive);
                        const { id, name, posts: received } = await editedByClient("posts");
                        expect(received!.map(p => p.title)).toEqual(["Alpha"]);

                        const merged = await userRepository.combine(
                            id,
                            { name, posts: received!.map(p => ({ id: p.id, title: "Alpha 2" })) },
                            {
                                relations: { posts: true },
                                mergeConfig: { fields: { posts: { strategy: "to-many", pk: "id" } } },
                            },
                        );
                        await userRepository.save(merged!);

                        expect((await storedAna()).name).toBe("Ana Maria");
                        expect(await storedTitles()).toEqual(["Alpha 2", "beta", "Gamma"]);
                    });

                    it("should keep a to-one relation merged with nullBehavior 'ignore'", async () => {
                        const { userRepository } = createRepositories({ user: active }, destructive);
                        const { id, name, address } = await editedByClient("address");
                        expect(address).toBeNull();

                        const merged = await userRepository.combine(
                            id,
                            { name, address },
                            { relations: { address: true }, mergeConfig: { nullBehavior: "ignore" } },
                        );
                        await userRepository.save(merged!);

                        expect(await storedAna()).toMatchObject({ name: "Ana Maria", address: { city: "Aracaju" } });
                    });

                    it("should only delete the item removed from a list loaded with see 'all'", async () => {
                        const { userRepository } = createRepositories({ user: active }, destructive);
                        const ana = (await userRepository.findOne({ name: "Ana" }, loadPosts("all")))!;

                        ana.posts = ana.posts!.filter(p => p.title !== "Alpha");
                        await userRepository.save(ana);

                        expect(await storedTitles()).toEqual(["beta", "Gamma"]);
                    });
                });

                it("should delete a hidden to-one relation with onDisconnect 'delete'", async () => {
                    await loadAndSave("address", {
                        address: { mode: "oto", pk: "id", fkThere: "userId", onDisconnect: "delete" },
                    });

                    expect(await storedAna()).toMatchObject({ name: "Ana Maria", address: null });
                });
            });
        });

        describe("where operators", () => {
            beforeEach(async () => {
                await seedDirectory();
            });

            it("should treat empty filters and null values as the contract says", async () => {
                const find = async (where: VSRepoWhere<UserRow>) => names(await users.findMany(where));
                const all = await find({});

                expect(await find({ NOT: {} })).toEqual(all);
                expect(await find({ OR: [] })).toEqual([]);
                expect(await find({ OR: [{}] })).toEqual([]);
                expect(await find({ OR: [{ AND: [{}] }] })).toEqual([]);
                expect(await find({ NOT: { AND: [{}] } })).toEqual(all);
                expect(await find({ OR: [{ posts: { _every: {} } }] })).toEqual(all);
                expect(await find({ NOT: { posts: { _every: {} } } })).toEqual([]);
                expect(await find({ AND: [{ OR: [] }, { name: "Alice" }] })).toEqual([]);
                expect(await find({ OR: [], name: "Alice" })).toEqual([]);
                expect(await find({ OR: { name: "Alice" } })).toEqual(["Alice"]);
                expect(await find({ id: { not: { between: [-2, -1] } } })).toEqual(all);
                expect(await find({ name: { not: { not: "Alice" } } })).toEqual(["Alice"]);
                expect(await find({ OR: [{}, { name: undefined }, { name: "Alice" }] })).toEqual(["Alice"]);

                const { id: authorId } = (await users.findOne({ name: "Alice" }))!;
                await posts.create({ title: "no content", content: null, authorId });
                const every = (content: VSRepoFieldWhere<string | null>) =>
                    users.exists({ id: authorId, posts: { _every: { content } } });

                expect(await every({ startsWith: "x" })).toBe(true);
                expect(await every({ startsWith: "x", not: null })).toBe(false);
            });

            it("should match equality, in and notIn", async () => {
                expect(names(await users.findMany({ name: "Alice" }))).toEqual(["Alice"]);
                expect(names(await users.findMany({ name: { in: ["Alice", "Bob"] } }))).toEqual(["Alice", "Bob"]);
                expect(names(await users.findMany({ balance: { notIn: [10, 20, 30, 40] } }))).toEqual([null]);
            });

            it("should compare numbers", async () => {
                expect(names(await users.findMany({ balance: { gt: 40 } }))).toEqual([null]);
                expect(names(await users.findMany({ balance: { lt: 20 } }))).toEqual(["Alice"]);
                expect(names(await users.findMany({ balance: { gte: 40 } }))).toEqual(["Dave", null]);
                expect(names(await users.findMany({ balance: { lte: 20 } }))).toEqual(["Alice", "Bob"]);
            });

            it("should match between (inclusive)", async () => {
                expect(names(await users.findMany({ balance: { between: [20, 40] } }))).toEqual([
                    "Bob",
                    "Carol",
                    "Dave",
                ]);
            });

            it("should match string operators", async () => {
                expect(names(await users.findMany({ name: { contains: "ar" } }))).toEqual(["Carol"]);
                expect(names(await users.findMany({ name: { startsWith: "Da" } }))).toEqual(["Dave"]);
                expect(names(await users.findMany({ name: { endsWith: "ob" } }))).toEqual(["Bob"]);
            });

            it("should match null and not null", async () => {
                expect(await users.findMany({ name: null })).toHaveLength(1);
                expect(await users.findMany({ name: { not: null } })).toHaveLength(4);
                expect(names(await users.findMany({ bonusPoints: { not: null } }))).toEqual(["Dave"]);
            });

            it("should match not with a value and with a nested operator", async () => {
                expect(await users.findMany({ name: { not: "Alice" } })).toHaveLength(3);
                expect(names(await users.findMany({ name: { not: { startsWith: "A" } } }))).toEqual([
                    "Bob",
                    "Carol",
                    "Dave",
                ]);
            });

            it("should combine AND, OR and NOT", async () => {
                const or = await users.findMany({ OR: [{ name: "Alice" }, { balance: { gte: 50 } }] });
                const and = await users.findMany({ AND: [{ balance: { gt: 10 } }, { balance: { lt: 40 } }] });
                const not = await users.findMany({ NOT: { balance: { gt: 20 } } });

                expect(names(or)).toEqual(["Alice", null]);
                expect(names(and)).toEqual(["Bob", "Carol"]);
                expect(names(not)).toEqual(["Alice", "Bob"]);
            });

            it("should reject the unsupported 'like' operator before touching the database", async () => {
                await expect(users.findMany({ name: { like: "A%" } })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_SUPPORTED,
                });
            });

            it("should filter by to-many relations (_some/_none/_every)", async () => {
                const alice = (await users.findOne({ name: "Alice" }))!;
                const bob = (await users.findOne({ name: "Bob" }))!;
                await seedPost(alice.id, { title: "hello", published: true });
                await seedPost(alice.id, { title: "draft", published: false });
                await seedPost(bob.id, { title: "bye", published: true });

                const some = await users.findMany({ posts: { _some: { title: "draft" } } });
                const none = await users.findMany({ posts: { _none: {} } });
                const every = await users.findMany({
                    AND: [{ posts: { _some: {} } }, { posts: { _every: { published: true } } }],
                });

                expect(names(some)).toEqual(["Alice"]);
                expect(names(none)).toEqual(["Carol", "Dave", null]);
                expect(names(every)).toEqual(["Bob"]);
            });

            it("should filter by to-one relations (_with/_without)", async () => {
                const carol = (await users.findOne({ name: "Carol" }))!;
                await prisma.address.create({
                    data: { street: "Rua A", city: "Aracaju", country: "BR", userId: carol.id },
                });

                const withAddress = await users.findMany({ address: { _with: { city: "Aracaju" } } });
                const withoutAracaju = await users.findMany({ address: { _without: { city: "Aracaju" } } });

                expect(names(withAddress)).toEqual(["Carol"]);
                expect(withoutAracaju).toHaveLength(4);
            });

            it("should apply operators inside relation filters", async () => {
                const alice = (await users.findOne({ name: "Alice" }))!;
                await seedPost(alice.id, { title: "Hello World" });

                const found = await users.findMany({ posts: { _some: { title: { startsWith: "Hello" } } } });

                expect(names(found)).toEqual(["Alice"]);
            });

            it("should apply AND, OR and NOT inside to-many filters", async () => {
                const alice = (await users.findOne({ name: "Alice" }))!;
                const bob = (await users.findOne({ name: "Bob" }))!;
                const carol = (await users.findOne({ name: "Carol" }))!;
                await seedPost(alice.id, { title: "a1", published: true });
                await seedPost(alice.id, { title: "a2", published: false, deletedAt: new Date() });
                await seedPost(bob.id, { title: "b1", published: true });
                await seedPost(bob.id, { title: "b2", published: false });
                await seedPost(carol.id, { title: "c1", published: false, deletedAt: new Date() });

                const find = async (where: VSRepoWhere<PostRow>, operator: "_some" | "_every" | "_none") =>
                    names(await users.findMany({ posts: { [operator]: where } }));

                expect(await find({ OR: [{ title: "a1" }, { title: "c1" }] }, "_some")).toEqual(["Alice", "Carol"]);
                expect(await find({ OR: [{ title: "a1" }, { title: "c1" }] }, "_none")).toEqual(["Bob", "Dave", null]);
                expect(await find({ AND: [{ published: false }, { deletedAt: null }] }, "_some")).toEqual(["Bob"]);
                expect(await find({ NOT: { published: true } }, "_none")).toEqual(["Dave", null]);
                expect(await find({ NOT: [{ title: "b1" }, { title: "b2" }] }, "_every")).toEqual([
                    "Alice",
                    "Carol",
                    "Dave",
                    null,
                ]);
                // Every post that isn't soft-deleted is published
                expect(await find({ OR: [{ published: true }, { deletedAt: { not: null } }] }, "_every")).toEqual([
                    "Alice",
                    "Carol",
                    "Dave",
                    null,
                ]);
            });

            it("should apply AND, OR and NOT inside to-one filters, also with nested relations", async () => {
                const alice = (await users.findOne({ name: "Alice" }))!;
                const bob = (await users.findOne({ name: "Bob" }))!;
                const carol = (await users.findOne({ name: "Carol" }))!;
                await seedPost(alice.id, { title: "a1" });
                await seedPost(alice.id, { title: "a2" });
                await seedPost(bob.id, { title: "b1" });
                await seedPost(carol.id, { title: "c1" });

                const find = async (where: VSRepoWhere<PostRow>) =>
                    (await posts.findMany(where)).map(p => p.title).sort(compareText);

                expect(await find({ author: { _with: { OR: [{ name: "Alice" }, { name: "Bob" }] } } })).toEqual([
                    "a1",
                    "a2",
                    "b1",
                ]);
                expect(await find({ author: { _without: { OR: [{ name: "Alice" }, { name: "Bob" }] } } })).toEqual([
                    "c1",
                ]);
                expect(
                    await find({
                        author: { _with: { NOT: { name: "Bob" }, OR: [{ posts: { _some: { title: "a2" } } }] } },
                    }),
                ).toEqual(["a1", "a2"]);
            });

            it("should escape the LIKE wildcards only with escapeLikeWildcards", async () => {
                const create = () =>
                    new VSRepoPrisma7Adapter<PostRow>(prisma, {
                        modelName: "post",
                        pkName: "id",
                        escapeLikeWildcards: true,
                    });
                const titles = (found: PostRow[]) => found.map(p => p.title).sort(compareText);

                if (!capabilities.likeEscape) {
                    expect(create).toThrow(expect.objectContaining({ code: AdapterErrorCode.NOT_SUPPORTED }));
                    return;
                }

                const alice = (await users.findOne({ name: "Alice" }))!;
                for (const title of ["100% off", "1000 off", "a_b", "axb", "c\\d", "[x]"])
                    await seedPost(alice.id, { title });
                const escaped = create();

                expect(titles(await posts.findMany({ title: { contains: "100%" } }))).toEqual(["100% off", "1000 off"]);
                expect(titles(await escaped.findMany({ title: { contains: "100%" } }))).toEqual(["100% off"]);
                expect(titles(await escaped.findMany({ title: { startsWith: "a_" } }))).toEqual(["a_b"]);
                expect(titles(await escaped.findMany({ title: { endsWith: "\\d" } }))).toEqual(["c\\d"]);
                expect(titles(await escaped.findMany({ title: { contains: "[x]" } }))).toEqual(["[x]"]);
                expect(await escaped.deleteMany({ title: { contains: "%" } })).toBe(1);
            });

            it("should treat null in a to-one filter the same way in reads and writes", async () => {
                const alice = (await users.findOne({ name: "Alice" }))!;
                const unnamed = (await users.findOne({ name: null }))!;
                await seedPost(alice.id, { title: "a1" });
                await seedPost(unnamed.id, { title: "n1" });

                const unknown: VSRepoWhere<PostRow>[] = [
                    { author: { _without: { name: "Alice" } } },
                    { NOT: { author: { _with: { name: "Alice" } } } },
                    { NOT: { OR: [{ title: "x" }, { author: { _with: { name: "Alice" } } }] } },
                ];

                for (const where of unknown) {
                    expect(await posts.findMany(where)).toEqual([]);
                    expect(await posts.count(where)).toBe(0);
                    expect(await posts.updateMany(where, { title: "changed" })).toBe(0);
                    expect(await posts.deleteMany(where)).toBe(0);
                }

                const orNull = { author: { _without: { name: "Alice", NOT: { name: null } } } };
                expect((await posts.findMany(orNull)).map(p => p.title)).toEqual(["n1"]);
                expect(await posts.deleteMany(orNull)).toBe(1);
            });

            it("should reject 'like' nested inside a relation filter", async () => {
                await expect(users.findMany({ posts: { _some: { title: { like: "%x%" } } } })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_SUPPORTED,
                });
            });

            if (capabilities.insensitiveMode) {
                it("should match case-insensitively with ignoreCase", async () => {
                    const found = await users.findMany({ name: { contains: "ALI", ignoreCase: true } });

                    expect(names(found)).toEqual(["Alice"]);
                });

                it("should not treat % and _ as wildcards in equals and not with ignoreCase", async () => {
                    const find = async (name: object) =>
                        names(await users.findMany({ name: { ...name, ignoreCase: true } }));
                    const everyone = ["Alice", "Bob", "Carol", "Dave"];

                    expect(await find({ equals: "ALICE" })).toEqual(["Alice"]);
                    expect(await find({ equals: "%" })).toEqual([]);
                    expect(await find({ equals: "ALIC_" })).toEqual([]);
                    expect(await find({ not: "%" })).toEqual(everyone);
                    expect(await find({ not: { equals: "ALIC_" } })).toEqual(everyone);
                    expect(await find({ not: "ALICE" })).toEqual(["Bob", "Carol", "Dave"]);
                });

                it("should match case-sensitively without ignoreCase", async () => {
                    await expect(users.findMany({ name: { contains: "ALI" } })).resolves.toHaveLength(0);
                });
            } else {
                // Prisma only has `mode: "insensitive"` on PostgreSQL, so the adapter refuses
                // `ignoreCase` here instead of sending a query the database client would reject.
                it("should reject ignoreCase with NOT_SUPPORTED", async () => {
                    await expect(users.findMany({ name: { contains: "ALI", ignoreCase: true } })).rejects.toMatchObject(
                        { code: AdapterErrorCode.NOT_SUPPORTED },
                    );
                });

                it("should reject ignoreCase nested in a relation filter with NOT_SUPPORTED", async () => {
                    await expect(
                        users.findMany({ posts: { _some: { title: { contains: "x", ignoreCase: true } } } }),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.NOT_SUPPORTED });
                });

                it("should still filter when ignoreCase is false (the database collation decides)", async () => {
                    const found = await users.findMany({ name: { contains: "lic", ignoreCase: false } });

                    expect(names(found)).toEqual(["Alice"]);
                });
            }
        });

        describe("writes", () => {
            it("should save a new record when the pk is missing", async () => {
                const saved = await users.save({ email: "john@mail.com", name: "John" });

                expect(saved.id).toEqual(expect.any(Number));
                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should save (upsert) an existing record by pk", async () => {
                const john = await seedUser({ name: "John" });

                const saved = await users.save({ id: john.id, email: john.email, name: "Johnny" });

                expect(saved).toMatchObject({ id: john.id, name: "Johnny", email: john.email });
                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should saveMany mixing inserts and updates", async () => {
                const john = await seedUser({ name: "John" });

                const saved = await users.saveMany([
                    { id: john.id, email: john.email, name: "Johnny" },
                    { email: "jane@mail.com", name: "Jane" },
                ]);

                expect(saved).toHaveLength(2);
                expect(names(await prisma.user.findMany())).toEqual(["Jane", "Johnny"]);
            });

            it("should roll back every record of saveMany when one of them fails", async () => {
                await seedUser({ email: "taken@mail.com" });

                await expect(
                    users.saveMany([{ email: "new@mail.com", name: "New" }, { email: "taken@mail.com" }]),
                ).rejects.toMatchObject({ code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION });

                await expect(prisma.user.count({ where: { email: "new@mail.com" } })).resolves.toBe(0);
            });

            describe("with a client created with $extends", () => {
                // O repository sempre passa o client dele em `options.db`, mesmo sem uma transaction.
                const createExtended = () => {
                    const extended = prisma.$extends({ name: "test" });
                    const adapter = new VSRepoPrisma7Adapter<UserRow>(extended, {
                        modelName: "user",
                        pkName: "id",
                        logLevel: VSLogLevel.NONE,
                    });

                    return { adapter, extended };
                };

                it("should roll back every record of saveMany when one of them fails", async () => {
                    const { adapter, extended } = createExtended();
                    await seedUser({ email: "taken@mail.com" });

                    await expect(
                        adapter.saveMany([{ email: "new@mail.com" }, { email: "taken@mail.com" }], { db: extended }),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION });

                    await expect(prisma.user.count({ where: { email: "new@mail.com" } })).resolves.toBe(0);
                });

                it("should still join the transaction of the extended client", async () => {
                    const { adapter } = createExtended();
                    const rollback = new Error("rollback everything");
                    const failing = adapter.runInTransaction(async tx => {
                        await adapter.saveMany([{ email: "new@mail.com" }], { db: tx });
                        throw rollback;
                    });

                    await expect(failing).rejects.toBe(rollback);
                    await expect(prisma.user.count()).resolves.toBe(0);
                });
            });

            it("should update a record", async () => {
                const john = await seedUser({ name: "John" });

                const updated = await users.update({ id: john.id }, { name: "Johnny", balance: 99 });

                expect(updated).toMatchObject({ name: "Johnny", balance: 99 });
            });

            it("should throw NOT_FOUND when updating a missing record", async () => {
                await expect(users.update({ id: 987654 }, { name: "x" })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_FOUND,
                });
            });

            it("should upsert by a unique field (create, then update)", async () => {
                const where = { email: "john@mail.com" };

                const created = await users.upsert(where, { email: "john@mail.com", name: "John" }, { name: "X" });
                const updated = await users.upsert(where, { email: "john@mail.com", name: "John" }, { name: "Johnny" });

                expect(created.name).toBe("John");
                expect(updated).toMatchObject({ id: created.id, name: "Johnny" });
                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should updateMany and report the affected count", async () => {
                await seedDirectory();

                const result = await users.updateMany({ balance: { gte: 30 } }, { bonusPoints: 1 });

                expect(result).toEqual(3);
                await expect(prisma.user.count({ where: { bonusPoints: 1 } })).resolves.toBe(3);
            });

            it("should delete a record and return it", async () => {
                const john = await seedUser({ name: "John" });

                const deleted = await users.delete({ id: john.id });

                expect(deleted).toMatchObject({ id: john.id, name: "John" });
                await expect(prisma.user.count()).resolves.toBe(0);
            });

            it("should throw NOT_FOUND when deleting a missing record", async () => {
                await expect(users.delete({ id: 987654 })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_FOUND,
                });
            });

            it("should deleteMany and report the affected count", async () => {
                await seedDirectory();

                await expect(users.deleteMany({ balance: { lte: 20 } })).resolves.toEqual(2);
                await expect(prisma.user.count()).resolves.toBe(3);
            });

            it("should deleteManyReturning the deleted records", async () => {
                await seedDirectory();

                const deleted = await users.deleteManyReturning({ balance: { lte: 20 } });

                expect(names(deleted)).toEqual(["Alice", "Bob"]);
                expect(deleted[0]).toHaveProperty("id");
                await expect(prisma.user.count()).resolves.toBe(3);
            });

            it("should deleteManyReturning without leaking the pk when select omits it", async () => {
                await seedDirectory();

                const deleted = await users.deleteManyReturning(
                    { balance: { lte: 20 } },
                    {
                        select: { name: true },
                    },
                );

                expect(deleted.map(d => d.name).sort(compareText)).toEqual(["Alice", "Bob"]);
                expect(deleted[0]).not.toHaveProperty("id");
                await expect(prisma.user.count()).resolves.toBe(3);
            });

            it("should deleteManyReturning an empty array when nothing matches", async () => {
                await expect(users.deleteManyReturning({ email: "nobody" })).resolves.toEqual([]);
            });
        });

        describe("bulk writes", () => {
            it("should createMany and report the count", async () => {
                const result = await users.createMany([{ email: "a@mail.com" }, { email: "b@mail.com" }]);

                expect(result).toEqual(2);
                await expect(prisma.user.count()).resolves.toBe(2);
            });

            it("should throw UNIQUE_CONSTRAINT_VIOLATION on createMany duplicates", async () => {
                await seedUser({ email: "a@mail.com" });

                await expect(users.createMany([{ email: "a@mail.com" }])).rejects.toMatchObject({
                    code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
                });
            });

            if (capabilities.skipDuplicates) {
                it("should skip conflicting rows with ignoreConflicts", async () => {
                    await seedUser({ email: "a@mail.com" });

                    await users.createMany([{ email: "a@mail.com" }, { email: "c@mail.com" }], {
                        ignoreConflicts: true,
                    });

                    await expect(prisma.user.count()).resolves.toBe(2);
                    await expect(prisma.user.count({ where: { email: "c@mail.com" } })).resolves.toBe(1);
                });
            } else {
                it("should reject ignoreConflicts with NOT_SUPPORTED (skipDuplicates is unsupported)", async () => {
                    const error = await users
                        .createMany([{ email: "a@mail.com" }], { ignoreConflicts: true })
                        .catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                    await expect(prisma.user.count()).resolves.toBe(0);
                });
            }

            it("should reject relation fields on createMany/updateMany with NOT_SUPPORTED", async () => {
                await expect(users.createMany([{ email: "a@mail.com", posts: [] }])).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_SUPPORTED,
                });
                await expect(users.updateMany({}, { posts: [] })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_SUPPORTED,
                });
            });

            if (capabilities.returningMany) {
                it("should createManyReturning the created records", async () => {
                    const created = await users.createManyReturning([
                        { email: "a@mail.com", name: "A" },
                        { email: "b@mail.com", name: "B" },
                    ]);

                    expect(names(created)).toEqual(["A", "B"]);
                    expect(created[0]!.id).toEqual(expect.any(Number));
                });

                it("should createManyReturning applying select", async () => {
                    const created = await users.createManyReturning(
                        [
                            { email: "a@mail.com", name: "A" },
                            { email: "b@mail.com", name: "B" },
                        ],
                        { select: { name: true } },
                    );

                    expect(created.map(c => c.name).sort(compareText)).toEqual(["A", "B"]);
                    expect(created[0]).not.toHaveProperty("id");
                });

                it("should updateManyReturning the updated records", async () => {
                    await seedDirectory();

                    const updated = await users.updateManyReturning({ balance: { lte: 20 } }, { bonusPoints: 7 });

                    expect(names(updated)).toEqual(["Alice", "Bob"]);
                    expect(updated.every(u => u.bonusPoints === 7)).toBe(true);
                });

                it("should updateManyReturning an empty array when nothing matches", async () => {
                    await expect(users.updateManyReturning({ email: "nobody" }, { bonusPoints: 1 })).resolves.toEqual(
                        [],
                    );
                });
            } else {
                // The provider has no native createManyAndReturn/updateManyAndReturn.
                it("should reject createManyReturning with NOT_SUPPORTED without writing anything", async () => {
                    const error = await users.createManyReturning([{ email: "a@mail.com" }]).catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                    await expect(prisma.user.count()).resolves.toBe(0);
                });

                it("should reject updateManyReturning with NOT_SUPPORTED without writing anything", async () => {
                    await seedUser({ email: "a@mail.com", name: "A" });

                    const error = await users.updateManyReturning({}, { name: "X" }).catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                    expect((await prisma.user.findFirst()).name).toBe("A");
                });
            }
        });

        describe("relations", () => {
            it("should create a record with nested to-one and to-many relations", async () => {
                const created = await users.create({
                    email: "john@mail.com",
                    name: "John",
                    address: { street: "Rua A", city: "Aracaju", country: "BR" },
                    posts: [{ title: "first" }, { title: "second" }],
                });

                const stored = await prisma.user.findUnique({
                    where: { id: created.id },
                    include: { address: true, posts: true },
                });
                expect(stored.address).toMatchObject({ street: "Rua A" });
                expect(stored.posts.map((p: PostRow) => p.title).sort(compareText)).toEqual(["first", "second"]);
            });

            it("should update the nested to-one relation (onUpdate: 'upsert')", async () => {
                const john = await seedUser({
                    address: { create: { street: "Rua A", city: "Aracaju", country: "BR" } },
                });

                await users.update(
                    { id: john.id },
                    {
                        address: { street: "Rua B", city: "Estância", country: "BR" },
                    },
                );

                const address = await prisma.address.findUnique({ where: { userId: john.id } });
                expect(address).toMatchObject({ street: "Rua B", city: "Estância" });
                await expect(prisma.address.count()).resolves.toBe(1);
            });

            it("should delete the nested to-one relation when it is set to null and onDisconnect is 'delete'", async () => {
                const john = await seedUser({
                    address: { create: { street: "Rua A", city: "Aracaju", country: "BR" } },
                });

                await users.update({ id: john.id }, { address: null });

                await expect(prisma.address.count()).resolves.toBe(0);
            });

            it("should replace the to-many relation when onUpdate is 'set'", async () => {
                const john = await seedUser({ name: "John" });
                const keep = await seedPost(john.id, { title: "keep" });
                await seedPost(john.id, { title: "drop" });

                await users.update(
                    { id: john.id },
                    {
                        posts: [{ id: keep.id, title: "kept and renamed" }, { title: "brand new" }],
                    },
                );

                const titles = (await prisma.post.findMany({ where: { authorId: john.id } }))
                    .map((p: PostRow) => p.title)
                    .sort(compareText);
                expect(titles).toEqual(["brand new", "kept and renamed"]);
            });

            it("should remove every item when the to-many relation is set to an empty array", async () => {
                const john = await seedUser({ name: "John" });
                await seedPost(john.id);
                await seedPost(john.id);

                await users.update({ id: john.id }, { posts: [] });

                await expect(prisma.post.count({ where: { authorId: john.id } })).resolves.toBe(0);
            });

            it("should save a record together with its relations", async () => {
                const saved = await users.save({
                    email: "john@mail.com",
                    address: { street: "Rua A", city: "Aracaju", country: "BR" },
                    posts: [{ title: "first" }],
                });

                const again = await users.save({
                    id: saved.id,
                    email: saved.email,
                    posts: [{ title: "second" }],
                });

                expect(again.id).toBe(saved.id);
                const posts = await prisma.post.findMany({ where: { authorId: saved.id } });
                expect(posts.map((p: PostRow) => p.title)).toEqual(["second"]);
                await expect(prisma.address.count()).resolves.toBe(1);
            });

            it("should connect many-to-many relations on create and replace them on update", async () => {
                const john = await seedUser({ name: "John" });
                const react = await prisma.tag.create({ data: { name: "react" } });
                const vue = await prisma.tag.create({ data: { name: "vue" } });

                const post = await posts.create({
                    title: "frameworks",
                    authorId: john.id,
                    tags: [{ id: react.id, name: "react" }],
                });
                await posts.update({ id: post.id }, { tags: [{ id: vue.id, name: "vue" }] });

                const stored = await prisma.post.findUnique({ where: { id: post.id }, include: { tags: true } });
                expect(stored.tags.map((t: TagRow) => t.name)).toEqual(["vue"]);
            });
        });

        describe("relations that hold their FK in the entity (fkHere / fkThere)", () => {
            async function seedUserWithAddress() {
                const user = await seedUser({
                    name: "John",
                    address: { create: { street: "Rua A", city: "Aracaju", country: "BR" } },
                });
                const address = await prisma.address.findUnique({ where: { userId: user.id } });

                return { user, address };
            }

            it("should create the owner record together with its related record, dropping the scalar FK", async () => {
                const created = await addresses.create({
                    street: "Rua A",
                    city: "Aracaju",
                    country: "BR",
                    userId: 0,
                    user: { email: "john@mail.com", name: "John" },
                });

                const stored = await prisma.address.findUnique({ where: { id: created.id }, include: { user: true } });
                expect(stored.user).toMatchObject({ email: "john@mail.com", name: "John" });
                expect(stored.userId).toBe(stored.user.id);
            });

            it("should save an owner record loaded with its relation when allowOmitPk is enabled", async () => {
                const { user, address } = await seedUserWithAddress();
                const loaded = (await addressesOmitPk.findOne({ id: address.id }, { relations: { user: true } }))!;
                loaded.city = "Estância";

                await addressesOmitPk.save(loaded);

                await expect(prisma.address.findUnique({ where: { id: address.id } })).resolves.toMatchObject({
                    city: "Estância",
                    userId: user.id,
                });
                await expect(prisma.address.count()).resolves.toBe(1);
                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should reject INVALID_DATA, leaving the data untouched, when the pk is sent and allowOmitPk is off", async () => {
                const { address } = await seedUserWithAddress();
                const loaded = (await addresses.findOne({ id: address.id }, { relations: { user: true } }))!;
                loaded.city = "Estância";

                const error = await addresses.save(loaded).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.INVALID_DATA);
                await expect(prisma.address.findUnique({ where: { id: address.id } })).resolves.toMatchObject({
                    city: "Aracaju",
                });
            });

            it("should create the record with a database-generated pk when allowOmitPk drops the one sent", async () => {
                const john = await seedUser({ name: "John" });
                const sentId = 987654;

                const saved = await addressesOmitPk.save({
                    id: sentId,
                    street: "Rua A",
                    city: "Aracaju",
                    country: "BR",
                    user: { id: john.id, email: john.email },
                });

                expect(saved.id).not.toBe(sentId);
                await expect(prisma.address.findUnique({ where: { id: saved.id } })).resolves.toMatchObject({
                    userId: john.id,
                });
            });

            it("should save a record loaded with its to-one relation, stripping the FK that lives in the related entity", async () => {
                const { user, address } = await seedUserWithAddress();
                const loaded = (await users.findOne({ id: user.id }, { relations: { address: true } }))!;
                loaded.name = "Johnny";
                loaded.address!.city = "Estância";

                await users.save(loaded);

                await expect(prisma.user.findUnique({ where: { id: user.id } })).resolves.toMatchObject({
                    name: "Johnny",
                });
                await expect(prisma.address.findUnique({ where: { id: address.id } })).resolves.toMatchObject({
                    city: "Estância",
                    userId: user.id,
                });
                await expect(prisma.address.count()).resolves.toBe(1);
            });
        });

        describe("re-pointing a many-to-one relation (default onUpdate: 'connect')", () => {
            it("should move the record to another existing parent", async () => {
                const john = await seedUser({ name: "John" });
                const jane = await seedUser({ name: "Jane" });
                const post = await seedPost(john.id);

                await posts.update({ id: post.id }, { author: { id: jane.id, email: jane.email } });

                await expect(prisma.post.findUnique({ where: { id: post.id } })).resolves.toMatchObject({
                    authorId: jane.id,
                });
                await expect(prisma.user.count()).resolves.toBe(2);
            });

            it("should move the record to a new parent created on the fly", async () => {
                const john = await seedUser({ name: "John" });
                const post = await seedPost(john.id);

                await posts.update({ id: post.id }, { author: { email: "new@mail.com", name: "New" } });

                const stored = await prisma.post.findUnique({ where: { id: post.id }, include: { author: true } });
                expect(stored.author).toMatchObject({ email: "new@mail.com" });
                expect(stored.authorId).not.toBe(john.id);
            });

            it("should keep the same parent and not overwrite it when it is sent again", async () => {
                const john = await seedUser({ name: "John" });
                const post = await seedPost(john.id);

                await posts.update({ id: post.id }, { author: { id: john.id, email: john.email, name: "Changed" } });

                await expect(prisma.post.findUnique({ where: { id: post.id } })).resolves.toMatchObject({
                    authorId: john.id,
                });
                await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
                    name: "John",
                });
            });

            it("should reject connecting to a parent that does not exist", async () => {
                const john = await seedUser({ name: "John" });
                const post = await seedPost(john.id);

                const error = await posts
                    .update({ id: post.id }, { author: { id: 987654, email: "x@mail.com" } })
                    .catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.NOT_FOUND);
                await expect(prisma.post.findUnique({ where: { id: post.id } })).resolves.toMatchObject({
                    authorId: john.id,
                });
            });
        });

        describe("to-one onUpdate strategies (one-to-one with a required FK)", () => {
            /** An address owned by John, plus Jane (no address), to switch to. */
            async function seedOwnedAddress() {
                const john = await seedUser({ name: "John" });
                const jane = await seedUser({ name: "Jane" });
                const address = await prisma.address.create({
                    data: { street: "Rua A", city: "Aracaju", country: "BR", userId: john.id },
                });

                return { john, jane, address };
            }

            const ownerOf = async (id: number) => (await prisma.address.findUnique({ where: { id } })).userId;

            describe("'connect' (default)", () => {
                it("should accept the record that is already connected, without overwriting it", async () => {
                    const { john, address } = await seedOwnedAddress();

                    await addresses.update(
                        { id: address.id },
                        { user: { id: john.id, email: john.email, name: "Changed" } },
                    );

                    await expect(ownerOf(address.id)).resolves.toBe(john.id);
                    await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
                        name: "John",
                    });
                });

                it("should move the record to another existing parent", async () => {
                    const { jane, address } = await seedOwnedAddress();

                    await addresses.update({ id: address.id }, { user: { id: jane.id, email: jane.email } });

                    await expect(ownerOf(address.id)).resolves.toBe(jane.id);
                    await expect(prisma.user.count()).resolves.toBe(2);
                });

                it("should reject a parent that does not exist with NOT_FOUND", async () => {
                    const { john, address } = await seedOwnedAddress();

                    const error = await addresses
                        .update({ id: address.id }, { user: { id: 987654, email: "x@mail.com" } })
                        .catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.NOT_FOUND);
                    await expect(ownerOf(address.id)).resolves.toBe(john.id);
                });
            });

            describe("'connectOrCreate'", () => {
                it("should move the record to another existing parent", async () => {
                    const { jane, address } = await seedOwnedAddress();

                    await addressesWith("connectOrCreate").update(
                        { id: address.id },
                        { user: { id: jane.id, email: jane.email } },
                    );

                    await expect(ownerOf(address.id)).resolves.toBe(jane.id);
                });

                if (capabilities.explicitPkInsert) {
                    it("should create the parent when it does not exist", async () => {
                        const { address } = await seedOwnedAddress();

                        await addressesWith("connectOrCreate").update(
                            { id: address.id },
                            { user: { id: 987654, email: "new@mail.com", name: "New" } },
                        );

                        await expect(ownerOf(address.id)).resolves.toBe(987654);
                    });
                } else {
                    // The nested create sends the `id` explicitly, which an identity column refuses.
                    it("should fail, leaving the owner untouched, when the parent to create has an explicit pk", async () => {
                        const { john, address } = await seedOwnedAddress();

                        const error = await addressesWith("connectOrCreate")
                            .update({ id: address.id }, { user: { id: 987654, email: "new@mail.com", name: "New" } })
                            .catch(e => e);

                        expect(error).toBeInstanceOf(VSRepoAdapterError);
                        await expect(ownerOf(address.id)).resolves.toBe(john.id);
                    });
                }

                it("should reject the record that is already connected (Prisma P2014)", async () => {
                    const { john, address } = await seedOwnedAddress();

                    const error = await addressesWith("connectOrCreate")
                        .update({ id: address.id }, { user: { id: john.id, email: john.email } })
                        .catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.CONSTRAINT_VIOLATION);
                    await expect(ownerOf(address.id)).resolves.toBe(john.id);
                });
            });

            describe("'upsert'", () => {
                it("should overwrite the record that is already connected", async () => {
                    const { john, address } = await seedOwnedAddress();

                    await addressesWith("upsert").update(
                        { id: address.id },
                        { user: { id: john.id, email: john.email, name: "Changed" } },
                    );

                    await expect(ownerOf(address.id)).resolves.toBe(john.id);
                    await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
                        name: "Changed",
                    });
                });

                it("should not move the record to another existing parent (it only matches the connected one)", async () => {
                    const { john, jane, address } = await seedOwnedAddress();

                    const error = await addressesWith("upsert")
                        .update({ id: address.id }, { user: { id: jane.id, email: jane.email } })
                        .catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expectUniqueViolationWhenPkIsInsertable(error);
                    await expect(ownerOf(address.id)).resolves.toBe(john.id);
                });
            });

            it("should not move a many-to-one record with 'upsert' either (it only matches the connected parent)", async () => {
                const john = await seedUser({ name: "John" });
                const jane = await seedUser({ name: "Jane" });
                const post = await seedPost(john.id);

                const error = await postsUpsert
                    .update({ id: post.id }, { author: { id: jane.id, email: jane.email, name: "Janet" } })
                    .catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expectUniqueViolationWhenPkIsInsertable(error);
                await expect(prisma.post.findUnique({ where: { id: post.id } })).resolves.toMatchObject({
                    authorId: john.id,
                });
            });

            /**
             * `upsert` only matches the connected record, so for another one Prisma tries to create it with
             * the `id` it was given. Databases that take explicit pks answer with a unique violation; SQL
             * Server refuses the identity insert first (`UNKNOWN`), so there the write just has to fail.
             */
            function expectUniqueViolationWhenPkIsInsertable(error: VSRepoAdapterError): void {
                if (capabilities.explicitPkInsert) {
                    expect(error.code).toBe(AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION);
                }
            }
        });

        describe("nested relations of a related record", () => {
            let usersWithFk: VSRepoPrisma7Adapter<UserRow>;

            beforeAll(() => {
                usersWithFk = new VSRepoPrisma7Adapter<UserRow>(prisma, {
                    modelName: "user",
                    pkName: "id",
                    relations: { posts: { mode: "otm", pk: "id", fkThere: "authorId" } },
                    logLevel: VSLogLevel.NONE,
                });
            });

            async function seedPostWithTag() {
                const john = await seedUser({ name: "John" });
                const post = await prisma.post.create({
                    data: { title: "a", authorId: john.id, tags: { create: { name: "ts" } } },
                });

                return { john, post };
            }

            it("should save a record loaded with nested relations, writing the related record but not its relations", async () => {
                const { john, post } = await seedPostWithTag();
                const loaded = (await usersWithFk.findOne({ id: john.id }, { relations: { posts: { tags: true } } }))!;
                loaded.name = "Johnny";
                loaded.posts![0]!.title = "b";
                loaded.posts![0]!.tags![0]!.name = "Never persisted";

                await usersWithFk.save(loaded);

                await expect(
                    prisma.user.findUnique({ where: { id: john.id }, include: { posts: { include: { tags: true } } } }),
                ).resolves.toMatchObject({
                    name: "Johnny",
                    posts: [{ id: post.id, title: "b", tags: [{ name: "ts" }] }],
                });
            });

            it("should save a record loaded with a circular relation", async () => {
                const { john } = await seedPostWithTag();
                const loaded = (await usersWithFk.findOne(
                    { id: john.id },
                    { relations: { posts: { author: true } } },
                ))!;
                loaded.name = "Johnny";

                await usersWithFk.saveMany([loaded]);

                await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
                    name: "Johnny",
                });
            });
        });

        describe("a relation that is not configured", () => {
            it("should save an owner record loaded with its relation, keeping its pk, when the relation is not configured", async () => {
                const { john, address } = await seedOwnedAddressWithUser();
                const withoutRelations = new VSRepoPrisma7Adapter<AddressRow>(prisma, {
                    modelName: "address",
                    pkName: "id",
                    logLevel: VSLogLevel.NONE,
                });
                const loaded = (await withoutRelations.findOne({ id: address.id }, { relations: { user: true } }))!;
                loaded.city = "Estância";
                loaded.user!.name = "Never persisted";

                await withoutRelations.save(loaded);

                await expect(prisma.address.findUnique({ where: { id: address.id } })).resolves.toMatchObject({
                    city: "Estância",
                    userId: john.id,
                });
                await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
                    name: "John",
                });
            });

            async function seedOwnedAddressWithUser() {
                const john = await seedUser({ name: "John" });
                const address = await prisma.address.create({
                    data: { street: "Rua A", city: "Aracaju", country: "BR", userId: john.id },
                });

                return { john, address };
            }
        });

        // describe("merge", () => {
        //     it("should return null when nothing matches", async () => {
        //         await expect(users.merge({ email: "nobody" }, { name: "x" })).resolves.toBeNull();
        //     });

        //     it("should merge the stored record with obj without persisting it", async () => {
        //         const john = await seedUser({ name: "John", balance: 5 });

        //         const merged = await users.merge({ id: john.id }, { name: "Johnny" });

        //         expect(merged).toMatchObject({ id: john.id, name: "Johnny", balance: 5 });
        //         await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
        //             name: "John",
        //         });
        //     });

        //     it("should merge relations given by obj", async () => {
        //         const john = await seedUser({ name: "John" });
        //         const first = await seedPost(john.id, { title: "first" });

        //         const merged = await users.merge(
        //             { id: john.id },
        //             { posts: [{ id: first.id, title: "renamed" }] },
        //             {
        //                 relations: { posts: true },
        //             },
        //         );

        //         expect(merged!.posts).toEqual([expect.objectContaining({ id: first.id, title: "renamed" })]);
        //     });

        //     it("should persist a merged record through save when no relation is loaded", async () => {
        //         const john = await seedUser({ name: "John" });

        //         const merged = await users.merge({ id: john.id }, { name: "Johnny" });
        //         await users.save(merged);

        //         await expect(prisma.user.findUnique({ where: { id: john.id } })).resolves.toMatchObject({
        //             name: "Johnny",
        //         });
        //     });
        // });

        describe("Decimal values", () => {
            it("should round-trip a Decimal column", async () => {
                const john = await seedUser();

                const created = await posts.create({ title: "priced", authorId: john.id, price: "10.50" });
                const found = await posts.findOne({ id: created.id });

                expect(found!.price.toNumber()).toBe(10.5);
            });

            // it("should keep the Decimal instance when merging", async () => {
            //     const john = await seedUser();
            //     const post = await seedPost(john.id, { price: "19.99" });

            //     const merged = await posts.merge({ id: post.id }, { title: "renamed" });

            //     expect(typeof merged!.price.toNumber).toBe("function");
            //     expect(merged!.price.toNumber()).toBe(19.99);
            // });

            it("should filter by a Decimal instance through the repository", async () => {
                const john = await seedUser();
                await seedPost(john.id, { title: "cheap", price: "10.50" });
                const { price } = await seedPost(john.id, { title: "expensive", price: "20.75" });
                const repository = new PostRepository(posts);
                const titles = (found: PostRow[]) => found.map(p => p.title);

                expect(typeof price.toNumber).toBe("function");
                expect(titles(await repository.find({ price }))).toEqual(["expensive"]);
                expect(titles(await repository.find({ price: { lt: price } as any }))).toEqual(["cheap"]);
                expect(titles(await repository.findByPriceGreaterThanEqual(price))).toEqual(["expensive"]);
            });

            it("should accept a Decimal-like value as an atomic operand on a Decimal column", async () => {
                const john = await seedUser();
                const post = await seedPost(john.id, { price: "10.00" });

                const updated = await posts.incrementOne("price", "2.50", { id: post.id });

                expect(updated.price.toNumber()).toBe(12.5);
            });
        });

        describe("atomic updates", () => {
            it("should increment and decrement", async () => {
                const john = await seedUser({ balance: 10 });

                expect((await users.incrementOne("balance", 5, { id: john.id })).balance).toBe(15);
                expect((await users.decrementOne("balance", 3, { id: john.id })).balance).toBe(12);
            });

            it("should multiply and divide (exact divisions only: rounding differs between databases)", async () => {
                const john = await seedUser({ balance: 10 });

                expect((await users.multiplyOne("balance", 4, { id: john.id })).balance).toBe(40);
                expect((await users.divideOne("balance", 8, { id: john.id })).balance).toBe(5);
            });

            it("should not lose concurrent increments (server-side evaluation)", async () => {
                const john = await seedUser({ balance: 0 });

                await Promise.all(Array.from({ length: 10 }, () => users.incrementOne("balance", 1, { id: john.id })));

                expect((await users.findOne({ id: john.id }))!.balance).toBe(10);
            });

            it("should throw NOT_FOUND when the record does not exist", async () => {
                await expect(users.incrementOne("balance", 1, { id: 987654 })).rejects.toMatchObject({
                    code: AdapterErrorCode.NOT_FOUND,
                });
            });

            it("should apply the *Many variants to every matching record", async () => {
                await seedDirectory();
                const balanceOf = async (name: string) =>
                    (await users.findOne({ email: `${name.toLowerCase()}@mail.com` }))!.balance;

                await expect(users.incrementMany("balance", 5, { balance: { lte: 20 } })).resolves.toEqual(2);
                expect([await balanceOf("Alice"), await balanceOf("Bob")]).toEqual([15, 25]);

                await expect(users.decrementMany("balance", 5, { name: { in: ["Alice", "Bob"] } })).resolves.toEqual(2);
                expect([await balanceOf("Alice"), await balanceOf("Bob")]).toEqual([10, 20]);

                await expect(users.multiplyMany("balance", 2, { balance: { gte: 40 } })).resolves.toEqual(2);
                expect([await balanceOf("Dave"), await balanceOf("Eve")]).toEqual([80, 100]);

                await expect(users.divideMany("balance", 2, { balance: { gte: 80 } })).resolves.toEqual(2);
                expect([await balanceOf("Dave"), await balanceOf("Eve")]).toEqual([40, 50]);
            });

            it("should apply the *Many variants inside a transaction", async () => {
                await seedDirectory();

                await users.runInTransaction(async tx => {
                    await users.incrementMany("balance", 1, {}, { db: tx });
                });

                await expect(users.sum("balance")).resolves.toBe(155);
            });

            if (capabilities.returningMany) {
                it("should apply the *ManyReturning variants and return the updated records", async () => {
                    await seedDirectory();
                    const balancesOf = (rows: UserRow[]) => rows.map(r => r.balance).sort((a, b) => a - b);

                    const incremented = await users.incrementManyReturning("balance", 5, { balance: { lte: 20 } });
                    expect(names(incremented)).toEqual(["Alice", "Bob"]);
                    expect(balancesOf(incremented)).toEqual([15, 25]);

                    const decremented = await users.decrementManyReturning("balance", 5, {
                        name: { in: ["Alice", "Bob"] },
                    });
                    expect(balancesOf(decremented)).toEqual([10, 20]);

                    const multiplied = await users.multiplyManyReturning("balance", 2, { balance: { gte: 40 } });
                    expect(balancesOf(multiplied)).toEqual([80, 100]);

                    const divided = await users.divideManyReturning("balance", 2, { balance: { gte: 80 } });
                    expect(balancesOf(divided)).toEqual([40, 50]);
                });

                it("should apply select on the *ManyReturning variants", async () => {
                    await seedDirectory();

                    const updated = await users.incrementManyReturning(
                        "balance",
                        5,
                        { balance: { lte: 20 } },
                        { select: { name: true, balance: true } },
                    );

                    expect(names(updated)).toEqual(["Alice", "Bob"]);
                    expect(updated.map(u => u.balance).sort((a, b) => a - b)).toEqual([15, 25]);
                    expect(updated[0]).not.toHaveProperty("id");
                });

                it("should load relations on the *ManyReturning variants", async () => {
                    const john = await seedUser({
                        name: "John",
                        balance: 10,
                        posts: { create: [{ title: "first" }, { title: "second" }] },
                    });

                    const [updated] = await users.incrementManyReturning(
                        "balance",
                        5,
                        { id: john.id },
                        { relations: { posts: true } },
                    );

                    expect(updated!.balance).toBe(15);
                    expect(updated!.posts!.map(p => p.title).sort(compareText)).toEqual(["first", "second"]);
                });

                it("should return an empty array when no record matches a *ManyReturning variant", async () => {
                    await expect(users.incrementManyReturning("balance", 1, { email: "nobody" })).resolves.toEqual([]);
                    await expect(
                        users.divideManyReturning("balance", 2, { email: "nobody" }, { select: { id: true } }),
                    ).resolves.toEqual([]);
                });

                it("should apply the *ManyReturning variants inside a transaction", async () => {
                    await seedDirectory();

                    await users.runInTransaction(async tx => {
                        const updated = await users.incrementManyReturning(
                            "balance",
                            1,
                            {},
                            { db: tx, select: { id: true, balance: true } },
                        );
                        expect(updated).toHaveLength(5);
                    });

                    await expect(users.sum("balance")).resolves.toBe(155);
                });
            } else {
                // The provider has no native updateManyAndReturn.
                it("should reject the *ManyReturning variants with NOT_SUPPORTED without writing anything", async () => {
                    const john = await seedUser({ name: "John", balance: 10 });

                    for (const run of [
                        () => users.incrementManyReturning("balance", 5, { id: john.id }),
                        () => users.decrementManyReturning("balance", 5, { id: john.id }),
                        () => users.multiplyManyReturning("balance", 2, { id: john.id }),
                        () => users.divideManyReturning("balance", 2, { id: john.id }),
                    ]) {
                        const error = await run().catch(e => e);

                        expect(error).toBeInstanceOf(VSRepoAdapterError);
                        expect(error.code).toBe(AdapterErrorCode.NOT_SUPPORTED);
                    }

                    expect((await prisma.user.findFirst()).balance).toBe(10);
                });
            }
        });

        describe("aggregations", () => {
            it("should sum, average, min and max", async () => {
                await seedDirectory();

                await expect(users.sum("balance")).resolves.toBe(150);
                await expect(users.average("balance")).resolves.toBe(30);
                await expect(users.min("balance")).resolves.toBe(10);
                await expect(users.max("balance")).resolves.toBe(50);
            });

            it("should respect the where", async () => {
                await seedDirectory();

                await expect(users.sum("balance", { balance: { gte: 30 } })).resolves.toBe(120);
                await expect(users.max("balance", { name: "Bob" })).resolves.toBe(20);
            });

            it("should return null (not 0) when no record matches", async () => {
                await expect(users.sum("balance")).resolves.toBeNull();
                await expect(users.average("balance")).resolves.toBeNull();
                await expect(users.min("balance")).resolves.toBeNull();
                await expect(users.max("balance")).resolves.toBeNull();
            });

            it("should return null when every value is NULL", async () => {
                await seedUser({ bonusPoints: null });

                await expect(users.sum("bonusPoints")).resolves.toBeNull();
            });

            it("should aggregate Decimal columns into numbers", async () => {
                const john = await seedUser();
                await seedPost(john.id, { price: "10.25" });
                await seedPost(john.id, { price: "20.75" });

                await expect(posts.sum("price")).resolves.toBe(31);
                await expect(posts.average("price")).resolves.toBe(15.5);
                await expect(posts.min("price")).resolves.toBe(10.25);
                await expect(posts.max("price")).resolves.toBe(20.75);
            });
        });

        describe("raw queries", () => {
            const table = () => quote("User");

            it("should run a read query with placeholders", async () => {
                await seedDirectory();

                const rows = await users.query<Array<{ total: number | bigint | string }>>(
                    `SELECT COUNT(*) AS total FROM ${table()} WHERE ${quote("balance")} >= ${users.getPlaceholder(0)}`,
                    { modifying: false, args: [30] },
                );

                expect(Number(rows[0]!.total)).toBe(3);
            });

            it("should run a modifying statement and return the affected rows", async () => {
                await seedDirectory();

                const affected = await users.query<number>(
                    `UPDATE ${table()} SET ${quote("bonusPoints")} = ${users.getPlaceholder(0)} WHERE ${quote("balance")} <= ${users.getPlaceholder(1)}`,
                    { modifying: true, args: [9, 20] },
                );

                expect(affected).toBe(2);
                await expect(prisma.user.count({ where: { bonusPoints: 9 } })).resolves.toBe(2);
            });

            it("should map a broken statement to a VSRepoAdapterError", async () => {
                const error = await users.query("SELEKT nothing", { modifying: false }).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
            });
        });

        describe("transactions", () => {
            it("should commit when the callback resolves", async () => {
                await users.runInTransaction(async tx => {
                    await users.create({ email: "a@mail.com" }, { db: tx });
                    await users.create({ email: "b@mail.com" }, { db: tx });
                });

                await expect(prisma.user.count()).resolves.toBe(2);
            });

            it("should roll back when the callback throws", async () => {
                const boom = new Error("boom");
                const failing = users.runInTransaction(async tx => {
                    await users.create({ email: "a@mail.com" }, { db: tx });
                    throw boom;
                });

                await expect(failing).rejects.toBe(boom);
                await expect(prisma.user.count()).resolves.toBe(0);
            });

            it("should preserve application errors thrown by the callback", async () => {
                const unauthorized = Object.assign(new Error("not allowed"), { name: "UnauthorizedException" });
                const failing = users.runInTransaction(async () => {
                    throw unauthorized;
                });

                const error = await failing.catch(e => e);

                expect(error).toBe(unauthorized);
                expect(error).not.toBeInstanceOf(VSRepoAdapterError);
            });

            it("should see its own uncommitted writes inside the transaction", async () => {
                await users.runInTransaction(async tx => {
                    await users.create({ email: "a@mail.com" }, { db: tx });

                    await expect(users.count({}, { db: tx })).resolves.toBe(1);
                });

                await expect(users.count()).resolves.toBe(1);
            });

            if (capabilities.isolatedReadsDuringTransaction) {
                it("should not expose uncommitted writes to reads outside the transaction", async () => {
                    await users.runInTransaction(async tx => {
                        await users.create({ email: "a@mail.com" }, { db: tx });

                        await expect(users.count()).resolves.toBe(0);
                    });
                });
            }

            it("should make saveMany participate in an outer transaction", async () => {
                const rollback = new Error("rollback everything");
                const failing = users.runInTransaction(async tx => {
                    await users.saveMany([{ email: "a@mail.com" }, { email: "b@mail.com" }], { db: tx });
                    throw rollback;
                });

                await expect(failing).rejects.toBe(rollback);
                await expect(prisma.user.count()).resolves.toBe(0);
            });

            it("should make deleteManyReturning participate in an outer transaction", async () => {
                await seedDirectory();

                const rollback = new Error("rollback everything");
                const failing = users.runInTransaction(async tx => {
                    await users.deleteManyReturning({ balance: { lte: 20 } }, { db: tx });
                    throw rollback;
                });

                await expect(failing).rejects.toBe(rollback);
                await expect(prisma.user.count()).resolves.toBe(5);
            });

            it("should make a raw query participate in the transaction", async () => {
                await seedUser({ balance: 1 });

                const rollback = new Error("rollback");
                const failing = users.runInTransaction(async tx => {
                    await users.query(`UPDATE ${quote("User")} SET ${quote("balance")} = 99`, {
                        modifying: true,
                        db: tx,
                    });
                    throw rollback;
                });

                await expect(failing).rejects.toBe(rollback);
                expect((await prisma.user.findFirst()).balance).toBe(1);
            });

            it("should open a nested transaction when db is already a transaction client", async () => {
                await users.runInTransaction(async tx => {
                    await users.create({ email: "outer@mail.com" }, { db: tx });

                    await users.runInTransaction(
                        async inner => {
                            await users.create({ email: "inner@mail.com" }, { db: inner });
                        },
                        { db: tx },
                    );
                });

                await expect(prisma.user.count()).resolves.toBe(2);
            });

            it("should roll back only the nested transaction when its error is handled by the outer one", async () => {
                const boom = new Error("boom");

                await users.runInTransaction(async tx => {
                    await users.create({ email: "outer@mail.com" }, { db: tx });

                    const error = await users
                        .runInTransaction(
                            async inner => {
                                await users.create({ email: "inner@mail.com" }, { db: inner });

                                throw boom;
                            },
                            { db: tx },
                        )
                        .catch(e => e);

                    expect(error).toBe(boom);

                    // The outer transaction is still usable after the save point was rolled back.
                    await users.create({ email: "after@mail.com" }, { db: tx });
                });

                const emails = (await prisma.user.findMany()).map((u: UserRow) => u.email).sort();

                expect(emails).toEqual(["after@mail.com", "outer@mail.com"]);
            });

            it("should map a database error raised in a nested transaction and keep the outer one usable", async () => {
                await users.runInTransaction(async tx => {
                    await users.create({ email: "dup@mail.com" }, { db: tx });

                    const error = await users
                        .runInTransaction(
                            async inner => {
                                await users.create({ email: "dup@mail.com" }, { db: inner });
                            },
                            { db: tx },
                        )
                        .catch(e => e);

                    expect(error).toBeInstanceOf(VSRepoAdapterError);
                    expect(error.code).toBe(AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION);

                    await expect(users.count({}, { db: tx })).resolves.toBe(1);
                });

                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should roll back everything when the error of the nested transaction reaches the outer one", async () => {
                const boom = new Error("boom");
                const failing = users.runInTransaction(async tx => {
                    await users.create({ email: "outer@mail.com" }, { db: tx });
                    await users.runInTransaction(
                        async inner => {
                            await users.create({ email: "inner@mail.com" }, { db: inner });

                            throw boom;
                        },
                        { db: tx },
                    );
                });

                await expect(failing).rejects.toBe(boom);
                await expect(prisma.user.count()).resolves.toBe(0);
            });

            it("should roll back a finished nested transaction when the outer one fails afterwards", async () => {
                const boom = new Error("boom");
                const failing = users.runInTransaction(async tx => {
                    await users.runInTransaction(
                        async inner => {
                            await users.create({ email: "inner@mail.com" }, { db: inner });
                        },
                        { db: tx },
                    );

                    throw boom;
                });

                await expect(failing).rejects.toBe(boom);
                await expect(prisma.user.count()).resolves.toBe(0);
            });

            it("should support several levels of nesting", async () => {
                await users.runInTransaction(async tx1 => {
                    await users.create({ email: "l1@mail.com" }, { db: tx1 });

                    await users.runInTransaction(
                        async tx2 => {
                            await users.create({ email: "l2@mail.com" }, { db: tx2 });

                            await users
                                .runInTransaction(
                                    async tx3 => {
                                        await users.create({ email: "l3@mail.com" }, { db: tx3 });

                                        throw new Error("boom");
                                    },
                                    { db: tx2 },
                                )
                                .catch(() => undefined);
                        },
                        { db: tx1 },
                    );
                });

                const emails = (await prisma.user.findMany()).map((u: UserRow) => u.email).sort();

                expect(emails).toEqual(["l1@mail.com", "l2@mail.com"]);
            });

            it("should open a regular transaction when db is a root client", async () => {
                await users.runInTransaction(
                    async tx => {
                        await users.create({ email: "root@mail.com" }, { db: tx });
                    },
                    { db: prisma },
                );

                await expect(prisma.user.count()).resolves.toBe(1);
            });

            it("should let saveMany join a nested transaction", async () => {
                const boom = new Error("boom");

                await users.runInTransaction(async tx => {
                    await users
                        .runInTransaction(
                            async inner => {
                                await users.saveMany([{ email: "a@mail.com" }, { email: "b@mail.com" }], { db: inner });

                                throw boom;
                            },
                            { db: tx },
                        )
                        .catch(() => undefined);

                    await users.create({ email: "kept@mail.com" }, { db: tx });
                });

                const emails = (await prisma.user.findMany()).map((u: UserRow) => u.email);

                expect(emails).toEqual(["kept@mail.com"]);
            });

            it("should open a nested transaction through the static execInTransaction", async () => {
                await users.runInTransaction(async tx => {
                    await VSRepoPrisma7Adapter.execInTransaction(tx, async inner => {
                        await users.create({ email: "static@mail.com" }, { db: inner });
                    });

                    await VSRepoPrisma7Adapter.execInTransaction(tx, async inner => {
                        await users.create({ email: "discarded@mail.com" }, { db: inner });

                        throw new Error("boom");
                    }).catch(() => undefined);
                });

                const emails = (await prisma.user.findMany()).map((u: UserRow) => u.email);

                expect(emails).toEqual(["static@mail.com"]);
            });

            it("should accept maxWait in the adapterOptions of a transaction", async () => {
                const count = await users.runInTransaction(async tx => await users.count({}, { db: tx }), {
                    adapterOptions: { maxWait: 10_000 },
                });

                expect(count).toBe(0);
            });
        });

        describe("findOne with pagination.limit", () => {
            it("should ignore the limit and read the first record", async () => {
                for (const email of ["a@mail.com", "b@mail.com", "c@mail.com"]) await seedUser({ email });

                const read = (limit: number) => users.findOne({}, { order: { email: "asc" }, pagination: { limit } });

                for (const limit of [2, 0, -1]) {
                    await expect(read(limit)).resolves.toMatchObject({ email: "a@mail.com" });
                }
            });
        });

        describe("payloads the adapter resolves by itself", () => {
            it("should leave an unconfigured relation out of createMany and updateMany", async () => {
                const unconfigured = new VSRepoPrisma7Adapter<UserRow>(prisma, {
                    modelName: "user",
                    pkName: "id",
                    logLevel: VSLogLevel.NONE,
                });
                const relation = { posts: [{ title: "ignored" }] } as object;

                await unconfigured.createMany([{ email: "a@mail.com", ...relation }]);
                await expect(
                    unconfigured.updateMany({ email: "a@mail.com" }, { balance: 5, ...relation }),
                ).resolves.toBe(1);

                await expect(prisma.user.findFirst({ include: { posts: true } })).resolves.toMatchObject({
                    balance: 5,
                    posts: [],
                });
            });
        });

        describe("error mapping", () => {
            it("should map a unique violation to UNIQUE_CONSTRAINT_VIOLATION", async () => {
                await seedUser({ email: "taken@mail.com" });

                const error = await users.create({ email: "taken@mail.com" }).catch(e => e);

                expect(error).toBeInstanceOf(VSRepoAdapterError);
                expect(error.code).toBe(AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION);
                expect(error.originalError).toBeDefined();
            });

            it("should map a foreign key violation to FOREIGN_KEY_VIOLATION", async () => {
                await expect(posts.create({ title: "orphan", authorId: 987654 })).rejects.toMatchObject({
                    code: AdapterErrorCode.FOREIGN_KEY_VIOLATION,
                });
            });

            it("should map invalid data to INVALID_DATA", async () => {
                await expect(users.create({ email: 123 as any })).rejects.toMatchObject({
                    code: AdapterErrorCode.INVALID_DATA,
                });
            });

            it("should map the errors of a raw query by what the database reports", async () => {
                const insertAddress = (userId: number) =>
                    users.query(
                        `INSERT INTO ${quote("Address")} (${["street", "city", "country", "userId"].map(quote).join(", ")}) VALUES ('s', 'c', 'x', ${userId})`,
                        { modifying: true },
                    );
                const user = await seedUser();
                await insertAddress(user.id);

                await expect(insertAddress(user.id)).rejects.toMatchObject({
                    code: AdapterErrorCode.UNIQUE_CONSTRAINT_VIOLATION,
                });
                await expect(insertAddress(987654)).rejects.toMatchObject({
                    code: AdapterErrorCode.FOREIGN_KEY_VIOLATION,
                });
                await expect(users.query("DELETE FROM missing_table", { modifying: true })).rejects.toMatchObject({
                    code: AdapterErrorCode.TABLE_OR_COLUMN_NOT_FOUND,
                });
                await expect(users.query("SELEKT nothing", { modifying: false })).rejects.toMatchObject({
                    code: AdapterErrorCode.INVALID_QUERY,
                });
            });

            it("should map a CHECK violation to CHECK_VIOLATION", async () => {
                await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS check_test");
                await prisma.$executeRawUnsafe("CREATE TABLE check_test (amount INT CHECK (amount > 0))");

                try {
                    await expect(
                        users.query("INSERT INTO check_test (amount) VALUES (-1)", { modifying: true }),
                    ).rejects.toMatchObject({ code: AdapterErrorCode.CHECK_VIOLATION });
                } finally {
                    await prisma.$executeRawUnsafe("DROP TABLE check_test");
                }
            });

            // Only these two let both transactions write and refuse one of them in the COMMIT
            it.runIf(["postgresql", "cockroachdb"].includes(config.provider))(
                "should map a serialization conflict to TRANSACTION_CONFLICT",
                async () => {
                    /** Resolves only once both transactions got to it. */
                    const barrier = () => {
                        let arrived = 0;
                        let release!: () => void;
                        const released = new Promise<void>(resolve => (release = resolve));

                        return () => {
                            if (++arrived === 2) release();

                            return released;
                        };
                    };
                    const bothRead = barrier();
                    const bothWrote = barrier();

                    const createAfterCounting = (email: string) =>
                        users.runInTransaction(
                            async tx => {
                                await users.count({}, { db: tx });
                                await bothRead();
                                await users.create({ email }, { db: tx });
                                await bothWrote();
                            },
                            { isolationLevel: VSRepoIsolationLevel.SERIALIZABLE },
                        );

                    const results = await Promise.allSettled([
                        createAfterCounting("a@mail.com"),
                        createAfterCounting("b@mail.com"),
                    ]);
                    const failures = results.filter(result => result.status === "rejected");

                    expect(failures).toHaveLength(1);
                    expect(failures[0]!.reason).toBeInstanceOf(VSRepoAdapterError);
                    expect(failures[0]!.reason.code).toBe(AdapterErrorCode.TRANSACTION_CONFLICT);
                },
            );
        });
    });
}
