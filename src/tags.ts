/**
 * Tag-name parsing (spec §1.7, "Tag names").
 *
 * A tag name is a field reference or an `@` member, optionally followed by
 * `|` and a specifier. Everything before the first `|` is the reference, so
 * colons in field names need no quoting. A specifier that contains `:` is a
 * comparison (`<operator>:<literal>`); any other specifier is a format
 * (`value`, `raw` or a unit). Whitespace around `|` and around a
 * comparison's `:` is ignored.
 */

/** The `@` members the spec defines. */
export const MEMBERS = [
  '@name',
  '@description',
  '@position',
  '@latitude',
  '@longitude',
  '@template'
] as const

export type Member = (typeof MEMBERS)[number]

/** The operators the spec defines. */
export const OPERATORS = ['eq'] as const

export interface ParsedTag {
  /** The tag name as written (already trimmed by the Mustache parser). */
  tag: string
  /** Everything before the first `|`: a field name or an `@` member. */
  ref: string
  /** True when `ref` starts with `@`. */
  isMember: boolean
  /** Everything after the first `|`, or undefined when there is no `|`. */
  specifier?: string
  /** For a comparison, the text before its first `:`. */
  operator?: string
  /** For a comparison, the text after its first `:`. */
  literal?: string
  /** For a specifier without `:`: a format such as `raw`, `value` or a unit. */
  format?: string
}

/**
 * Split a tag name into its reference and specifier. Each part is trimmed,
 * so `{{depth | ft}}` is `{{depth|ft}}` and `kind | eq: full` compares with
 * `full`.
 */
export const parseTag = (tag: string): ParsedTag => {
  const bar = tag.indexOf('|')
  const ref = (bar < 0 ? tag : tag.slice(0, bar)).trim()
  const parsed: ParsedTag = { tag, ref, isMember: ref.startsWith('@') }
  if (bar >= 0) {
    const specifier = tag.slice(bar + 1).trim()
    parsed.specifier = specifier
    const colon = specifier.indexOf(':')
    if (colon >= 0) {
      parsed.operator = specifier.slice(0, colon).trim()
      parsed.literal = specifier.slice(colon + 1).trim()
    } else {
      parsed.format = specifier
    }
  }
  return parsed
}

export const isKnownMember = (ref: string): ref is Member =>
  (MEMBERS as readonly string[]).includes(ref)

export const isKnownOperator = (op: string): boolean =>
  (OPERATORS as readonly string[]).includes(op)
