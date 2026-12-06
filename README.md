# Seaside / Monterey DoD SkillBridge Finder

Interactive, branch-agnostic **DoD / DoW SkillBridge discovery tool and 6-branch rank/leave cap calculator** anchored to **Seaside, CA** (Monterey Peninsula, Central Coast, Silicon Valley/South Bay, and Remote).

- **Live Web App:** `https://hoyajavis.github.io/seaside-skillbridge-finder/`
- **Shared Google Drive Toolkit:** [DoD SkillBridge Transition - Seaside, CA](https://drive.google.com/drive/folders/1iOq35Dbi9dS9o41QjECFZh7Z1z_0wA7P)
  - [DoD SkillBridge Internships Near Seaside, CA (Master Sheet)](https://docs.google.com/spreadsheets/d/1RKXXCJvqCRcqvkcCJQ8Gv1U9yby9Co-EgJvlLFmd4us/edit)
  - [Transitioning Service Member User Guide](https://docs.google.com/document/d/1WgqztNIK9CV7zyaY25duAck1tTXgpJ7-IYBjOsVT_Sg/edit)
  - [DoD SkillBridge Search & Transition Business Rules](https://docs.google.com/document/d/1SUI_IBEXS2nfdM4o3BXvIZIBpAyqrCA0G9UGYRYDZZg/edit)
  - [Project Overview & Roadmap](https://docs.google.com/document/d/161XHA8bGP7feZb31jUwHcTHqhWuMCbKoUHnarZKjJnE/edit)

## Key Features

- **Zero external CDNs:** Pure semantic HTML5, Vanilla CSS (auto Light/Dark mode + manual toggle), and Vanilla JS so the site loads reliably even on restricted base networks.
- **6-Branch × 10-Rank Cap Calculator:** Live Dec 2026 rules (`AR 600-81`, `NAVADMIN 064/23`, `MARADMIN 280/24`, `AFI 36-2671`, `SPFI 36-2672`, `ALCOAST 202/26`, and the June 3, 2026 *Project Patriot Pipeline* DIB guidance), including Navy/USMC inclusive terminal-leave math.
- **9 Clean Multi-Tag Career Tracks (`Any` / `All`):** Multi-select faceted search across `Cybersecurity`, `Software & IT`, `Engineering`, `Operations & PM`, `Skilled Trades`, `Business & Finance`, `Aviation & Space`, `Public Safety & Gov`, and `Healthcare`.
- **Shortlist, Shareable Filter Links & Google Sheets Handoff:** Star targets into `★ Shortlist`, copy URL-hashed filter presets, generate pre-filled recruiter outreach emails, and export RFC-4180 CSV rows ready for a personal copy of the Master Sheet.

## Updating Opportunity or Policy Data

1. Update the verified opportunity rows (`Opportunities!A1:U58`) or branch matrix (`Branch_Limits!A1:I61`) in the Master Google Sheet.
2. Regenerate `data.json` and `data.js` (`window.FINDER_DATA = ...;`) and bump `meta.syncedAt`.
3. Commit and push to `main` — GitHub Pages rebuilds automatically.

> **Note:** Always verify active MOU status, cohort dates, and written DIB designations on [skillbridge.mil](https://skillbridge.mil) prior to routing command approval packets.
