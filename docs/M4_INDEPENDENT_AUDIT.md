# Independent M4 acceptance audit

- **Audit date:** 5 December 2026 UTC
- **Implementation commit audited:** `bae9fb36bd78f61e64e059bfedfb4781026d4b1a`
- **Implementation parent:** `784ff3d313945fc87eae6182d8bfeda951339189`
- **Branch:** `arena/525782f8-aether`
- **PR:** #1, `OPEN`, targeting `main`, not merged
- **Audit scope:** M4 durable local encrypted outbox only. M5 offline/reconnection, transport, enrollment, synchronization enablement, M6 authorization and production E2EE readiness were not implemented or treated as evidence.

## Post-approval focused closure update

This addendum is a repository closure record, not a new independent security review. Focused closure implementation commit: `205e6247c538e22f4e5ab31c8eb9d1098a4af41d`. The owner approved the three decisions below:

- require v1-to-v2 migration wherever supported installations may contain v1 records;
- make both racing deletion callers receive successful idempotent outcomes when a valid deleted tombstone ultimately wins;
- keep hardware-backed protection explicitly unclaimed (`hardwareBacked: not-asserted`) and outside M4 acceptance.

The focused implementation now upgrades the existing `aether-encrypted-outbox-v1` database to version 2, validates and decrypts active v1 records using the M2-authorized generation, re-encrypts them with v2 AAD/frame bindings, preserves ciphertext-free tombstones, drops unknown fields, and commits migrated records plus a completion marker in one read/write transaction. A failed migration rejects before marking completion and leaves the legacy records available for retry. The deletion path treats a valid winning tombstone as a successful idempotent result for a racing loser. These properties are covered by the new migration/corruption fixtures and the two-adapter concurrent-delete fixture.

The local closure result is not overall M4 acceptance: later genuine Chromium run `47996905042` closes B2 only for the owner-approved persistent-profile-only policy and tested private context; attributable eviction, physical-device persistence, process termination, cross-browser scheduling and independent cryptographic/platform review remain BLOCKED or UNVERIFIED. Hardware backing is not a PASS and is not claimed.

## Independence and audit delta

The audited implementation ref was independently checked before any audit edit:

```text
git rev-parse HEAD                         = bae9fb36bd78f61e64e059bfedfb4781026d4b1a
git ls-remote origin ...                   = bae9fb36bd78f61e64e059bfedfb4781026d4b1a
gh pr view 1                               = OPEN; mergedAt null; mergeCommit null
```

The M4 source implementation was not changed during that historical audit. A demonstrated test-coverage gap was closed in `tests/encrypted-outbox.test.mjs` only: direct outbox-key context separation and non-extractability, rotated-generation closure, nonce uniqueness, transaction rollback, digest/schema corruption, total/metadata bounds, concurrent reservation ownership, public listing redaction and service-worker static-shell boundaries. The existing nine M4 subtests remain nine subtests; the full repository count remains 167.

## Status vocabulary and decision

- **PASS** — the repository-local M4 contract is implemented and repeatably exercised.
- **BLOCKED** — evidence requires a browser/device/deployment capability unavailable in this audit environment.
- **UNVERIFIED** — the behavior is outside the tested current-version contract or has no qualifying evidence.
- **FAIL** — a required behavior is known to fail.

The historical audit found no repository-local M4 implementation failure at its reviewed commit. It did not declare overall M4 acceptance or production E2EE readiness. The current focused closure addendum above supersedes only the migration and concurrent-deletion gaps; browser/device and independent-review limitations remain.

## Historical pre-approval requirement matrix

