/**
 * Behaviour of this package's API beyond the language-neutral cases: what
 * the host formatters are asked, laziness, failure modes, and helpers.
 */

import Mustache from 'mustache'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  displayFields,
  isReservedName,
  isValidPropertyName,
  parseTag,
  renderSummary,
  renderText,
  summaryLine,
  renderView,
  usesDescription,
  validateViewText,
  validateViews,
  resourceBag,
  type NumberFormatRequest,
  type ResourceTemplate
} from '../src/index.js'
import { resource, template } from './stubs.js'

const marina = template('marina')
const smith = resource('smith')

describe('number formatter requests', () => {
  it('passes the field, its schema, its category, the unit and whether to show a symbol', () => {
    const calls: NumberFormatRequest[] = []
    const number = (_v: number, req: NumberFormatRequest) => {
      calls.push(req)
      return 'x'
    }
    renderText('{{depth}} {{depth|value}} {{depth|ft}} {{vhf}}', marina, smith, {
      formatters: { number }
    })
    const depthSchema = marina.schema!.properties!.depth
    expect(calls).toEqual([
      { field: 'depth', schema: depthSchema, category: 'depth', symbol: true },
      { field: 'depth', schema: depthSchema, category: 'depth', symbol: false },
      { field: 'depth', schema: depthSchema, category: 'depth', unit: 'ft', symbol: true },
      { field: 'vhf', schema: marina.schema!.properties!.vhf, symbol: true }
    ])
  })

  it('asks again for the bare display value when a unit is refused', () => {
    const number = vi.fn((_v: number, req: NumberFormatRequest) =>
      req.unit === undefined ? '8 ft' : null
    )
    const r = renderText('{{depth|parsec}}', marina, smith, { formatters: { number } })
    expect(r).toEqual({ ok: true, markdown: '8 ft' })
    expect(number).toHaveBeenCalledTimes(2)
    expect(number.mock.calls[0]?.[0]).toBe(2.4384)
  })

  it('formats only the tags a view uses, once each', () => {
    const number = vi.fn(() => 'n')
    renderText('{{#depth}}{{depth}} {{depth}}{{/depth}}', marina, smith, {
      formatters: { number }
    })
    expect(number).toHaveBeenCalledTimes(1)
  })
})

