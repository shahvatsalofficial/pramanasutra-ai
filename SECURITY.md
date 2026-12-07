# Security Policy

Report a vulnerability through GitHub private vulnerability reporting. Do not open a public issue that contains an exploit, a token, private data, or a customer environment.

- Private report: https://github.com/shahvatsalofficial/pramanasutra-ai/security/advisories/new
- What the tool does and does not do: https://shahvatsalofficial.github.io/pramanasutra-ai/09-security-and-privacy.html

The CLI is a local, read-only scanner with no runtime dependencies and no network calls in the scan path. It has not had an independent security review. It does not execute the target project's tests. Reports are decision support, not a security assessment.

## How a report is handled

1. The maintainer reads the private advisory and replies there. A report with no exploit, token, or customer data can also be a GitHub issue.
2. If the report is confirmed, the fix goes out in a later release and the changelog names it. No CVE has been assigned, so there is no credit line yet. A reporter who asks to stay unnamed is not named.
3. The advisory is published when a fix is released. There is no separate disclosure clock because no vulnerability report has arrived.

The project's own argument for the requirements it does state is [ASSURANCE.md](ASSURANCE.md). That file is not an independent review.
