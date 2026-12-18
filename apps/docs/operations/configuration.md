# Configuration And Data Directory

CPAMP stores its core data locally. During deployment, identify three things first: where SQLite lives, how `data.key` is stored, and where the admin key comes from.

## Key Files

| File               | Description                                                                           |
| ------------------ | ------------------------------------------------------------------------------------- |
| `usage.sqlite`     | SQLite database for request events, configuration, prices, aliases, and related data. |
| `usage.sqlite-wal` | SQLite WAL file. Back it up when present.                                             |
| `usage.sqlite-shm` | SQLite SHM file. Back it up when present.                                             |
| `data.key`         | Data key used to encrypt sensitive configuration written to SQLite.                   |

Docker defaults:

```text
/data/usage.sqlite
/data/data.key
```

Native package defaults:

```text
./data/usage.sqlite
./data/data.key
```

## Admin Key

Full Docker and native Manager Server modes use a `cpamp_...` admin key for login.

Configure it with:

| Variable                     | Description                     |
| ---------------------------- | ------------------------------- |
| `CPA_MANAGER_ADMIN_KEY`      | Pass the admin key directly.    |
| `CPA_MANAGER_ADMIN_KEY_FILE` | Read the admin key from a file. |

If it is not configured, the first startup generates a random admin key and prints it to the logs. It will not be shown again.

When it is configured, Manager Server re-applies it on every start: if the value no longer matches the stored credential, the stored hash is replaced and the log prints `admin key updated from CPA_MANAGER_ADMIN_KEY configuration`. To change the admin key, edit the value (for example in the Docker Compose `.env`) and restart the container. Removing the variable keeps the last stored key.

## CPA Management Key

CPAMP uses the CPA Management Key to access the CPA management API.

Where it is stored depends on the configuration source:

- CPA connections saved through setup or the panel are encrypted with `data.key` and written to SQLite.
- The one-click installer accepts `CPA_UPSTREAM_URL` and `CPA_MANAGEMENT_KEY` / `CPA_MANAGEMENT_KEY_FILE` as one-time import inputs. After a successful import, it encrypts the connection into SQLite with `data.key` and removes the temporary `secrets/cpa-management-key`. Manual deployments may still use these environment variables as a compatibility runtime mode, but that is not the installer's final state.

The configuration API returns only the `managementKeyConfigured` status; it never returns a reversibly decrypted CPA Management Key. Manager Server decrypts the key only when proxying requests, so the browser and third-party iframes do not need to receive it.

### Which Connection Manager Server Uses

- A CPA connection saved in the panel, or imported with `store-cpa-connection`, is the connection Manager Server uses. It overrides `CPA_UPSTREAM_URL` and `CPA_MANAGEMENT_KEY`, so a management key rotated in the panel takes effect without changing the deployment environment.
- Without such a saved connection, `CPA_UPSTREAM_URL` and `CPA_MANAGEMENT_KEY` / `CPA_MANAGEMENT_KEY_FILE` provide the connection. This is the bootstrap connection of a fresh deployment.
- A connection stored by a release that predates panel overrides keeps the environment precedence, so an upgrade never silently replaces the connection a deployment declares.

Every other environment value still wins over a panel save. Collector settings such as `USAGE_COLLECTOR_MODE` and `USAGE_BATCH_SIZE` are read from the environment at startup.

### Rotating The CPA Management Key

1. Give CPA the new key. Set the management key in CPA's `config.yaml` (`management.secret-key` in the v8 layout, `remote-management.secret-key` in the legacy layout), either through the panel (Visual configuration → Remote Management → Management key) or in the file CPA reads. CPA hashes a plaintext key back into that file, so the file must stay writable. Saving the key through the panel needs no manual file edit: Manager Server proxies the write to CPA, and CPA hashes the plaintext it receives.
2. Save the same key in the panel: Configuration → Manager Server configuration → CPA Management Key. Manager Server validates the key against CPA first and only then replaces the saved key. A key CPA does not accept is rejected, and the saved key stays unchanged.
3. Verify that the configuration page reports the connection as saved in SQLite and that Monitoring receives events again.

No restart and no environment change are needed between the two steps, but CPA must already run with the new key before step 2 succeeds.

Connection records follow these authority rules: a complete `manager_config_v1` is authoritative and canonicalizes a stale legacy `setup` mirror; a complete compatible setup can complete a partial manager row. When no complete authority exists and partial records conflict, the server refuses to guess and requires an explicit `store-cpa-connection --repair-conflict` repair.

The CPAMP Lightweight Panel is hosted by CPA and continues to follow CPA-port access semantics; its browser-held key path is separate from Manager Server's server-side storage.

## Collection Configuration

Recommended setting:

```text
USAGE_COLLECTOR_MODE=auto
```

Auto mode tries RESP Pub/Sub, HTTP queue, and RESP pop in order.

Constraints:

- RESP connections must connect directly to the CPA API port, usually `8317`.
- HTTP queue can go through an HTTP proxy.
- `pollIntervalMs` should not exceed the CPA usage queue retention.
- CPA retention defaults to 60s and is capped at 3600s.
- Only one Manager Server should consume the same CPA queue.

## Usage Lifecycle Configuration

Manager Server environment variables control resumable imports and historical retention:

- `USAGE_QUERY_LIMIT` limits compatible Usage queries only; it does not limit the complete raw JSONL export exposed by Usage Maintenance.
- `USAGE_IMPORT_CHUNK_BYTES` is the server upload chunk size; the panel displays the session's returned `chunk_size_bytes` dynamically.
- `USAGE_IMPORT_DISK_QUOTA_BYTES`, `USAGE_IMPORT_MAX_SESSIONS`, and `USAGE_IMPORT_SESSION_TTL_MINUTES` control the total temporary-file quota, active-session count, and session TTL.
- `USAGE_ARCHIVE_RETENTION_ENABLED` and `USAGE_ARCHIVE_RETENTION_DAYS` control automatic retention; retention remains gated by hourly rollup and archive-coverage readiness. When enabled, once archive verification and deletion coverage gates are satisfied, historical raw events older than the retention window are deleted automatically. Note that after the first raw deletion occurs, the set of priced models and the context-tier threshold structure enter a fail-closed freeze and structural mutations are rejected; rate-only updates, including service-tier rates, remain allowed.

The complete export covers only raw usage events still present when the export snapshot starts. It does not merge deleted archive segments back into JSONL and does not replace a backup containing SQLite, WAL/SHM, `data.key`, and `usage-archives/`.
