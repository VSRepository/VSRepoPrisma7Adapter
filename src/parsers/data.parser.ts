import { AdapterErrorCode, VSRepoAdapterError } from "vsrepo";
import { AdapterRelations } from "../types/adapter-relations.type.js";
import { PlainObject } from "../types/plain-object.type.js";
import type { Relation, ToOneStrategy } from "../types/relation.type.js";

export interface PrismaWriteData {
    create: PlainObject;
    update: PlainObject;
}

function omitKey(item: PlainObject, key: string): PlainObject {
    const clone = { ...item };
    delete clone[key];
    return clone;
}

function splitByPk(items: PlainObject[], pk: string): { withPk: PlainObject[]; withoutPk: PlainObject[] } {
    const withPk: PlainObject[] = [];
    const withoutPk: PlainObject[] = [];

    for (const item of items) {
        (item[pk] !== undefined ? withPk : withoutPk).push(item);
    }

    return { withPk, withoutPk };
}

/**
 * Keeps only the `knownKeys` of a related object, adding to `dropped` the names of the fields left out (typically the
 * relations it was loaded with, which Prisma would reject inside the nested write).
 */
function pickKnownKeys(item: PlainObject, knownKeys: ReadonlySet<string>, dropped: Set<string>): PlainObject {
    const picked: PlainObject = {};

    for (const [key, value] of Object.entries(item)) {
        if (knownKeys.has(key)) picked[key] = value;
        else if (value !== undefined) dropped.add(key);
    }

    return picked;
}

const DEFAULT_TO_ONE_FK_HERE_STRATEGY = "connect";
const DEFAULT_TO_ONE_FK_THERE_STRATEGY = "connectOrCreate";
/** `Relation.onUpdate` of a to-many relation when the config doesn't set one. */
const DEFAULT_TO_MANY_STRATEGY = "add";
/** `Relation.onDisconnect` of a to-one relation when the config doesn't set one. */
const DEFAULT_DISCONNECT_STRATEGY = "disconnect";

/**
 * `update` half of a to-one relation whose related object has its `pk`,
 * according to the relation's `onUpdate` ({@link ToOneStrategy}).
 */
function resolveExistingToOneUpdate(
    strategy: ToOneStrategy,
    pk: string,
    where: PlainObject,
    field: PlainObject,
): PlainObject {
    switch (strategy) {
        case "connect":
            return { connect: where };
        case "connectOrCreate":
            return { connectOrCreate: { where, create: field } };
        case "upsert":
            return { upsert: { where, create: field, update: omitKey(field, pk) } };
    }
}

function parseToOneRelation(
    field: PlainObject | null,
    relation: Relation<any, any, "oto" | "mto">,
): { create?: PlainObject; update?: PlainObject } {
    const updateStrategy =
        relation.onUpdate ??
        (relation.fkThere !== undefined ? DEFAULT_TO_ONE_FK_THERE_STRATEGY : DEFAULT_TO_ONE_FK_HERE_STRATEGY);

    if (field === null) {
        const disconnectStrategy = relation.onDisconnect ?? DEFAULT_DISCONNECT_STRATEGY;

        return disconnectStrategy === "delete" ? { update: { delete: true } } : { update: { disconnect: true } };
    }

    // Read before the FK is left out: both are the same field when the related entity shares the primary key of this one
    const pkValue = field[relation.pk];

    if (relation.fkThere !== undefined) {
        field = omitKey(field, relation.fkThere);
    }

    if (pkValue === undefined) {
        return {
            create: { create: field },
            update: updateStrategy === "upsert" ? { upsert: { create: field, update: field } } : { create: field },
        };
    }

    const where = { [relation.pk]: pkValue };

    return {
        // With a shared primary key, a record that doesn't exist yet can't have a related one to connect to
        create: relation.pk === relation.fkThere ? { create: field } : { connectOrCreate: { where, create: field } },
        update: resolveExistingToOneUpdate(updateStrategy, relation.pk, where, field),
    };
}

function parseToManyRelation(
    field: PlainObject[],
    relation: Relation<any, any, "otm" | "mtm">,
): { create: PlainObject; update: PlainObject } {
    const updateStrategy = relation.onUpdate ?? DEFAULT_TO_MANY_STRATEGY;
    const omitFk = (item: PlainObject) => (relation.fkThere === undefined ? item : omitKey(item, relation.fkThere));

    // Split before the FK is left out: it's the same field as the primary key when it is shared
    const split = splitByPk(field, relation.pk);
    const withPk = split.withPk;
    const withoutPk = split.withoutPk.map(omitFk);

    const connectOrCreate = withPk.map(item => ({
        where: { [relation.pk]: item[relation.pk] },
        create: omitFk(item),
    }));

    const upsert =
        relation.mode === "mtm"
            ? undefined
            : withPk.map(item => ({
                  where: { [relation.pk]: item[relation.pk] },
                  create: omitFk(item),
                  update: omitKey(omitFk(item), relation.pk),
              }));

    // With a shared primary key, a record that doesn't exist yet can't have related ones to connect to
    const create =
        relation.pk === relation.fkThere ? { create: field.map(omitFk) } : { create: withoutPk, connectOrCreate };

    if (updateStrategy === "add") {
        return {
            create,
            update: relation.mode === "mtm" ? { create: withoutPk, connectOrCreate } : { create: withoutPk, upsert },
        };
    }

    return {
        create,
        update:
            relation.mode === "mtm"
                ? { set: [], create: withoutPk, connectOrCreate }
                : {
                      deleteMany: {
                          [relation.pk]: { notIn: withPk.map(item => item[relation.pk]) },
                      },
                      create: withoutPk,
                      upsert,
                  },
    };
}