describe('failures', () => {
  it('reports a formatter that throws as an error, so the host falls back', () => {
    const r = renderText('{{depth}}', marina, smith, {
      formatters: {
        number: () => {
          throw new Error('boom')
        }
      }
    })
    expect(r).toEqual({ ok: false, reason: 'error', error: 'boom' })
  })

  it('keeps the fallback helpers working when a formatter throws', () => {
    const formatters = {
      number: () => {
        throw new Error('boom')
      }
    }
    expect(renderSummary(marina, smith, { formatters })).toEqual({
      markdown: 'Full service · 2.4384 · Fuel',
      source: 'fields'
    })
    expect(displayFields(marina, smith, { formatters })[0]).toEqual({
      field: 'depth',
      title: 'Depth',
      value: '2.4384'
    })
  })

  it('treats a formatter result that is not a string as no answer', () => {
    const formatters = {
      number: () => 8 as unknown as string,
      dateTime: () => new Date(0) as unknown as string
    }
    expect(renderText('{{depth}} {{{depth}}} {{updated}}', marina, smith, { formatters })).toEqual({
      ok: true,
      markdown: '2.4384 2.4384 2026-12-04T15:30:00Z'
    })
  })

  it('accepts null options, and survives a formatter getter that throws in the fallbacks', () => {
    expect(renderSummary(marina, smith, null as unknown as undefined).source).toBe('view')
    expect(displayFields(marina, smith, null as unknown as undefined).length).toBeGreaterThan(0)
    const formatters = Object.defineProperty({}, 'number', {
      get() {
        throw new Error('getter')
      }
    })
    expect(summaryLine(marina, smith, { formatters })).toBe('Full service · 2.4384 · Fuel')
    expect(renderText('{{depth}}', marina, smith, { formatters })).toMatchObject({
      ok: false,
      reason: 'error'
    })
  })

  it('calls a formatter that is a class-instance method with its instance', () => {
    class Units {
      suffix = ' u'
      number(value: number) {
        return `${value}${this.suffix}`
      }
    }
    expect(renderText('{{vhf}}', marina, smith, { formatters: new Units() })).toEqual({
      ok: true,
      markdown: '16 u'
    })
  })

  it('rejects text that is not a string in validateViewText', () => {
    expect(validateViewText(42).errors.map((e) => e.code)).toEqual(['text-not-string'])
  })

  it('rejects very deep nesting without overflowing the stack', () => {
    const text = '{{#a}}'.repeat(8000) + '{{/a}}'.repeat(8000)
    expect(usesDescription(text)).toBe(false)
    expect(validateViews({ views: { d: { text } } }).errors.map((e) => e.code)).toEqual([
      'nesting-too-deep'
    ])
    expect(renderText(text, marina, smith)).toMatchObject({ ok: false, reason: 'invalid' })
  })

  it('tolerates a missing or malformed template and resource', () => {
    expect(renderView(undefined, undefined, 'detail')).toEqual({ ok: false, reason: 'absent' })
    expect(renderText('[{{x}}][{{@name}}][{{@position}}]', undefined, undefined)).toEqual({
      ok: true,
      markdown: '[][][]'
    })
    const odd = { schema: { properties: [] }, views: 'x' } as unknown as ResourceTemplate
    expect(renderView(odd, smith, 'detail')).toEqual({ ok: false, reason: 'absent' })
    expect(renderText('{{depth}}', odd, smith)).toEqual({ ok: true, markdown: '' })
  })

  it('ignores members inherited through a polluted prototype', () => {
    const proto = Object.prototype as Record<string, unknown>
    try {
      proto.views = { detail: { text: 'POLLUTED' } }
      proto.name = 'POLLUTED'
      proto.summary = ['x']
      proto.bag = { x: 'POLLUTED' }
      proto.number = () => 'POLLUTED'
      proto.title = 'POLLUTED'
      expect(renderView({}, {}, 'detail')).toEqual({ ok: false, reason: 'absent' })
      expect(renderText('[{{@name}}][{{@template}}]', {}, {})).toEqual({ ok: true, markdown: '[][]' })
      expect(validateViews({}).valid).toBe(true)
      const t: ResourceTemplate = {
        resourceType: 'notes',
        schema: { properties: { x: { type: 'string' }, n: { type: 'number' }, b: { type: 'boolean' } } },
        summary: ['b']
      }
      const r = { properties: { x: 'real', n: 3, b: true } }
      expect(renderText('{{x}} {{n}}', t, r, { formatters: {} })).toEqual({
        ok: true,
        markdown: 'real 3'
      })
      expect(renderSummary({ ...t, summary: undefined }, r)).toEqual({ markdown: '', source: 'fields' })
      expect(summaryLine(t, r)).toBe('b')
    } finally {
      for (const k of ['views', 'name', 'summary', 'bag', 'number', 'title']) delete proto[k]
    }
  })

  it('reads only own properties of the bag and the views', () => {
    const t: ResourceTemplate = {
      resourceType: 'notes',
      schema: { properties: { constructor: { type: 'string' }, toString: { type: 'string' } } }
    }
    expect(renderText('[{{constructor}}][{{toString}}]', t, { properties: {} })).toEqual({
      ok: true,
      markdown: '[][]'
    })
    expect(renderView(t, {}, 'toString')).toEqual({ ok: false, reason: 'absent' })
  })
})

describe('isolation from global Mustache settings', () => {
  const tags = Mustache.tags
  const escape = Mustache.escape
  afterEach(() => {
    Mustache.tags = tags
    Mustache.escape = escape
  })

  it('ignores a host that changed the global tags or escape', () => {
    Mustache.tags = ['<%', '%>']
    Mustache.escape = (s: string) => `!${s}!`
    expect(renderText('{{@name}}', marina, smith)).toEqual({
      ok: true,
      markdown: 'Smith\\_\\&\\_Sons\\* Marina \\[north\\]'
    })
  })
})

