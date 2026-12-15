# Rolling back a release

This is the plan for undoing a bad `pramanasutra` release. It is short on purpose.

## A bad npm version

1. Do not run `npm unpublish`. npm blocks it after 72 hours, and a gone version breaks lockfiles.
2. Run `npm deprecate pramanasutra@<bad-version> "Do not use: <one-line reason>"`. People who install it see the warning.
3. Fix the cause on a branch, bump the patch version, update `CHANGELOG.md`, open a pull request, and wait for every check to pass.
4. Merge, create the GitHub release for the new version, and let the Publish workflow run.
5. Check `npm view pramanasutra version` shows the fixed version.

## A bad GitHub release

1. Edit the release notes to say the release is withdrawn and name the fixed version. Do not delete the tag. Do not move it.
2. Publish the fixed release as above.

## A bad commit on `main`

1. Branch protection forbids force pushes. Open a revert pull request with `git revert <sha>`.
2. Merge it after the checks pass.

## People who pinned the Action

The Action installs one exact version from npm. A user who pinned the bad version stays on it until they change the pin. The deprecation message and the release notes are how they find out.

## What this plan does not cover

It does not cover a leaked npm token. For that, revoke the token in the npm account first, then follow `SECURITY.md`.