/**
 * Replaces the scalar FKs of the configured `fkHere` relations with a `connect` (or a `disconnect`, when `null`) of the
 * relation. Prisma doesn't accept a scalar FK next to the object of any relation that holds its FK in the same entity,
 * even when they are different relations.
 *
 * Only for a payload that has such an object. The primary key and the relations that are in the payload are left alone.
 */
function connectScalarFks(
    { create, update }: PrismaWriteData,
    relations: PlainObject,
    pkName: string,
    omittedKeys: readonly string[],
): void {
    for (const [name, relation] of Object.entries(relations) as [string, Relation<any, any, "oto" | "mto">][]) {
        const fk = relation.fkHere;

        if (fk === undefined || fk === pkName || omittedKeys.includes(fk) || !Object.hasOwn(create, fk)) continue;

        const value = create[fk];

        delete create[fk];
        delete update[fk];

        // There is nothing to disconnect from a record that doesn't exist yet
        if (value !== null) create[name] = { connect: { [relation.pk]: value } };
        update[name] = value === null ? { disconnect: true } : { connect: { [relation.pk]: value } };
    }
}

/**
 * @param relationKeys Scalar fields of the related model, by relation name. The related objects of a relation that
 * isn't in it are not filtered.
 * @param onNestedDrop Called with the fields left out of the related objects of a relation, when there are any.
 * @param pkCanBeAutoincrement Whether the type of the primary key allows an autoincrement (see `canBeAutoincrement`).
 * When it doesn't, Prisma takes the primary key next to an `fkHere` relation, so it is neither refused nor left out.
 */
export function parsePrismaWriteData<T>(
    obj: PlainObject,
    pkName: string,
    knownKeys: ReadonlySet<string>,
    relations?: AdapterRelations<T>,
    omitPkInUpdate = false,
    allowOmitPkWhenNeeded = false,
    relationKeys?: ReadonlyMap<string, ReadonlySet<string>>,
    onNestedDrop?: (relationName: string, fields: string[]) => void,
    pkCanBeAutoincrement = true,
): PrismaWriteData {
    let create: PlainObject = {};
    let update: PlainObject = {};

    /** Relation fields that hold their FK in this entity, and those FK fields. */
    const fkHereRelations: string[] = [];
    const keysToOmit: string[] = [];

    for (const [key, rawField] of Object.entries(obj)) {
        let field = rawField;

        if (field === undefined || !knownKeys.has(key)) continue;

        // `hasOwn`, since a scalar field can have the name of a member of `Object.prototype`, such as `constructor`
        const relation =
            relations && Object.hasOwn(relations, key) ? ((relations as PlainObject)[key] as Relation) : undefined;

        if (!relation) {
            create[key] = field;
            if (!omitPkInUpdate || key !== pkName) update[key] = field;
            continue;
        }

        const nestedKeys = relationKeys?.get(key);

        if (nestedKeys && field !== null) {
            const dropped = new Set<string>();

            field = Array.isArray(field)
                ? field.map(item => pickKnownKeys(item, nestedKeys, dropped))
                : pickKnownKeys(field, nestedKeys, dropped);

            if (dropped.size) onNestedDrop?.(key, [...dropped]);
        }

        if (relation.mode === "oto" || relation.mode === "mto") {
            if (relation.fkHere !== undefined) {
                fkHereRelations.push(key);
                keysToOmit.push(relation.fkHere);
            }

            const parsed = parseToOneRelation(field, relation);
            if (parsed.create !== undefined) create[key] = parsed.create;
            if (parsed.update !== undefined) update[key] = parsed.update;
            continue;
        }

        const parsed = parseToManyRelation(field as PlainObject[], relation);
        create[key] = parsed.create;
        update[key] = parsed.update;
    }

    if (fkHereRelations.length) {
        // A primary key that is also the FK of a relation is refused next to the object of any of them, whatever its type
        const pkIsFk = Object.values(relations as PlainObject).some(relation => relation?.fkHere === pkName);

        if (obj[pkName] !== undefined && (pkCanBeAutoincrement || pkIsFk)) {
            if (!allowOmitPkWhenNeeded) {
                const fields = fkHereRelations.map(name => `'${name}'`).join(", ");

                throw new VSRepoAdapterError(
                    `Cannot send the primary key '${pkName}' together with the relation field(s) ${fields}: ` +
                        `they hold their foreign key in this same entity, and Prisma rejects an autoincrement primary key, ` +
                        `or one that is also a foreign key, in a nested write of that kind ("Unknown argument"). ` +
                        `Either remove '${pkName}' from the payload, or set 'allowOmitPk: true' (in the adapter ` +
                        `config, or globally through 'setGlobalConfig') so the adapter drops it. Note that, with ` +
                        `'allowOmitPk', a record that doesn't exist yet is created with a database-generated ` +
                        `'${pkName}' instead of the one you sent.`,
                    AdapterErrorCode.INVALID_DATA,
                    null,
                );
            }

            keysToOmit.push(pkName);
        }

        for (const key of keysToOmit) {
            create = omitKey(create, key);
            update = omitKey(update, key);
        }

        connectScalarFks({ create, update }, relations as PlainObject, pkName, keysToOmit);
    }

    return { create, update };
}
