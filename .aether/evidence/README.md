# AETHER evidence rules

- Evidence is bound to an exact commit, environment and procedure.
- Record raw output separately from human summaries where practical.
- Use SHA-256 digests for committed evidence artifacts.
- Never commit credentials, private keys, tokens, raw private recordings or unnecessary user data.
- Allowed result statuses are `PASS`, `FAIL`, `BLOCKED` and `UNVERIFIED`.
- `PASS` requires reproducible evidence for the current relevant code.
- Missing environment or permission is `BLOCKED`, not PASS.
- Missing independent validation is `UNVERIFIED`, not PASS.
- Fake IndexedDB, Node-only Web Crypto, device emulation and artificial storage clearing cannot satisfy real browser/device M4 acceptance.
- Generated projections under `.aether/` index the canonical `docs/` records; they must not silently override source code, canonical requirements or actual test output.
