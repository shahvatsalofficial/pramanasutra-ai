# PramanaSutra AI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-horizontal-dark.svg">
  <img src="docs/brand/logo-horizontal-light.svg" width="320" alt="PramanaSutra AI">
</picture>

Stop shipping on "the tests passed." Get a release decision with proof. Offline. No extra API key. A person still decides.

[![CI](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0B5D52)](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/LICENSE)
[![npm](https://img.shields.io/npm/v/pramanasutra.svg)](https://www.npmjs.com/package/pramanasutra)
![Node](https://img.shields.io/badge/node-%E2%89%A520-0B5D52)

Created by **[Vatsal Shah](https://shahvatsal.com)**. Apache-2.0. Version 0.8.11. [Docs](https://shahvatsalofficial.github.io/pramanasutra-ai/) · [Brand kit](docs/brand/pack/brand-kit.html) · [Playground](https://shahvatsalofficial.github.io/pramanasutra-ai/playground.html)

Trust checks, all local: `doctor --network` (no contacts), `verify-self` (not Sigstore), `npm view pramanasutra --json` for registry provenance. Policy: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THREAT_MODEL.md](THREAT_MODEL.md). Logo files are in [docs/brand](docs/brand).

## 60-second start

Node.js 20 or newer. The install contacts the registry. The command stays offline and does not run the project's tests.

```bash
npx pramanasutra release-check --path .
```

Exit `2` is `NO_GO`. Exit `3` is `REVIEW_REQUIRED`. Exit `0` is `READY_FOR_HUMAN_APPROVAL`. Exit 0 still needs a person. It is never a deploy order.

## Pick a path

| Role | First command | What you get |
|---|---|---|
| Developer | `npx pramanasutra release-check --path .` | Four report files and an exit code |
| Tech lead | copy `examples/workflows/pramanasutra.yml` | The same gate in CI |
| QA lead | add `--evidence results.json` | Evidence stays separate from static findings |
| Security | `pramanasutra intel verify --help` | A local file check. Not a CVE feed |
| CAB | `pramanasutra passport --help` | A local passport. Not a certification |
| AI IDE | `npx pramanasutra init --ide cursor --target .` | Skill files. No extra API key |

Longer paths: [user guide](https://shahvatsalofficial.github.io/pramanasutra-ai/05-user-guide.html).

## Three outcomes

| Decision | Exit | Meaning |
|---|---|---|
| `NO_GO` | 2 | Blocking finding, or supplied evidence shows a failure |
| `REVIEW_REQUIRED` | 3 | Evidence missing, untrusted, or the scan is incomplete |
| `READY_FOR_HUMAN_APPROVAL` | 0 | Passing evidence and clean checks. A person still decides |

| Without this gate | With it |
|---|---|
| A green board hides what was not checked | The report lists executed, not-run, and evidence-supplied |
| `test.only` can ship | `FOCUSED_TEST` is `NO_GO` under the default policy |

## Compared with other tools

| Tool | What it is best at | Use together |
|---|---|---|
| Test runner | Running tests | Yes. Hand the result over as evidence |
| SonarQube | Code quality over time | Yes. This gate does not replace it |
| Allure / ReportPortal | Test history UI | Yes. This tool does not store a server |
| Semgrep / Trivy | Security rules and CVEs | Yes. This CLI does not download a feed |

## Honest limits

The CLI makes no network call and has no telemetry. It does not run your tests. Signing is a local hash or a supplied Ed25519 key, not Sigstore. macOS CI is not scheduled. OpenSSF Gold is not earned. Scorecard measured 6.7 on 2026-12-16. Not 10. Details: [testing](https://shahvatsalofficial.github.io/pramanasutra-ai/11-testing-and-proof.html) and [CHANGELOG](CHANGELOG.md).

## Reusable workflow

```yaml
jobs:
  check:
    uses: shahvatsalofficial/pramanasutra-ai/.github/workflows/reusable-pramanasutra.yml@v0.8.10
    with:
      mode: doctor
```

Also: `coverage-diff` for changed-line coverage, `protect` for a local branch-protection audit. Copy-paste files live in `examples/workflows/` and `examples/release-policy/`.

## FAQ

The same 22 answers as `pramanasutra faq` and the docs.

| Question | Answer |
|---|---|
| What is it? | PramanaSutra is an offline release check. It writes a decision with proof. |
| Who needs it? | A developer, a QA lead, or a release reviewer who wants proof before shipping. |
| Does it run my tests? | No. You run your tests. You pass the result file. This tool does not run them. |
| Do I need an API key or an account? | No. The CLI stays offline. Skills use the model already in your IDE. |
| Can I use it with no internet? | Yes. After install, the command makes no network call. |
| What does READY mean? | Every check passed. A person still decides. It is never a deploy order. |
| Can it approve a release? | No. Ready still needs a person. Automated deployment stays off. |
| Why did I get REVIEW_REQUIRED? | Something is missing or unverified. A scan with no evidence file stays in review. |
| Is a passing JSON file proof? | No. A person can type that file. A signature needs a key you supply. |
| Can someone fake the evidence? | Yes, without your key. With a key, verify checks the signature offline. |
| Does it send my code anywhere? | No. The scan makes no network call and has no telemetry. |
| Is the signing Sigstore? | No. Signing is a local hash or a supplied Ed25519 key. |
| How do I read the report? | Open report.html. The hero shows the decision, the reasons, and the evidence state. |
| How do I hide paths when I share? | Add --anonymize. Paths become short hashes. The CLI does not write a PDF. |
| How do I waive a finding? | Put an owner, a reason, and an expiry in pramanasutra.config.json. Unknown keys fail closed. |
| Where is macOS? | macOS CI is not scheduled. A queued job is not a pass. |
| Does it replace SonarQube or Snyk? | No. Use those tools for their job. This gate reads the evidence you supply. |
| How accurate are the rules? | Fixture checks are a regression lock. They are not a field-accuracy number. |
| How do I call the reusable workflow? | Copy examples/workflows/reusable-caller.yml. One job calls the pinned reusable file. |
| How do I gate changed-line coverage? | Run coverage-diff on lcov, Cobertura, or JaCoCo with a changed-line list. |
| How do I audit branch protection offline? | Run protect on a local policy JSON. It lists bypass paths and exits 2 when unenforced. |
| Does the docs site track me? | Only after you accept cookies. Reject keeps Google tags off. The CLI never tracks. |

## Reports

`scan` and `release-check` write `report.md`, `report.html`, `report.json`, and `report.sarif.json` in `./pramanasutra-reports`. `--anonymize` hashes paths. The HTML report does not call the network. Sample: [focused test](https://shahvatsalofficial.github.io/pramanasutra-ai/samples/focused-test/report.html).

## Legal

Apache-2.0 ([LICENSE](LICENSE)). Output is decision support, not a certification and not legal advice. Product names belong to their owners. [Full notice](https://shahvatsalofficial.github.io/pramanasutra-ai/10-legal-and-compliance.html). [Contributing](CONTRIBUTING.md). [Security](SECURITY.md).
