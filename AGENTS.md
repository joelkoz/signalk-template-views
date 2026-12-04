# Agent Instructions

Before changing or debugging this repository, read, in order:

1. The **Structured Resources** proposal,
   [SignalK/signalk-server#3407](https://github.com/SignalK/signalk-server/issues/3407)
   (`gh issue view 3407 -R SignalK/signalk-server`). §1.7 *Views* is the
   normative contract this package implements; also §1.5, §1.6, §1.8, §1.9
   and §2.3.
2. `REQUIREMENTS.md`: how this package implements that contract, the choices
   it makes where the proposal is silent, and the test plan.
3. `cases/README.md`: the format of the language-neutral test cases.

## What this package is

`signalk-template-views` is the reference renderer for resource-template
**views**: Mustache templates on a Signal K resource template that render one
of its resources to Markdown. Chart plotters (Freeboard-SK) use it to display
structured resources; template providers and editors (the reference template
manager) use it to validate and preview views. It is a plain library, not a
Signal K server plugin or web app, so `package.json` carries no `signalk-*`
keywords that would make a server load it.

## Repository layout

```
src/
  index.ts     public exports
  types.ts     template/resource shapes, Formatters, RenderResult
  render.ts    renderView, renderText, renderSummary, summaryLine,
               displayFields, usesDescription, the token walker
  context.ts   tag resolution: fields, @ members, specifiers, eq; the bag
  parse.ts     Mustache parsing (private Writer, bounded cache),
               partial/delimiter rejection
  tags.ts      tag-name parsing, the defined members and operators
  escape.ts    Markdown escaping
  validate.ts  validateViews / validateViewText (§1.9)
  names.ts     §1.8 property-name rule, §1.6 reserved names
cases/         language-neutral JSON test cases (shipped in the package)
test/          vitest: cases.test.ts runs cases/, api.test.ts the rest
scripts/       check-package.mjs (built ESM + CJS + tarball contents)
dist/          build output (tsup). Generated, not committed.
```

## Build / test

```sh
npm ci
npm run typecheck
npm test               # vitest: cases + API tests
npm run build          # tsup -> dist/ (ESM, CJS, .d.ts, .d.cts)
npm run test:package   # after build: both entry points render; tarball contents
```

CI (`.github/workflows/ci.yml`) runs all four on Node 22 and 24.

## Engineering rules

- **The proposal is the contract.** Behaviour it defines is not this
  package's to change. Where it is silent, `REQUIREMENTS.md` records the
  choice as **[package]**; a new such choice gets an entry there.
- **Cases first.** Any behaviour another implementation must match has a case
  in `cases/`. Change or add the case before the code, and keep case files
  plain JSON that any language can read. Cases must not depend on this
  package's number-to-string or default position output, except for values
  whose decimal form is the same everywhere.
- **One runtime dependency: `mustache`.** No others. No Node built-ins in
  `src/`: the package runs in browsers.
- **No global Mustache state.** Never set `Mustache.tags`, `Mustache.escape`
  or rely on `Mustache.render`; parse with the private writer and render with
  the token walker (`REQUIREMENTS.md` R2.3, R2.4).
- **The package fetches nothing.** Units, locale and position format come
  from the host's `formatters`.
- **Never throw** on malformed templates, resources or views; report a
  failure (`renderView`) or an error (`validateViews`) instead. Read only own
  properties.
- **ESM and CJS both work.** Anything that changes exports or the build is
  checked with `npm run test:package`.
- **Versioning.** Semver. Pre-1.0, a change to rendered output or to a
  public function's result for an existing input is a minor bump and a
  CHANGELOG entry. Agents never publish; see *Releasing*.

## Releasing

The maintainer publishes by hand, because the npm account uses 2FA:

1. When the maintainer asks for a release, an agent sets the version with
   `npm version <x.y.z> --no-git-tag-version` (it updates `package.json`
   and `package-lock.json` and creates no commit or tag) and adds the
   CHANGELOG entry. This goes through the review below like any other
   push.
2. After CI is green on that commit, the maintainer runs `npm ci` and then
   `npm publish` from a clean checkout of it. `prepack` builds `dist/`
   first. A prerelease version (`0.3.0-beta.1`) is published with
   `--tag beta` (or `alpha`, `rc`) so `latest` does not move.

Agents never run `npm publish` and never push a `v*` tag.
`.github/workflows/release_on_tag.yml` publishes on a `v*` tag, but it
needs an `NPM_TOKEN` repository secret or an npm trusted-publisher setup,
and this repository has neither. A tag would create the GitHub Release
and then fail at the publish step. The workflow stays for the day one of
them is added; until then, don't push release tags.

## Local code review before ANY push

**Every push to this repository, including a push straight to `main`, is
preceded by a local code review in a clean, fresh-context session.** No
exceptions for small changes, and no skipping it when running unattended. A
docs-only change (Markdown only, no code, no cases) is the one exemption.

The review is a second pair of eyes with no stake in the code. The session
that wrote a change reads its own intent into the diff, so the review is done
by someone else:

1. **Commit first.** The review covers commits, not the working tree. Record
   the exact range: from the last pushed commit (`origin/main`, or the root
   for the first push) to `HEAD`. Check that the log holds only this change's
   commits.
2. **Hand it to a fresh reviewer.** Start a separate agent with an empty
   context, on the most capable model available. Make it a code reviewer
   covering correctness, readability, architecture, security and performance.
   Give it only:
   - the checkout path and the commit range;
   - what the change is for: the issue, or a one-line statement of intent, so
     it can judge whether the code does what was asked, not just style;
   - this file, `REQUIREMENTS.md` and the proposal (#3407), as the rules the
     change must follow.

   **Never give it the author's reasoning**: no design notes, no "I did X
   because Y", no known limitations. They make the reviewer agree with the
   author. It works **read-only**: no edits, commits, pushes or installs. It
   may run `npm test` to check a finding.
3. **Get findings in a fixed shape**, most severe first: severity (Critical,
   Major, Minor or Nit), `path:line`, the problem and the input or state that
   triggers it, the suggested fix, and its confidence. "No findings" comes
   with a list of what was checked. Keep the report outside the repository.
4. **The authoring session triages.** It holds the context, so it verifies
   each finding against the code before acting; the reviewer read the diff
   cold and can be wrong. Every finding gets one disposition:
   - **Fix:** a new commit, never an amend or squash.
   - **Reject:** a one-line reason. Keep it: a hosted reviewer often raises
     the same point, and the rebuttal is already written.
   - **Ask the maintainer:** product or scope calls, not correctness.

   Typecheck, tests, build and the package check must be green again after
   the fixes.
5. **A second round is the exception.** Review the new commits again only
   when the fixes were substantial: new logic or a changed approach, not nit
   cleanups. Two rounds at most.
6. **Report** one row per finding: severity, location, problem, and its
   disposition (fixed with the commit, rejected with the reason, or the
   question for the maintainer). Questions go first.

Only then push. This review costs no hosted-review budget.
