# Repository instructions

## Development attribution

Do not name or credit the AI models, providers, assistants, or tools used to produce the work. Omit their branding, signatures, generated-by notices, and co-author credits. Apply this rule across every repository and branch, including source, documentation, assets, filenames, branch names, commit messages and trailers, pull requests, issues, release notes, and other project materials. Describe the work and use the project's normal contributor records for attribution.

## Task handoffs

- At the start of a resumed task, read its handoff and verify it against the current branch and PR.
- Before pausing, handing off, or calling a task done, update `docs/handoffs/<issue-or-task-slug>.md`. Keep the handoff with the same task branch or PR. If moving to another machine, verify the branch is available remotely; if it is still local, say so.
- Record the goal, current state, branch or PR, relevant files and decisions, exact checks run and results, blockers, and the next action. Distinguish local, pushed, merged, deployed, and verified. Say what was not tested. No secrets, personal data, or full transcripts.

## Installers

- Whenever you build or publish an installer or release for Josiah (Windows .exe/.msi, macOS app, Android APK, Linux package, browser extension, or anything else he installs), register it in the planner's Installers list so he can find it from any device. This is in addition to any other delivery rule, such as copying APKs to OneDrive `AndroidInstallers`.
- Register it with `PUT https://projects-tracker.josiahtgrindrod.workers.dev/api/projects/<project-id>/installers`, sending the headers `CF-Access-Client-Id` and `CF-Access-Client-Secret` (your own "Planner API service token: <Agent>" entry in Nutcracker) and `X-Actor: <your agent name>`.
- The JSON body is one installer, `{"url", "label"?, "version"?, "platform"?, "released_at"? (YYYY-MM-DD, defaults to today), "size_bytes"?}`, or several as `{"installers": [...]}`. Installers are matched by URL, so sending the same file again updates it. A new version (new URL) becomes the current one for its platform. `platform` is guessed from the file extension if you leave it out.
- Project ids are the slugs from `GET /api/projects`. To check what's listed, use `GET /api/installers/current` (all projects) or `GET /api/projects/<id>/installers`.
- GitHub release assets on repos the planner tracks are picked up by its daily sync. Still send the PUT for anything hosted elsewhere, or to give a file a proper label and version.
- Automate it: a release workflow registers its own installers (and the release) right after the builds are attached, using the repo or org secrets `PLANNER_CLIENT_ID` / `PLANNER_CLIENT_SECRET` (Cloudflare Access token "planner agent: GitHub Actions") and `X-Actor: GitHub Actions`, skipping cleanly when they're missing. Here it's the `planner` job in `.github/workflows/apps.yml`.
- If you can't register it (no planner token, or the project isn't in the planner), tell Josiah instead of skipping it quietly.
