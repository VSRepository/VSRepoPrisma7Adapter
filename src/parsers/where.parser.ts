import { AdapterErrorCode, VSRepoAdapterError, VSRepoWhere } from "vsrepo";
import { INSENSITIVE_MODE_PROVIDERS } from "../constants/provider-capabilities.constant.js";
import { PlainObject } from "../types/plain-object.type.js";
import { PrismaProvider } from "../types/prisma-provider.type.js";
import { escapeLikePattern } from "../utils/escape-like-pattern.util.js";
import { isPlainObject } from "../validators/is-plain-object.validator.js";
import { isPrismaNull } from "../validators/is-prisma-null.validator.js";

const SCALAR_OPERATORS = new Set([
    "equals",
    "not",
    "in",
    "notIn",
    "gt",
    "gte",
    "lt",
    "lte",
    "between",
    "contains",
    "startsWith",
    "endsWith",
    "like",
    "ignoreCase",
]);

/** O único formato que o Prisma trata como "não bate com nada", e só sozinho: ao lado de outros filtros ele é ignorado. */
const isNever = (where: PlainObject): boolean => Array.isArray(where.OR) && where.OR.length === 0;

/** Filtro que sempre bate, mas que não é um filtro vazio: dentro de um `OR`, ele não pode ser descartado. */
const ALWAYS: PlainObject = {};

const isEmpty = (where: PlainObject): boolean => where !== ALWAYS && Object.keys(where).length === 0;

const toArray = <V>(value: V | V[]): V[] => (Array.isArray(value) ? value : [value]);

/** Combina condições não vazias com `AND`. */
function all(conditions: PlainObject[]): PlainObject {
    if (conditions.some(isNever)) return { OR: [] };

    const restrictive = conditions.filter(condition => condition !== ALWAYS);

    return restrictive.length > 1 ? { AND: restrictive } : (restrictive[0] ?? ALWAYS);
}

/** Combina condições não vazias com `OR`. */
function any(conditions: PlainObject[]): PlainObject {
    if (conditions.includes(ALWAYS)) return ALWAYS;

    const possible = conditions.filter(condition => !isNever(condition));

    return possible.length === 1 ? possible[0]! : { OR: possible };
}

const isToOneFilter = (value: unknown): value is PlainObject =>
    isPlainObject(value) && (value._with !== undefined || value._without !== undefined);

/** Diz se o filtro usa `_with`/`_without` na própria entidade, sem contar os de dentro de outras relações. */
function hasToOneFilter(where: unknown): boolean {
    return Object.entries((where ?? {}) as PlainObject).some(([key, value]) =>
        key === "AND" || key === "OR" || key === "NOT" ? toArray(value).some(hasToOneFilter) : isToOneFilter(value),
    );
}

/** O registro relacionado não existe, ou existe e não bate com `filter`. */
function parseWithout(
    field: string,
    filter: unknown,
    provider: PrismaProvider | undefined,
    escapeLikeWildcards: boolean | undefined,
): PlainObject {
    const missing = { [field]: { isNot: {} } };
    const negated = parseNegated(filter, provider, escapeLikeWildcards);

    return isEmpty(negated) || isNever(negated) ? missing : { OR: [missing, { [field]: { is: negated } }] };
}

/**
 * Converte a negação de `where`, ou devolve um filtro vazio se ele for vazio.
 *
 * Ao negar um `is`, o Prisma bate com um registro relacionado cujo campo é `null` no `updateMany` e no `deleteMany`, mas
 * não no `findMany`. Por isso a negação é distribuída até ficar dentro da relação, onde os dois dão o mesmo resultado.
 */
function parseNegated(
    where: unknown,
    provider: PrismaProvider | undefined,
    escapeLikeWildcards: boolean | undefined,
): PlainObject {
    const parse = (item: unknown): PlainObject =>
        parsePrismaWhere(item as VSRepoWhere<unknown>, provider, escapeLikeWildcards) ?? {};

    if (!hasToOneFilter(where)) return parse({ NOT: where });

    const conditions: PlainObject[] = [];

    for (const [key, value] of Object.entries(where as PlainObject)) {
        if (value === undefined) continue;

        const negatedItems = () =>
            toArray(value)
                .map(item => parseNegated(item, provider, escapeLikeWildcards))
                .filter(condition => !isEmpty(condition));

        if (key === "AND") {
            conditions.push(...negatedItems());
        } else if (key === "OR") {
            conditions.push(all(negatedItems()));
        } else if (key === "NOT") {
            conditions.push(...toArray(value).map(parse));
        } else if (isToOneFilter(value)) {
            if (value._with !== undefined)
                conditions.push(parseWithout(key, value._with, provider, escapeLikeWildcards));
            if (value._without !== undefined) conditions.push({ [key]: { is: parse(value._without) } });
        } else {
            conditions.push(parse({ NOT: { [key]: value } }));
        }
    }

    const nonEmpty = conditions.filter(condition => !isEmpty(condition));

    return nonEmpty.length > 0 ? any(nonEmpty) : {};
}

