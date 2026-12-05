/**
 * Resolving tag names against a resource (spec §1.7, "Tag names", "`@`
 * members", "Values and sections"). Values are computed lazily, only for
 * the tags a view uses, and cached for the render.
 */

import { isReservedName, isValidPropertyName } from './names.js'
import { isKnownMember, parseTag, type ParsedTag } from './tags.js'
import type {
  FieldSchema,
  Formatters,
  Position,
  RenderOptions,
  Resource,
  ResourceTemplate
} from './types.js'

const FEATURE_BAG_TYPES = new Set(['waypoints', 'routes', 'regions'])

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** An own property of an object, or undefined: never a prototype member. */
export const own = (obj: unknown, key: string): unknown =>
  isPlainObject(obj) && Object.hasOwn(obj, key) ? obj[key] : undefined

const ownString = (obj: unknown, key: string): string | undefined => {
  const v = own(obj, key)
  return typeof v === 'string' ? v : undefined
}

/**
 * The resource's properties bag (spec §1.2): `feature.properties` for
 * waypoints, routes and regions, `properties` for notes and custom types.
 * When the template names no resource type, a resource with a `feature`
 * uses `feature.properties`.
 */
export const resourceBag = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined
): Record<string, unknown> => {
  if (!isPlainObject(resource)) return {}
  const type = ownString(template, 'resourceType')
  const feature = own(resource, 'feature')
  const featureBag = type !== undefined ? FEATURE_BAG_TYPES.has(type) : isPlainObject(feature)
  const bag = featureBag ? own(feature, 'properties') : own(resource, 'properties')
  return isPlainObject(bag) ? bag : {}
}

/**
 * The fields a view may refer to: the names the template's schema declares,
 * excluding names that break §1.8 or are reserved (§1.6), which a client
 * strips before applying the schema.
 */
export const declaredFields = (
  template: ResourceTemplate | undefined
): Map<string, FieldSchema> => {
  const fields = new Map<string, FieldSchema>()
  const props = own(own(template, 'schema'), 'properties')
  if (!isPlainObject(props)) return fields
  const resourceType = ownString(template, 'resourceType')
  for (const name of Object.keys(props)) {
    const def = props[name]
    if (
      isValidPropertyName(name) &&
      !isReservedName(name, resourceType) &&
      isPlainObject(def)
    ) {
      fields.set(name, def as FieldSchema)
    }
  }
  return fields
}

/** A Point resource's position, or undefined. */
export const pointPosition = (
  resource: Resource | undefined
): Position | undefined => {
  if (!isPlainObject(resource)) return undefined
  const geometry = own(own(resource, 'feature'), 'geometry')
  if (isPlainObject(geometry)) {
    const coords = own(geometry, 'coordinates')
    if (
      own(geometry, 'type') === 'Point' &&
      Array.isArray(coords) &&
      Number.isFinite(coords[0]) &&
      Number.isFinite(coords[1])
    ) {
      return { latitude: coords[1] as number, longitude: coords[0] as number }
    }
    return undefined
  }
  const pos = own(resource, 'position')
  const latitude = own(pos, 'latitude')
  const longitude = own(pos, 'longitude')
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    return { latitude: latitude as number, longitude: longitude as number }
  }
  return undefined
}

/** The schema's primary type: the first that is not `"null"`. */
export const fieldType = (schema: FieldSchema): string | undefined => {
  const t = own(schema, 'type')
  if (typeof t === 'string') return t
  if (Array.isArray(t)) return t.find((x) => typeof x === 'string' && x !== 'null')
  return undefined
}

const isAbsent = (v: unknown) => v === undefined || v === null || v === ''

/** The stored value's string form, used by `raw` and `eq`; undefined when it has none. */
const storedString = (v: unknown): string | undefined => {
  if (v === undefined || v === null) return undefined
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return undefined
}

/**
 * The display title of an enumerated value, from the first `oneOf`/`anyOf`
 * `{ const, title }` entry matching it; undefined when that title is absent,
 * not a string, empty or only whitespace (R4.6).
 */
