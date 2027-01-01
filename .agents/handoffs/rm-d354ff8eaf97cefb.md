# Fit the desktop window to a portrait phone and make capture dates testable

Task: rm-d354ff8eaf97cefb, Fit the desktop window to a portrait phone and make capture dates testable
Owner/token: released
Scope: Desktop window width, capture test dates, compact workspace tests, change log and specifications. Resources are desktop-window and capture-tests.
Acceptance: The desktop window can shrink to 360 px. The compact Chromium workspace works at 320 and 360 px. Capture examples remain deterministic across the UTC year boundary.
Spec: spec/completed/fit-the-desktop-window-to-a-portrait-phone-and-make-capture-dates-testable.md
Checkpoint: agent/rm-d354ff8eaf97cefb/57fd38669d5b published via fix/phone-portrait-window at 2117ef7a553a391fcd51603799dc22f1f54559d9 in PR #211
Landed: 1624e5ec6a7de2055d9454e1ff3b7c00070d0ab3 on main with the tested tree 43bce866743035418cf6f48b012cbd541840be2e
Checks: TypeScript, lint, version checks, build, 3798 Vitest tests in 204 files and 21 Playwright tests passed. The configuration test failed on the old 720 px minimum. Twenty targeted tests passed in both Europe/Berlin and America/Los_Angeles. The factory proved the regression against the base.
Review: Independent standards and acceptance reviews passed after clarifying the 360 px minimum. Width is the only production change. The normal window size, separate canvas and minimum height are intact.
CI: PR CI 53182586448 https://github.com/LeonardSchwier/leotheca/actions/runs/53182586448/attempts/1 passed. Main CI 53183753768 https://github.com/LeonardSchwier/leotheca/actions/runs/53183753768/attempts/1 passed. Release https://github.com/LeonardSchwier/leotheca/actions/runs/53183753819/attempts/1 passed.
Missing evidence: No physical phone run. The browser uses a test bridge. Hosted checks covered Android, Linux packaging and security scans.
Next action: Check the compact workspace on a physical Linux phone when available.
Retry: Available now on a suitable device.
