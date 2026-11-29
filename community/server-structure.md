# Server Structure

Blueprint for the Masar X Discord server, doubling as the checklist for creating it. Follow it top to bottom and the server comes out consistent with what this repo documents.

## Categories and channels

| Channel | Category | Purpose | Who can post |
| ---------- | ---------- | ---------- | ---------- |
| `#announcements` | Information | Release notes and project news | Staff only (members read) |
| `#introductions` | Community | Say hello — who you are, what you're working on | Everyone |
| `#general` | Community | Open community chat | Everyone |
| `#dev-help` | Development | Development questions and answers — threads encouraged | Everyone |
| `#pull-requests` | Development | GitHub webhook feed: pull request and CI events | Webhook + staff |
| `#issues` | Development | GitHub webhook feed: issue events | Webhook + staff |
| `#design` | Development | Branding, UI, and visual feedback | Everyone |

## Roles

| Role | Who | Permissions |
| ---------- | ---------- | ---------- |
| `@Owner` | [fotedev](https://github.com/fotedev) | Server owner — full permissions |
| `@Maintainer` | Collaborators who land changes to `main` | Manage messages and threads, move posts, apply moderation steps 1–3 |
| `@Contributor` | Anyone with merged fork-PR credit | Matches the [read-only contributor policy](../CONTRIBUTING.md#credit--recognition) — credit comes via [`CONTRIBUTORS.md`](../CONTRIBUTORS.md) |
| `@Member` | Default on join | Read and post everywhere except staff-only and bot-feed channels |

Grant `@Contributor` after a first merged PR (verify against `CONTRIBUTORS.md`); remove it only if the corresponding credit entry is withdrawn.

## Creation checklist

1. Create the server ("Masar X") with the brand icon from the locked master logo ([`docs/BRANDING.md`](../docs/BRANDING.md)).
2. Create the categories and channels from the table above; make `#announcements` read-only for members.
3. Create the roles in order: `@Maintainer`, `@Contributor`, `@Member` (`@Owner` is implicit).
4. Set channel permission overwrites: the bot-feed channels accept only the GitHub app and staff.
5. Add a `#rules` channel (or use `#announcements`) carrying a short summary of the [Code of Conduct](../CODE_OF_CONDUCT.md); link [`moderation.md`](./moderation.md) from it.
6. Create the "GitHub" webhooks in the feed channels and register them on the repository with scoped events — see [`github-integration.md`](./github-integration.md).
7. Enable AutoMod (invite blocking, mention-spam limit, alert routing) — see [`moderation.md`](./moderation.md).
8. Set the server description and verification level (medium or higher).
9. Create a permanent invite (no expiry) and paste it into [`README.md`](./README.md) — that file is the single source of truth for the invite.
