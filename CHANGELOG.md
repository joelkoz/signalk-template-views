# Changelog

## 0.3.0

- **Behaviour change:** a field whose schema `title` is empty or only
  whitespace is labelled by its name, as when it has no `title`. This
  changes `displayFields`' `title` and the fallback `summaryLine`, which
  left an empty entry between ` · ` separators for a true yes/no field with
  such a title.
- **Behaviour change:** a `oneOf`/`anyOf` choice whose `title` is empty or
  only whitespace shows its value as stored (a number through the host's
  formatter), as when it has no `title`. Before, `{{field}}` printed the
  empty title and `displayFields` and the fallback `summaryLine` dropped
  the field, while `{{#field}}` still showed its section.

## 0.2.0

- **Behaviour change:** `usesDescription` is true only when the view
  **prints** `@description` (`{{@description}}`, `{{{@description}}}`,
  inside a section or not), following the revised §1.7. A section that only
  tests it (`{{#@description}}`, `{{^@description}}`, or a comma list
  containing it) no longer counts, so the host shows the description
  itself. A comparison (`{{@description|eq:x}}`) prints `Yes` or `No`, not
  the description, so it does not count either.
- The escaping of a leading `#` run (`## Note`) and of a value made only of
  hyphens (`--`) is now in the specification; their test cases are no
  longer marked `package`. Output is unchanged.
- Docs: §1.8 now names `,` among the characters a field name cannot
  contain.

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
