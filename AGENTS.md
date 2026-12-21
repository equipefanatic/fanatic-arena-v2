# FANATIC Arena 2.0 — Development Instructions

## Project scope
- This repository is the independent FANATIC Arena 2.0 project.
- Work only inside this repository.
- Never modify the existing FANATIC Arena production site or any other repository.
- Do not deploy, publish, or merge into `main` unless the user explicitly requests it.

## Branch and Git workflow
- The active development branch is `dev/fanatic-arena-2.0`.
- Before editing, verify the current branch and working tree.
- Make changes on the development branch only.
- Keep commits focused and descriptive.
- Do not discard user changes, reset, force-push, or delete files without explicit approval.
- Do not commit secrets, API keys, access tokens, service-role keys, or environment files.

## Engineering approach
- Current stack: React 18, TypeScript, Vite, CSS, and lucide-react.
- Preserve the existing stack unless there is a clear technical reason and the user approves a change.
- Inspect existing code and dependencies before changing behavior.
- Prefer small, modular components and isolated feature modules.
- Keep UI responsive for desktop and mobile.
- Keep business rules and data access out of presentation components where practical.
- Do not present placeholder/demo data as live production data.
- Do not claim a feature is complete until its behavior has been implemented and validated.

## Validation
- After code changes, run the relevant checks available in package.json.
- At minimum, run `npm run build` when dependencies are installed.
- Report checks that were not run and any known limitations honestly.
- Do not deploy automatically.

## Product direction
- Visual identity: premium gaming interface using black, military green, and gold.
- Planned areas include authentication, members/roles, season, matches and approvals, ranking, FANATIC Gold, store/inventory/coupons, roulette, bingo, giveaways, notifications, and administration.
- Implement these as staged features; do not imply that planned modules already work.
