# Simulated media to replace with real captures later

The 17 slots below ship as simulated illustrations (rendered headlessly from `.local/simulated/mocks.mjs` and `.local/simulated/render.mjs`) so every lesson teaches its UI and hotspots cleanly while Beacon Yard is not yet public with live player traffic, real moderation/version events, a Roblox group, or playtest access, and before macOS captures are taken on the owner's Mac.

Each media request entry in `content/media-requests/<lesson>.json` keeps its original capture specification and carries `"simulated": true` plus `"captureWhenPublic"`. The content linter (`site/scripts/lint-content.ts`) reads only the `file` field of each JSON entry and accepts both extra fields with 0 problems.

## Section D: Creator Hub analytics, ops and monitoring (11 slots)

These require a public or live-played Beacon Yard experience with real player traffic, banned test accounts, multi-hour DataStore versions, live server error rows, or playtest audience setup. A private copy with zero live events renders empty tables or locked access controls.

| Lesson | Slot | Current illustration | Why simulated | Capture when public |
|---|---|---|---|---|
| `m15-running-a-hit/metrics-that-matter` | `cohort-table` | `site/public/media/metrics-that-matter/cohort-table.webp` | Creator Hub Retention cohort table needs >10 DAU and 10+ play hours for 7 consecutive days plus 30 days of cohort age for D30 and 30D LTV. | Capture `Analytics > Retention` (New User Retention Cohort table) once public Beacon Yard has 30+ days of live cohorts and purchases, showing the Daily/Weekly toggle, cohort date rows and 7D/30D cumulative revenue columns. |
| `m14-design-craft/ftue` | `onboarding-funnel-segmented` | `site/public/media/ftue/onboarding-funnel-segmented.webp` | Onboarding funnel events log only in published games with real players; a private place has an empty Platform breakdown. | Capture `Analytics > Funnels > Onboarding` with the Platform breakdown (Phone vs Desktop) once several hundred real players across phone and desktop have played through `Joined` to `FirstPurchase`. |
| `m14-design-craft/difficulty-and-balance` | `round-death-explore` | `site/public/media/difficulty-and-balance/round-death-explore.webp` | Custom event charts on Explore aggregate daily and require live drills logging `round_death` and `round_survived` with `CustomField01` wave tags. | Capture `Analytics > Custom > Explore` once public `m16-design-pass`+ traffic has logged a full day of `round_death` and `round_survived` events, showing `Average value` alongside `Count` broken down by wave. |
| `m15-running-a-hit/incidents` | `error-report-spike` | `site/public/media/incidents/error-report-spike.webp` | `Monitoring > Error Report` needs live server traffic across multiple place versions to show version annotations and `First seen version` rows. | Capture `Monitoring > Error Report` with `Show version` toggled on and `New errors since` visible once public Beacon Yard has multiple deployed place versions and real error rows with expandable stack traces. |
| `m15-running-a-hit/launch-and-first-30-days` | `launch-dashboard-crashes` | `site/public/media/launch-and-first-30-days/launch-dashboard-crashes.webp` | `Monitoring > Crashes` and server out-of-memory treemap snapshots populate only from live multi-hour servers. | Capture `Monitoring > Crashes` filtered to the yard place once public servers have multi-hour uptime history showing the Out-of-memory vs Platform split and at least one OOM snapshot entry. |
| `m15-running-a-hit/picking-an-idea` | `thumbnail-personalization` | `site/public/media/picking-an-idea/thumbnail-personalization.webp` | Home Page thumbnail personalization requires organic Home impressions across 2 to 5 active custom 16:9 thumbnails. | Capture `Configurations > Places > Thumbnails > Home Page` once public Beacon Yard runs 2 to 5 active Home thumbnails long enough to populate Impressions, Qualified Plays, QPTR, Average Playtime and Winning Segment. |
| `m15-running-a-hit/playtesting-like-a-studio` | `feedback-dashboard` | `site/public/media/playtesting-like-a-studio/feedback-dashboard.webp` | `Audience > Feedback` Detailed rows require real player ratings and safety-filtered comments across Phone, Desktop and Tablet. | Capture `Audience > Feedback` (Detailed view) once public Beacon Yard has real player ratings and comments across devices, showing Date Range, Export CSV, Rating, Device Type, Platform and Comment with zero player PII. |
| `m11-shipping/exploit-ops` | `bans-dashboard` | `site/public/media/exploit-ops/bans-dashboard.webp` | `Moderation > Bans` needs a banned throwaway test account with `Players.BanningEnabled` on so the active ban row and `See ban history` menu appear. | Capture `Moderation > Bans` after banning one throwaway test account for 1 day (case `BY-7Q2` public and private reasons, alts included) with the More menu open on `See ban history` and the account id covered. |
| `m11-shipping/player-data-ops` | `profile-versions` | `site/public/media/player-data-ops/profile-versions.webp` | `Configurations > Data stores manager` needs live plays across at least two UTC hours to populate `BeaconYard_v2` version history for `Compare versions`. | Capture `Configurations > Data stores manager` on `BeaconYard_v2` with the course test account's `Player_<UserId>` key open (id covered), showing `Data`, `MetaData` and two UTC-hour versions selected for `Compare versions`. |
| `m7-money-analytics/experiments-and-alerts` | `error-report-drill` | `site/public/media/experiments-and-alerts/error-report-drill.webp` | `Monitoring > Error Report` needs a real live client join after publishing the temporary `ErrorDrill` script to record a live error row and version marker. | Capture `Monitoring > Error Report` with `Show version` on and `New errors since` set to the published version after joining a live server with `ErrorDrill`, expanding the `[ErrorDrill]` row to its stack trace, then delete `ErrorDrill`. |
| `m11-shipping/producing-a-live-game` | `playtest-audience` | `site/public/media/producing-a-live-game/playtest-audience.webp` | `Publish settings > Manage Audience > Manage access` requires a testers group granted Play access and cleared release requirements to show the Playtest audience toggle. | Capture `Publish settings > Manage Audience > Manage access` (F43, `1600x1200`) on the `Playtest` tab with `Early testers` always enabled, `Playtesters` toggled on for `Beacon Yard Testers` and `Save Changes` visible before saving. |

