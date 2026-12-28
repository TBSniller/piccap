# Contributing to PicCap

Use **PicCap** for problems installing the app, using the remote or saving
settings. If the preview is black, the picture freezes or the LEDs react
to TV menus but ignore the video, use
[hyperion-webos](https://github.com/webosbrew/hyperion-webos/issues/new/choose).
If you're unsure, report it once where it seems to fit. We'll help you find the right place.

## Start with the problem

Use **English only** for issue and pull request titles, descriptions and comments.
Search [open and closed issues](https://github.com/TBSniller/piccap/issues?q=is%3Aissue)
and [pull requests](https://github.com/TBSniller/piccap/pulls?q=is%3Apr) first.
Give one concrete example of what happened and why it matters.

> I can open Settings with my remote, but the arrow keys skip the Save
> button. I have to use the pointer to save my changes.

For a bug, include the shortest steps, expected result, PicCap version, TV model
and webOS version. For a feature, explain what you have to do today and what
would make it easier. You don't need to diagnose the cause.

## AI guidelines

The checkbox applies **only to the first answer** in an issue or the opening
problem description in a PR. Write that part in your own words, without AI.
One or two sentences in plain English are enough.

You can use AI for the rest, including supporting details, code and tests. Follow
[webOS Brew’s guide to contributing with AI](https://www.webosbrew.org/develop/guides/contributing-with-ai/).
Say where AI helped and what you verified. Review the full diff and be ready
to explain each change. Leave out chat transcripts and generated reports.

## Keep the change small

- One PR should solve one problem. If a change can be reviewed and shipped
  independently, split it out. A remote focus fix, a theme and a bundler
  change are three PRs. Discuss larger features in an issue first.
- Keep the diff to the fix, relevant tests and necessary docs. Follow nearby
  code. Skip incidental formatting, dependency upgrades and lockfile churn.
- Link the issue if there is one. Explain why this approach fits the problem
  in a few sentences. Skip the file-by-file summary. We may ask you to
  clarify the use case or split the diff before review.
- Attach screenshots, short clips and log excerpts directly to the GitHub
  issue or PR. Remove private details. Only commit assets the app or its
  documentation actually uses and that you have permission to share.

## Check the change

Follow the [development setup](README.md#development). Run the checks that
cover your change and report the results, including anything you couldn't test.

- **Frontend** — Run `npm test` (Node.js 18+), `npm run lint-frontend` and
  `npm run build-frontend`. Add a regression test for settings changes when
  possible. The tests simulate Luna calls.
- **TV** — Keep webOS 3.4+, Chrome 38 and the ES5 bundle working. Babel
  doesn't fix unsupported DOM APIs or CSS. Check focus, arrow keys, OK and
  Back on the affected screen. For settings, load an existing configuration,
  save and reopen it. Preserve Luna method names, keys and value types.
- **Packaging or service scripts** — With the recursive checkout and
  `TOOLCHAIN_FILE` set, run `npm run build-all` and `npm run package`. Check
  installation, startup and removal when affected. Follow the
  [webOS Brew publishing guidelines](https://www.webosbrew.org/develop/guides/publishing/guidelines/)
  for boot scripts and changes that run as root.

For TV changes, give the model, webOS version and before/after result on
hardware. If you have no TV available, say so and provide steps someone else
can run.

## Releases and backend updates

Leave versions and the `hyperion-webos` submodule unchanged in ordinary PRs.
Submit native changes upstream first. For a deliberate backend update, link
the merged change and give the old and new commit IDs.

For a PicCap version bump, set the same version in all four places together.

| File | Fields |
| --- | --- |
| `frontend/appinfo.json` | `version` (installed app) |
| `package.json` | `version` (shown in the UI) |
| `package-lock.json` | `version` and `packages[""].version` |

Verify the version and bundled service in the resulting IPK.
