/** O símbolo que o Prisma põe nesses valores, registrado com `Symbol.for`, então é o mesmo em todo client. */
const PRISMA_OBJECT_ENUM_VALUE = Symbol.for("prisma.objectEnumValue");

/** Diz se `value` é `Prisma.DbNull`, `Prisma.JsonNull` ou `Prisma.AnyNull`. */
export function isPrismaNull(value: unknown): boolean {
    return (
        typeof value === "object" &&
        value !== null &&
        (value as Record<symbol, unknown>)[PRISMA_OBJECT_ENUM_VALUE] === true
    );
}
