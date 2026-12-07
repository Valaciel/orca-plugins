# Orca plugins

Plugins for [Orca](https://github.com/stablyai/orca), structured as an Orca catalog repository for `https://github.com/Valaciel/orca-plugins`.

| Plugin | What it adds |
| --- | --- |
| [Document & Code Stats](plugins/doc-stats) | Displays a configurable single metric in the bottom-right status bar with a structured Document & Code Stats panel, native plugin settings, opt-in local file watcher, and per-workspace snapshot isolation |

## Install

In Orca, go to **Settings -> Plugins -> ... -> Catalog sources**, add `https://github.com/Valaciel/orca-plugins.git` with ref `main`, then install from the catalog.

To load locally in development:

```sh
orca plugin validate plugins/doc-stats
orca plugin dev load plugins/doc-stats
```

## Publish a Release

1. Push the contents of this `Orca/` directory to `https://github.com/Valaciel/orca-plugins` (`main` branch).
2. Add the `orca-plugin` topic to the repository on GitHub if listing a standalone plugin, or keep `orca-catalog.json` at the repository root for catalog installs.
3. Generate the pinned release entry with exact commit SHA and `contentHash`:
   ```sh
   orca plugin release-entry plugins/doc-stats
   ```
4. Paste the printed release object into `orca-catalog.json` under `plugins[0].releases` (newest first).
5. Validate the catalog and push:
   ```sh
   orca plugin validate orca-catalog.json
   ```
6. For `https://orca.dev/plugins/add`, tag the release (`git tag -a v1.3.2 -m v1.3.2 && git push origin v1.3.2`) or submit the `Valaciel/orca-plugins` catalog entry to `stablyai/orca-community-plugins`.
