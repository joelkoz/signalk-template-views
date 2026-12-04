/**
 * Validating a template's `views` for a template provider (spec §1.9).
 */

import { declaredFields, own } from './context.js'
import { parseViewText, viewTags } from './parse.js'
import { MARKDOWN } from './render.js'
import { isKnownMember, isKnownOperator, parseTag, tagRefs } from './tags.js'
import type { ResourceTemplate } from './types.js'

export type ViewErrorCode =
  | 'views-not-object'
  | 'view-not-object'
  | 'text-not-string'
  | 'unsupported-format'
  | 'invalid-mustache'
  | 'nesting-too-deep'
  | 'partial-not-allowed'
  | 'delimiter-change-not-allowed'
  | 'format-in-section'
  | 'list-not-in-section'
  | 'list-with-specifier'

export type ViewWarningCode =
  | 'undeclared-field'
  | 'unknown-member'
  | 'unknown-operator'
  | 'member-format'

export interface ValidationIssue<C extends string = string> {
  code: C
  /** Where the issue is, e.g. `views.detail.text`. */
  path: string
  message: string
  /** The tag name, for tag warnings. */
  tag?: string
}

export interface ViewsValidation {
  /** True when there are no errors. Warnings do not make a template invalid. */
  valid: boolean
  /** Reasons a template provider rejects the template (§1.9). */
  errors: ValidationIssue<ViewErrorCode>[]
  /**
   * Things an author probably got wrong. `undeclared-field` is the warning
   * §1.9 requires; the others are extra help.
   */
  warnings: ValidationIssue<ViewWarningCode>[]
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Validate one view's text against the template's declared fields.
 * `path` prefixes each issue's location.
 */
export const validateViewText = (
  text: unknown,
  template?: ResourceTemplate,
  path = 'text'
): ViewsValidation => {
  const errors: ViewsValidation['errors'] = []
  const warnings: ViewsValidation['warnings'] = []
  if (typeof text !== 'string') {
    errors.push({ code: 'text-not-string', path, message: 'view text must be a string' })
    return { valid: false, errors, warnings }
  }
  const parsed = parseViewText(text)
  if (!parsed.ok) {
    errors.push({ code: parsed.code, path, message: parsed.error })
    return { valid: false, errors, warnings }
  }
  const fields = declaredFields(template)
  const seen = new Set<string>()
  for (const { name } of viewTags(parsed.tokens)) {
    if (seen.has(name)) continue
    seen.add(name)
    const tag = parseTag(name)
    // Each reference: the tag's one reference, or each item of a comma list.
    for (const ref of tagRefs(tag)) {
      if (ref.startsWith('@')) {
        if (!isKnownMember(ref)) {
          warnings.push({
            code: 'unknown-member',
            path,
            tag: name,
            message: `{{${name}}}: ${ref} is not a defined @ member; it renders empty`
          })
        }
      } else if (!fields.has(ref)) {
        warnings.push({
          code: 'undeclared-field',
          path,
          tag: name,
          message: `{{${name}}}: "${ref}" is not a field the template's schema declares; it renders empty`
        })
      }
    }
    if (tag.operator !== undefined && !isKnownOperator(tag.operator)) {
      warnings.push({
        code: 'unknown-operator',
        path,
        tag: name,
        message: `{{${name}}}: "${tag.operator}" is not a defined operator; it prints nothing, and a section with it is false`
      })
    }
    if (tag.isMember && tag.format !== undefined && isKnownMember(tag.ref)) {
      warnings.push({
        code: 'member-format',
        path,
        tag: name,
        message: `{{${name}}}: no formats are defined for ${tag.ref} yet; it prints the plain value`
      })
    }
  }
  return { valid: true, errors, warnings }
}

/**
 * Validate a template's `views` member (spec §1.7, §1.9). Errors are the
 * reasons a template provider rejects a template; warnings are not. An
 * absent `views` is valid.
 */
export const validateViews = (template: ResourceTemplate): ViewsValidation => {
  const errors: ViewsValidation['errors'] = []
  const warnings: ViewsValidation['warnings'] = []
  const views = own(template, 'views')
  if (views === undefined) return { valid: true, errors, warnings }
  if (!isPlainObject(views)) {
    errors.push({ code: 'views-not-object', path: 'views', message: 'views must be an object' })
    return { valid: false, errors, warnings }
  }
  for (const name of Object.keys(views)) {
    const path = `views.${name}`
    const view = views[name]
    if (!isPlainObject(view)) {
      errors.push({ code: 'view-not-object', path, message: `view "${name}" must be an object` })
      continue
    }
    const format = own(view, 'format')
    if (Object.hasOwn(view, 'format') && format !== MARKDOWN) {
      errors.push({
        code: 'unsupported-format',
        path: `${path}.format`,
        message: `view "${name}" has format ${JSON.stringify(format)}; the only format defined is ${MARKDOWN}`
      })
    }
    const text = own(view, 'text')
    if (typeof text !== 'string') {
      errors.push({
        code: 'text-not-string',
        path: `${path}.text`,
        message: `view "${name}" must have a string text`
      })
      continue
    }
    const result = validateViewText(text, template, `${path}.text`)
    errors.push(...result.errors)
    warnings.push(...result.warnings)
  }
  return { valid: errors.length === 0, errors, warnings }
}
