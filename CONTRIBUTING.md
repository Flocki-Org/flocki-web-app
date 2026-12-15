# Contributing to Flocki

## Testing changes

- Add or update unit tests for every behavior change or bug fix, not just run the existing suite. Cover the changed user-facing behavior and important failure or edge cases. Bug-fix tests should fail before the fix and pass after it.
- For cross-stack work, add backend tests in `flocki-api` and frontend tests here. For a change confined to one layer, add or update tests where the behavior lives. Keep existing tests current when behavior changes.
- Before requesting review, verify the applicable unit suites pass on the proposed revisions. For web changes, run `npm run test:unit -- --run`; also check types with `npm run type-check`. For API changes, run the backend's pytest suite. In the PR, say what the tests cover, what passed, and what you could not run. Screenshots and browser checks complement unit tests; they do not replace them.

## Unit-test coverage

Run `npm ci` with the Node version from `package.json`, then run
`npm run test:coverage` from the repository root. This runs the same Vitest
suite once and reports coverage for JavaScript, TypeScript and Vue app source,
including files no unit test imported.

- The terminal summary includes statements, branches, functions and lines.
- Open `coverage/index.html` for the file-by-file report and uncovered lines.
- Automation can read `coverage/lcov.info`, `coverage/cobertura-coverage.xml` or
  `coverage/coverage-summary.json`.

Coverage is diagnostic: there is no percentage gate or automatic hosted run configured
here. These figures do not include Cypress tests. Don't commit generated
reports or treat a passing total as a substitute for testing the changed behavior.

## Publishing coverage to Codecov

Once this workflow is on `main`, open **Actions → Publish coverage to Codecov →
Run workflow** and select `main`. The workflow does not start on pushes
or pull requests. It uses GitHub OIDC, so no Codecov upload secret is needed.
Codecov project and patch checks are informational. A manual upload run still
fails if the tests fail or Codecov rejects the report.
