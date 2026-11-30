# Contributing to Valaciel Orca Plugins

Thank you for contributing. This repository is a public Orca plugin catalog (`https://github.com/Valaciel/orca-plugins`).

## Workflow

1. **Fork the repository**: External contributors do not have direct push access to `main`. Fork `Valaciel/orca-plugins` and create a feature branch on your fork.
2. **File an issue first**: For new plugins, enhancements, or bugs, open an issue using the repository issue templates before submitting large changes.
3. **Open a Pull Request**: Target `main` using the PR template. Every PR requires:
   - Passing automated CI checks (`test`).
   - Code owner approval (`.github/CODEOWNERS`).
   - All review conversations resolved before merge.

## Standards & Requirements

- **Orca Manifest v2 Compliance**: Plugins must include a valid `orca-plugin.json` (`manifestVersion: 2`) and an SPDX `LICENSE` file.
- **No Hardcoded Paths or Secrets**: Never commit absolute local home paths, tokens, credentials, or analytics/tracking code.
- **Listing Policy**: All plugins must remain free to install and use and follow [Orca's plugin listing policy](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-listing-policy.md).

## Local Verification

Before opening a PR, run syntax checks and tests for any modified plugin:

```sh
node --check plugins/doc-stats/src/stats.mjs plugins/doc-stats/src/scheduler.mjs plugins/doc-stats/src/main.mjs
npm --prefix plugins/doc-stats test
```

If you have the Orca CLI installed locally, also validate the manifest and catalog:

```sh
orca plugin validate plugins/doc-stats
orca plugin validate orca-catalog.json
```
