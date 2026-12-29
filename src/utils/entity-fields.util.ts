import type { VSRepoEntityFields, VSRepoRelationField } from "vsrepo";

/**
 * What the adapter reads of `PrismaClient._runtimeDataModel` (its `RuntimeDataModel`). `isList` is only there when the
 * client was generated with a full data model: the `prisma-client` generator prunes the fields to `name`, `kind`,
 * `type`, `relationName` and `dbName`.
 */
type RuntimeField = { name: string; kind: string; isList?: boolean; type?: string };
type RuntimeModel = { fields: readonly RuntimeField[] };
type RuntimeDataModel = { models: Readonly<Record<string, RuntimeModel>> };

/** Relations are `object`; `unsupported` columns can't be used in a filter. Scalars and enums can. */
const NOT_FILTERABLE_BY_VALUE = new Set(["object", "unsupported"]);

/**
 * The data model Prisma Client keeps at runtime. It is an internal property (`_runtimeDataModel`) that the client sets in its
 * constructor, and clients created with `$extends` inherit it through their prototype chain. Returns `undefined`
 * when it isn't there or doesn't look like it should, so the caller can degrade instead of failing.
 */
function readRuntimeDataModel(prisma: unknown): RuntimeDataModel | undefined {
    const dataModel = (prisma as { _runtimeDataModel?: unknown } | null | undefined)?._runtimeDataModel;

    if (typeof dataModel !== "object" || dataModel === null) return undefined;

    const models = (dataModel as { models?: unknown }).models;

    return typeof models === "object" && models !== null ? (dataModel as RuntimeDataModel) : undefined;
}

/**
 * Name of the model in the Prisma schema, which is how the relations refer to it. The delegate is `prisma.user` while
 * the model is `User`: `$name` has the latter, and a case-insensitive match covers its absence.
 */
export function resolvePrismaModelName(prisma: unknown, modelName: string): string {
    const delegate = (prisma as Record<string, { $name?: unknown }>)[modelName]!;
    const name = typeof delegate.$name === "string" ? delegate.$name : modelName;
    const models = readRuntimeDataModel(prisma)?.models;

    if (!models || models[name]) return name;

    const lower = name.toLowerCase();

    return Object.keys(models).find(key => key.toLowerCase() === lower) ?? name;
}

/** Only these types take an `autoincrement()` or a `sequence()` in the Prisma schema. */
const AUTOINCREMENT_TYPES: ReadonlySet<unknown> = new Set(["Int", "BigInt"]);

/**
 * Whether the type of a field allows an autoincrement. Prisma Client doesn't tell at runtime if the field has one, only
 * its type (`delegate.fields[field].typeName`), so this is `true` for any integer, and also when the type isn't known.
 */
export function canBeAutoincrement(prisma: unknown, modelName: string, field: string): boolean {
    const { fields } = (prisma as Record<string, { fields: Record<string, { typeName?: unknown } | undefined> }>)[
        modelName
    ]!;
    const typeName = fields[field]?.typeName;

    return typeof typeName !== "string" || AUTOINCREMENT_TYPES.has(typeName);
}

/** The part of the constructor's `relations` config (`AdapterRelations`) that tells the cardinality. */
type ConfiguredRelations = Readonly<Record<string, { mode?: string } | undefined>>;

/** `hasOwn`, since a field can have the name of a member of `Object.prototype`, such as `constructor`. */
const configuredRelation = (relations: ConfiguredRelations | undefined, name: string) =>
    relations && Object.hasOwn(relations, name) ? relations[name] : undefined;

const configuredKind = (relations: ConfiguredRelations | undefined, name: string) => {
    switch (configuredRelation(relations, name)?.mode) {
        case "oto":
        case "mto":
            return "to-one";
        case "otm":
        case "mtm":
            return "to-many";
        default:
            return;
    }
};

const scalarFieldsOf = (model: RuntimeModel) =>
    model.fields.filter(field => !NOT_FILTERABLE_BY_VALUE.has(field.kind)).map(field => field.name);

/**
 * Describes the fields of a model for `VSRepoAdapter.getEntityFields()`, from Prisma Client's runtime data model.
 *
 * - `scalarFields`: scalars and enums. Prisma has no filter by a relation's key (`{ author: 1 }` isn't valid, the FK
 *   column `authorId` is the scalar one), so no relation is listed in it, nor in the `scalarFields()` of a relation.
 * - `relations`: every relation, each with the scalar fields of the related model, resolved lazily, and its
 *   cardinality, which comes from, in this order: the `mode` of the relation in the `relations` config of the adapter
 *   (`oto`/`mto` are to-one, `otm`/`mtm` are to-many), then `isList` of the runtime data model. When neither is there,
 *   `kind` is left out, which makes the validation skip only the cardinality checks. The `entityReference` is the name
 *   of the related model, the same that `resolvePrismaModelName` returns for it.
 *
 * `relationKeys` has those same scalar fields for the relations of `configuredRelations` only: what the write parser
 * keeps of a related object. A relation whose model isn't known is left out of it, so it isn't filtered.
 *
 * If the runtime data model isn't available, it falls back to `delegate.fields` (public, scalars only) and leaves
 * `relations` out, which makes the validation skip what depends on the relations. `relationKeys` is empty then.
 */
export function describePrismaEntityFields(
    prisma: unknown,
    modelName: string,
    configuredRelations?: ConfiguredRelations,
): { entityFields: VSRepoEntityFields; relationKeys: ReadonlyMap<string, ReadonlySet<string>> } {
    const delegate = (prisma as Record<string, { fields: object }>)[modelName]!;
    const dataModel = readRuntimeDataModel(prisma);
    const model = dataModel?.models[resolvePrismaModelName(prisma, modelName)];
    const relationKeys = new Map<string, ReadonlySet<string>>();

    if (!dataModel || !model) return { entityFields: { scalarFields: Object.keys(delegate.fields) }, relationKeys };

    const relations: Record<string, VSRepoRelationField> = {};

    for (const field of model.fields) {
        if (field.kind !== "object") continue;

        const target = field.type === undefined ? undefined : dataModel.models[field.type];
        const relation: VSRepoRelationField = {};
        const kind =
            configuredKind(configuredRelations, field.name) ??
            (typeof field.isList === "boolean" ? (field.isList ? "to-many" : "to-one") : undefined);

        if (kind) relation.kind = kind;

        if (target) {
            relation.entityReference = field.type;

            if (configuredRelation(configuredRelations, field.name)) {
                relationKeys.set(field.name, new Set(scalarFieldsOf(target)));
            }

            relation.scalarFields = () => scalarFieldsOf(target);
        }

        relations[field.name] = relation;
    }

    return { entityFields: { scalarFields: scalarFieldsOf(model), relations }, relationKeys };
}
