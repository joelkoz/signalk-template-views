/**
 * Property names (spec §1.8) and reserved names (spec §1.6).
 */

/**
 * The pattern every property name a template declares in its `schema` must
 * match: ASCII letters, digits, `_`, `:` and `-`, not starting with a digit,
 * `:` or `-`.
 */
export const PROPERTY_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_:-]*$/

/** True when `name` is a legal template property name (§1.8). */
export const isValidPropertyName = (name: unknown): name is string =>
  typeof name === 'string' && PROPERTY_NAME_PATTERN.test(name)

/**
 * True when `name` is reserved in a properties bag (§1.6): `^sk[A-Z]`,
 * `readOnly`, and `coordinatesMeta` in a route's bag. Pass the template's
 * `resourceType` to apply the route-only rule.
 */
export const isReservedName = (name: string, resourceType?: string): boolean =>
  /^sk[A-Z]/.test(name) ||
  name === 'readOnly' ||
  (resourceType === 'routes' && name === 'coordinatesMeta')
