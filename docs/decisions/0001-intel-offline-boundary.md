# ADR 0001: Intel stays offline unless a person already has a bundle

Status: accepted for PramanaSutra AI 0.7.4. This file is not linked from ArchSutra or VigilSutra. Those repositories are not edited here.

## Boundary

`scan`, `release-check` (without `--intel`), `verify`, `ingest`, `brief`, `publish-check`, `agent-scan`, and `sbom` do not open a socket. They do not send telemetry. There is no account.

`intel verify` and `intel status` read a local file. `intel verify` checks an Ed25519 DSSE signature with `--pubkey`. The tool does not choose which key to trust. This is not Sigstore, not a transparency log, and not `verify --github`.

There is no `intel sync` command. A shared feed from another Sutra tool is not downloaded by this CLI. If you have a local JSON bundle, you pass the path.

`release-check --intel` is opt-in. Without that flag the gate does not require a bundle, so an existing project does not become review only because no feed was configured.

## Bundle

Schema `1.0.0`. Fields: `generatedAt`, `sources` (name, license, url), `advisories`, `known`, optional `eol`. Unknown keys fail closed. The bytes that were signed are the bytes that are checked.

`known` entries are `ecosystem:name`. A package name absent from `known` is `not-in-bundle`. A name that is present with no advisory for that exact version is `no-known-issue`. Those two states are not the same. Matching is exact version, not a range.

## Failure

When `--intel` is set:

- No bundle: `INTEL_BUNDLE_MISSING`, decision `REVIEW_REQUIRED`.
- Bad signature: `INTEL_BUNDLE_TAMPERED`, `REVIEW_REQUIRED`.
- Age over `intelMaxAgeDays` (flag `--max-age`, policy, or 7): `INTEL_BUNDLE_STALE`, `REVIEW_REQUIRED`.
- Partial or unknown shape: `INTEL_BUNDLE_PARTIAL`, `REVIEW_REQUIRED`.

None of those are a silent pass. A high advisory, KEV flag, or malicious flag on an exact version match is still a blocking finding.

## What this ADR does not do

It does not vendor OSV, KEV, EPSS, or endoflife.date. It does not measure agreement with osv-scanner on 20 repositories. It does not claim OpenSSF Gold or Scorecard 10.
