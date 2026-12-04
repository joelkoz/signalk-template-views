/**
 * signalk-template-views: the reference renderer and validator for Signal K
 * resource-template views (Structured Resources, spec §1.7).
 */

export type {
  FieldSchema,
  Formatters,
  NumberFormatRequest,
  Position,
  RenderFailure,
  RenderOptions,
  RenderResult,
  Resource,
  ResourceTemplate,
  TemplateView
} from './types.js'

export {
  MARKDOWN,
  displayFields,
  getView,
  renderSummary,
  renderText,
  renderView,
  summaryLine,
  usesDescription
} from './render.js'

export {
  validateViewText,
  validateViews,
  type ValidationIssue,
  type ViewErrorCode,
  type ViewWarningCode,
  type ViewsValidation
} from './validate.js'

export { escapeMarkdown } from './escape.js'
export { PROPERTY_NAME_PATTERN, isReservedName, isValidPropertyName } from './names.js'
export { MEMBERS, OPERATORS, parseTag, type Member, type ParsedTag } from './tags.js'
export { declaredFields, pointPosition, resourceBag } from './context.js'
export { MAX_SECTION_DEPTH } from './parse.js'
