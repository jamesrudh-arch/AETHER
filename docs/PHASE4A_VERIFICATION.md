# Phase 4A verification record

- **Date:** 2026-12-05 UTC
- **Branch:** `arena/525782f8-aether`
- **Implementation:** `src/core/sync.js`
- **Fixtures:** `tests/sync.test.mjs`
- **Evidence class:** automated Node contract fixtures only
- **Latest fixture result:** 14 passed, 0 failed (`npm test`: 124 passed, 0 failed)

## Scope and claim boundary

This record covers the local-only Phase 4A contract and deterministic state machine. It does **not** claim physical-device verification, external-provider verification, remote synchronization, end-to-end encryption, browser/WebGPU behavior, Mobile Safari/PWA behavior, genuine voice/camera behavior or production deployment.

The existing Phase 3.5 external acceptance register remains active and conservative. No row in that register is reclassified by this work.

## Behavior-driven fixture matrix

| Fixture area | Behavior verified | Negative/adversarial case | Result |
| --- | --- | --- | --- |
| Default policy | New policy is local-only, `syncEnabled: false`, consent `not-granted`, key lifecycle `absent`. | A default policy cannot authorize a merge. | AUTOMATED TESTED |
| Explicit configuration and consent | Configuration, request, approval and exact approval identifier are required. | Missing configuration, unapproved consent and wrong approval are rejected. | AUTOMATED TESTED |
| Key lifecycle | `absent → creating → available`, rotation, revocation and invalidation transitions are explicit. | Invalid event ordering and malformed lifecycle values throw/reject. | AUTOMATED TESTED |
| Secret exclusion | Schemas reject key-material-shaped fields; redacted policy contains state/generation only. | Secret-shaped identity field, malformed schema and cyclic value are rejected. | AUTOMATED TESTED |
| Identity/revision schema | Versioned identities, revisions, parent/base references, revision numbers and payload hashes validate. | Unknown version, malformed identifier, mismatched payload hash and malformed record reject. | AUTOMATED TESTED |
| Creation/direct update | A new record starts with a create revision; a direct update can only be the next child of the current head. | A different create candidate becomes `creation-conflict`; stale/branch revisions do not overwrite current data. | AUTOMATED TESTED |
| Matching/idempotency | Replaying the same revision or equivalent revision is a no-op match. | Duplicate application does not add a second revision. | AUTOMATED TESTED |
| Concurrent/stale conflict | Non-head valid revisions become non-head candidates and open conflicts. | Open conflicts block further writes; current head remains unchanged. | AUTOMATED TESTED |
| Deletion/tombstone | Delete creates a tombstone and deleted state. | Stale pre-delete update becomes a deletion conflict; direct update requires explicit restore. | AUTOMATED TESTED |
| Restore | Restore requires the exact current tombstone and deletion head. | Wrong tombstone identifier is rejected; stale restore cannot bypass deletion. | AUTOMATED TESTED |
| Correction | Correction appends a supersession link without rewriting history. | Old revision cannot silently become the head. | AUTOMATED TESTED |
| Approved resolution | `accept-incoming` and `keep-current` append a recorded resolution revision. | No approval, invalid decision, stale conflict head and unauthorized policy reject. | AUTOMATED TESTED |
| Operation recovery | Prepared/applying/committed and interrupted/failed/recovery-required/aborted paths are explicit. | Commit from `prepared` and reuse of non-prepared phases are rejected. | AUTOMATED TESTED |
| Migration recovery | Prepared/running/interrupted/recovery-required/rolled-back/completed transitions validate. | Completion after rollback and unsupported versions reject. | AUTOMATED TESTED |
| Export determinism | Stable ordering, manifest counts/IDs, canonical checksum and key-free security summary. | Tampered payload/checksum, duplicate/malformed records and unsupported version reject. | AUTOMATED TESTED |
| Prohibited infrastructure | Module source contains no transport, connector, browser credential, trading, wallet or payment path. | Source guard fails if a prohibited call/path is introduced. | AUTOMATED TESTED |
| Consent/key invalidation | Disabling the policy makes an otherwise prepared operation unauthorized. | An operation cannot continue after disablement. | AUTOMATED TESTED |

## Traceability to the canon

The generator adds `phase4aTraceability` only to genuine local contract boundaries in `docs/AETHER_REQUIREMENTS.json`; the existing canon-derived status remains unchanged. The mapped rows are:

- `CANON-2-017-user-control-the-user-can-in` — consent-bound local synchronization control.
- `CANON-3-033-persistence-layer-conversati` — versioned local sync/migration boundary, while IndexedDB ownership remains in existing persistence/store modules.
- `CANON-4-055-detect-conflicting-sources-a` — deterministic conflict state machine.
- `CANON-5-068-each-durable-record-should-i` — identity/revision/provenance contract.
- `CANON-5-070-respect-opt-in-retention-pre` — disabled-by-default opt-in policy.
- `CANON-5-073-allow-the-user-to-inspect-se` — correction/export/deletion controls.
- `CANON-5-074-deletion-must-propagate-to-i` — tombstone/stale-resurrection boundary only; downstream indexes/caches/backups remain separate.
- `CANON-5-075-corrections-must-supersede-s` — correction supersession.
- `CANON-5-083-export-memory-in-a-documente` — deterministic documented export.
- `CANON-14-242-provide-data-export-deletion` — local export/deletion/revocation contract.
- `CANON-15-254-use-migrations-with-backups-` — migration and rollback metadata.
- `CANON-20-337-memory-correction-and-deleti` — correction/deletion conflict behavior.
- `CANON-20-346-permission-revocation-stops-` — consent/key invalidation stops authorization.
- `CANON-23-395-persistent-memory-consent-aw` — consent-aware local sync records.
- `CANON-23-402-security-permission-injectio` — secret exclusion and prohibited-infrastructure boundary.

These mappings are **contract evidence**, not a claim that all existing application memory, indexes, caches or external acceptance paths have been migrated to the new ledger.

## Commands and expected gates

```text
node --test tests/sync.test.mjs
npm test
npm run check
npm run build
npm run requirements
npm audit --omit=dev --audit-level=high
git diff --check
```

The final handoff must record the actual result of every command. A passing Node fixture does not upgrade any Phase 3.5 external row.

## Open follow-up work

- A future remote-sync ADR must separately define authenticated transport, cryptographic encryption, replay protection, server retention, remote deletion and key recovery before any network capability is added.
- A future integration may adapt the pure ledger to `AetherStore`/`persistence.js`, but it must preserve the existing snapshot owner, atomic recovery and opt-in consent boundary.
- Existing physical-device, external-provider and browser acceptance obligations remain outside this record.
