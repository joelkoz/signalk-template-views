# Requirements

The authoritative implementation spec for `signalk-template-views`.

The normative contract is the Signal K **Structured Resources** proposal,
[SignalK/signalk-server#3407](https://github.com/SignalK/signalk-server/issues/3407):
§1.7 *Views* (normative for this package), §1.5 (template members,
`x-sk-category`), §1.6 (reserved names), §1.8 (property names), §1.9
(provider and client requirements) and §2.3 (this package). When that text
and this file disagree, the proposal wins and this file is fixed. Where the
proposal is silent, the choices below are this package's, marked
**[package]**; report them upstream when they turn out to matter.

## 1. Scope

The package:

- renders a template's view for a resource to Markdown (§1.7);
- provides the summary fallback, the `@description` test and the field values
  a host needs for its own detail display;
- validates a template's `views` for template providers (§1.9);
- exports the property-name rule (§1.8) and reserved-name rule (§1.6);
- ships language-neutral JSON test cases.

It does **not** fetch anything, read unit preferences, render Markdown to
HTML, edit resources, or validate a resource against its template's schema.

Its output is untrusted Markdown: view text and `{{{x}}}` values pass through
unchanged, so they can carry raw HTML and any link scheme. Sanitizing is the
host's job when it renders the Markdown; the README says so.

## 2. Runtime

- R2.1 One runtime dependency: `mustache` (mustache.js 4.x).
- R2.2 Ships ESM and CJS with type declarations for both; works on Node 22
  and 24 and in browsers (no Node built-ins in `src/`).
- R2.3 Never reads or changes global Mustache state (`Mustache.tags`,
  `Mustache.escape`, the global template cache). Parsing uses a private
  `Mustache.Writer` with fixed `{{ }}` delimiters and its own cache, bounded
  to 100 entries; texts longer than 16384 characters (UTF-16 code units)
  are not cached.
- R2.3a **[package]** Sections nested more than 64 deep
  (`MAX_SECTION_DEPTH`) make a text invalid (`nesting-too-deep`; a render
  fails with `invalid`). Every walk over the tokens is then bounded, so the
  verdict on a text never depends on the caller's stack depth. A text that
  mustache.js cannot parse is `invalid-mustache`; otherwise the first
  violation in document order is reported.
- R2.4 Rendering walks the parsed tokens itself; it does not call
  `Mustache.render`. Stock rendering would split names on `.` (breaking
  `eq:2.5`) and push a section's string value onto the context stack (so
  `{{#length}}{{length}}{{/length}}` would read the string's `length`).
  Sections never push a context: a name resolves the same inside a section as
  outside it. Whitespace handling (standalone tags) is mustache.js's parser's.
- R2.5 Never throws on malformed input. Templates, resources, views, bags
  and options of any shape (including `null`) are tolerated. Every member of
  a template, view, schema, resource, bag and options is read as an own
  property, never through the prototype. A formatter may be an own member
  or a class-instance method, but never one inherited from
  `Object.prototype`.
- R2.6 **[package]** A host formatter result that is not a string is treated
  as no answer (the default form is used). In `renderView`/`renderText`, a
  formatter that throws fails the render with `error`; in the fallback
  helpers (`summaryLine`, `renderSummary`'s fallback, `displayFields`) it is
  treated as no answer, as is a formatter whose property read throws, so a
  fallback never fails.

## 3. Rendering (§1.7)

### 3.1 Views and failures

- R3.1 `renderView(template, resource, name, options)` looks the view up in
  `template.views`. Result: `{ ok: true, markdown }`, or `{ ok: false, reason,
  error? }` with `reason`:
  - `absent`: no own view by that name, or it is not an object;
  - `unsupported-format`: `format` present and not exactly `text/markdown`;
  - `invalid`: `text` not a string, not valid Mustache, or uses a partial
    (`{{> x}}`) or a delimiter change (`{{=…=}}`); **[package]** also when a
    section tag carries a format (`{{#fuel|raw}}`), which §1.9 has a
    provider reject; and when a comma list appears outside a section tag or
    with a specifier (§1.7 rules; failing the render is **[package]**);
  - `error` **[package]**: a host formatter threw.
- R3.2 `renderText(text, template, resource, options)` renders text directly
  (editor preview), with the same failures except `absent` and
  `unsupported-format`.

### 3.2 Tag names

- R3.3 The reference is everything before the first `|`; the specifier is
  everything after it. A specifier containing `:` is a comparison:
  `<operator>:<literal>`, split at its first `:`. Any other specifier is a
  format (`raw`, `value` or a unit); an empty specifier (`{{depth|}}`) is an
  empty format **[package]** and prints the bare display value. Whitespace
  around `|` and around a comparison's `:` is ignored (each part is
  trimmed of all whitespace, as `String.prototype.trim` does: mustache.js
  already trims a tag's outer edges that way, so every part follows one
  rule **[package]**), so `{{depth | ft}}` is `{{depth|ft}}` and
  `kind | eq : full` compares with `full`.
- R3.3a A reference containing `,` is a comma list ("any of several"): its
  items are split at each `,` and trimmed. A field name cannot contain `,`
  (§1.8), so a list never splits a name. Lists are for section tags only
  and take no specifier (R3.6b). An empty item (`{{#a,,b}}`) is a
  reference to no field: never shown, and validation warns
  `undeclared-field` **[package]**.
- R3.4 A reference starting with `@` is a member; anything else is a field.
- R3.5 A field is available only if the template's `schema.properties`
  declares it (own key), its name matches §1.8, it is not reserved (§1.6,
  `coordinatesMeta` only for `routes`), and its schema is an object.
  Anything else renders `""` and its sections are false.

### 3.3 Field values

The bag is `feature.properties` for `waypoints`, `routes`, `regions`, and
`properties` otherwise (§1.2). With no `resourceType` **[package]**, a
resource with a `feature` object uses `feature.properties`. `options.bag`
overrides.

The field's type is its schema `type`, or the first non-`"null"` entry of a
type array **[package]**. With no type, the stored value's JSON type decides
**[package]**.

Bare display value (`{{f}}`), in order:

1. absent, `null` or `""` → `""`; an object or array value → `""`;
2. type `object` / `array` → `""`;
3. boolean: `true` → `Yes`, `false` → `No`; any other value (a wrong-typed
   value in a boolean field) → `""` **[package]**;
4. an enumerated value with a title → the title. Titles come from
   `oneOf`/`anyOf` entries `{ "const": v, "title": t }` **[package]** (the
   proposal says "an `enum` value as its title" without naming the keyword;
   plain `enum` has no titles, so its values show as stored). An empty or
   whitespace-only choice title counts as no title (R4.6);
5. `number` / `integer`: a finite number → the host's `number` formatter
   (`{ field, schema, category?, symbol: true }`), else `""` (wrong type,
   NaN, Infinity) **[package]**;
6. a string with `format: "date-time"` → the host's `dateTime` formatter;
7. anything else → its string form.

Specifiers:

- `raw`: the stored value's string form (`String()` for numbers, `true` /
  `false` for booleans **[package]**), `""` for absent and objects/arrays.
