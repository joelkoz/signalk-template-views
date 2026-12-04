/**
 * Tag-name parsing (spec §1.7, "Tag names").
 *
 * A tag name is a field reference or an `@` member, optionally followed by
 * `|` and a specifier. Everything before the first `|` is the reference, so
 * colons in field names need no quoting. A specifier that contains `:` is a
 * comparison (`<operator>:<literal>`); any other specifier is a format
 * (`value`, `raw` or a unit). Whitespace around `|` and around a
 * comparison's `:` is ignored.
 *
 * A section tag may instead list bare references separated by commas
 * (`dockMaxLoa,dockMaxBeam`): "any of several". Field names cannot contain
 * `,` (§1.8), and spaces around the commas are ignored.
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
  /**
   * Everything before the first `|`, trimmed: a field name or an `@`
   * member, or a comma list (see `refs`).
   */
  ref: string
  /** True when `ref` is a single reference starting with `@`. */
  isMember: boolean
  /** For a comma list, its references, each trimmed. */
  refs?: string[]
  /** Everything after the first `|`, trimmed, or undefined when there is no `|`. */
  specifier?: string
  /** For a comparison, the text before its first `:`. */
  operator?: string
  /** For a comparison, the text after its first `:`. */
  literal?: string
  /** For a specifier without `:`: a format such as `raw`, `value` or a unit. */
  format?: string
}

// Spaces, tabs and line breaks (a tag may span lines); not other Unicode
// whitespace, which could be part of a comparison literal.
const EDGE_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g
const trim = (s: string): string => s.replace(EDGE_SPACE, '')

/** The references a tag tests: a comma list's items, or its one reference. */
export const tagRefs = (p: ParsedTag): string[] => p.refs ?? [p.ref]

/**
 * Split a tag name into its reference and specifier. Each part is trimmed,
 * so `{{depth | ft}}` is `{{depth|ft}}` and `kind | eq: full` compares with
 * `full`.
 */
export const parseTag = (tag: string): ParsedTag => {
  const bar = tag.indexOf('|')
  const ref = trim(bar < 0 ? tag : tag.slice(0, bar))
  const isList = ref.includes(',')
  const parsed: ParsedTag = { tag, ref, isMember: !isList && ref.startsWith('@') }
  if (isList) parsed.refs = ref.split(',').map(trim)
  if (bar >= 0) {
    const specifier = trim(tag.slice(bar + 1))
    parsed.specifier = specifier
    const colon = specifier.indexOf(':')
    if (colon >= 0) {
      parsed.operator = trim(specifier.slice(0, colon))
      parsed.literal = trim(specifier.slice(colon + 1))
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
