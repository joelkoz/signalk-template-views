# Test cases for resource-template views

Language-neutral test cases for the **Views** section of the Signal K
Structured Resources specification (resource templates, §1.7). Any client
that renders views, in any language, can run them to check its
implementation.

They ship in the npm package (`signalk-template-views/cases/*.json`) and live
in the repository's `cases/` folder. They are plain JSON: load them, build the
formatter stubs described below, and compare.

## Files

| File | What it checks |
|---|---|
| `fixtures.json` | Shared templates, resources and formatter answers that the other files refer to by name |
| `render.json` | Rendering a view or view text to Markdown, and the cases where a view fails |
| `summary.json` | The one-line summary: the `summary` view, or the fallback `summary` field list |
| `escape.json` | Markdown escaping of a `{{x}}` value |
| `validate.json` | Validating a template's `views` the way a template provider must (§1.9) |
| `uses-description.json` | Whether a view prints `@description` (a section that only tests it does not count) |

Every file has a `description` and a `cases` array.

## What is normative

Most cases check rules the specification states. Cases marked
`"package": true` check this reference implementation's choices where the
specification is silent or leaves room (they are listed as **[package]** in
the repository's `REQUIREMENTS.md`). An implementation that chooses
differently may skip them.

Two whole areas need care:

- **Escaping.** The specification defines a minimum set and lets a client
  escape further ASCII punctuation. The unmarked cases assume exactly the
  minimum set. An implementation that escapes more should compare after
  removing backslash escapes from both sides, or skip them.
- **The summary fallback.** The specification says a client falls back to
  the `summary` field list; the line's format (` · ` separator, a true
  boolean shown as its title) is this package's, so the `fields` cases in
  `summary.json` are marked `package`. Their `source` is still normative:
  when the fallback is used is the specification's rule, so an
  implementation with its own line format should still check `source`.

## Fixtures and references

In `render.json` and `summary.json`, a case's `template` and `resource` are
either an object, or a string naming an entry in `fixtures.json`'s
`templates` or `resources`.

## Formatter stubs

The specification leaves number, date-time and position formatting to the
client (its Unit Preferences, locale and position format). The cases replace
them with stubs that return fixed answers from a `formatted` object. A case's
own `formatted` is used when present (even an empty `{}`, which makes every
stub return nothing); otherwise `fixtures.json`'s `formatted` is used.

- **Numbers** (`formatted.numbers`), looked up by a key:
  - `<field>` for the display value in the user's unit, with its symbol
    (`{{depth}}`);
  - `<field>|value` for the display number without a symbol
    (`{{depth|value}}`);
  - `<field>|<unit>` for a conversion to that unit (`{{depth|fathom}}`).

  A missing key means the formatter cannot produce it. For a unit, the
  renderer then shows the bare display value (an unknown unit). For a bare or
  `value` request, it shows the number's plain decimal form, such as `16` or
  `2.4384`.
- **Date-times** (`formatted.dateTimes`), looked up by the stored string. A
  missing key means the stored string is shown.
- **Positions** (`formatted.position`), with keys `position`, `latitude` and
  `longitude`, for `@position`, `@latitude` and `@longitude`. A missing key
  means the default: decimal degrees, and `<latitude>, <longitude>` for
  `@position`.

The plain decimal form and the position default are this reference
implementation's fallbacks, not the specification's. The cases that rely on
them use values whose decimal form is the same in any language.

## Render cases

A case has `text` (view text rendered directly against the template), or
`view` (the name of a view to look up in the template's `views`). It expects
either `expected`, the exact Markdown, or `failure`:

- `absent`: the template has no view by that name;
- `unsupported-format`: the view's `format` is not `text/markdown`;
- `invalid`: the view's `text` is not a string, is not valid Mustache, nests
  sections more than 64 deep (this package's limit), uses a partial or a
  delimiter change, puts a format in a section tag, or uses a comma list
  outside a section tag or with a specifier. (The specification has a
  template provider reject the last two; failing the render is this
  package's choice, so those cases are marked `package`.)

On any failure a client uses its fallback (§1.7).

## Validation cases

`valid` is whether the template's `views` pass the view checks of §1.9 (the
fixture template is not otherwise a valid template: it declares a reserved
name on purpose). `errors` lists
the error codes in the order found; `warnings` lists each warning's `code` and
`tag` (as written), once per distinct tag in each view, in tag order; for one
tag, `unknown-member` or `undeclared-field` comes first, then
`unknown-operator`, then `member-format`. When a text has more than one
parse error, `invalid-mustache` wins when the text does not parse as
Mustache at all; otherwise the first in the text is reported. A comma list
gives one reference warning per bad item, all with the list's tag. The
codes are this package's names:

| Code | Kind | Meaning |
|---|---|---|
| `views-not-object` | error | `views` is not an object |
| `view-not-object` | error | a view is not an object |
| `text-not-string` | error | a view has no string `text` |
| `unsupported-format` | error | a view's `format` is present and not `text/markdown` |
| `invalid-mustache` | error | `text` does not parse as Mustache |
| `nesting-too-deep` | error | sections nest more than 64 deep (this package's limit) |
| `partial-not-allowed` | error | `text` uses a partial |
| `delimiter-change-not-allowed` | error | `text` changes the delimiters |
| `format-in-section` | error | a section tag carries a format (`{{#fuel\|raw}}`) |
| `list-not-in-section` | error | a comma list in a plain tag (`{{a,b}}`) |
| `list-with-specifier` | error | a comma list with a specifier (`{{#a,b\|eq:x}}`) |
| `undeclared-field` | warning | a tag names a field the schema does not declare |
| `unknown-member` | warning | a tag names an `@` member the spec does not define |
| `unknown-operator` | warning | a tag uses an operator the spec does not define |
| `member-format` | warning | a tag puts a format on an `@` member; none are defined, so it prints the plain value |

Another implementation may use its own codes; map them, or compare only
`valid` and the warning tags.