## Section F: macOS UI (3 slots)

The capture machine runs Windows 11, so real macOS windows must be captured on the owner's Mac.

| Lesson | Slot | Current illustration | Why simulated | Capture on Mac |
|---|---|---|---|---|
| `m-1-before-you-start/pre-computer` | `about-mac` | `site/public/media/pre-computer/about-mac.webp` | Capture laptop is Windows 11. | Capture `Apple menu > About This Mac` on macOS 14+ in light appearance, covering Serial Number with an opaque solid box, re-measure hotspots, and export F43 WebP (`1600x1200`). |
| `m-1-before-you-start/pre-computer` | `finder-extensions` | `site/public/media/pre-computer/finder-extensions.webp` | Capture laptop is Windows 11. | Capture `Finder > Settings > Advanced` on macOS 14+ in light appearance with `Show all filename extensions` ticked, re-measure hotspots, and export F43 WebP (`1600x1200`). |
| `m-1-before-you-start/pre-terminal` | `mac-terminal-first` | `site/public/media/pre-terminal/mac-terminal-first.webp` | Capture laptop is Windows 11. | Capture `macOS Terminal` (Basic profile, 80x24, cleared screen) using neutral user `you` and local hostname `mac`, re-measure hotspots, and export F16 WebP (`1760x1100`). |

## Creator Hub group pages (3 slots)

These require a Roblox group owned by the course account (100 Robux to create), which the owner chose not to create during capture.

| Lesson | Slot | Current illustration | Why simulated | Capture when group exists |
|---|---|---|---|---|
| `m0-orientation/industry` | `group-payouts` | `site/public/media/industry/group-payouts.webp` | `Finances > Payouts` requires a Roblox group with members and recurring splits configured. | Capture `Finances > Payouts` on a course-owned test group with three test members and the 40/30/10 game split plus 20/20/10 group split configured, covering the Robux balance with an opaque box and cropping out account chrome. |
| `m9-pro-workflow/groups-ownership` | `group-roles` | `site/public/media/groups-ownership/group-roles.webp` | `Roles` page with ranked roles and per-role permissions requires a Roblox group. | Capture `Roles` on a course-owned group with `Owner`, `Lead`, `Deploy bot`, `Builder` and `Tester` ranked in order, `Builder` selected on its `Permissions` tab showing Creation (`Edit experiences` on, `Publish experiences` off). |
| `m15-running-a-hit/team-production` | `group-roles-audit` | `site/public/media/team-production/group-roles-audit.webp` | Studio `Roles` hierarchy with scoped contractor roles, role visibility and 2FA-gated permissions requires a Roblox group. | Capture `Roles` on a course-owned studio group (`Owner`, `Lead Scripter`, `Design Lead`, `Contract Artist`, `QA Tester`) with `Contract Artist` selected showing role hierarchy, Private role visibility and 2FA-gated sensitive permissions off. |

## Replacement checklist (per slot)

When replacing any simulated slot with a live capture:

1. Save the real capture over `site/public/media/<lesson>/<slot>.webp` (F16 `1760x1100` or F43 `1600x1200`, WebP q86) and re-measure `<slot>.hotspots.json`.
2. Remove `"Illustration with sample data, not a live Creator Hub capture."` (or `"Illustration of macOS."`) from the `<Shot>` caption and `alt` text, and restore the `app` prop.
3. Set `"simulated": false` (or remove `"simulated"` and `"captureWhenPublic"`) in `content/media-requests/<lesson>.json` and remove the row from this file.
4. Run `npm run lint:lesson -- ../content/en/<module>/<lesson>.mdx` in `site/` and confirm 0 problems.
