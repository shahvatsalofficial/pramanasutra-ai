# Security and privacy

<!-- summary: Threat model, controls and residual risk for PramanaSutra AI. The CLI is local, read-only on the target, and not a vulnerability scanner. No independent security review has been done. -->

PramanaSutra is not a SAST product and not a penetration test. Secret checks are pattern matches. A match is not proof of a live credential, and the value is not written into the report. This page describes how the CLI and the skills are built to avoid a class of mistakes. It is not a claim that the software has been attacked by a third party and found clean. It has not had an independent security review.

## Assets

| Asset | Why it matters |
|---|---|
| The target source tree | May contain proprietary code. The scanner reads it |
| Evidence and policy files | May contain commands, host names, commit ids |
| The report | Repeats finding paths and the evidence fields. People forward it |
| Skill text | Tells a model how to behave. A hostile edit changes the assistant's instructions |
| The machine running the CLI | The process has the user's filesystem rights |

## How Intel works

```text
local bundle file + your public key
        |
        v
intel verify  -->  signature and age
        |
        +-- bad, missing, stale, partial --> REVIEW_REQUIRED
        |
        +-- ok --> exact version match against known[]
                    not-in-bundle  is not  no-known-issue
```

`scan` and a normal `release-check` never open a socket. `intel verify` does not either. There is no command that downloads OSV, KEV, EPSS, or endoflife.date. Design notes: `docs/decisions/0001-intel-offline-boundary.md`. Cloud rules do not use cloud credentials. They match text and cite a provider document.

## What the CLI does not do

- It does not open a socket as part of scan, gate, report or install. (`npx` itself uses the network to download the package; that is npm, not the scan.)
- It does not execute the target's tests, package scripts, or binaries.
- It does not follow symlinks, so a link cannot pull in a directory outside the tree.
- It does not walk into a path that contains a symlink component during install.
- It does not put the absolute target path in the report. It stores the base name.
- It escapes report text so a file name or an evidence command cannot inject a tag.

## Controls

| Threat | Control |
|---|---|
| Accidental execution of repo code | No test runner in the CLI. Evidence is data |
| Symlink escape while scanning | `lstat` / `Dirent` symlink check, skip, count |
| Symlink escape while installing skills | Walk the destination, refuse if any component is a symlink |
| Overwriting a team's own skills | Refuse when the destination exists, unless `--force` |
| Policy that allows unattended deploy | Loader rejects `allowAutomatedDeployment: true` |
| Tampered evidence promoted to "ready" | `external-unverified` cannot reach ready. This does not detect a lie in a `ci-ingested` file |
| HTML injection via a crafted file name | `escapeHtml` on every interpolated value. Tested |
| Markdown injection of the same name | `<` and `>` escaped in the Markdown renderer |
| Ignore file used as a path traversal | Entries containing `..` or an absolute path throw |
| Huge input | Size caps on evidence, policy, ignore, and per test file |
| Binary mistaken for source | NUL byte skips the file and marks the scan partial, so the gate cannot be ready |
| Secrets in a report | The tool does not redact. Do not put secrets in the evidence `command` or `environment`. The evidence skill tells the model the same |

## Privacy

The CLI does not phone home, does not have an analytics hook, and does not write a user id. Data stays in the process and in the output directory you chose.

### publish-check privacy review (author, 2026-12-15)

`publish-check` reads a directory, or a `.tar` / `.tgz`, from a path you pass. It does not upload the archive and it does not open a socket. A `.env` finding records the entry path only. A source-map finding records the path and, inside the shared finding helper, a hash of the rule and the path, not the matched token. The matched text is not a field on the finding. `tests/intel.test.mjs` asserts the token string is absent from `JSON.stringify` of those findings. This note is the change author's review. It is not an independent privacy audit.

You can still leak data yourself:

- The evidence file's `command`, `environment` and `commit` are copied into the report.
- Finding paths are relative and can still reveal internal layout.
- If you paste a report or a skill prompt into a hosted model, that provider processes it under their terms. PramanaSutra does not control that.
- `init` copies skill files into the target. Those files are project content, not telemetry.

The HTML documentation uses `localStorage` for the theme toggle and for the cookie consent choice, only in that browser. Search runs on the page. Analytics scripts load only after Accept (see Docs site analytics below).

GitHub Pages serves a copy of the HTML. That is a public site of this public repository. Do not put private audit output into `docs/`.

### Docs site analytics

The GitHub Pages docs site may load Google Tag Manager (`GTM-P2LD5WSK`) and Google Analytics 4 (`G-CM12Z0ES8R`) only after the visitor accepts the cookie banner. Reject leaves both off. Footer **Cookie settings** changes the choice. The offline CLI does not include these tags and does not phone home. Prefer a single GA4 tag path: the page configures `G-CM12Z0ES8R` via `gtag` after consent; do not also fire the same measurement ID from a duplicate GTM tag, or page views will double-count.

## Residual risk

- Heuristic rules miss vulnerabilities entirely. Do not use a ready gate as a security sign-off.
- A person can write `ci-ingested` evidence that does not match any CI run. The schema cannot prove the command happened.
- `--out` writes wherever the operator points. That is intended. Point it at a directory you mean to create.
- `init --force` deletes an existing skill directory and replaces it. Read the diff first.
- Skill files are instructions to a model. Review them like code before you install them into a repository with secrets in context.
- Dependencies: there are none at runtime. The GitHub Actions workflows pin `actions/checkout` and `actions/setup-node` to commit SHAs. CodeQL actions are still on the v4 major tag; Dependabot is configured.

## Run it with no internet

About a minute, on a machine that already has Node:

1. `node packages/cli/bin/pramanasutra.mjs doctor --network` prints the contact list. The list is empty.
2. `node packages/cli/bin/pramanasutra.mjs verify-self` reads the local package and the public key file. It does not open a socket. It is not Sigstore.
3. `intel export --bundle <file you already have> --out <folder>` copies that bundle for removable media. It does not download.

`--offline` or `PRAMANASUTRA_OFFLINE=1` makes a later socket throw. The longer note is `PRIVACY.md`. The adversary note is `THREAT_MODEL.md`.

## Reporting a vulnerability

Use GitHub private vulnerability reporting on [the repository](https://github.com/shahvatsalofficial/pramanasutra-ai). Do not open a public issue with an exploit, a token, or customer data. The policy file is `SECURITY.md`.

## CodeQL

The CodeQL workflow runs on push to `main`, on pull requests, and weekly. A green CodeQL check is the queries that shipped with that action, on this JavaScript. It is not a full application assessment.

## Files written and git use added in 0.8.0

`--history` writes one small JSON summary per run under `.pramanasutra/history/runs/` in the scanned project. It refuses a symlinked history folder, caps each file at 256 KB and keeps `historyKeep` files. `release-notes`, `--changed`, `--changed-since`, blame and impact run read-only `git` commands. Nothing is sent over the network. Findings still hold hashes, not secret values.