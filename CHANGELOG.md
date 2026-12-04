# Changelog

## 0.1.0

First release: the reference renderer and validator for resource-template
views (Signal K Structured Resources, §1.7).

- `renderView`, `renderText`: Mustache view text rendered to Markdown, with
  Markdown escaping, `|` format specifiers (`<unit>`, `value`, `raw`), the
  `eq` comparison, "any of several" comma-list sections
  (`{{#a,b}}…{{/a,b}}`), `@` members, and the value and section rules.
- `renderSummary`, `summaryLine`, `displayFields`: the one-line summary with
  its fallback to the template's `summary` field list, and the field values a
  host's own detail display needs.
- `usesDescription`: whether a view places `@description`, from its tags.
- `validateViews`, `validateViewText`: the template-provider checks (§1.9),
  including formats in section tags and misplaced comma lists, with
  warnings for tags naming undeclared fields.
- `PROPERTY_NAME_PATTERN`, `isValidPropertyName`, `isReservedName`: the
  property-name (§1.8) and reserved-name (§1.6) rules.
- Language-neutral JSON test cases in `cases/`.