/**
 * O `not` do Prisma nega cada operador em separado (`not: { gte: 1, lte: 5 }` = `< 1 AND > 5`, que nunca bate), e um
 * `not` com valor direto dentro de outro só nega uma vez (`not: { not: 1 }` = `<> 1`). O `mode` do `ignoreCase` também não
 * é aceito dentro do `not`, e ao lado dele o `equals` vira `ILIKE`. Nesses casos a negação vai para o `NOT` do `where`.
 */
function needsWhereNot(operand: PlainObject, ignoreCase: boolean): boolean {
    const operators = Object.keys(operand).filter(key => operand[key] !== undefined);

    if (!operators.every(key => SCALAR_OPERATORS.has(key))) return false;

    return (
        operators.length > 1 ||
        operators.includes("between") ||
        operators.includes("not") ||
        (ignoreCase && operators.includes("equals"))
    );
}

/** @param extras Recebe as condições do campo que não cabem no objeto dele e precisam ser combinadas com `AND`. */
function parseFieldValue(
    field: string,
    value: unknown,
    provider: PrismaProvider | undefined,
    escapeLikeWildcards: boolean | undefined,
    extras: PlainObject[],
): unknown {
    if (!isPlainObject(value)) {
        return value;
    }

    const result: PlainObject = {};
    const ignoreCase = value.ignoreCase === true;

    // Dois operadores iguais no mesmo campo (ex: `between` e `gte`) não cabem no mesmo objeto.
    const setOp = (op: string, operand: unknown): void => {
        if (Object.hasOwn(result, op))
            extras.push({ [field]: { [op]: operand, ...(ignoreCase && { mode: "insensitive" }) } });
        else result[op] = operand;
    };

    for (const [key, val] of Object.entries(value)) {
        if (val === undefined) continue;

        switch (key) {
            case "ignoreCase": {
                if (val !== true) break;

                if (provider && !INSENSITIVE_MODE_PROVIDERS.has(provider)) {
                    throw new VSRepoAdapterError(
                        `The 'ignoreCase' option is not supported by the '${provider}' provider, since Prisma only ` +
                            `supports case-insensitive filtering on PostgreSQL and CockroachDB. ` +
                            `Remove 'ignoreCase' to filter using the database's own collation rules.`,
                        AdapterErrorCode.NOT_SUPPORTED,
                        null,
                    );
                }

                result.mode = "insensitive";
                break;
            }

            case "between": {
                const [min, max] = val as [any, any];
                if (min !== undefined) setOp("gte", min);
                if (max !== undefined) setOp("lte", max);
                break;
            }

            // Com `mode: "insensitive"`, o Prisma compara o `equals` e o `not` com `ILIKE`, em que `%` e `_` são curingas.
            // Já o `in` e o `notIn` usam `LOWER()`, que compara o texto exato.
            case "equals": {
                if (ignoreCase && typeof val === "string") setOp("in", [val]);
                else setOp("equals", val);
                break;
            }

            case "not": {
                if (ignoreCase && typeof val === "string") {
                    setOp("notIn", [val]);
                    break;
                }

                if (isPlainObject(val) && needsWhereNot(val, ignoreCase)) {
                    const operand = { ignoreCase: value.ignoreCase, ...val };
                    const inner = parsePrismaWhere(
                        { [field]: operand } as VSRepoWhere<unknown>,
                        provider,
                        escapeLikeWildcards,
                    )!;

                    if (!isEmpty(inner)) extras.push({ NOT: inner });
                    break;
                }

                const negated = parseFieldValue(field, val, provider, escapeLikeWildcards, extras);

                if (!isPlainObject(negated) || Object.keys(negated).some(op => op !== "mode")) result.not = negated;
                break;
            }

            case "_some": {
                result.some = parsePrismaWhere(value._some as VSRepoWhere<unknown>, provider, escapeLikeWildcards);
                break;
            }

            case "_every": {
                // O `every` nega o filtro, então um `_with`/`_without` dentro dele precisa do mesmo cuidado que no `NOT`
                if (hasToOneFilter(value._every))
                    setOp("none", parseNegated(value._every, provider, escapeLikeWildcards));
                else
                    result.every = parsePrismaWhere(
                        value._every as VSRepoWhere<unknown>,
                        provider,
                        escapeLikeWildcards,
                    );
                break;
            }

            case "_none": {
                setOp("none", parsePrismaWhere(value._none as VSRepoWhere<unknown>, provider, escapeLikeWildcards));
                break;
            }

            case "_with": {
                result.is = parsePrismaWhere(value._with as VSRepoWhere<unknown>, provider, escapeLikeWildcards);
                break;
            }

            case "_without": {
                extras.push(parseWithout(field, value._without, provider, escapeLikeWildcards));
                break;
            }

            case "contains":
            case "startsWith":
            case "endsWith": {
                setOp(key, escapeLikeWildcards && typeof val === "string" ? escapeLikePattern(val, provider) : val);
                break;
            }

            case "like": {
                throw new VSRepoAdapterError(
                    `The 'like' operator is not supported by the Prisma adapter, since Prisma has no equivalent. ` +
                        `Use 'contains', 'startsWith' or 'endsWith' instead.`,
                    AdapterErrorCode.NOT_SUPPORTED,
                    null,
                );
            }

            default:
                setOp(key, val);
        }
    }

    return result;
}

