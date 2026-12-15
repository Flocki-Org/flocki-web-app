# Contributing to Flocki

## Testing changes

- Add or update unit tests for every behavior change or bug fix, not just run the existing suite. Cover the changed user-facing behavior and important failure or edge cases. Bug-fix tests should fail before the fix and pass after it.
- For cross-stack work, add backend tests in `flocki-api` and frontend tests here. For a change confined to one layer, add or update tests where the behavior lives. Keep existing tests current when behavior changes.
- Before requesting review, verify the applicable unit suites pass on the proposed revisions. For web changes, run `npm run test:unit -- --run`; also check types with `npm run type-check`. For API changes, run the backend's pytest suite. In the PR, say what the tests cover, what passed, and what you could not run. Screenshots and browser checks complement unit tests; they do not replace them.
