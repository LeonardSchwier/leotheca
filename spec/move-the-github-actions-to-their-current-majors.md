# Move the GitHub Actions to their current majors

1. **Item**: rm-8a3c3b2af97368e0, "Move the GitHub Actions to their current majors". Every workflow runs current action majors on Node 24.
2. **Acceptance**: no workflow references the old majors; the pull request's checks pass.
3. **Context**: Dependabot PR 165; all runners are GitHub hosted; no workflow uses `pull_request_target` or `workflow_run`.
4. **Plan**: port the version lines from PR 165 into `.github/workflows/`; add the master-spec change log line.
5. **Out of scope**: pinning actions by commit SHA; any change to job steps.
6. **Rulings**: Does the checkout 7 fork-checkout restriction apply? -> No change needed | no privileged fork triggers | a blocked checkout would fail visibly. Does download-artifact 8 change the release layout? -> Keep the inputs | the release job downloads all artifacts into `artifacts/` | only observable in a release run on main.
   **Design system**: no UI surface.
   **Evidence**: pull request checks. `release.yml` publish jobs and the submission verify workflows do not run on a pull request, so they are unverified until they run on main.

Glossary: none
