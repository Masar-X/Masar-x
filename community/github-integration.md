# GitHub Integration

Repository activity is mirrored into the server through **webhooks**: each feed channel carries a Discord webhook, and the repository posts to it with `/github` appended — Discord's webhook endpoint then renders the payload as rich embeds (pull requests, reviews, CI verdicts, issues, releases). No bot account, no OAuth, no hosting.

## Wiring (as deployed)

Three "GitHub" webhooks exist in the server — `#pull-requests`, `#issues`, and `#announcements`. On the repository (`Masar-X/Masar-x` → Settings → Webhooks) each is registered with its scoped event set:

| Repo webhook | Discord channel | Events |
| ---------- | ---------- | ---------- |
| PR/CI feed | `#pull-requests` | `pull_request`, `pull_request_review`, `check_suite`, `check_run` |
| Issue feed | `#issues` | `issues` |
| Release feed | `#announcements` | `release` |

The webhook URLs are posting credentials — they are visible only to repository admins in the webhook settings and are never committed anywhere.

## Recreating it

`scripts/community/setup-discord.mjs` creates the Discord-side webhooks (idempotent; the URLs are written to the gitignored `.tmp/discord-webhooks.json`). The repository side is registered through the GitHub API:

```bash
gh api repos/Masar-X/Masar-x/hooks -X POST --input <payload>
```

with `config.url = <discord-webhook-url>/github`, `content_type: json`, and the scoped `events` list from the table above.

## What stays on GitHub

- CI verdicts posted to Discord are informational only. Branch protection — required checks, strict mode, fork-PR handling — is enforced by the GitHub ruleset alone; never treat a Discord feed as a merge signal.
- Reviews, approvals, and required status checks happen on GitHub. The server mirrors them; it does not gate them.
