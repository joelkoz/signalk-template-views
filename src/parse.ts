/**
 * Parsing view text with mustache.js, and the rules on what a view may use.
 */

import Mustache from 'mustache'
import { parseTag } from './tags.js'

/**
 * A parsed Mustache token, as mustache.js produces it:
 * `[type, value, start, end, children?, closeIndex?]`. Section tokens
 * (`#`, `^`) carry their children at index 4.
 */
export type Token = [string, string, number, number, Token[]?, number?]

export type ParseFailureCode =
  | 'invalid-mustache'
  | 'nesting-too-deep'
  | 'partial-not-allowed'
  | 'delimiter-change-not-allowed'
  | 'format-in-section'
  | 'list-not-in-section'
  | 'list-with-specifier'

export type ParseResult =
  | { ok: true; tokens: readonly Token[] }
  | { ok: false; code: ParseFailureCode; error: string }

/** The only delimiters a view uses; delimiter changes are not allowed. */
const TAGS: [string, string] = ['{{', '}}']

// A private writer, so global Mustache settings (tags, cache) used by other
// code in the host never affect a view. Its own unbounded cache is turned
// off: a template editor re-parses on every keystroke. A small bounded cache
// stands in for it.
const writer = new Mustache.Writer()
;(writer as unknown as { templateCache: undefined }).templateCache = undefined

const CACHE_LIMIT = 100
const cache = new Map<string, ParseResult>()

type Disallowed = { code: ParseFailureCode; error: string }

/**
 * The deepest section nesting a view may use. Real views nest a few levels;
 * the limit keeps every recursive walk over the tokens far from the stack
 * limit, so the verdict on a text never depends on the caller's stack.
 */
export const MAX_SECTION_DEPTH = 64

/** Texts longer than this are parsed every time rather than cached. */
const CACHE_MAX_TEXT = 16384

/**
 * The first violation in document order, or undefined. Iterative, so a
 * deeply nested text cannot overflow the stack here.
 */
const findDisallowed = (tokens: readonly Token[]): Disallowed | undefined => {
  const stack: Array<{ tokens: readonly Token[]; index: number }> = [{ tokens, index: 0 }]
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!
    const t = frame.tokens[frame.index]
    if (t === undefined) {
      stack.pop()
      continue
    }
    frame.index++
    if (t[0] === '>') {
      return { code: 'partial-not-allowed', error: `partials are not allowed: {{> ${t[1]}}}` }
    }
    if (t[0] === '=') {
      return { code: 'delimiter-change-not-allowed', error: 'delimiter changes are not allowed' }
    }
    if (t[0] === '#' || t[0] === '^') {
      const p = parseTag(t[1])
      if (p.refs && p.specifier !== undefined) {
        return {
          code: 'list-with-specifier',
          error: `a comma list takes no specifier: {{${t[0]}${t[1]}}}`
        }
      }
      if (p.format !== undefined) {
        return {
          code: 'format-in-section',
          error: `a section tag takes no format, only a reference, a comparison or a comma list: {{${t[0]}${t[1]}}}`
        }
      }
    } else if ((t[0] === 'name' || t[0] === '&') && parseTag(t[1]).refs) {
      const shown = t[0] === '&' ? `{{{${t[1]}}}} or {{& ${t[1]}}}` : `{{${t[1]}}}`
      return {
        code: 'list-not-in-section',
        error: `a comma list is allowed only in a section tag: ${shown}`
      }
    }
    const children = t[4]
    if (children) {
      // The stack holds the top level plus one frame per open section.
      if (stack.length > MAX_SECTION_DEPTH) {
        return {
          code: 'nesting-too-deep',
          error: `sections are nested more than ${MAX_SECTION_DEPTH} deep`
        }
      }
      stack.push({ tokens: children, index: 0 })
    }
  }
  return undefined
}

/**
 * Parse view text. Fails when it is not valid Mustache, nests sections more
 * than MAX_SECTION_DEPTH deep, uses a partial or a delimiter change, puts
 * a format in a section tag, or uses a comma list outside a section tag or
 * with a specifier (spec §1.7). The returned tokens are shared
 * between callers and must not be modified.
 */
export const parseViewText = (text: string): ParseResult => {
  if (typeof text !== 'string') {
    return { ok: false, code: 'invalid-mustache', error: 'view text is not a string' }
  }
  const hit = cache.get(text)
  if (hit) return hit
  let result: ParseResult
  try {
    const tokens = writer.parse(text, TAGS) as unknown as Token[]
    const disallowed = findDisallowed(tokens)
    result = disallowed ? { ok: false, ...disallowed } : { ok: true, tokens }
  } catch (e) {
    result = {
      ok: false,
      code: 'invalid-mustache',
      error: e instanceof Error ? e.message : String(e)
    }
  }
  if (text.length > CACHE_MAX_TEXT) return result
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(text, result)
  return result
}

/** Every tag name the view uses, in order, with its token type. */
export const viewTags = (
  tokens: readonly Token[]
): Array<{ type: string; name: string }> => {
  const out: Array<{ type: string; name: string }> = []
  const walk = (ts: readonly Token[]) => {
    for (const t of ts) {
      if (t[0] === 'name' || t[0] === '&' || t[0] === '#' || t[0] === '^') {
        out.push({ type: t[0], name: t[1] })
      }
      const children = t[4]
      if (children) walk(children)
    }
  }
  walk(tokens)
  return out
}
