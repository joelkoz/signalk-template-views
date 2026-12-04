/**
 * Runs the language-neutral cases in cases/ against this package.
 */

import { describe, expect, it } from 'vitest'
import {
  escapeMarkdown,
  renderSummary,
  renderText,
  renderView,
  usesDescription,
  validateViews,
  type Resource,
  type ResourceTemplate
} from '../src/index.js'
import { loadCases, resource, stubFormatters, template, type Formatted } from './stubs.js'

interface RenderCase {
  name: string
  template: string | ResourceTemplate
  resource: string | Resource
  text?: string
  view?: string
  formatted?: Formatted
  expected?: string
  failure?: string
}

describe('cases/render.json', () => {
  for (const c of loadCases<RenderCase>('render.json').cases) {
    it(c.name, () => {
      const options = { formatters: stubFormatters(c.formatted) }
      const t = template(c.template)
      const r = resource(c.resource)
      const result =
        c.view !== undefined ? renderView(t, r, c.view, options) : renderText(c.text, t, r, options)
      if (c.failure !== undefined) {
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.reason).toBe(c.failure)
      } else {
        expect(result).toEqual({ ok: true, markdown: c.expected })
      }
    })
  }
})

interface SummaryCase {
  name: string
  template: string | ResourceTemplate
  resource: string | Resource
  formatted?: Formatted
  expected: string
  source: 'view' | 'fields'
}

describe('cases/summary.json', () => {
  for (const c of loadCases<SummaryCase>('summary.json').cases) {
    it(c.name, () => {
      const result = renderSummary(template(c.template), resource(c.resource), {
        formatters: stubFormatters(c.formatted)
      })
      expect(result).toEqual({ markdown: c.expected, source: c.source })
    })
  }
})

describe('cases/escape.json', () => {
  for (const c of loadCases<{ value: string; escaped: string }>('escape.json').cases) {
    it(JSON.stringify(c.value), () => {
      expect(escapeMarkdown(c.value)).toBe(c.escaped)
    })
  }
})

interface ValidateCase {
  name: string
  template: ResourceTemplate
  valid: boolean
  errors: string[]
  warnings: Array<{ code: string; tag: string }>
}

describe('cases/validate.json', () => {
  for (const c of loadCases<ValidateCase>('validate.json').cases) {
    it(c.name, () => {
      const result = validateViews(c.template)
      expect(result.valid).toBe(c.valid)
      expect(result.errors.map((e) => e.code)).toEqual(c.errors)
      expect(result.warnings.map((w) => ({ code: w.code, tag: w.tag }))).toEqual(c.warnings)
    })
  }
})

describe('cases/uses-description.json', () => {
  for (const c of loadCases<{ text: string; usesDescription: boolean }>('uses-description.json')
    .cases) {
    it(JSON.stringify(c.text), () => {
      expect(usesDescription(c.text)).toBe(c.usesDescription)
      expect(usesDescription({ text: c.text })).toBe(c.usesDescription)
    })
  }
})