- `value`: for number fields, the formatter with `symbol: false`; for others,
  the bare display value.
- any other format is a unit: for number fields, the formatter
  with `unit` set and `symbol: true`. If it returns `null`/`undefined`, the
  formatter is asked again for the bare display value (an unknown unit renders
  the bare display value). For non-number fields, the bare display value.
- A formatter returning `null`/`undefined` for a bare or `value` request falls
  back to `String(value)` **[package]**.
- Comparisons: `eq:<literal>` holds when the stored value's string form
  (as for `raw`) equals the literal exactly. Absent and `null` never match
  **[package]**; `""` matches `eq:`. As a variable a comparison prints
  `Yes` when it holds and `No` otherwise, also on an absent or undeclared
  field. With an unknown operator, a variable prints `""` and a section is
  false.

### 3.4 `@` members

| Member | Display | Stored string (for `eq`) |
|---|---|---|
| `@name` | root `name` if a string | same |
| `@description` | root `description` if a string | same |
| `@template` | the template's `name` | same |
| `@position` | host `position(pos, 'position')`; default `"<lat>, <lon>"` | none (eq false) |
| `@latitude`, `@longitude` | host `position(pos, part)`; default decimal | none |

- A Point resource is a `feature.geometry` of type `Point` with finite
  `[lon, lat]`, or, with no `feature.geometry`, a root `position` with finite
  `latitude`/`longitude` (notes) **[package]**. Otherwise position members are
  `""`.