/**
 * Converts a `VSRepoWhere` into a Prisma `where`.
 *
 * As condições vazias e as que nunca (ou sempre) batem são resolvidas aqui: o Prisma ignora um `OR: []` que não esteja
 * sozinho, e assim o filtro traria registros que não deveria.
 */
export function parsePrismaWhere<T>(
    where: VSRepoWhere<T> | undefined,
    provider?: PrismaProvider,
    escapeLikeWildcards?: boolean,
): PlainObject | undefined {
    if (where === undefined) return undefined;

    const result: PlainObject = {};
    const extras: PlainObject[] = [];
    let hasAlways = false;

    const parseNonEmpty = (nested: unknown): PlainObject[] =>
        toArray(nested)
            .map(item => parsePrismaWhere(item as VSRepoWhere<T>, provider, escapeLikeWildcards) ?? {})
            .filter(condition => !isEmpty(condition));

    for (const [key, value] of Object.entries(where)) {
        if (value === undefined) continue;

        switch (key) {
            case "AND": {
                const conditions = parseNonEmpty(value);
                const restrictive = conditions.filter(condition => condition !== ALWAYS);

                if (conditions.some(isNever)) return { OR: [] };
                if (restrictive.length > 0) result.AND = Array.isArray(value) ? restrictive : restrictive[0];
                else if (conditions.length > 0) hasAlways = true;
                break;
            }

            // O Prisma só aceita um array no `OR`.
            case "OR": {
                const conditions = parseNonEmpty(value).filter(condition => !isNever(condition));

                if (conditions.length === 0) return { OR: [] };
                if (conditions.includes(ALWAYS)) hasAlways = true;
                else result.OR = conditions;
                break;
            }

            case "NOT": {
                const items = toArray(value as unknown);
                const negated = items
                    .filter(hasToOneFilter)
                    .map(item => parseNegated(item, provider, escapeLikeWildcards))
                    .filter(condition => !isEmpty(condition));

                if (negated.some(isNever)) return { OR: [] };
                if (negated.includes(ALWAYS)) hasAlways = true;
                extras.push(...negated.filter(condition => condition !== ALWAYS));

                const conditions = parseNonEmpty(items.filter(item => !hasToOneFilter(item)));
                const possible = conditions.filter(condition => !isNever(condition));

                if (conditions.includes(ALWAYS)) return { OR: [] };
                if (possible.length > 0) result.NOT = Array.isArray(value) ? possible : possible[0];
                else if (conditions.length > 0) hasAlways = true;
                break;
            }

            default: {
                // O Prisma só aceita esses valores dentro de um operador
                if (isPrismaNull(value)) {
                    result[key] = { equals: value };
                    break;
                }

                const parsed = parseFieldValue(key, value, provider, escapeLikeWildcards, extras);

                // Um campo sem operadores não filtra nada, ou só filtra pelo que foi para `extras`
                if (!isPlainObject(parsed) || Object.keys(parsed).some(op => op !== "mode")) result[key] = parsed;
            }
        }
    }

    if (extras.length > 0) {
        result.AND = [...(result.AND === undefined ? [] : toArray(result.AND as PlainObject)), ...extras];
    }

    return hasAlways && isEmpty(result) ? ALWAYS : result;
}
