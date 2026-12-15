# FAQ and glossary

<!-- summary: Short answers about PramanaSutra AI and the terms used in its reports. -->

## Questions

### Is this a test framework?

No. It reviews test hygiene and release evidence. Keep Jest, pytest, JUnit, Go test, Playwright or whatever you already run. PramanaSutra reads the result only when you pass an evidence file.

### Does Intel phone home?

No. `intel verify`, `intel status`, `brief`, `agent-scan`, `publish-check`, `sbom`, `scan`, and `release-check` do not open a socket. There is no sync command and no Slack, Teams, or email sender. A bundle is a file you already have.

### Does publish-check upload a tarball?

No. `publish-check --path pack.tgz` reads that local file, unpacks it in memory, and prints finding ids and paths. The file is not sent anywhere.

### Does a cloud rule need cloud credentials?

No. Cloud findings are text matches. They cite a provider document. They do not call AWS, Azure, GCP, Cloudflare, DigitalOcean, or Oracle.

### Does the scan send my code anywhere?

No. The scan, the gate, the report writer and the skill installer do not open network connections. `npx` downloads the tool before it runs; that download is npm. After the process starts, the audit stays local.

### Why is the gate REVIEW_REQUIRED when I can see tests?

Because nobody passed `--evidence`, or the evidence is unverified, or it records zero passes, or the scan was partial, or CI or a license file is missing under the policy, or a stored baseline passed-count dropped by more than half. A clean reading of the files is not a test run. That split is the point of the tool.

### What does a local history flake mean?

`FLAKY_TEST` means one test name is `pass` in a file under `.pramanasutra/history` and `fail` in another. The CLI reads at most 20 JSON files in that folder. It does not call Buildkite, Datadog, or GitHub. An expired date in `.pramanasutra/quarantine.json` is a separate high finding. A future expiry is not.

### Why did a clean scan still not say ready?

`READY_FOR_HUMAN_APPROVAL` requires passing `local-executed` or `ci-ingested` evidence and the policy's static checks. No evidence file means not ready. See the clean-project sample, which includes an evidence file, versus any scan without one.

### Can I turn off the human?

No. `automatedDeploymentAuthorized` is always false, and the policy loader rejects an attempt to set it true. The ready state means "a person may now look", not "ship it".

### The HTML and the Markdown disagree. Which is wrong?

They are written from the same object in one function. If they disagree, it is a bug. Open `report.json` for the object. Please report it.

### It flagged test.only inside a string.

The pattern matches a line that starts with the declaration, after whitespace. A string later on the line does not match. A line whose first code is `test.only(` does match, even if a human considers it data. Move the sample off the start of the line, or exclude the path in `.pramanasutraignore` if it is a fixture tree. Do not ignore your real tests to silence a true positive.

### It did not see my tests.

The naming rules are in the [technical reference](04-technical-reference.md). A custom folder that matches none of them produces `NO_TESTS`. That finding means "not recognised", not "proven absent".

### Does a green CI file mean the tests ran?

No. `NO_CI` checks that a known file exists. It does not read the workflow steps.

### Is the skill going to edit my repository?

Only if you ask the assistant to and the host allows it. The skill text says to ask before running tests or changing files. The CLI `scan` and `release-check` do not edit the target. `init` writes only the skill directories you named.

### Which IDE was tested?

None end to end. The installer copies into documented paths. [Roadmap and status](13-roadmap-and-status.md) keeps the "verified live" column on No until there is a note.

### Is the name trademarked?

Not as far as this project claims, and no clearance search has been completed. Details: [Legal](10-legal-and-compliance.md).

### Where is the audit of PramanaSutra itself?

[audit/report.md](audit/report.md) and [audit/report.html](audit/report.html).

### How do I cite it?

[CITATION.cff](../../CITATION.cff) at the repository root.

## Glossary

| Term | Meaning |
|---|---|
| Agent Skill | A `SKILL.md` file an IDE may load as instructions. Not a running process |
| Prime | `pramanasutra-prime`, the coordinating skill |
| Static finding | A rule matched source text. Status `observed` |
| Evidence | A JSON file describing a test command someone already ran |
| Evidence state | `absent`, `failing`, `inconclusive`, `unverified`, or `passing` |
| Gate | The release decision derived from findings, evidence and policy |
| NO_GO | Do not release on this output. Exit 2 |
| REVIEW_REQUIRED | A person must look, or inputs are missing. Exit 3 |
| READY_FOR_HUMAN_APPROVAL | Policy checks passed. A person still approves. Exit 0 |
| Partial scan | The walk hit a limit or could not read something. Cannot be ready |
| Policy | JSON that turns optional strictness on or off, and cannot enable auto-deploy |
| Capability | A named activity and whether this run executed it, skipped it, or cannot do it |
| Ignore file | `.pramanasutraignore`, prefixes excluded from the walk, disclosed in limitations |
| Focused test | A declaration that runs a subset (`.only`, `fit`, `fdescribe`) |
| Base name | The last segment of the scanned directory. The report does not store the full path |

## Can I waive a finding?

Yes, in `pramanasutra.config.json`. A waiver needs a rule, a path glob, a reason of 10 to 500 characters, an owner, and an expiry date within 366 days. An expired waiver becomes a medium `WAIVER_EXPIRED` finding. A waiver cannot set `allowAutomatedDeployment` to true and cannot set `manualApprovalsRequired` to false. Unknown rules are rejected.

## Error codes

Every error ends with a code and a link to this section. Run `pramanasutra explain <code>` for the same text offline. The first matching code wins and `PS-E000` is the catch-all.

| Code | Meaning | What to do |
|---|---|---|
| `PS-E001` | Unknown option or command | Run pramanasutra help. The error may suggest the nearest command. |
| `PS-E002` | Missing required option or value | Add the option the message names. |
| `PS-E003` | Path is not a regular file or real directory | Point the option at a real file, not a symlink, folder or device. |
| `PS-E004` | Input is larger than the limit | Use a smaller file, or split it. Limits are listed in the technical reference. |
| `PS-E005` | Policy or config is invalid | Fix the key the message names. Unknown keys fail closed on purpose. |
| `PS-E006` | Evidence file is invalid or does not match | Regenerate it with ingest, or fix the field the message names. |
| `PS-E007` | Attestation, signature or key problem | Check the key file, the attestation file and that the evidence bytes did not change. |
| `PS-E008` | Intel bundle problem | Check the bundle, its attestation and the public key. Nothing is downloaded. |
| `PS-E009` | Git ref or git data problem | Use a tag or branch name such as main, and run inside a checkout. |
| `PS-E010` | History or baseline file problem | Pass a file written by --history or baseline create. |
| `PS-E011` | Option used in the wrong place or with a bad value | Check the option list for that command in help. |
| `PS-E012` | Unsafe or forbidden value | Remove the value. The tool refuses it by design. |
| `PS-E013` | Passport problem | Check the passport file and, if signed, the public key. |
| `PS-E014` | Schema version problem | Run migrate, or use a file written by this version. |
| `PS-E000` | Other error | Read the message. If it looks like a bug, open an issue with the command and version. |
