# Shipnote

Turn what you actually ship into what you post.

Shipnote is a **local-first LinkedIn automation** for builders who use OpenCode every day. It reads the OpenCode sessions you choose, pulls the matching GitHub commits, asks your configured OpenCode model to find the strongest honest angle, and gives you a draft to review and publish.

Nothing leaves your Mac except the post you explicitly approve.

```
OpenCode sessions ─┐
                   ├─► context builder ─► writer model ─► draft ─► your review ─► LinkedIn
GitHub commits ────┘
```

---

## What it does

- **Pick context, not everything.** Select specific OpenCode sessions so you don't burn tokens dumping every project into the model.
- **Reads real work.** Session transcripts are paired with commits from the same window, resolved through your existing `gh` login.
- **Drafts in your voice.** A dedicated `linkedin-writer` agent writes a hook, a concrete post, hashtags, a first comment with the repo link, and an optional 6–8 slide carousel.
- **Always human-approved.** Nothing publishes until you click Publish.
- **Handles the LinkedIn API properly.** Text, image, and PDF/document posts, plus edit and delete. First-comment links, token refresh, and media uploads are built in.
- **Runs on a schedule.** A launchd job prepares a draft on weekdays at 9:30 AM (configurable), even when the dashboard is closed.

---

## Requirements

- macOS (scheduling uses launchd)
- **Node 24+** (Node 26 recommended — Shipnote uses the built-in `node:sqlite`)
- **OpenCode** installed and used on this machine
- **GitHub CLI** (`gh`) authenticated (`gh auth login`)
- A **LinkedIn Developer app** approved for:
  - **Share on LinkedIn** (`w_member_social`)
  - **Sign In with LinkedIn using OpenID Connect** (`openid profile`)
  - Ideally **Community Management API** / feed permissions for comments (`w_member_social_feed`)

> First-comment links need `w_member_social_feed`. If your app doesn't have it, Shipnote still publishes — it appends the link to the post body instead and records a warning.

---

## Setup

### 1. Install

```bash
cd linkedin-automation
npm install
```

### 2. Create `.env.local`

```bash
cp .env.example .env.local
chmod 600 .env.local
```

Fill in:

```dotenv
LINKEDIN_CLIENT_ID=...
LINKEDIN_CLIENT_SECRET=...
LINKEDIN_REDIRECT_URI=http://localhost:3210/api/linkedin/callback
LINKEDIN_VERSION=202601
APP_BASE_URL=http://localhost:3210
OPENCODE_BIN=/opt/homebrew/bin/opencode
GH_BIN=/opt/homebrew/bin/gh
```

In the LinkedIn Developer Portal, add the exact redirect URL:

```
http://localhost:3210/api/linkedin/callback
```

under **Auth → Authorized redirect URLs**.

### 3. Run the smoke check

```bash
npm run smoke
```

This verifies credentials, OpenCode, sessions, models, `gh`, and the database.

### 4. Start the dashboard

```bash
npm run dev
```

Open <http://localhost:3210>.

1. Go to **Settings → Connect LinkedIn** and authorize.
2. Go to **Sessions** and pick the sessions containing the work you want to post about. Save.
3. Go to **Dashboard → Generate today's draft**.
4. Review, edit, then **Publish**.

---

## Daily automation

```bash
npm run scheduler:install
```

This installs a launchd job that runs `scripts/draft.ts` on weekdays at the time configured in **Settings** (default **9:30 AM**). It reads from and writes to the same local database as the dashboard.

- Logs: `data/logs/draft.out.log` and `data/logs/draft.err.log`
- Check: `launchctl list | grep shipnote`
- Run manually: `npm run draft`
- Remove: `npm run scheduler:uninstall`

When the draft is ready, open the dashboard and review it. If no sessions are explicitly selected, the generator auto-picks your five most recently updated sessions.

---

## How context is built (and why it's cheap)

