import { Ordering } from "vsrepo";
import { PlainObject } from "../types/plain-object.type.js";
import { isPlainObject } from "../validators/is-plain-object.validator.js";

function parseOrderByFields(order: PlainObject): PlainObject[] {
    return Object.entries(order).flatMap(([key, value]): PlainObject[] => {
        if (value === undefined) return [];
        if (typeof value === "string") return [{ [key]: value.toLowerCase() }];
        if (!isPlainObject(value)) return [{ [key]: value }];

        const nested = parseOrderByFields(value);

        return nested.length ? nested.map(field => ({ [key]: field })) : [{ [key]: {} }];
    });
}

/**
 * Use o segundo generic para tipar o retorno com o `OrderByInput`
 * do Prisma correspondente ao modelo.
 */
export function parsePrismaOrderBy<T>(order: Ordering<T> | undefined): PlainObject | PlainObject[] | undefined {
    if (!order) return;

    if (Array.isArray(order)) return order.flatMap(o => parseOrderByFields(o));

    const fields = parseOrderByFields(order);

    return fields.length > 1 ? fields : (fields[0] ?? {});
}