const enumTitle = (schema: FieldSchema, value: unknown): string | undefined => {
  const oneOf = own(schema, 'oneOf')
  const anyOf = own(schema, 'anyOf')
  const choices = Array.isArray(oneOf) ? oneOf : Array.isArray(anyOf) ? anyOf : undefined
  if (!choices) return undefined
  for (const c of choices) {
    if (isPlainObject(c) && Object.hasOwn(c, 'const') && c.const === value) {
      const title = ownString(c, 'title')
      return title !== undefined && title.trim() !== '' ? title : undefined
    }
  }
  return undefined
}

const plainNumber = (n: number): string => String(n)

export interface ViewContext {
  /** The text a `{{tag}}` or `{{{tag}}}` inserts, before escaping. */
  variable(tag: string): string
  /** Whether a `{{#tag}}` section is shown. */
  section(tag: string): boolean
}

/** Build the lazy, caching resolver for one render. */
export const createContext = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  options: RenderOptions | undefined = {},
  /**
   * When true, a formatter that throws is treated as giving no answer, so
   * the value falls back to its default form. The fallback helpers use it;
   * a view render does not, so it can report the failure.
   */
  lenient = false
): ViewContext => {
  const formatters = own(options, 'formatters')
  const optionBag = own(options, 'bag')
  const fields = declaredFields(template)
  const bag = isPlainObject(optionBag) ? optionBag : resourceBag(template, resource)

  /**
   * Call a host formatter; anything but a string is no answer. A formatter
   * may be an own member or a method of a class instance, but never one
   * inherited from Object.prototype.
   */
  const ask = (name: keyof Formatters, ...args: unknown[]): string | undefined => {
    let out: unknown
    try {
      if (typeof formatters !== 'object' || formatters === null) return undefined
      const host = formatters as Record<string, unknown>
      const f = host[name]
      if (typeof f !== 'function') return undefined
      if (!Object.hasOwn(host, name) && (Object.prototype as Record<string, unknown>)[name] === f) {
        return undefined
      }
      out = f.apply(host, args)
    } catch (e) {
      if (lenient) return undefined
      throw e
    }
    return typeof out === 'string' ? out : undefined
  }

  const formatNumber = (
    field: string,
    schema: FieldSchema,
    value: number,
    unit: string | undefined,
    symbol: boolean
  ): string => {
    const category = ownString(schema, 'x-sk-category')
    const base = { field, schema, ...(category !== undefined ? { category } : {}) }
    let out = ask('number', value, unit !== undefined ? { ...base, unit, symbol } : { ...base, symbol })
    // An unknown unit renders the bare display value.
    if (out === undefined && unit !== undefined) out = ask('number', value, { ...base, symbol: true })
    return out ?? plainNumber(value)
  }

  /** A field's display value; `unit`/`symbol` apply to numbers only. */
  const fieldDisplay = (
    field: string,
    schema: FieldSchema,
    unit?: string,
    symbol = true
  ): string => {
    const value = own(bag, field)
    if (isAbsent(value) || typeof value === 'object') return ''
    const type = fieldType(schema)
    if (type === 'object' || type === 'array') return ''
    if (type === 'boolean' || (type === undefined && typeof value === 'boolean')) {
      // A wrong-typed value in a boolean field shows nothing.
      return value === true ? 'Yes' : value === false ? 'No' : ''
    }
    const title = enumTitle(schema, value)
    if (title !== undefined) return title
    if (type === 'number' || type === 'integer' || (type === undefined && typeof value === 'number')) {
      return typeof value === 'number' && Number.isFinite(value)
        ? formatNumber(field, schema, value, unit, symbol)
        : ''
    }
    if (own(schema, 'format') === 'date-time' && typeof value === 'string') {
      return ask('dateTime', value, { field, schema }) ?? value
    }
    return String(value)
  }

  const isNumberField = (schema: FieldSchema) => {
    const t = fieldType(schema)
    return t === 'number' || t === 'integer'
  }

  /**
   * Whether a field has a value, for a section: present and not empty, and
   * the kind of value its type displays. A boolean has a value only when
   * true. Decided from the stored value, so it never calls a formatter.
   */
  const hasValue = (field: string, schema: FieldSchema): boolean => {
    const value = own(bag, field)
    if (isAbsent(value) || typeof value === 'object') return false
    const type = fieldType(schema)
    if (type === 'object' || type === 'array') return false
    if (type === 'boolean' || (type === undefined && typeof value === 'boolean')) {
      return value === true
    }
    if (enumTitle(schema, value) !== undefined) return true
    if (type === 'number' || type === 'integer' || (type === undefined && typeof value === 'number')) {
      return typeof value === 'number' && Number.isFinite(value)
    }
    return true
  }

  const positionText = (part: 'position' | 'latitude' | 'longitude'): string => {
    const pos = pointPosition(resource)
    if (!pos) return ''
    const out = ask('position', pos, part)
    if (out !== undefined) return out
    if (part === 'latitude') return plainNumber(pos.latitude)
    if (part === 'longitude') return plainNumber(pos.longitude)
    return `${plainNumber(pos.latitude)}, ${plainNumber(pos.longitude)}`
  }

  /** An `@` member's value, and its unformatted string form for `eq`. */
  const member = (ref: string): { display: string; stored?: string } => {
    if (!isKnownMember(ref)) return { display: '' }
    const text = (obj: unknown, key: string) => {
      const v = ownString(obj, key)
      return { display: v ?? '', ...(v !== undefined ? { stored: v } : {}) }
    }
    switch (ref) {
      case '@name':
        return text(resource, 'name')
      case '@description':
        return text(resource, 'description')
      case '@template':
        return text(template, 'name')
      case '@position':
        return { display: positionText('position') }
      case '@latitude':
        return { display: positionText('latitude') }
      case '@longitude':
        return { display: positionText('longitude') }
    }
  }

  /** `eq`: the stored value's string form equals the literal, exactly. */
  const equals = (p: ParsedTag): boolean => {
    const literal = p.literal ?? ''
    if (p.isMember) {
      const stored = member(p.ref).stored
      return stored !== undefined && stored === literal
    }
    if (!fields.has(p.ref)) return false
    const stored = storedString(own(bag, p.ref))
    return stored !== undefined && stored === literal
  }

  const resolveVariable = (p: ParsedTag): string => {
    // A comma list is only for sections; the parse rejects it here.
    if (p.refs) return ''
    if (p.operator !== undefined) {
      // A comparison prints Yes or No; one with an unknown operator prints
      // nothing.
      if (p.operator === 'eq') return equals(p) ? 'Yes' : 'No'
      return ''
    }
    // No formats are defined for members: any format prints the plain value.
    if (p.isMember) return member(p.ref).display
    const schema = fields.get(p.ref)
    if (!schema) return ''
    const format = p.format
    if (format === undefined || format === '') return fieldDisplay(p.ref, schema)
    if (format === 'raw') {
      const value = own(bag, p.ref)
      return typeof value === 'object' ? '' : (storedString(value) ?? '')
    }
    if (format === 'value') return fieldDisplay(p.ref, schema, undefined, false)
    // A unit. It applies to numbers; elsewhere it is an unknown format.
    return isNumberField(schema) ? fieldDisplay(p.ref, schema, format) : fieldDisplay(p.ref, schema)
  }

  /** A section's test: a comparison holds, or the reference has a value. */
  const resolveSection = (p: ParsedTag): boolean => {
    // Any of several: shown when any reference would show its own section.
    // (A list with a specifier is rejected by the parse.)
    if (p.refs) return p.refs.some((ref) => section(ref))
    // An operator the client does not know makes the section false.
    if (p.operator !== undefined) return p.operator === 'eq' && equals(p)
    // A format in a section tag is invalid and never reaches here (the
    // parse rejects it); the test ignores it regardless.
    if (p.isMember) {
      if (p.ref === '@position' || p.ref === '@latitude' || p.ref === '@longitude') {
        return pointPosition(resource) !== undefined
      }
      return (member(p.ref).stored ?? '') !== ''
    }
    const schema = fields.get(p.ref)
    return schema !== undefined && hasValue(p.ref, schema)
  }

  const variables = new Map<string, string>()
  const sections = new Map<string, boolean>()

  const variable = (tag: string): string => {
    let v = variables.get(tag)
    if (v === undefined) {
      v = resolveVariable(parseTag(tag))
      variables.set(tag, v)
    }
    return v
  }

  const section = (tag: string): boolean => {
    let v = sections.get(tag)
    if (v === undefined) {
      v = resolveSection(parseTag(tag))
      sections.set(tag, v)
    }
    return v
  }

  return { variable, section }
}
