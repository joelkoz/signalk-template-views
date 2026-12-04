/**
 * Markdown escaping for `{{x}}` in a `text/markdown` view (spec §1.7).
 */

const ALWAYS = /[\\`*_[\]<>|~&]/g
// Up to three leading spaces: CommonMark's indentation for a block marker.
// Four or more (or a tab) make an indented code block, where a backslash
// would show literally.
const INDENT = /^ {0,3}/
// What may follow a block marker: a space, a tab or the end of the value.
const MARKER_END = /^(?:[ \t]|$)/
// A whole value of hyphens: a setext underline or a thematic break.
const HYPHEN_RUN = /^-+[ \t]*$/
const ORDINAL = /^\d+[.)]/

/**
 * Escape a value for insertion into GitHub-Flavored Markdown. The spec's
 * minimum set:
 *
 * - line breaks (`\r\n`, `\r`, `\n`) become spaces;
 * - each of `` \ ` * _ [ ] < > | ~ & `` is preceded by a backslash;
 * - so is a `>` or `=` that starts the value;
 * - so is a `+` or `-` that starts the value, the first `#` of a run of `#`
 *   that starts it, and the `.` or `)` after a run of digits that starts
 *   it, when a space, a tab or the end of the value follows (the run, for
 *   `#`);
 * - so is the first `-` of a value made only of hyphens (a setext underline
 *   or thematic break).
 *
 * Beyond the minimum, which the spec permits:
 *
 * - "starts the value" is measured after up to three leading spaces, since
 *   CommonMark lets a block marker be indented that far;
 * - hyphens followed only by spaces or tabs (`--- `) count as a value of
 *   only hyphens.
 */
export const escapeMarkdown = (value: string): string => {
  const oneLine = value.replace(/\r\n|\r|\n/g, ' ')
  const out = oneLine.replace(ALWAYS, '\\$&')
  const indent = INDENT.exec(out)![0].length
  const rest = out.slice(indent)
  const at = (i: number) => out.slice(0, indent + i) + '\\' + out.slice(indent + i)
  const first = rest[0]
  // `>` is already escaped everywhere by ALWAYS.
  if (first === '=') return at(0)
  if (first === '#') {
    let n = 1
    while (rest[n] === '#') n++
    return MARKER_END.test(rest.slice(n)) ? at(0) : out
  }
  if (first === '+' || first === '-') {
    return MARKER_END.test(rest.slice(1)) || HYPHEN_RUN.test(rest) ? at(0) : out
  }
  const ordinal = ORDINAL.exec(rest)
  if (ordinal && MARKER_END.test(rest.slice(ordinal[0].length))) {
    return at(ordinal[0].length - 1)
  }
  return out
}
