import { Ordering } from "vsrepo";
import { parsePrismaOrderBy } from "./order-by.parser.js";

interface User {
    id: string;
    name: string;
    posts: { title: string; tags: { name: string; category: { name: string } }[] }[];
    address: { city: string; state: string };
}

describe("parsePrismaOrderBy", () => {
    it("should convert an Ordering to a valid Prisma orderBy", () => {
        const order: Ordering<User> = { id: "ASC", name: "DESC" };

        const result = parsePrismaOrderBy(order);

        expect(result).toEqual([{ id: "asc" }, { name: "desc" }]);
    });

    it("should convert an Ordering array to a valid Prisma orderBy", () => {
        const order: Ordering<User> = [{ id: "ASC" }, { name: "desc" }];

        const result = parsePrismaOrderBy(order);

        expect(result).toEqual([{ id: "asc" }, { name: "desc" }]);
    });

    it("should convert a nested Ordering to a valid Prisma orderBy", () => {
        const order = {
            name: "ASC",
            address: {
                state: "DESC",
            },
        } as Ordering<User>;

        const result = parsePrismaOrderBy(order);

        expect(result).toEqual([{ name: "asc" }, { address: { state: "desc" } }]);
    });

    it("should keep an ordering by a single field as an object", () => {
        expect(parsePrismaOrderBy<User>({ name: "ASC" })).toEqual({ name: "asc" });
        expect(parsePrismaOrderBy<User>({ address: { city: "ASC" } })).toEqual({ address: { city: "asc" } });
        expect(parsePrismaOrderBy<User>({})).toEqual({});
    });

    it("should split the fields of a relation and the ones of each item of a list", () => {
        const result = parsePrismaOrderBy<User>([
            { address: { state: "asc", city: "desc" }, name: "asc" },
            { id: "desc" },
        ]);

        expect(result).toEqual([
            { address: { state: "asc" } },
            { address: { city: "desc" } },
            { name: "asc" },
            { id: "desc" },
        ]);
    });

    it("should ignore the undefined fields", () => {
        expect(parsePrismaOrderBy<User>({ id: undefined, name: "asc" })).toEqual({ name: "asc" });
    });
});
