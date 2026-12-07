# Assurance case

This is the project's own argument for the security requirements it actually states. It is not an independent security review, not a penetration test, and not a certification.

## Security requirements the project states

- The CLI is local and read-only. The scan path makes no network call and has no telemetry.
- The CLI does not run the target project's tests.
- Missing, stale, or failing evidence cannot reach `READY_FOR_HUMAN_APPROVAL`.
- A local sha256 is not a signature. A `github` object in evidence is not proof that GitHub produced it.
- Pattern checks are not a CVE feed, a cloud scan, or a database check.
- Exit 0 still needs a person. `automatedDeploymentAuthorized` stays false.

## Threat model

The attacker this tool is built to resist is a bad or incomplete claim inside a repository the user chose to scan: a focused test, a hidden skip, a credential-shaped string, an unpinned GitHub Action, or an evidence file that says tests passed when they did not.

The attacker this tool does not claim to resist is a person who already controls the maintainer's GitHub account, the npm account, or the machine running the CLI.

## Trust boundaries

| Boundary | What is untrusted | What the CLI does |
|---|---|---|
| Target repository | Every file under the scan path | Reads text. Does not execute the target's tests. Skips symbolic links. |
| Evidence file | JSON the user supplies | Schema and freshness checks. A passing file with no trusted source stays short of ready under the strict policy unless a local sha256 matches. |
| Network | None in the scan path | No CVE feed and no telemetry. |
| Report output | Rendered to Markdown, HTML, JSON, SARIF | Values are escaped so a file name cannot break the report. |

The architecture page shows the same boundaries: https://shahvatsalofficial.github.io/pramanasutra-ai/03-architecture.html

## Argument

Fail closed. No evidence file means the scan is not ready. Failed evidence is `NO_GO`. Evidence dated in the future or older than 120 days cannot reach ready.

Least privilege. The process does not need network, credentials, or a write to the target repository.

No custom cryptography. Integrity of an evidence file, when checked, is SHA-256 from `node:crypto`. That check is local. It does not prove who created the file.

Common implementation mistakes the code counters: a file replaced between the check and the read is caught by using one file descriptor; report text is escaped; secret matches do not copy the secret value into the finding.

## What this case does not claim

Signed releases, a second reviewer, a bus factor of 2, a fuzzer, and an independent security review are not in place. Those gaps stay unmet on the OpenSSF badge.
