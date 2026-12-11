# Releasing Footnote

How a version of Footnote is made: one version number, a release pull request that writes the
changelog, and a tag that builds the images, the site and the GitHub Release. Only a
maintainer merges the release pull request and pushes the tag; nothing is released by a merge alone.

## One version number

Footnote's version is written in one place, `version` in `package.json`. The service reads it from
there when it starts (`src/server/version.ts`) and names it in:

- the MCP server info an agent gets when it connects (`serverInfo.version`);
- the OpenAPI document, `info.version`, as served at `/api/v1/openapi.json` and as written in
  `docs/api/openapi.json`;
- `GET /health` and `GET /health/ready` (`"version": "0.1.0"`).

`tests/server/version.test.ts` and the MCP conformance test fail when any of them, the lockfile or
`.release-please-manifest.json` names another version. Nobody changes the number by hand: the
release pull request does.

Before 1.0, Footnote is for trying it on one computer, not for production use, and every release's
entry in **What's new** says so.

## How a release happens

1. **Every merge to `main`** runs [release-please](https://github.com/googleapis/release-please)
   (`.github/workflows/release-please.yml`, set up in `release-please-config.json`). It keeps one
   pull request open, titled with the next version, such as `chore(main): release 0.2.0`, that:
   - writes the new section of `CHANGELOG.md` from the commit titles since the last release;
   - raises the version in `package.json`, `package-lock.json`, `.release-please-manifest.json`,
     `docs/api/openapi.json`, the supported versions in `SECURITY.md`, the two images
     `compose.images.yaml` pulls, so the demo from the published images at a release's tag
     ([From the published images](where-to-run.md#from-the-published-images)) runs that release's
     images, and the version and the image in `server.json` ([The MCP Registry](#the-mcp-registry)).

   It makes the pull request again on top of `main` after every merge, even one that adds no line
   to the changelog, so the pull request is never behind `main`.

   CI runs on the release pull request as on any other and reports **CI gate**. The pull request
   is opened by the `github-actions` bot, so GitHub holds its CI run until a maintainer approves
   it: on the pull request, choose **Approve workflows to run**. Approve the run of the newest
   push, when you mean to release; the pull request is made again after every merge.

2. **A maintainer merges the release pull request** once **CI gate** has passed, with a squash
   merge like any other.
3. **A maintainer tags the commit that merge made**, `v0.1.0`, and pushes the tag.
4. **The tag runs `.github/workflows/release.yml`**:
   1. it checks that the tag names the version in `package.json`, that **What's new** has an entry
      for that version, that the tagged commit is the one that merged the release pull request
      into `main`, and that **CI gate** passed on it;
   2. it builds both images in the `Dockerfile`, the service and the web app, for `linux/amd64` and
      `linux/arm64`, each on a runner of that platform;
   3. it scans each image on each platform with [Trivy](https://trivy.dev), pushed by digest and
      before it has a tag, and stops on a critical or high vulnerability that a newer package
      fixes;
   4. it pushes them to the GitHub Container Registry with an SBOM and the build provenance, as
      `ghcr.io/fredehagelund92/footnote` (the service) and `ghcr.io/fredehagelund92/footnote-web` (the web
      app), each tagged `0.1.0`, `0.1` and `latest`;
   5. it signs the build provenance of both images with GitHub's artifact attestations, and checks
      that each platform has its SBOM and provenance and that the signature verifies;
   6. it checks that `compose.images.yaml` names exactly the images it pushed, then starts the
      demo from them as a stranger would at the tag, without signing in to ghcr.io:
      `docker compose -f compose.yaml -f compose.images.yaml up`. On that demo it runs the demo
      journey and the eight demo questions in a browser (`.github/workflows/demo-images.yml`).
      Until they pass, there is no GitHub Release;
   7. it builds the release's offline copy of the site at the tag ([The site](#the-site)), in parallel and apart
      from the release, so a failed site build never stops it;
   8. it creates the GitHub Release `Footnote 0.1.0`: its notes are the version's entry in
      **What's new**, a link to `CHANGELOG.md` at the tag, and the two images with their digests
      (`scripts/release-notes.ts`);
   9. it moves the release pull request's label from `autorelease: pending` to
      `autorelease: tagged`. release-please opens no new release pull request while a merged one
      is still pending;
   10. a last job attaches the site as `footnote-docs-0.1.0.tar.gz` to the release, only if the site
       build succeeded. If it failed, the run shows the failed site job and a warning that the
       tarball was not attached; the release and images are intact;
   11. it asks Vercel to build the site again, so the release's docs appear ([The site](#the-site)).
5. **A maintainer publishes the release to the MCP Registry** with `mcp-publisher`
   ([The MCP Registry](#the-mcp-registry)). Nothing in the workflows publishes it.

The workflows use only the workflow's own token, with the least each job needs. The only secret
is the site's optional deploy hook, `SITE_DEPLOY_HOOK` ([The site](#the-site)).

## The version number and the changelog

The pull request title becomes the commit on `main` (one squash commit per pull request), and the
commit title becomes the changelog line, so a title is written for the person who reads
`CHANGELOG.md`. The type decides where it goes and what it raises:

| Title                        | In the changelog | Raises, before 1.0 | Raises, from 1.0 |
| ---------------------------- | ---------------- | ------------------ | ---------------- |
| `feat: ...`                  | Features         | 0.1.0 to 0.1.1     | 1.0.0 to 1.1.0   |
| `fix: ...`                   | Fixes            | 0.1.0 to 0.1.1     | 1.0.0 to 1.0.1   |
| `perf: ...`                  | Faster           | 0.1.0 to 0.1.1     | 1.0.0 to 1.0.1   |
| `feat!: ...` (breaks a user) | Features         | 0.1.0 to 0.2.0     | 1.0.0 to 2.0.0   |
| `docs`, `ci`, `test`, ...    | left out         | nothing            | nothing          |

`CHANGELOG.md` is written by release-please and by nothing else. Never edit it, in the release
pull request or later. To change what a line says, edit the description of the pull request that
merged the change, before the release pull request is merged, and add the words release-please
should use instead:

```text
BEGIN_COMMIT_OVERRIDE
fix(web): say a question was not looked up instead of Not found
END_COMMIT_OVERRIDE
```

To choose the next number yourself, end the message of the squash commit with the line
`Release-As: 0.2.0` when you merge a pull request.

`CHANGELOG.md` is the record of every change. A release's notes are shorter: its entry in
**What's new** in the app (`docs/help/changelog.md`), three to six plain lines in the app's words,
written by hand and headed with the version, `## 0.2.0` ([the help pages](help/README.md#whats-new)).
Write it in a pull request of its own before you merge the release pull request; release-please
makes the release pull request again on top of it. CI fails on a release pull request whose version
has no entry (`tests/lint/release-notes.test.ts`), and the release workflow stops before it builds
anything when the tag's version has none. The GitHub Release shows the entry, how to run it, a link
to `CHANGELOG.md` at the tag, and the images.

**The pictures** of the app, in the README and on the landing page, are captures of the demo taken
by a script. Before you merge a release pull request, take them again ([the pictures](../site/README.md#the-pictures))
and merge any that changed in a pull request of their own, so the release shows the app as it is.

## The site

The public site ([site](../site/README.md)), the landing page at the root, the docs under `/docs/` and the browser demo at `/demo/`, is built and served by Vercel from this repository, at https://getfootnote.io, the project's production domain. Its old addresses, `getfootnote.vercel.app` and `footnote-six-gray.vercel.app`, redirect there permanently, path kept (`site/vercel.json`). Production follows `main`, and each pull request gets a preview.

- **Every deployment** builds the whole site: the commit's landing page, its browser demo, which needs the app's packages too, and its docs as `/docs/next/`, which tells search engines to leave it alone, and the docs of every release as `/docs/MAJOR.MINOR/`, such as `/docs/0.1/`, each built again from its own tag. So a change to the docs shows in the pull request's preview and, once it merges, in production's `/docs/next/`, and a release's docs stay as they were at its tag.
- **Docs are published once per minor version**, from the newest patch of that minor: a patch release replaces its minor's folder, and an older patch is never built. A tag from before the site has no `site/` folder and adds nothing.
- **`/docs/`** opens the newest release, and so does a page named without a version, such as `/docs/try-the-demo/`, which is how the landing page links to the docs. Until the first release, `/docs/` opens `/docs/next/`, and its pages carry no banner that they follow main: nothing is ahead of them yet.
- **A push that changes nothing the site reads** builds nothing (`site/scripts/vercel-ignore.ts`). A redeploy builds, and so does any push while the live site lacks a release.

A tag starts no build on Vercel, so after a release the **Site on Vercel** job in `release.yml` calls the project's deploy hook, which builds `main` again with the new release's docs. Without the hook it says so in the run, and the next push to `main` adds them. `.github/workflows/site.yml` only builds the release's offline copy, `footnote-docs-<version>.tar.gz`; a failed site build never stops the release: the tarball is skipped with a warning.

To connect the project, once, a maintainer:

1. Imports the repository in Vercel as a new project, with **Root Directory** `site`. `site/vercel.json` sets the rest: the Astro preset, `npm ci`, the build, the output folder `dist` and the ignored build step. The production branch is `main`.
2. Leaves `SITE_URL` unset, so every address follows the project's production address, `VERCEL_PROJECT_PRODUCTION_URL`, and a preview's own. To serve it elsewhere later, sets `SITE_URL` in the project's environment variables, such as `https://footnote.example`, and redeploys: every folder is built again with the new address.
3. Creates a deploy hook for `main` in the project's **Settings, Git**, and adds its address as the repository secret `SITE_DEPLOY_HOOK`.

## The maintainers' demo

The maintainers' hosted demo ([its notes](../deploy/vercel/README.md)) is a second Vercel project, built from the repository's root by `vercel.json`. Every push to `main` builds it, and a pull request builds nothing (`scripts/vercel-ignore.ts`). The demo runs no migrations when it starts, so a pull request that adds a database migration needs the demo database migrated before it merges. A release needs nothing more: the commit it tags is the one that merged the release pull request, which its push to `main` already built. It is private: a stranger cannot open it.

## The MCP Registry

Footnote is listed in the [official MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.Fredehagelund92/footnote`, from `server.json` at the repository's root: its name, description, version and the service image, `ghcr.io/fredehagelund92/footnote:<version>`, whose MCP server answers at `http://localhost:3000/mcp`. Directories such as PulseMCP read the registry. The registry takes the image as Footnote's only when it carries the label `io.modelcontextprotocol.server.name` with that same name, letter for letter, which the `Dockerfile` sets on the service image. So the first release that can be listed is the one after 0.1.0, whose images have no label. The CI `docker` job keeps the label and the name together, and `tests/server/version.test.ts` the version and the image's tag. The release pull request raises both, so `server.json` at a release's tag names that release.

The registry keeps every version, and nothing in the workflows publishes one. After each release, once **Actions, Release** has passed and the image is public, the owner of the GitHub account `Fredehagelund92` runs, at the release's tag:

```sh
brew install mcp-publisher                # once; or see the registry's quickstart
git fetch origin --tags && git checkout v0.2.0
mcp-publisher validate                    # reads ./server.json
mcp-publisher login github                # signs in as Fredehagelund92 in the browser
mcp-publisher publish
```

`publish` fails when the image is not public or lacks the label, and the name must start with `io.github.Fredehagelund92/`, the GitHub account that signs in. Check the entry with `curl "https://registry.modelcontextprotocol.io/v0/servers?search=io.github.Fredehagelund92/footnote"`.

## Set up once

These are repository settings, so a maintainer makes them, once before the first release. A fork
or a new repository needs them again:

1. **Settings, Actions, General, Workflow permissions:** turn on **Allow GitHub Actions to create
   and approve pull requests**. Leave the default permissions at read. Without it the release
   pull request workflow fails on every merge to `main` with "GitHub Actions is not permitted to
   create or approve pull requests".
2. **During the first release**, the two packages on ghcr.io are new, and private, as every new
   package is, so the release's demo job, which pulls them without signing in, fails. On each
   package's page (**Packages**, `footnote` and `footnote-web`, **Package settings**), choose
   **Change visibility**, then **Public**, so `docker pull` works without signing in, then choose
   **Re-run failed jobs** on the release's run. Check that each shows this repository under
   **Repository source**.
3. Optional: a tag ruleset (**Settings, Rules, Rulesets, New tag ruleset**, for `v*`) that lets only
   maintainers create, move or delete release tags.

## The first release

Footnote's first release is 0.1.0, of 10 December 2026. A release 0.1.0 of 2 November 2026, made
under the product's earlier name, had been withdrawn, so `release-please-config.json` told
release-please to make 0.1.0 again, from the start of the history, with `release-as` and
`last-release-sha`. The withdrawn release, its tag, its images and its section of `CHANGELOG.md`
were deleted first. Once 0.1.0 was out, both keys were removed, so each release since is numbered
from the one before it by its commits. `commit-search-depth` stays 1000, so release-please reads
up to 1000 commits since the last release instead of the default 500.

## Make a release

Every release takes the same steps, with its own version where these say `0.2.0`:

1. Open the pull request `chore(main): release 0.2.0`. If there is none, start it by hand:
   **Actions, Release pull request, Run workflow** on `main`, or

   ```sh
   gh workflow run release-please.yml --repo Fredehagelund92/footnote --ref main
   ```

2. Read the new `CHANGELOG.md` and check that `package.json`, `package-lock.json`,
   `.release-please-manifest.json`, `docs/api/openapi.json`, `SECURITY.md`,
   `compose.images.yaml` and `server.json` say `0.2.0`. Check that **What's new** has the entry `## 0.2.0`, dated
   the day you release; if not, write it in a pull request of its own and merge that first
   ([the changelog](#the-version-number-and-the-changelog)). Choose **Approve workflows to run**,
   and wait for **CI gate**.
3. Run Ask's speed gate on the release pull request's branch. On a quiet computer, with nothing
   else running, start the demo on a real model ([Start on a real model](model-providers.md#start-on-a-real-model))
   and run:

   ```sh
   node scripts/time-ask.ts http://localhost:8080
   ```

   It asks "What is net revenue?" and then "Who owns it?" in ten new chats, and times each until
   the answer's first word shows. It passes when 9 rounds of 10 show the first answer's first word
   within 4 seconds and the follow-up's within 2.5 seconds. It costs about USD 0.50. When it
   fails, the release waits until it passes.

4. Merge it. Wait for **CI gate** to pass on the commit the merge made on `main`.
5. Tag that commit and push the tag:

   ```sh
   git fetch origin
   sha=$(gh pr view <release pull request number> --repo Fredehagelund92/footnote --json mergeCommit --jq .mergeCommit.oid)
   git tag -a v0.2.0 -m "Footnote 0.2.0" "$sha"
   git push origin v0.2.0
   ```

6. Watch **Actions, Release**. It takes a few minutes. When it passes, the release is at
   `https://github.com/Fredehagelund92/footnote/releases/tag/v0.2.0`.
7. Check the images:

   ```sh
   docker buildx imagetools inspect ghcr.io/fredehagelund92/footnote:0.2.0     # linux/amd64 and linux/arm64
   gh attestation verify oci://ghcr.io/fredehagelund92/footnote:0.2.0 --repo Fredehagelund92/footnote
   gh attestation verify oci://ghcr.io/fredehagelund92/footnote-web:0.2.0 --repo Fredehagelund92/footnote
   ```

8. Check that the release has `footnote-docs-0.2.0.tar.gz` among its files.
9. Publish it to the MCP Registry ([The MCP Registry](#the-mcp-registry)).

## When something goes wrong

- **The tag does not name the version, or names another commit:** the first job stops before
  anything is built. Delete the tag (`git push origin :refs/tags/v0.1.0`, then
  `git tag -d v0.1.0`) and tag the commit that merged the release pull request.
- **What's new has no entry for the version:** the first job stops before anything is built. The
  tagged commit can no longer gain the entry, so delete the tag, move the merged release pull
  request's label from `autorelease: pending` to `autorelease: tagged`, and write the entry for the
  next version on `main`, ending that pull request's squash commit with `Release-As: 0.2.1`.
- **CI gate has not passed on the tagged commit yet:** the first job stops. Once it has passed,
  open the run and choose **Re-run all jobs**.
- **The scan found a critical or high vulnerability that has a fix:** nothing is tagged or
  released. Its job names the package and the version that fixes it. Take the fix on `main` (a
  newer base image or package) in a new release: move the merged release pull request's label
  from `autorelease: pending` to `autorelease: tagged`, so release-please opens the next one.
- **The demo from the published images failed:** read its Playwright report among the run's
  files. If the images could not be pulled, the packages are not public yet
  ([Set up once](#set-up-once), step 2): make them public and choose **Re-run failed jobs**.
- **A build or the release failed half way:** choose **Re-run failed jobs**. Images are pushed by
  digest, and a release that was already made gets its notes written again.
- **To take a release back:** delete the GitHub Release and the tag. Pushed images stay where they
  are, under their digests; delete the versions on each package's page if they must go. To make
  the same release again, push the same tag again.
