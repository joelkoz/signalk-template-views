/**
 * Markdown escaping for `{{x}}` in a `text/markdown` view (spec §1.7).
 */

const ALWAYS = /[\\`*_[\]<>|~&]/g
// Up to three leading spaces: CommonMark's indentation for a block marker.
// Four or more (or a tab) make an indented code block, where a backslash
// would show literally.
const LEADING = /^( {0,3})([#+\-=])/
const LEADING_ORDINAL = /^( {0,3}\d+)([.)])/

/**
 * Escape a value for insertion into GitHub-Flavored Markdown. The spec's
 * minimum set:
 *
 * - line breaks (`\r\n`, `\r`, `\n`) become spaces;
 * - each of `` \ ` * _ [ ] < > | ~ & `` is preceded by a backslash;
 * - so is a `#`, `+`, `-`, `=` or `>` that starts the value, and the `.` or
 *   `)` after a run of digits that starts it.
 *
 * "Starts the value" is measured after the line breaks are replaced and
 * after up to three leading spaces, since CommonMark lets a block marker be
 * indented that far. That goes beyond the spec's minimum, which it permits.
 */
export const escapeMarkdown = (value: string): string => {
  const oneLine = value.replace(/\r\n|\r|\n/g, ' ')
  let out = oneLine.replace(ALWAYS, '\\$&')
  // `>` is already escaped everywhere by ALWAYS, so a leading one is done.
  if (LEADING.test(out)) {
    out = out.replace(LEADING, '$1\\$2')
  } else {
    out = out.replace(LEADING_ORDINAL, '$1\\$2')
  }
  return out
}
