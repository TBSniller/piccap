# Working on PicCap

Read [CONTRIBUTING.md](CONTRIBUTING.md) before editing. Apply its
[AI guidelines](CONTRIBUTING.md#ai-guidelines) to issues and PRs.
Use English only for issue and PR titles, descriptions and comments.

- Identify the reported symptom and the smallest change that addresses it.
  Leave the opening statement and its checkbox to the submitter. Ask for
  missing observations. Keep proposed causes and verified facts separate.
- Work in `frontend/` for the TV app and `servicefiles/` for packaged scripts.
  `hyperion-webos/` is a separate Git repo. Handle native changes there in a
  separate PR. Never point PicCap at an unpublished backend commit.
- Preserve webOS 3.4+, Chrome 38, ES5 output, remote navigation and saved
  settings. Check new DOM and CSS features for support. Match the pinned
  service's Luna calls in `frontend/js/servicecalls.js`.
- Avoid unrelated refactors, generated bundles, review screenshots and logs.
  Don't change dependencies, the submodule pin or versions incidentally. For
  a requested bump follow the [four version fields](CONTRIBUTING.md#releases-and-backend-updates).
- For frontend changes run `npm test`, `npm run lint-frontend` and
  `npm run build-frontend`. For packaging follow the
  [build instructions](README.md#development). Don't deploy to a TV without
  permission.
- Review the full diff and `git status --short`, including the submodule.
  Report actual checks and gaps. Never claim TV results from mocked tests.