| Criterion | Exact implementation evidence | Adversarial/lifecycle evidence | Status and boundary |
| --- | --- | --- | --- |
| M2 key lifecycle is authoritative | `src/core/encrypted-outbox.js:451-485` requires `keyStore.loadKey()`, available device role/state, matching key ID and scope; `src/core/secure-key-store.js:157-175,510-537,961-996` validates key records and performs a crypto probe. | `missing, invalidated, revoked and deleted-tombstoned M2 keys fail closed` in `tests/encrypted-outbox.test.mjs:202-218`; rotated generation is exercised at `:220-236`. | **PASS locally.** Browser IndexedDB CryptoKey persistence and device behavior are BLOCKED, not promoted from fake IndexedDB. |
| Generation binding and non-extractability | `encrypted-outbox.js:472-480` passes key ID/generation/scope into `deriveDeviceBoundOutboxKey()` and requires a non-extractable result; `encrypted-outbox.js:726-738` rejects a record whose stored generation/key ID is not current. `secure-sync.js:460-509` derives AES-GCM with `extractable: false`. | `M4 persists only...` at `tests/encrypted-outbox.test.mjs:118-145` rejects raw-key export and decrypts with altered generation/scope/key-ID contexts; rotation at `:220-236` rejects the generation-one record under generation two. | **PASS locally.** Hardware-backed protection is UNVERIFIED and is not claimed. |
| HKDF composition and domain separation | `src/core/secure-sync.js:485-505` uses HKDF-SHA-256, salt `aether.secure-sync:local-outbox:v1`, and canonical info containing protocol, version, purpose, key ID, generation and scope. M3 direction derivation is a separate path at `:386-401`. | The direct context-separation and non-extractability assertions are in `tests/encrypted-outbox.test.mjs:118-145`; no M3 session object is imported by `encrypted-outbox.js:1-10`. | **PASS for the local composition.** Independent cryptographic review is UNVERIFIED. |
| AES-GCM nonce, confidentiality and integrity | `encrypted-outbox.js:620-660` creates a fresh four-byte CSPRNG prefix for each record and encrypts before persistence; `secure-sync.js:623-648` derives a 12-byte nonce and uses AES-GCM with a 128-bit tag. Decryption validates the frame and authenticates before returning payload at `encrypted-outbox.js:735-761`. | Raw ciphertext contains no payload/plaintext at `tests/encrypted-outbox.test.mjs:109-116`; nonce uniqueness and ciphertext substitution are exercised at `:167-182`. | **PASS locally.** Browser Web Crypto implementation compatibility remains BLOCKED/UNVERIFIED. |
| Canonical metadata binding and substitution resistance | `encrypted-outbox.js:174-185` constructs canonical AAD; `:304-313` checks AAD/frame identity, type, scope, schema, key ID/generation, creation time, metadata, session and direction; `secure-sync.js:617-620,693-697` authenticates canonical header plus AAD. | `ciphertext substitution, modified AAD and record metadata substitution fail closed` at `tests/encrypted-outbox.test.mjs:167-182`. | **PASS at the local boundary.** This does not claim protection from a compromised unlocked endpoint. |
| IndexedDB transaction atomicity | `encrypted-outbox.js:422-448` aborts and rejects failed transactions; insertion uses a read/write transaction at `:589-615`; state updates use optimistic digest comparison at `:536-580`. | The audit added a forced adapter transaction abort and verifies the record remains unchanged at `tests/encrypted-outbox.test.mjs:239-261`. | **PASS against fake IndexedDB.** Real browser transaction scheduling and termination are BLOCKED. |
| Interrupted persistence and crash recovery | `encrypted-outbox.js:682-697` intentionally leaves an encrypted `persisted` boundary before the `ready` transition; `:701-723` validates/authenticates pending records before recovery. | Local fixture injects failure after persistence; genuine Chromium run `47968405390` used the committed test hook, closed/reopened a persistent context and decrypted after recovery without plaintext storage. | **PASS for the recorded harness boundary.** This does not claim OS process-kill, hardware-backed protection or production crash evidence. |
| Quota, size and resource limits | Defaults and bounds are declared at `encrypted-outbox.js:36-40`; input bounds are enforced at `:108-120,354-369`; active-record and total-byte checks are transactional at `:589-605`; storage errors are classified at `:122-137`. | Payload/capacity, logical total-byte quota and metadata bounds are asserted at `tests/encrypted-outbox.test.mjs:274-287`. Genuine Chromium run `47968405390` additionally filled a constrained persistent profile with noncompressible IndexedDB data until browser-native `QuotaExceededError`, then exercised the pre-created encrypted outbox. | **PASS for logical local limits and the recorded Chromium native-quota boundary.** Private-mode and attributable eviction behavior remain blocked/unverified; no local fake-IndexedDB result is promoted to browser evidence. |
| Duplicate and concurrent insertion | The object-store key path is `recordId` (`encrypted-outbox.js:388-394`), insertion uses `add()` and maps constraint failures to `OUTBOX_DUPLICATE_ID` at `:589-615,693-697`. | `duplicate stable IDs...including concurrent insertion attempts` at `tests/encrypted-outbox.test.mjs:185-199`; 12 concurrent durable records are also exercised at `:323-346`. | **PASS locally.** Cross-process/browser concurrency beyond IndexedDB's tested implementation is UNVERIFIED. |
| Reservation and state races | Allowed transitions are explicit at `encrypted-outbox.js:241-253`; `reserve/release/acknowledge/fail/retry` use optimistic digest compare/retry at `:800-877`. | Sequential guarded transitions plus a two-owner reservation race are asserted at `tests/encrypted-outbox.test.mjs:289-321`; only one competing reservation succeeds and the other fails closed. | **PASS for the tested reservation/state contract.** Concurrent deletion idempotence is not established; the loser is expected to surface an explicit concurrency conflict rather than silently claim success. |
| Restart/reload and corruption handling | `encrypted-outbox.js:376-413` reopens the versioned database; `:527-533` checks shape, scope and SHA-256 digest; `:282-322` rejects invalid schema/state/AAD/frame/size. | Local reload/decrypt and corruption fixtures remain covered; genuine Chromium run `47968405390` verified encrypted record recovery across page reload and persistent-context restart. | **PASS for the recorded Chromium origin/profile and local boundary.** Other browsers/devices and named iOS coverage remain unverified/blocked. |
| Plaintext leakage through outbox/AetherStore/snapshots/exports | Raw records contain only metadata, AAD, frame and digest (`encrypted-outbox.js:617-664`); public records omit payload (`:255-279`); AetherStore delegates without ordinary-state writes at `src/core/store.js:402-427`; export remains ordinary state at `:759-763`. | Raw, ordinary message, export snapshot and public list assertions are at `tests/encrypted-outbox.test.mjs:109-116,323-346`. | **PASS for M4 payload separation.** Ordinary AETHER snapshots/backups remain outside this M4 at-rest boundary by design (`docs/END_TO_END_ENCRYPTION_ADR.md:103,128-133`). |
| Logs, caches and service-worker assets | The outbox source has no fetch/WebSocket/session-storage/logging path (`encrypted-outbox.js:1-19`); `sw.js:1-56` caches only the static shell and has no IndexedDB/outbox database access. | Source/static-shell assertions are at `tests/encrypted-outbox.test.mjs:366-379`; no outbox payload is passed to the post-persist hook (`encrypted-outbox.js:682-685`, which passes `publicRecord`). | **PASS for source and static-shell boundary.** Browser cache runtime and XSS/security-review evidence are UNVERIFIED. |
| M3/session-key and network/transport/enrollment/synchronization separation | M4 imports M1 frame helpers, not `secure-session.js` (`encrypted-outbox.js:1-10`); diagnostics report `networkEnabled: false` and `remoteDeliveryClaim: false` at `:937-951`; `secure-sync.js:720-731` reports transport unimplemented. | M4 source test at `tests/encrypted-outbox.test.mjs:366-379`; M1/M3 network-free tests are `tests/secure-sync.test.mjs` (`secure-sync crypto core has no network...`) and `tests/secure-session.test.mjs` (`public APIs...`/source boundary). | **PASS for separation.** M5/M6 transport, enrollment, synchronization and authorization remain intentionally UNVERIFIED/not implemented. |
| Schema version and current-version compatibility | Database/schema/store constants are at `encrypted-outbox.js:20-24`; validator requires exact v1 at `:282-306`; database upgrade creates the dedicated store at `:388-394`. | Unsupported record schema is rejected at `tests/encrypted-outbox.test.mjs:239-248`; restart uses the same v1 namespace at `:147-164`. | **PASS for the current v1 boundary.** |
| Forward schema migration | The exact implementation has DB version 1 and record version 1, but no M4 v1-to-v2 migration branch; unsupported records fail closed rather than being transformed. | No test or code path demonstrates a future M4 record migration. M2's separate v1-to-v2 key-store migration is not evidence for M4. | **UNVERIFIED**, not a demonstrated current-v1 failure. Do not claim forward migration acceptance. |
| Deletion and tombstone semantics | `encrypted-outbox.js:879-930` writes a digest-checked deleted tombstone, removes frame/AAD, retains stable identity and rejects ID reuse through the object-store key. | State/tombstone/no-ciphertext/idempotent repeat assertions are at `tests/encrypted-outbox.test.mjs:331-338`; the tombstone shape is checked at `:333-336`. | **PASS for sequential local deletion.** Concurrent deletion winner/loser behavior is an explicit conflict, not tested as two successful idempotent calls. |
| Phase 4A authority preservation and no delivery claim | M4 has no `sync.js` authority mutation or transport; `acknowledgeLocally()` returns `remoteDelivered: false` at `encrypted-outbox.js:830-843`; boundary description at `:956-968` says local persistence only. | Local acknowledgement and source-boundary assertions are at `tests/encrypted-outbox.test.mjs:301-304,348-361`; the full Phase 4A regression suite remains in `tests/sync.test.mjs`. | **PASS for preservation.** A local ready/acknowledged state is not remote receipt or operation acceptance. |

