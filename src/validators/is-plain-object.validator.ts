import { PlainObject } from "../types/plain-object.type.js";
import { isDecimal } from "./is-decimal.validator.js";

export function isPlainObject(value: unknown): value is PlainObject {
    if (typeof value !== "object" || value === null || Array.isArray(value) || isDecimal(value)) return false;

    const prototype = Object.getPrototypeOf(value);

    return prototype === null || prototype === Object.prototype;
}
