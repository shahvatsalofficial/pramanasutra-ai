# Threat model

This is the project threat model for the CLI. It is not a pentest report.

## Assets

- Source and evidence on the machine that runs the scan.
- The report, which repeats paths and may be forwarded.
- The operator's user account. The process has that account's read rights.

## Adversaries

- A repository under scan that contains hostile names, huge files, symlinks or secret-shaped text.
- A person who edits a report and an approval file after the fact.
- A person who swaps the npm tarball. Registry provenance is the publish check. This file does not claim a SLSA level.

## Trust boundaries

- The scanner reads files. It does not import, eval or run the scanned project, its git hooks or its npm scripts.
- Symlinks are refused for evidence, keys and bundles passed on the command line (`readRegular`).
- File count is capped (`MAX_FILES` in the scanner). A cap hit is a limit, not a ready gate.
- Waivers stay in the report with owner and expiry. An expired waiver becomes `WAIVER_EXPIRED`.
- `approve` stores a SHA-256 of the report bytes. A changed report is stale.

## Out of scope

- Malware that is already running as the same user.
- A packet capture of a full run. Not recorded here.
- A five-minute fuzz job on every pull request. Not in CI.
- Sigstore keyless signing. Not implemented. Zero runtime dependencies stay.
