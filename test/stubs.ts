/**
 * Loading the language-neutral cases in cases/ and building the formatter
 * stubs they describe (cases/README.md).
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Formatters, Resource, ResourceTemplate } from '../src/index.js'

const casesDir = fileURLToPath(new URL('../cases/', import.meta.url))

export const loadCases = <T>(file: string): { description: string; cases: T[] } =>
  JSON.parse(readFileSync(casesDir + file, 'utf8'))

export interface Formatted {
  numbers?: Record<string, string>
  dateTimes?: Record<string, string>
  position?: Partial<Record<'position' | 'latitude' | 'longitude', string>>
}

interface Fixtures {
  templates: Record<string, ResourceTemplate>
  resources: Record<string, Resource>
  formatted: Formatted
}

export const fixtures: Fixtures = JSON.parse(readFileSync(casesDir + 'fixtures.json', 'utf8'))

export const template = (t: string | ResourceTemplate): ResourceTemplate => {
  if (typeof t !== 'string') return t
  const found = fixtures.templates[t]
  if (!found) throw new Error(`no fixture template ${t}`)
  return found
}

export const resource = (r: string | Resource): Resource => {
  if (typeof r !== 'string') return r
  const found = fixtures.resources[r]
  if (!found) throw new Error(`no fixture resource ${r}`)
  return found
}

const lookup = (map: Record<string, string> | undefined, key: string): string | null =>
  map && Object.hasOwn(map, key) ? (map[key] as string) : null

/** The formatter stubs: fixed answers looked up by key, null when absent. */
export const stubFormatters = (formatted: Formatted = fixtures.formatted): Formatters => ({
  number: (_value, req) => {
    const key =
      req.unit !== undefined ? `${req.field}|${req.unit}` : req.symbol ? req.field : `${req.field}|value`
    return lookup(formatted.numbers, key)
  },
  dateTime: (value) => lookup(formatted.dateTimes, value),
  position: (_pos, part) => lookup(formatted.position, part)
})