describe('options.bag', () => {
  it('overrides where the fields are read from', () => {
    expect(renderText('{{kind}}', marina, smith, { bag: { kind: 'dock' } })).toEqual({
      ok: true,
      markdown: 'Dock only'
    })
  })
})

describe('resourceBag', () => {
  it('uses feature.properties for waypoints, routes and regions', () => {
    for (const resourceType of ['waypoints', 'routes', 'regions']) {
      expect(resourceBag({ resourceType }, { feature: { properties: { a: 1 } }, properties: { b: 2 } }))
        .toEqual({ a: 1 })
    }
  })

  it('uses properties for notes and custom types', () => {
    for (const resourceType of ['notes', 'my-things']) {
      expect(resourceBag({ resourceType }, { feature: { properties: { a: 1 } }, properties: { b: 2 } }))
        .toEqual({ b: 2 })
    }
  })

  it('guesses from the resource when the template names no type', () => {
    expect(resourceBag({}, { feature: { properties: { a: 1 } } })).toEqual({ a: 1 })
    expect(resourceBag(undefined, { properties: { b: 2 } })).toEqual({ b: 2 })
    expect(resourceBag(undefined, undefined)).toEqual({})
  })
})

describe('displayFields', () => {
  it('lists fields that display a value, a false boolean as No, in schema order, unescaped', () => {
    expect(displayFields(marina, smith)).toEqual([
      { field: 'depth', title: 'Depth', value: '2.4384' },
      { field: 'maxLoa', title: 'Max LOA', value: '0' },
      { field: 'length', title: 'Length', value: '12' },
      { field: 'fuel', title: 'Fuel', value: 'Yes' },
      { field: 'pumpOut', title: 'Pump-out', value: 'No' },
      { field: 'vhf', title: 'VHF channel', value: '16' },
      { field: 'kind', title: 'Kind', value: 'Full service' },
      { field: 'fuelType', title: 'Fuel type', value: 'diesel' },
      { field: 'updated', title: 'Updated', value: '2026-12-04T15:30:00Z' },
      { field: 'seamark:harbour:category', title: 'Harbour category', value: 'marina' }
    ])
  })

  it('titles a field by its key when its title is empty, only whitespace or not a string', () => {
    const t: ResourceTemplate = {
      resourceType: 'notes',
      schema: {
        properties: {
          a: { type: 'string', title: '' },
          b: { type: 'string', title: ' \t\n' },
          c: { type: 'string', title: 5 as unknown as string },
          d: { type: 'string', title: ' Dock ' }
        }
      }
    }
    expect(displayFields(t, { properties: { a: 'x', b: 'y', c: 'z', d: 'w' } })).toEqual([
      { field: 'a', title: 'a', value: 'x' },
      { field: 'b', title: 'b', value: 'y' },
      { field: 'c', title: 'c', value: 'z' },
      { field: 'd', title: ' Dock ', value: 'w' }
    ])
  })

  it('lists a choice whose title is empty, only whitespace or not a string by its stored value', () => {
    const t: ResourceTemplate = {
      resourceType: 'notes',
      schema: {
        properties: {
          a: { type: 'string', title: 'A', oneOf: [{ const: 'x', title: '' }] },
          b: { type: 'string', title: 'B', anyOf: [{ const: 'y', title: ' \t\n' }] },
          c: { type: 'integer', title: 'C', oneOf: [{ const: 2, title: 7 as unknown as string }] },
          d: { type: 'string', title: 'D', oneOf: [{ const: 'w', title: ' Dock ' }] }
        }
      }
    }
    expect(displayFields(t, { properties: { a: 'x', b: 'y', c: 2, d: 'w' } })).toEqual([
      { field: 'a', title: 'A', value: 'x' },
      { field: 'b', title: 'B', value: 'y' },
      { field: 'c', title: 'C', value: '2' },
      { field: 'd', title: 'D', value: ' Dock ' }
    ])
  })
})

