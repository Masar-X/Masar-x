# GitHub Integration

The official [GitHub Discord app](https://github.com/integrations/github) mirrors repository activity into the server. It needs no hosting, no bot token of ours, and no code in this repo — setup is a one-time Discord-side configuration.

## Setup

1. **Install** — Server Settings → Integrations → GitHub App → Install & Authorize, and select the `Masar-X/Masar-x` repository (use an account with read access).
2. **Subscribe channels** — as a maintainer, run the following in each channel:

   - `#pull-requests`: `/github subscribe Masar-X/Masar-x pulls, checks`
   - `#issues`: `/github subscribe Masar-X/Masar-x issues`
   - `#announcements`: `/github subscribe Masar-X/Masar-x releases`

3. **Trim the defaults** — a fresh subscribe starts with a broad default feature set; run `/github unsubscribe Masar-X/Masar-x` in the channel first, then re-run the command with only the features listed above.
4. **Restrict posting** — channel permission overwrites allow only the GitHub app and staff in the feed channels, so ordinary members can't post into them.

## What stays on GitHub

- CI verdicts posted to Discord are informational only. Branch protection — required checks, strict mode, fork-PR handling — is enforced by the GitHub ruleset alone; never treat a Discord feed as a merge signal.
- Reviews, approvals, and required status checks happen on GitHub. The server mirrors them; it does not gate them.
