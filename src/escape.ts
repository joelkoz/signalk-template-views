/**
 * Markdown escaping for `{{x}}` in a `text/markdown` view (spec §1.7).
 */

const ALWAYS = /[\\`*_[\]<>|~&]/g
const LEADING = /^[#+\-=>]/
const LEADING_ORDINAL = /^(\d+)([.)])/

/**
 * Escape a value for insertion into GitHub-Flavored Markdown, exactly as
 * the spec's minimum set requires:
 *
 * - line breaks (`\r\n`, `\r`, `\n`) become spaces;
 * - each of `` \ ` * _ [ ] < > | ~ & `` is preceded by a backslash;
 * - so is a `#`, `+`, `-`, `=` or `>` that starts the value, and the `.` or
 *   `)` after a run of digits that starts it.
 */
export const escapeMarkdown = (value: string): string => {
  const oneLine = value.replace(/\r\n|\r|\n/g, ' ')
  let out = oneLine.replace(ALWAYS, '\\$&')
  // `>` is already escaped everywhere by ALWAYS, so a leading one is done.
  if (LEADING.test(out)) {
    out = '\\' + out
  } else {
    out = out.replace(LEADING_ORDINAL, '$1\\$2')
  }
  return out
}
