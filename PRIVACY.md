# Privacy

PramanaSutra commands do not phone home.

## What the commands contact

`doctor --network` prints the contact list. For `doctor`, `scan`, `release-check`, `faq`, `verify-self`, `approve`, `audit` and `intel export` the list is empty. Those commands read local files and write local files.

`npm install` and `npx` talk to the registry. That is npm, not a scan.

`--offline` or `PRAMANASUTRA_OFFLINE=1` replaces the process socket entry points so a later connect throws. This is a process guard, not a packet capture of the machine.

## Files read

- The project path you pass, including tests, workflows and `package.json`.
- Optional evidence, policy, config, intel bundle and public key files you pass.
- `git` metadata when you ask for history, changed files or release notes.

## Files written

- The report directory you pass with `--out`.
- A config file when you run `waive --out`.
- An approval file when you run `approve --out`.
- A copy of a bundle you already have when you run `intel export --out`.

## What is not collected

No telemetry. No update ping. No account. No cookie on the CLI.

## Docs site (GitHub Pages)

The public docs at `https://shahvatsalofficial.github.io/pramanasutra-ai/` are separate from the CLI.

- Theme choice stays in `localStorage` on that browser only.
- A consent banner asks before any analytics load. Reject keeps Tag Manager and Analytics off.
- After Accept, the page loads Google Tag Manager (`GTM-P2LD5WSK`) and Google Analytics 4 (`G-CM12Z0ES8R`, stream PramanaSutra AI / `16573878503`).
- Cookie settings in the footer lets you change the choice. The CLI never loads these tags.

## Air-gap handoff

On a connected machine, put a signed intel bundle on disk. Run `intel export --bundle <file> --out <folder>`. Carry that folder on removable media. On the isolated machine run `intel verify` with your public key. `export` copies. It does not download.