1. **Sessions** — Shipnote reads the local OpenCode database (`~/.local/share/opencode/opencode.db`), lists sessions with their project directories, and exports only the sessions you selected.
2. **Transcript trimming** — Messages are filtered to the window since your last post (capped at 7 days), walked newest-first, and capped by `maxContextChars` (default 24,000). Tool noise is compressed to short hints.
3. **Commits** — Each session's git worktree is resolved to a GitHub remote, then `gh api` fetches your commits in the same window.
4. **One writer call** — The context and your voice profile go to `opencode run -m <model> --agent linkedin-writer`. Regeneration reuses the stored context, so it does not re-read sessions.

You control the cost with **Sessions selected** and **Max context characters**.

---

## Architecture

```
src/
  app/
    page.tsx                     Dashboard
    sessions/page.tsx            Session picker
    compose/[id]/page.tsx        Review, media, carousel, publish
    history/page.tsx             Edit/delete published posts
    settings/page.tsx            LinkedIn, writer, schedule
    api/
      linkedin/{auth,callback,disconnect}
      sessions, sessions/select
      drafts, drafts/[id], drafts/[id]/{generate,publish,carousel}
      history, history/[id]
      uploads, media/[...path]
      settings, models, status, cron/draft

  lib/
    db.ts                        node:sqlite schema + helpers
    settings.ts                  Typed local settings
    context.ts                   Session + commit context builder
    prompt.ts                    Writer prompt
    drafting.ts                  Generate / regenerate / publish / history
    carousel.ts                  pdf-lib carousel renderer
    linkedin/                    OAuth, client, posts, media, comments
    opencode/                    Session reader + agent runner
    github.ts                    gh CLI commit reader

.opencode/agent/linkedin-writer.md   The writer persona and JSON contract
scripts/
  draft.ts                       Daily generator (launchd)
  smoke.ts                       Environment check
  install-scheduler.sh           launchd installer
```

Local state lives in `data/` (gitignored):

- `data/app.db` — settings, LinkedIn tokens, drafts, post history
- `data/uploads/` — manually attached images
- `data/carousels/` — generated PDFs
- `data/logs/` — scheduler logs

---

## Security & privacy

- Runs only on `127.0.0.1` (loopback). It is not exposed to your local network.
- OAuth tokens and drafts are stored in the local SQLite database. The file is created under `data/` (gitignored). Treat it like a credential.
- Session contents are only sent to the model provider you already configured in OpenCode.
- The writer is instructed to omit secrets, keys, customer names, and private code. Still review drafts before publishing.
- LinkedIn tokens: access tokens last ~60 days; refresh tokens are used automatically when present.

---

## Troubleshooting

**OAuth says `invalid_scope`**
Your app isn't approved for `w_member_social_feed`. Set:

```dotenv
LINKEDIN_SCOPES=openid profile w_member_social
```

Shipnote will still publish; first comments will fail and the link is appended to the post body.

**`403 ACCESS_DENIED` when posting**
The app needs **Share on LinkedIn** (`w_member_social`) approved, and the token must include that scope. Reconnect after changing app products.

**`gh` commit lookup returns nothing**
Run `gh auth status`. Confirm the repo remote is GitHub (`git remote -v`). Shipnote falls back to local `git log` when the API path fails.

**No sessions listed**
Confirm OpenCode has been used on this machine. The default database path is `~/.local/share/opencode/opencode.db`; override with `OPENCODE_DB`.

**Model errors**
Run `opencode models` and pick a model that appears there in **Settings**. The writer runs through `opencode run`, so it uses your existing provider credentials.

**Scheduler doesn't fire**
Check `launchctl list | grep shipnote` and `data/logs/draft.err.log`. launchd uses the system timezone; the schedule is set from the time you installed it. Re-run `npm run scheduler:install` after changing the draft time.

---

## Roadmap

- Engagement analytics (impressions, likes, comments) to learn what works
- Automatic "best time to post" suggestions
- Multi-image posts
- Better session ranking (semantic relevance, not just recency)
- Draft variants side by side
- Optional approval via Telegram/Slack

---

Built for the workflow where the code is already the content. Ship, then tell people what you learned.
