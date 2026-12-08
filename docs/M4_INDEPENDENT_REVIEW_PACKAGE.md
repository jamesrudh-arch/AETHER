# M4 independent cryptographic/protocol review package

- **Package status:** PREPARED — review not performed
- **Exact implementation/review target:** `4b76671a639035fce663cadd86ca8b10a68f741b`
- **Latest tested runtime and browser-harness commit:** `1ffe19a75a569d437ceed8423f8d7debe5bfb329`
- **Earlier historical browser-harness commit:** `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`
- **Branch:** `arena/525782f8-aether`
- **Pull request:** #1, open and unmerged
- **Scope:** C1-C4 only; no transport, enrollment, authorization, M5/M6, hardware-backed or production-E2EE claim
- **Prepared date:** 5 December 2026 UTC
- **Reviewer assignment:** NOT ASSIGNED

This package identifies the exact implementation and evidence a genuinely independent reviewer must inspect. It does not contain reviewer approval, a signature, a severity disposition or an acceptance decision. The accountable appointment owner is the **Project owner**; no named reviewer or appointment authorization has been supplied.

## Evidence identity and historical browser-evidence binding

Run `47968405390` remains evidence for the tested runtime/harness commit `8a1eed3...`, not an unqualified test of this review target. The exact `8a1eed3...` to `4b76671...` range contains 32 changed paths, `2,638` insertions and `96` deletions, limited to `.aether` state, documentation/evidence artifacts and `scripts/aether-continuity.mjs`; it contains no changes under `src/`, `.github/` or `scripts/m4-browser-acceptance.mjs`. The runtime and harness file hashes used for the historical B1/B3/B5 results therefore remain reusable only with the original run ID and tested commit. The later genuine run `47996905042` is separately bound to tested commit `1ffe19a...` and records B1/B2/B3/B5 PASS with B4/B6 BLOCKED. These browser results do not close B4, B6 or C1-C4 and no result transfers across implementation commits.

The independent reviewer must review the exact target commit above and verify the file hashes below from that commit. The reviewer may inspect later closure records for context, but must not silently treat later documentation or an unsigned internal audit as independent approval. See [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md) for the appointment escalation.

## Independence requirement

The reviewer must:

1. be independent of the author and contributors of the reviewed M1-M4 implementation and acceptance fixtures;
2. disclose employer, financial, organizational and prior-review conflicts;
3. have demonstrable cryptography/protocol and Web Crypto/IndexedDB security experience;
4. review the exact commit named above rather than a working tree or a later unrecorded revision;
5. record the review method, tools, assumptions, limitations and all findings; and
6. sign and date the completed report.

A browser test, local regression run, model-generated explanation or owner approval is not an independent review.

## Exact review set

The reviewer should obtain the commit and verify each SHA-256 value before review:

| File | Role | SHA-256 at the reviewed commit |
|---|---|---|
| `src/core/secure-sync.js` | M1 primitives: P-256, HKDF, AES-GCM, frame/AAD/nonce construction | `bbcedfe3d89a966f8de513ad29c6ca0f6fcfa296d983dbef304f33f450a8d634` |
| `src/core/secure-key-store.js` | M2 persistent key authority and lifecycle | `602f92ee12edbd50788a43486eb99023048f48997c4b5e7cc3f4f5eaa05cea54` |
| `src/core/secure-session.js` | M3 session/lifecycle consumer and boundary | `b60cd638ff5167f7855c3c6a625d59b77caa4f352345bc605a609df520ffa008` |
| `src/core/encrypted-outbox.js` | M4 persistence, migration, deletion and local-only boundary | `a9545e28747e89af7442efd047afb0e7be7ce00a6b27740954699e37391d1e33` |
| `src/core/sync.js` | Phase 4A authority and domain separation context | `72f39404abca4d82c36b56f341a95ca0323bc06c885d66575e478defb9717403` |
| `tests/secure-sync.test.mjs` | M1 adversarial/negative evidence | `c2cb21931e57223152d07646602af025fba3d40dddabdb9abe00e1ba7a8d399b` |
| `tests/secure-key-store.test.mjs` | M2 lifecycle evidence | `4e5f319b62f36d4e254cc3b8845f9f9b730a783a8c89d416f7a3c24b33a46df5` |
| `tests/secure-session.test.mjs` | M3 session/lifecycle evidence | `f69e98b49b5b183ad1eaaa6d6663cdbba5c1ad1527e2f8d6416aa88f32534c55` |
| `tests/encrypted-outbox.test.mjs` | M4 local/migration/deletion evidence | `f42aff17113e85c624d590566700870a762ef1b477bba80fc77972d77a138280` |
| `docs/END_TO_END_ENCRYPTION_ADR.md` | Design boundary and explicit non-claims | `69ac01c2d488993f983418e89bc3ee7afb2fe9de5455ec386f776115f25548fa` |
| `docs/AUTHENTICATED_SYNC_THREAT_MODEL.md` | Threat model and exclusions | `e881846c7b3f9141de53c2704eb14d19610763e56a7898d8614fd961e027040b` |
| `docs/M4_TRACEABILITY.md` | Current status matrix and owner decisions | `47a4599e5ddcc88bc98a754f7f015b91c00e9652f53f1cf83b4b62c607f7a5f4` |