describe('field types', () => {
  it('reads a nullable type array as its non-null type', () => {
    const t: ResourceTemplate = {
      resourceType: 'notes',
      schema: { properties: { ok: { type: ['null', 'boolean'] } } }
    }
    expect(renderText('{{ok}}', t, { properties: { ok: true } })).toEqual({
      ok: true,
      markdown: 'Yes'
    })
  })

  it('renders a value of the wrong type for a number or boolean field as empty', () => {
    expect(renderText('[{{depth}}][{{fuel}}]', marina, smith, {
      bag: { depth: '2.4', fuel: 'yes' }
    })).toEqual({ ok: true, markdown: '[][]' })
  })

  it('renders a non-finite number as empty', () => {
    expect(renderText('[{{depth}}]', marina, smith, { bag: { depth: Number.NaN } })).toEqual({
      ok: true,
      markdown: '[]'
    })
  })
})

describe('names', () => {
  it('applies the §1.8 property-name rule', () => {
    for (const ok of ['a', '_a', 'seamark:harbour:category', 'marker-color', 'A1_b']) {
      expect(isValidPropertyName(ok)).toBe(true)
    }
    for (const bad of ['', '1a', ':a', '-a', 'a.b', 'a|b', '@a', 'a b', 'a{b}', 'é', 42]) {
      expect(isValidPropertyName(bad)).toBe(false)
    }
  })

  it('applies the §1.6 reserved-name rule', () => {
    expect(isReservedName('skIcon')).toBe(true)
    expect(isReservedName('readOnly')).toBe(true)
    expect(isReservedName('skipper')).toBe(false)
    expect(isReservedName('coordinatesMeta')).toBe(false)
    expect(isReservedName('coordinatesMeta', 'routes')).toBe(true)
  })
})

describe('parseTag', () => {
  it('splits at the first | and an operator at its first :', () => {
    expect(parseTag('seamark:harbour:category|eq:a:b|c')).toEqual({
      tag: 'seamark:harbour:category|eq:a:b|c',
      ref: 'seamark:harbour:category',
      isMember: false,
      specifier: 'eq:a:b|c',
      operator: 'eq',
      literal: 'a:b|c'
    })
    expect(parseTag('@name')).toEqual({ tag: '@name', ref: '@name', isMember: true })
    expect(parseTag('depth|ft')).toEqual({
      tag: 'depth|ft',
      ref: 'depth',
      isMember: false,
      specifier: 'ft',
      format: 'ft'
    })
  })

  it('trims whitespace around | and around a comparison\'s :', () => {
    expect(parseTag('kind | eq : full ')).toEqual({
      tag: 'kind | eq : full ',
      ref: 'kind',
      isMember: false,
      specifier: 'eq : full',
      operator: 'eq',
      literal: 'full'
    })
    expect(parseTag(' @name | raw')).toMatchObject({ ref: '@name', isMember: true, format: 'raw' })
    expect(parseTag('depth|')).toMatchObject({ specifier: '', format: '' })
  })

  it('trims all whitespace from each part, as mustache.js does at a tag\'s edges', () => {
    expect(parseTag('kind|eq:\u00a0x').literal).toBe('x')
    expect(parseTag('kind|eq:\t\nx\n')).toMatchObject({ operator: 'eq', literal: 'x' })
    expect(parseTag('a,\u00a0b').refs).toEqual(['a', 'b'])
  })

  it('splits a comma list before the |, never a comparison literal', () => {
    expect(parseTag(' a , @name ,b')).toMatchObject({
      ref: 'a , @name ,b',
      isMember: false,
      refs: ['a', '@name', 'b']
    })
    expect(parseTag('@name,a').isMember).toBe(false)
    expect(parseTag('kind|eq:a,b')).toMatchObject({ ref: 'kind', literal: 'a,b' })
    expect(parseTag('kind|eq:a,b').refs).toBeUndefined()
  })
})

describe('sections', () => {
  it('never call a formatter: a section tests the stored value', () => {
    let calls = 0
    const formatters = {
      number: () => {
        calls++
        return 'x'
      }
    }
    expect(renderText('{{#depth}}a{{/depth}}{{^maxLoa}}b{{/maxLoa}}', marina, smith, { formatters })).toEqual({
      ok: true,
      markdown: 'a'
    })
    expect(calls).toBe(0)
  })
})
