# signalk-template-views

The reference renderer for Signal K **resource-template views**.

A Signal K resource template (part of the *Structured Resources* proposal,
[SignalK/signalk-server#3407](https://github.com/SignalK/signalk-server/issues/3407))
can carry **views**: small [Mustache](https://mustache.github.io/) templates
that say how to display one of its resources. A marina template might say:

```jsonc
"views": {
  "detail": {
    "text": "{{{@description}}}\n\n| | |\n|---|---|\n{{#depth}}| Depth | {{depth}} |\n{{/depth}}{{#fuel}}| Fuel | {{fuel}} |\n{{/fuel}}"
  },
  "summary": { "text": "{{kind}}{{#depth}} · {{depth}}{{/depth}}{{#fuel}} · fuel{{/fuel}}" }
}
```

This package turns a view and a resource into Markdown, following the
specification's rules: unit-aware values (`{{depth}}` → `8 ft`), format
specifiers (`{{depth|m}}`, `{{depth|value}}`, `{{depth|raw}}`), conditions
(`{{#kind|eq:full}}…{{/kind|eq:full}}`, and "any of several":
`{{#fuel,water}}…{{/fuel,water}}`), `@` members such as `@name` and
`@position`, and Markdown escaping. It also validates views for template
providers, and ships language-neutral test cases.

It is used by chart plotters such as Freeboard-SK and by template editors. It
is a plain library: it is not a Signal K server plugin or web app.

## Install

```sh
npm install signalk-template-views
```

ESM and CommonJS. Its only dependency is `mustache`.

## Render a view

```ts
import { renderView, renderSummary, usesDescription } from 'signalk-template-views'

const result = renderView(template, resource, 'detail', { formatters })
if (result.ok) {
  showMarkdown(result.markdown)
  // Show the resource's description yourself unless the view prints it.
  if (!usesDescription(template.views?.detail)) showDescription(resource.description)
} else {
  showMyOwnFieldDisplay() // result.reason says why: absent, unsupported-format, invalid, error
}

// One line for a list row: the summary view, or the template's `summary` fields.
const { markdown } = renderSummary(template, resource, { formatters })
```

The result is GitHub-Flavored Markdown. Render it with your Markdown renderer;
a summary may be reduced to plain text and truncated.

**Security.** Rendered output is untrusted, and the host sanitizes it
before display (§1.7). A view's text comes from whoever published the
template, and `{{{x}}}` inserts values unchanged, so the Markdown can
contain raw HTML and links with any URL scheme. Only `{{x}}` values are
escaped, and even an escaped value can supply a link's URL
(`[site]({{website}})`). Render it with raw HTML disabled or sanitized, and
filter link and image URLs (for example, drop `javascript:`), as you would
for any user-supplied Markdown.

## Formatters: your units, your locale

The package never fetches anything. Number, date-time and position formatting
belong to the host application, which knows the user's Unit Preferences and
locale. Pass them as `formatters`; each is optional:

```ts
const formatters = {
  // value is stored in the base unit of request.category (e.g. metres for depth).
  // request.unit is set for {{depth|ft}}; request.symbol is false for {{depth|value}}.
  // Return null for a unit you can't convert to: the renderer then shows the bare value.
  number: (value, request) => formatInPreferredUnits(value, request),
  dateTime: (iso, request) => new Date(iso).toLocaleString(),
  position: ({ latitude, longitude }, part) => formatPosition(latitude, longitude, part)
}
```

Without them, numbers show as plain decimals with no unit, date-times as
stored, and positions in decimal degrees.

A view may nest sections at most 64 deep (`MAX_SECTION_DEPTH`); deeper text
is invalid.

## Validate views (template providers and editors)

```ts
import { validateViews, isValidPropertyName } from 'signalk-template-views'

const { valid, errors, warnings } = validateViews(template)
// errors: reasons to reject the template (bad shape, unsupported format,
//   invalid Mustache, partials, delimiter changes, a format in a section tag,
//   a comma list outside a section tag or with a specifier)
// warnings: tags that name fields the schema does not declare, and more
```

`isValidPropertyName(name)` applies the specification's property-name rule
(`^[A-Za-z_][A-Za-z0-9_:-]*$`).

## API

| Export | Purpose |
|---|---|
| `renderView(template, resource, viewName, options?)` | Render a template's view; `{ ok, markdown }` or `{ ok: false, reason }` |
| `renderText(text, template, resource, options?)` | Render view text directly (live preview in an editor) |
| `renderSummary(template, resource, options?)` | The summary view, or the `summary` field-list fallback |
| `summaryLine(template, resource, options?)` | The `summary` field-list line alone |
| `displayFields(template, resource, options?)` | Fields that display a value, titled, for a host's own detail display |
| `usesDescription(view)` | Whether the view prints `@description` (a section that only tests it does not count) |
| `validateViews(template)`, `validateViewText(text, template?)` | Template-provider validation |
| `escapeMarkdown(value)` | The Markdown escaping `{{x}}` applies |
| `isValidPropertyName`, `PROPERTY_NAME_PATTERN`, `isReservedName` | Name rules |
| `parseTag`, `resourceBag`, `declaredFields`, `pointPosition`, `getView` | Lower-level helpers |

`options` is `{ formatters?, bag? }`; `bag` overrides where the resource's
fields are read from.

## Test cases for other implementations

The `cases/` folder (also in the npm package) holds JSON test cases: template,
resource, view, formatter answers, and the expected Markdown. A client written
in another language can run them to check itself. See
[`cases/README.md`](cases/README.md).

## License

MIT