The reviewer should also inspect the exact commit diff from the M1/M2/M3 implementation through M4 and the owner-approved closure commits, without treating the historical audit or the later closure documentation as independent approval of the current closure. The review target is the exact commit `4b76671a639035fce663cadd86ca8b10a68f741b`; historical browser evidence remains bound to `8a1eed3a...`, while the latest browser evidence is separately bound to `1ffe19a...`.

## C1 — M2-derived key handling and lifecycle binding

Review questions:

- Is `keyStore.loadKey(deviceKeyId)` the sole M4 key authority?
- Are key ID, generation, scope, role and lifecycle state checked before use?
- Are missing, invalidated, revoked, recovery-required, deleted and rotated keys fail-closed without regeneration or fallback?
- Are private keys and M2-derived storage keys non-extractable, with no key material in records, logs, diagnostics, URLs or ordinary snapshots?
- Does M4 remain separate from M3 ephemeral session secrets?

Required evidence:

- source review of `secure-key-store.js`, `secure-sync.js` and `encrypted-outbox.js`;
- M2/M4 lifecycle and non-extractability test results at the exact commit;
- any independent test vectors or reference calculations requested by the reviewer;
- findings tied to file, line range, severity and reproducibility.

## C2 — HKDF context separation and rotation

Review questions:

- Are HKDF salt, purpose, protocol, version, key ID, generation and scope labels unambiguous and domain-separated from M3?
- Is canonical serialization stable and authenticated?
- Are output algorithm, usages and extractability correct?
- Is the behavior after local rotation/invalidation explicit, including whether old records are unavailable or migrated only through the approved v1-to-v2 path?
- Can an old generation or another scope/device derive or use the current outbox key?

Required evidence:

- independent recomputation or known-answer/context-separation vectors;
- rotation/invalidation/recovery test results;
- explicit reviewer disposition for data availability after key lifecycle changes.

## C3 — AES-GCM, AAD and nonce construction

Review questions:

- Is AES-256-GCM and the authentication tag configuration used correctly?
- Does AAD bind record ID, type, scope, schema, key ID/generation, creation time and metadata?
- Are frame headers, direction, session binding, sequence and nonce construction mutually bound?
- Is the random nonce prefix plus sequence construction safe for this local-record usage?
- Are ciphertext, nonce, AAD, metadata and cross-record substitution failures rejected before plaintext release?
- Are error paths and replay/sequence handling misuse-resistant within the declared local-only boundary?

Required evidence:

- independent cryptographic analysis;
- positive and negative vector results;
- nonce-uniqueness assumptions and limitations;
- explicit statement that endpoint compromise, XSS, traffic analysis and ordinary AETHER snapshots are outside this M4 claim.

## C4 — Rotation, revocation, deletion and recovery-required interactions

Review questions:

- Does key invalidation/revocation close M4 access immediately?
- Does migration require the authorized current M2 generation and fail closed when it is unavailable?
- Is v1-to-v2 migration atomic, retryable and free of plaintext persistence?
- Does migration preserve tombstones and prevent stable-ID reuse?
- Do concurrent deletion callers both succeed only when the final state is a valid deleted tombstone?
- Is `acknowledged-locally` never interpreted as remote delivery or authorization?

Required evidence:

- M2/M4 lifecycle test results;
- migration and concurrent-delete test results;
- browser/device evidence where available, clearly separated from local fake-IndexedDB evidence;
- explicit residual-risk and data-loss/recovery disposition.

## Required reviewer report format

The completed report must use this structure:

```text
M4 independent review report

Reviewer:
Organization/role:
Conflict disclosure:
Review date:
Reviewed commit:
Verified file hashes:
Review tools and method:

C1 result: PASS | FAIL | CONDITIONAL | UNVERIFIED
C1 findings:
C1 residual risk:

C2 result: PASS | FAIL | CONDITIONAL | UNVERIFIED
C2 findings:
C2 residual risk:

C3 result: PASS | FAIL | CONDITIONAL | UNVERIFIED
C3 findings:
C3 residual risk:

C4 result: PASS | FAIL | CONDITIONAL | UNVERIFIED
C4 findings:
C4 residual risk:

Critical/high findings:
Required remediation and retest evidence:
Limitations and assumptions:
Overall review disposition:
Reviewer signature and date:
```

Acceptance evidence requires the reviewer to identify the exact commit, complete all C1-C4 sections, disclose independence, and leave no critical/high finding silently unresolved. Until that report exists, C1-C4 remain **UNVERIFIED**.

## Current status

- Appointment owner: **Project owner**.
- Independent reviewer: **NOT ASSIGNED / NOT PERFORMED**.
- Reviewer qualification and conflict disclosure: **ABSENT**.
- Reviewer signature: **ABSENT**.
- C1-C4: **UNVERIFIED**.
- Hardware-backed protection: **NOT ASSERTED** and not an M4 requirement.
- Production E2EE, transport, enrollment, authorization, M5 and M6: **NOT CLAIMED**.
- Exact next action: appoint the named reviewer, provide conflict disclosure, verify the `4b76671...` hash set, execute all C1-C4 sections, track remediation/retest and return the signed report. Internal or unsigned review is not acceptance.
