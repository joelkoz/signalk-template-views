// Checks the built package as consumers see it: the ESM and CJS entry
// points load and render, the types are emitted for both, and the tarball
// holds what it should. Run after `npm run build`.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const fail = (msg) => {
  console.error(`check-package: ${msg}`)
  process.exit(1)
}

const template = {
  resourceType: 'waypoints',
  name: 'Marina',
  schema: { properties: { depth: { type: 'number', 'x-sk-category': 'depth' } } },
  views: { summary: { text: '{{@template}} {{depth|value}}' } }
}
const resource = { feature: { properties: { depth: 3 } } }
const expected = 'Marina 3'

const esm = await import('signalk-template-views')
const cjs = createRequire(import.meta.url)('signalk-template-views')
for (const [kind, mod] of [['ESM', esm], ['CJS', cjs]]) {
  const r = mod.renderView(template, resource, 'summary')
  if (!r.ok || r.markdown !== expected) fail(`${kind} render gave ${JSON.stringify(r)}`)
}

const [pack] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' })
)
const files = new Set(pack.files.map((f) => f.path))
for (const f of [
  'dist/index.js',
  'dist/index.cjs',
  'dist/index.d.ts',
  'dist/index.d.cts',
  'cases/render.json',
  'cases/README.md',
  'README.md',
  'LICENSE',
  'CHANGELOG.md'
]) {
  if (!files.has(f)) fail(`tarball is missing ${f}`)
}
for (const f of files) {
  if (/^(src|test|scripts)\//.test(f)) fail(`tarball should not contain ${f}`)
}
console.error(`check-package: ESM and CJS render; tarball has ${files.size} files`)