- Formats on members are valid; none are defined, so every format prints
  the member's plain value (spec: an unknown format renders the bare display
  value). Validation warns (`member-format`) **[package]**.
- A member whose value is not a string (`name: 5`) displays `""` and never
  matches `eq` **[package]**.
- An unknown member is `""` and its sections are false.

### 3.5 Sections and escaping

- R3.6 A section (`#`) on a comparison is shown when it holds. A section on
  a field is shown when the field **has a value**: decided from the stored
  value, never from a formatter's output, so a section never calls one.
  A field has a value when it is available (R3.5), its value is not absent,
  `null`, `""`, an object or an array, its type is not `object`/`array`,
  and: for a boolean, the value is `true`; for a number, a finite number
  **[package]**; otherwise any value. Zero is a value. A section on a member
  **[package]** (the proposal defines sections on fields, comparisons and
  lists) is shown when `@name`, `@description` or `@template` is a non-empty
  string, or, for the position members, when the resource is a Point,
  whatever the host's position formatter returns. A section on a comma list
  is shown when any item would show its own section. An inverted section
  (`^`) is shown exactly when the matching section is not. Comments render
  nothing.
- R3.6a A section tag takes no format: `{{#fuel|raw}}` and `{{^depth|ft}}`
  are invalid (R3.1, R5).
- R3.6b A comma list is allowed only in a section tag and takes no
  specifier: `{{a,b}}`, `{{{a,b}}}` and `{{#a,b|eq:x}}` are invalid. A
  comparison's literal may contain commas (`{{#kind|eq:a,b}}` compares with
  `a,b`): only a `,` before the `|` makes a list. The closing tag repeats the
  list exactly, as Mustache requires.
- R3.7 `{{x}}` applies `escapeMarkdown` (replacing Mustache's HTML escaping);
  `{{{x}}}` and `{{& x}}` insert the value unchanged.
- R3.8 `escapeMarkdown`: line breaks (`\r\n`, `\r`, `\n`) become one space
  each; then each of `` \ ` * _ [ ] < > | ~ & `` gets a backslash; then, at
  the start of the value:
  - a `=` (or `>`, already escaped) always gets a backslash;
  - a `+` or `-` gets one when a space, a tab or the end of the value
    follows it;
  - the `.` or `)` after a run of digits gets one when a space, a tab or the
    end follows it;
  - a leading run of `#` (`## Note`, an ATX heading) gets a backslash on
    its first `#` when a space, a tab or the end follows the run;
  - a value made only of hyphens (`-`, `--`, `---`, a setext underline or
    thematic break) gets one on its first `-`.

  So `- milk`, `1. milk` and `## Note` are escaped; `-81.1`, `2.4 m` and
  `#5` are not. Beyond the spec's minimum, which it permits **[package]**:
  - "the start" is measured after the line-break replacement and after up
    to three leading spaces: CommonMark lets a block marker be indented that
    far (four spaces or a tab start an indented code block, where a
    backslash would show);
  - a value of hyphens followed only by spaces or tabs (`--- `) is treated
    as a value of only hyphens.

  Nothing else is escaped.

## 4. Helpers

- R4.1 `usesDescription(view | text)`: true when the view **prints**
  `@description`: a variable tag (`{{@description}}`, `{{{@description}}}`,
  `{{& @description}}`, with or without a format) whose reference is
  `@description`, inside a section or not. A section tag that only tests
  it (`{{#@description}}`, `{{^@description}}`, or a comma list containing
  it) does not count. A comparison (`{{@description|eq:x}}`) prints `Yes`,
  `No` or nothing, not the description, so it does not count either.
  Decided from the parsed tokens, not the output. Text that does not parse
  → false.
- R4.2 `summaryLine(template, resource, options)`: for each name in
  `template.summary` that is an available field with a value (as for a
  section, R3.6, so a `false` boolean is left out) and a non-empty display
  value: a boolean field contributes its title (R4.5), others
  their display value; each escaped; joined with ` · `. **[package]** format,
  matching Freeboard-SK's existing summary line.
