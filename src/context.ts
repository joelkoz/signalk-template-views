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

const own = (obj: Record<string, unknown>, key: string): unknown =>
  Object.hasOwn(obj, key) ? obj[key] : undefined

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
  const type = template?.resourceType
  const featureBag =
    typeof type === 'string'
      ? FEATURE_BAG_TYPES.has(type)
      : isPlainObject(resource.feature)
  const bag = featureBag
    ? isPlainObject(resource.feature)
      ? resource.feature.properties
      : undefined
    : resource.properties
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
  const schema = template?.schema
  const props = isPlainObject(schema) ? schema.properties : undefined
  if (!isPlainObject(props)) return fields
  for (const name of Object.keys(props)) {
    const def = props[name]
    if (
      isValidPropertyName(name) &&
      !isReservedName(name, template?.resourceType) &&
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
  const geometry = isPlainObject(resource.feature)
    ? resource.feature.geometry
    : undefined
  if (isPlainObject(geometry)) {
    const coords = geometry.coordinates
    if (
      geometry.type === 'Point' &&
      Array.isArray(coords) &&
      Number.isFinite(coords[0]) &&
      Number.isFinite(coords[1])
    ) {
      return { latitude: coords[1] as number, longitude: coords[0] as number }
    }
    return undefined
  }
  const pos = resource.position
  if (
    isPlainObject(pos) &&
    Number.isFinite(pos.latitude) &&
    Number.isFinite(pos.longitude)
  ) {
    return { latitude: pos.latitude as number, longitude: pos.longitude as number }
  }
  return undefined
}

/** The schema's primary type: the first that is not `"null"`. */
export const fieldType = (schema: FieldSchema): string | undefined => {
  const t = schema.type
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

/** The display title of an enumerated value, from `oneOf`/`anyOf` `{ const, title }`. */
const enumTitle = (schema: FieldSchema, value: unknown): string | undefined => {
  const choices = Array.isArray(schema.oneOf)
    ? schema.oneOf
    : Array.isArray(schema.anyOf)
      ? schema.anyOf
      : undefined
  if (!choices) return undefined
  for (const c of choices) {
    if (isPlainObject(c) && Object.hasOwn(c, 'const') && c.const === value) {
      return typeof c.title === 'string' ? c.title : undefined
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
  options: RenderOptions = {}
): ViewContext => {
  const formatters: Formatters = options.formatters ?? {}
  const fields = declaredFields(template)
  const bag = isPlainObject(options.bag) ? options.bag : resourceBag(template, resource)
  const res: Record<string, unknown> = isPlainObject(resource) ? resource : {}

  const formatNumber = (
    field: string,
    schema: FieldSchema,
    value: number,
    unit: string | undefined,
    symbol: boolean
  ): string => {
    const f = formatters.number
    if (!f) return plainNumber(value)
    const category =
      typeof schema['x-sk-category'] === 'string' ? schema['x-sk-category'] : undefined
    const base = { field, schema, ...(category !== undefined ? { category } : {}) }
    let out = f(value, unit !== undefined ? { ...base, unit, symbol } : { ...base, symbol })
    // An unknown unit renders the bare display value.
    if (out == null && unit !== undefined) out = f(value, { ...base, symbol: true })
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
      return value === true ? 'Yes' : ''
    }
    const title = enumTitle(schema, value)
    if (title !== undefined) return title
    if (type === 'number' || type === 'integer' || (type === undefined && typeof value === 'number')) {
      return typeof value === 'number' && Number.isFinite(value)
        ? formatNumber(field, schema, value, unit, symbol)
        : ''
    }
    if (schema.format === 'date-time' && typeof value === 'string') {
      return formatters.dateTime?.(value, { field, schema }) ?? value
    }
    return String(value)
  }

  const isNumberField = (schema: FieldSchema) => {
    const t = fieldType(schema)
    return t === 'number' || t === 'integer'
  }

  const positionText = (part: 'position' | 'latitude' | 'longitude'): string => {
    const pos = pointPosition(resource)
    if (!pos) return ''
    const out = formatters.position?.(pos, part)
    if (out != null) return out
    if (part === 'latitude') return plainNumber(pos.latitude)
    if (part === 'longitude') return plainNumber(pos.longitude)
    return `${plainNumber(pos.latitude)}, ${plainNumber(pos.longitude)}`
  }

  /** An `@` member's value, and its unformatted string form for `eq`. */
  const member = (ref: string): { display: string; stored?: string } => {
    if (!isKnownMember(ref)) return { display: '' }
    const text = (v: unknown) => (typeof v === 'string' ? v : '')
    switch (ref) {
      case '@name':
        return { display: text(res.name), stored: storedString(res.name) }
      case '@description':
        return { display: text(res.description), stored: storedString(res.description) }
      case '@template':
        return { display: text(template?.name), stored: storedString(template?.name) }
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
    if (p.operator !== undefined) {
      // `eq` reads as a yes/no value; an unknown operator renders the bare
      // display value, like any unknown specifier.
      if (p.operator === 'eq') return equals(p) ? 'Yes' : ''
      return bareDisplay(p)
    }
    if (p.isMember) return member(p.ref).display
    const schema = fields.get(p.ref)
    if (!schema) return ''
    const spec = p.specifier
    if (spec === undefined) return fieldDisplay(p.ref, schema)
    if (spec === 'raw') {
      const value = own(bag, p.ref)
      return typeof value === 'object' ? '' : (storedString(value) ?? '')
    }
    if (spec === 'value') return fieldDisplay(p.ref, schema, undefined, false)
    // A unit. It applies to numbers; elsewhere it is an unknown specifier.
    return isNumberField(schema) ? fieldDisplay(p.ref, schema, spec) : fieldDisplay(p.ref, schema)
  }

  const bareDisplay = (p: ParsedTag): string => {
    if (p.isMember) return member(p.ref).display
    const schema = fields.get(p.ref)
    return schema ? fieldDisplay(p.ref, schema) : ''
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
      const p = parseTag(tag)
      if (p.operator !== undefined) {
        // An operator the client does not know makes the section false.
        v = p.operator === 'eq' ? equals(p) : false
      } else {
        v = variable(tag) !== ''
      }
      sections.set(tag, v)
    }
    return v
  }

  return { variable, section }
}
