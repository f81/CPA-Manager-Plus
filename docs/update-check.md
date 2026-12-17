# Update Checks and One-Time Notifications

Manager Server checks for CPAMP updates. The panel reads the server-side cache; normal checks share a 60-second global cooldown, while explicit channel changes force one immediate discovery. Background checks start after a 5–59 second initial delay and then run roughly every 6 hours; failures back off for 15–30 minutes. Set `CPAMP_UPDATE_CHECK_ENABLED=false` to disable background checks; manual checks and channel switches remain available.

Channel preference is `auto`, `stable`, `rc`, or `beta`. `auto` follows the server's current release stage; explicit choices persist across upgrades. Unknown builds do not compare versions. Downgrades are not recommended when the current version is newer than the channel target. Updates spanning major versions or requiring migration show guidance instead of suggesting an immediate image replacement. V1 does not auto-install and does not override notifications for parallel maintenance lines.

Update state is stored in existing SQLite settings without modifying usage history. Under normal operation, metadata for an exact tag is downloaded successfully only once; a crash between download and persistence may cause a repeat. Backup restore, data-directory copy, and rebuilds affect the deduplication scope.

## One-Time Notifications

Each Manager instance claims an active notification at most once per exact tag, shared across all admins and tabs. Background discovery does not claim notifications; a visible, logged-in page claims it and shows a dismissible prompt. The software-update page records that the version was viewed and does not stack another prompt. Dismissing, viewing, refreshing, restarting, and manual checks never repeat the prompt, while the version card continues to show the update entry point. A new tag can notify again.

The claim record is persisted before returning to the browser; a browser crash or lost response after claiming may miss the prompt. This deliberately favors not repeating reminders over strict exactly-once display across server and browser. Users can still view the update from the version card.

## Panel Entry Points

The Dashboard version card keeps the current version and an "Update available" entry; the current version still links to the corresponding Release. Clicking the update badge or notification body opens System Info → Software Updates (`#/system/updates`); the System Info page also provides a permanent entry point.

The Software Updates page shows the target version, summary, last successful check time, and a manual check button. Deployment steps and channel settings are collapsed by default, while migration requirements and the minimum CPA version are shown directly. Docker images can copy the exact version, and native deployments link to the matching installer asset. Failed checks or expired caches clearly mark existing information and do not show "up to date".

### External Panel Compatibility

- **Manager-hosted panel**: update checks are performed by Manager Server, with full support for channels, release-info, notifications, and the Software Updates page.
- **Confirmed CPA-hosted/external panel**: for backward compatibility, only the browser reads the Stable pointer from public `update-index.json` for the Dashboard Stable update prompt.
- External fallback does not download `release-info.json`, does not participate in Release Reach counts, does not provide beta/rc channels, and does not enter the full Software Updates page. Failed requests do not retain the previous candidate.
- Concurrent checks use latest-request-wins; an older request returning late does not overwrite a newer Stable result.

## Release Metadata

Every new release's English Release Notes must contain a single JSON comment for the generator without introducing a second complete set of release notes:

```html
<!-- cpamp-update
{
  "summary": {"en": "Release summary"},
  "update": {
    "breaking": false,
    "migration_required": false,
    "minimum_direct_upgrade_version": null,
    "upgrade_guide_url": "https://github.com/seakee/CPA-Manager-Plus/releases/tag/v2.0.0"
  },
  "compatibility": {"minimum_cpa_version": null}
}
-->
```

Replace the example tag and explicitly review the migration and minimum-version fields. New prerelease tags use `beta.N` or `rc.N`. The generated `release-info.json` is validated with all assets and published as an immutable asset. Recovery restores from exact assets without rewriting historical releases.

## Channel Index

Fixed URL: `https://raw.githubusercontent.com/seakee/CPA-Manager-Plus/update-channel/update-index.json`.

Normal releases and recovery call the same flow after a successful publish: validate the immutable Release, asset set and digests, source commit, and exact-version images; advance Docker `latest`/`preview`/`major.minor` and GitHub Latest; then atomically commit the Index, candidate cache, withdrawal list, and the `stable-version.txt` used by the installer.

`preview` follows the beta channel; RC upgrades use exact versions. DockerHub images published by the Index must actually be available, so the sync stage requires both DockerHub and GHCR publication to complete. If a registry is unavailable, keep the old Index and use the independent recovery flow after fixing it without rebuilding the Release.

The first enablement can start from a Beta, RC, or Stable Release that contains metadata. When no Stable candidate exists yet, the Index `stable` field is `null` and the existing `latest` keeps its value; the native installer can specify a version explicitly via `CPAMP_VERSION`. Historical releases without metadata are not backfilled or included as candidates. If the Index is not yet online, clients show a check failure.

Running Recover update channels on `main` can independently repair the Index; input `withdraw_release` withdraws an exact version and `restore_release` restores a candidate. This flow does not send Telegram messages. All release flows share the `release-publish` concurrency group; non-forced Git ref updates also reject conflicts, and conflicts must be rerun with recomputation. After withdrawing the last verified Stable, the stable channel is allowed to have no recommended version temporarily (the client expresses this as `no_candidate`), and `stable-version.txt` is no longer published.

Withdrawals do not delete exact versions or automatically downgrade running instances; old minor tags without a replacement target may remain and must not be treated as a commitment that the maintenance line is still supported.