## Verification gates rerun

The audit reran the targeted M4 file, the complete suite, syntax checks, build, requirement generation, Phase 3.5 package validation, production dependency audit and whitespace validation. A clean dependency install was also performed with `npm ci --ignore-scripts` before the final gate rerun.

| Command | Result |
| --- | --- |
| `node --test tests/encrypted-outbox.test.mjs` | **PASS: 9/9** |
| `npm test` | **PASS: 167/167** |
| `npm run check` | **PASS**; all listed application/core scripts, including M4, parse |
| `npm run build` | **PASS**; 32 deployable shell files; inventory synchronized |
| `npm run requirements` | **PASS**; 408 requirements generated from the canon |
| `npm run phase35:package` | **PASS**; 408 rows, 12 artifacts, `FAILED: 0`; external rows remain blocked/not tested |
| `npm audit --omit=dev --audit-level=high` | **PASS: 0 vulnerabilities** |
| `git diff --check` | **PASS** |

The 408-item inventory and Phase 4A policy/authorization/conflict/tombstone/export authority were not changed. The working branch remains `arena/525782f8-aether`; PR #1 remains open and unmerged.

## Current local closure gate rerun

These results are for the focused closure work, not an independent review or browser/device acceptance:

| Command | Result |
| --- | --- |
| `node --test tests/encrypted-outbox.test.mjs` | **PASS: 11/11** |
| `npm test` | **PASS: 169/169**; original 167-test regression baseline remains green; two closure-only fixtures were added |
| `npm run check` | **PASS** |
| `npm run build` | **PASS**; 32 deployable shell files; 408 requirements synchronized |
| `npm run requirements` | **PASS**; 408 requirements |
| `npm run phase35:package` | **PASS**; 408 rows, 12 artifacts, `FAILED: 0` with 50 VERIFIED, 222 PARTIALLY VERIFIED, 34 BLOCKED BY EXTERNAL REQUIREMENT and 102 NOT TESTED |
| `npm audit --omit=dev --audit-level=high` | **PASS: 0 vulnerabilities** |
| `git diff --check` | **PASS** |

The exact implementation/test diff is on the current branch. The owner-approved hardware decision is recorded as `hardwareBacked: not-asserted`; no hardware-backed PASS or production E2EE claim is made.

## Carry-forward blockers

1. Run named-browser/device M4 acceptance for IndexedDB CryptoKey persistence, private/incognito mode, controlled quota exhaustion, eviction and browser termination during the `persisted` to `ready` boundary.
2. Run named-browser/device upgrade, restart, private-mode, native quota, eviction and termination evidence for the now-required v1-to-v2 migration and local outbox.
3. Obtain the independent cryptographic/protocol and platform-security review; hardware backing remains explicitly unclaimed rather than a PASS.
4. Keep M5 offline/reconnection, receipts and resend semantics, M6 transport/enrollment/authorization and production E2EE claims out of this branch.