- R4.3 `renderSummary`: the `summary` view when `renderView` succeeds, else
  `summaryLine`; returns `{ markdown, source: 'view' | 'fields' }`.
- R4.4 `displayFields`: available fields with a non-empty display value, in
  schema order, `{ field, title, value }`, unescaped, `title` as in R4.5. A
  `false` boolean is listed with the value `No` **[package]**.
- R4.5 **[package]** A field's title is its schema `title`, or its name
  when `title` is absent, not a string, empty or only whitespace (any
  character JavaScript's `String.prototype.trim` removes; another language's
  trim may differ on non-ASCII whitespace). A title is otherwise used as
  written, not trimmed. The proposal does not say what an empty `title`
  means; an empty label would say nothing, so the name is shown.
- R4.6 **[package]** A choice's title (the `title` of the `oneOf`/`anyOf`
  entry whose `const` matches the stored value, §3.3 step 4) counts as
  absent when it is not a string, empty or only whitespace (as in R4.5).
  The value then takes the rest of the §3.3 steps, exactly as a choice with
  no `title` does: a string shows as stored, a number goes through the
  `number` formatter (this package's reading of the proposal's "otherwise
  as stored", which predates this rule). Only the first matching entry is
  read: a later entry with the same `const` and a usable title is not
  consulted. A title is otherwise used as written. The proposal does not
  say what an empty choice title means; used as written, it would print
  nothing while the field's section still showed.

## 5. Validation (§1.9)

`validateViews(template)` → `{ valid, errors, warnings }`; `valid` is
`errors.length === 0`. Absent `views` is valid.

Errors, in this order per view (views in key order):

- `views-not-object` (`views` present but `null`, an array or not an object;
  stops);
- `view-not-object` (that view stops);
- `unsupported-format` (`format` own key present and not `text/markdown`,
  including `null`);
- `text-not-string` (that view stops);
- `invalid-mustache`, `nesting-too-deep` **[package]**,
  `partial-not-allowed`, `delimiter-change-not-allowed`,
  `format-in-section`, `list-not-in-section`, `list-with-specifier` (one of
  them: `invalid-mustache` when mustache.js cannot parse the text,
  otherwise the first violation in the text).

Warnings, once per distinct tag per view, in tag order:

Per tag, in this order:

- `unknown-member` **[package]**, or `undeclared-field` (required by §1.9):
  a field reference that is not an available field (R3.5); for a comma
  list, one warning per such item, in list order;
- `unknown-operator` **[package]**;
- `member-format` **[package]**: a format on a defined `@` member, which
  prints the plain value since none are defined.

Tags are compared as written, so `{{depth|ft}}` and `{{depth | ft}}` are
distinct tags.

Unknown view names are validated like `detail` and `summary`.

`validateViewText(text, template?, path?)` validates one text; a non-string
text is `text-not-string`.

## 6. Names

- `PROPERTY_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_:-]*$/`,
  `isValidPropertyName(name)` (§1.8).
- `isReservedName(name, resourceType?)`: `^sk[A-Z]`, `readOnly`, and
  `coordinatesMeta` when `resourceType` is `routes` (§1.6).

## 7. Test plan

- **Language-neutral cases** (`cases/*.json`, format in `cases/README.md`):
  every rule in §3–§5 has a case, including the **[package]** choices,
  which carry `"package": true` so other implementations can tell them from
  the spec's rules. `test/cases.test.ts` runs them all. A behaviour change
  updates the case first. Cases must not depend on this package's `String(number)` output
  except for numbers whose decimal form is the same in any language.
- **API tests** (`test/api.test.ts`): formatter request shapes and the
  unknown-unit retry, laziness and per-render caching, the `error` failure,
  fallback helpers surviving a throwing formatter, non-string formatter
  results, deep nesting, malformed input, own-property reads (including a
  polluted prototype), isolation from global Mustache state,
  `options.bag`, `resourceBag`, `displayFields`, type arrays and wrong-typed
  values, the name rules, `parseTag`.
- **Package check** (`npm run test:package`, after `npm run build`): the
  built ESM and CJS entry points both load and render, both `.d.ts` files
  exist, and the tarball holds `dist`, `cases`, README, LICENSE and
  CHANGELOG and no sources or tests.
- CI runs typecheck, tests, build and the package check on Node 22 and 24.
