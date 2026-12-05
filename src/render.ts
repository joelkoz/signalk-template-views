/**
 * Rendering views (spec §1.7).
 */

import { createContext, declaredFields, fieldType, own, type ViewContext } from './context.js'
import { escapeMarkdown } from './escape.js'
import { parseViewText, viewTags, type Token } from './parse.js'
import { parseTag } from './tags.js'
import type {
  FieldSchema,
  RenderOptions,
  RenderResult,
  Resource,
  ResourceTemplate,
  TemplateView
} from './types.js'

/** The only view format defined, and the default. */
export const MARKDOWN = 'text/markdown'

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Walk the parsed tokens. Sections never push a context: a section means
 * "has a value", so its body resolves names exactly as outside it.
 */
const renderTokens = (tokens: readonly Token[], ctx: ViewContext): string => {
  let out = ''
  for (const t of tokens) {
    switch (t[0]) {
      case 'text':
        out += t[1]
        break
      case 'name':
        out += escapeMarkdown(ctx.variable(t[1]))
        break
      case '&':
        out += ctx.variable(t[1])
        break
      case '#':
        if (ctx.section(t[1])) out += renderTokens(t[4] ?? [], ctx)
        break
      case '^':
        if (!ctx.section(t[1])) out += renderTokens(t[4] ?? [], ctx)
        break
      default:
        // Comments render nothing. Partials and delimiter changes were
        // rejected by the parse.
        break
    }
  }
  return out
}

/**
 * Render view text directly, without looking it up in the template, for an
 * editor's live preview. The template supplies the field schemas and
 * `@template`.
 */
export const renderText = (
  text: unknown,
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  options: RenderOptions = {}
): RenderResult => {
  if (typeof text !== 'string') {
    return { ok: false, reason: 'invalid', error: 'view text is not a string' }
  }
  const parsed = parseViewText(text)
  if (!parsed.ok) return { ok: false, reason: 'invalid', error: parsed.error }
  try {
    return {
      ok: true,
      markdown: renderTokens(parsed.tokens, createContext(template, resource, options))
    }
  } catch (e) {
    // A host formatter threw: the view fails to render, and the host falls back.
    return { ok: false, reason: 'error', error: e instanceof Error ? e.message : String(e) }
  }
}

/** The template's view by name, when it is an object. */
export const getView = (
  template: ResourceTemplate | undefined,
  viewName: string
): TemplateView | undefined => {
  const view = own(own(template, 'views'), viewName)
  return isPlainObject(view) ? (view as unknown as TemplateView) : undefined
}

/**
 * Render a template's view (`detail`, `summary`, or any other name) for a
 * resource. On failure the result says why, and the host uses its fallback:
 * its own field display for `detail`, the `summary` field list for
 * `summary` (see `renderSummary`).
 */
export const renderView = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  viewName: string,
  options: RenderOptions = {}
): RenderResult => {
  const view = getView(template, viewName)
  if (!view) return { ok: false, reason: 'absent' }
  const format = own(view, 'format')
  if (format !== undefined && format !== MARKDOWN) {
    return {
      ok: false,
      reason: 'unsupported-format',
      error: `unsupported view format: ${String(format)}`
    }
  }
  return renderText(own(view, 'text'), template, resource, options)
}

/**
 * True when the view prints `@description` (spec §1.7): a `{{@description}}`
 * or `{{{@description}}}` tag, inside a section or not. The view has then
 * placed the resource's description, so the host does not show it again. A
 * section that only tests it (`{{#@description}}`, `{{^@description}}`, or
 * a comma list containing it) does not count, nor does a comparison
 * (`{{@description|eq:x}}`, which prints Yes or No). Decided from the
 * parsed tags, not from the rendered output. A view that does not parse
 * never renders, so it is false.
 */
export const usesDescription = (view: TemplateView | string | undefined): boolean => {
  const text = typeof view === 'string' ? view : own(view, 'text')
  if (typeof text !== 'string') return false
  const parsed = parseViewText(text)
  if (!parsed.ok) return false
  return viewTags(parsed.tokens).some((t) => {
    // Only a tag that prints counts; a section that tests it does not.
    if (t.type !== 'name' && t.type !== '&') return false
    const p = parseTag(t.name)
    // A comparison prints Yes or No, not the description.
    return p.ref === '@description' && p.operator === undefined
  })
}

/** A field's label: its schema `title`, or its key when the title is absent, not a string, empty or only whitespace. */
const titleOf = (field: string, schema: FieldSchema): string => {
  const t = own(schema, 'title')
  return typeof t === 'string' && t.trim() !== '' ? t : field
}

/**
 * The template's fields that display a value, in schema order, with their
 * titles and display values (not escaped). A false yes/no field is listed
 * with the value `No`. A host can build its own field
 * display, the `detail` fallback, from it. A formatter that throws is
 * treated as giving no answer, so a fallback never fails.
 */
export const displayFields = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  options: RenderOptions = {}
): Array<{ field: string; title: string; value: string }> => {
  const ctx = createContext(template, resource, options, true)
  const out: Array<{ field: string; title: string; value: string }> = []
  for (const [field, schema] of declaredFields(template)) {
    const value = ctx.variable(field)
    if (value === '') continue
    out.push({ field, title: titleOf(field, schema), value })
  }
  return out
}

/**
 * The fallback summary (spec §1.7): the template's `summary` fields that
 * have a value, joined with ` · `, as Markdown. A yes/no field shows its
 * title when it is yes and is left out when it is no, since a bare "Yes"
 * would not say what it means. A formatter that throws is treated as giving
 * no answer, so a fallback never fails.
 */
export const summaryLine = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  options: RenderOptions = {}
): string => {
  const list = own(template, 'summary')
  const summary: unknown[] = Array.isArray(list) ? list : []
  const fields = declaredFields(template)
  const ctx = createContext(template, resource, options, true)
  const parts: string[] = []
  for (const field of summary) {
    if (typeof field !== 'string') continue
    const schema = fields.get(field)
    if (!schema) continue
    // A field with no value is left out; so is a false yes/no field.
    if (!ctx.section(field)) continue
    const value = ctx.variable(field)
    if (value === '') continue
    const isBoolean = fieldType(schema) === 'boolean'
    parts.push(escapeMarkdown(isBoolean ? titleOf(field, schema) : value))
  }
  return parts.join(' · ')
}

/**
 * The one-line summary: the `summary` view when it renders, otherwise the
 * `summary` field list. Either way the result is Markdown; a host may
 * reduce it to plain text and truncate it.
 */
export const renderSummary = (
  template: ResourceTemplate | undefined,
  resource: Resource | undefined,
  options: RenderOptions = {}
): { markdown: string; source: 'view' | 'fields' } => {
  const rendered = renderView(template, resource, 'summary', options)
  if (rendered.ok) return { markdown: rendered.markdown, source: 'view' }
  return { markdown: summaryLine(template, resource, options), source: 'fields' }
}
