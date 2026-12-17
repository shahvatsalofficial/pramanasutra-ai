# Security Policy

Report a vulnerability through GitHub private vulnerability reporting. Do not open a public issue that contains an exploit, a token, private data, or a customer environment.

- Private report: https://github.com/shahvatsalofficial/pramanasutra-ai/security/advisories/new
- What the tool does and does not do: https://shahvatsalofficial.github.io/pramanasutra-ai/09-security-and-privacy.html

The CLI is a local, read-only scanner with no runtime dependencies and no network calls in the scan path. It has not had an independent security review. It does not execute the target project's tests. Reports are decision support, not a security assessment.

## Supported versions

| Version | Fixes |
|---|---|
| 0.8.x | Security fixes go out on this line. |
| 0.7.x and older | No backports. Upgrade. |

## How a report is handled

The maintainer aims to reply on the private advisory within 7 days. A fix, if one is needed, ships in a later 0.8.x release. There is no separate disclosure clock until a report arrives.

1. The maintainer reads the private advisory and replies there. A report with no exploit, token, or customer data can also be a GitHub issue.
2. If the report is confirmed, the fix goes out in a later release and the changelog names it. No CVE has been assigned, so there is no credit line yet. A reporter who asks to stay unnamed is not named.
3. The advisory is published when a fix is released. There is no separate disclosure clock because no vulnerability report has arrived.

The project's own argument for the requirements it does state is [ASSURANCE.md](ASSURANCE.md). That file is not an independent review.

## Attestation hashes

`attest` writes a local hash of the evidence file. The default is SHA-256. `--hash sha384` and `--hash sha512` select the other two SHA-2 hashes this release accepts. SHA-1 is rejected. The hash is not a signature. Anyone who can edit the evidence file and the attestation file can forge it.

## Verifying the npm package

The npm package `pramanasutra@0.5.0` is signed with ed25519. The private key is not in this repository, not in the npm package, and not on the documentation site. The public key is [packaging/keys/release-ed25519.pub.pem](packaging/keys/release-ed25519.pub.pem). The signature record is [packaging/signatures/pramanasutra-0.5.0.json](packaging/signatures/pramanasutra-0.5.0.json).

Check the registry tarball against that key:

```bash
npm pack pramanasutra@0.5.0 --pack-destination ./tmp
node scripts/verify-release.mjs ./tmp/pramanasutra-0.5.0.tgz
```

Use the public key from this repository. A key found inside the tarball is not the trust root. This signature is not npm provenance and not Sigstore.
