/**
 * The shapes this package reads, and the formatters a host supplies.
 * Every member is optional: the package tolerates partial or malformed
 * templates and resources, and renders what it can.
 */

/** One field's JSON Schema, as a template's `schema.properties` holds it. */
export interface FieldSchema {
  type?: string | string[]
  title?: string
  description?: string
  enum?: unknown[]
  oneOf?: unknown[]
  anyOf?: unknown[]
  format?: string
  'x-sk-category'?: string
  [keyword: string]: unknown
}

/** A view object (spec §1.7). */
export interface TemplateView {
  text: string
  format?: string
}

/** A resource template (spec §1.5). Only the members this package reads. */
export interface ResourceTemplate {
  resourceType?: string
  id?: string
  name?: string
  description?: string
  schema?: {
    type?: string
    properties?: Record<string, FieldSchema>
    [keyword: string]: unknown
  }
  summary?: string[]
  views?: Record<string, TemplateView>
  [member: string]: unknown
}

/** A Signal K resource. Only the members this package reads. */
export interface Resource {
  name?: string
  description?: string
  type?: string
  /** Waypoints, routes and regions: a GeoJSON Feature. */
  feature?: {
    geometry?: { type?: string; coordinates?: unknown }
    properties?: Record<string, unknown>
  }
  /** Notes and custom types: the properties bag. */
  properties?: Record<string, unknown>
  /** Notes: a position. */
  position?: { latitude?: number; longitude?: number }
  [member: string]: unknown
}

export interface Position {
  latitude: number
  longitude: number
}

/** What the host's number formatter is asked to produce. */
export interface NumberFormatRequest {
  /** The field's name. */
  field: string
  /** The field's schema. */
  schema: FieldSchema
  /** The field's `x-sk-category`, when it declares one. */
  category?: string
  /**
   * The unit to convert to, from a `{{field|<unit>}}` tag. Absent for the
   * user's preferred unit (`{{field}}` and `{{field|value}}`).
   */
  unit?: string
  /** False for `{{field|value}}`: the number without its unit symbol. */
  symbol: boolean
}

/**
 * The formatting a host supplies. The package fetches nothing itself:
 * unit preferences, locale and position format are the host's.
 */
export interface Formatters {
  /**
   * Format a number field's stored value (in the base unit of its
   * `x-sk-category`). Return `null` or `undefined` when the request cannot
   * be met, such as a unit the field's category does not offer: the
   * renderer then falls back to the bare display value, and for that to
   * the number's plain decimal form.
   *
   * Default: the plain decimal form, with no unit symbol.
   */
  number?: (value: number, request: NumberFormatRequest) => string | null | undefined
  /**
   * Format a `format: date-time` string field for display, typically in
   * local time. Return `null` or `undefined` to show the stored value.
   *
   * Default: the stored value.
   */
  dateTime?: (
    value: string,
    request: { field: string; schema: FieldSchema }
  ) => string | null | undefined
  /**
   * Format a Point resource's position for `@position`, `@latitude` or
   * `@longitude`.
   *
   * Default: decimal degrees, `"<lat>, <lon>"` for `position`.
   */
  position?: (
    position: Position,
    part: 'position' | 'latitude' | 'longitude'
  ) => string | null | undefined
}

export interface RenderOptions {
  /** The host's formatters. */
  formatters?: Formatters
  /**
   * The resource's properties bag. Default: `feature.properties` for
   * waypoints, routes and regions; `properties` otherwise (spec §1.2).
   */
  bag?: Record<string, unknown>
}

/** Why a view did not render; the host then uses its fallback (§1.7). */
export type RenderFailure =
  /** The template has no view by that name, or it is not an object. */
  | 'absent'
  /** The view's `format` is not `text/markdown`. */
  | 'unsupported-format'
  /**
   * The view's `text` is missing or not a string, is not valid Mustache,
   * nests sections too deep, uses a partial or a delimiter change, puts a
   * format in a section tag, or uses a comma list outside a section tag or
   * with a specifier (REQUIREMENTS R3.1).
   */
  | 'invalid'
  /** A host formatter threw while rendering. */
  | 'error'

export type RenderResult =
  | { ok: true; markdown: string }
  | { ok: false; reason: RenderFailure; error?: string }
