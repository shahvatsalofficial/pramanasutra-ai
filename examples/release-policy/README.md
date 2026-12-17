# Branch-protection policy example

Copy `branch-protection.json` and keep it next to the repository you gate.

```bash
npx pramanasutra protect --input examples/release-policy/branch-protection.json
```

Exit `2` means a bypass path remains in the file. The command does not call the GitHub API. Export a ruleset JSON yourself if you want the file to mirror GitHub.
