# FX Route

A one-screen page that says whether today is a good day for each currency conversion on the
route roubles → som → dollars or euros → pounds, plus a daily job that sends a Telegram
message when a leg turns favourable.

| File | What it is |
| --- | --- |
| `index.html` | The page. GitHub Pages serves it at a link the client opens on his phone. |
| `alert.mjs` | The daily check. Sends a Telegram message when a leg moves into the top quarter of its last 90 days. |
| `.github/workflows/alert.yml` | Runs `alert.mjs` every day at 06:17 UTC. `alert-workflow.yml` is a visible copy of the same file. |
| `state.json` | What was already alerted, so the same good spell is announced once. The job updates it. |

## Setup (about 15 minutes)

### 1. Telegram bot
1. In Telegram, open **@BotFather**, send `/newbot`, pick a name. Copy the token it gives you.
2. The client opens the new bot and presses **Start**. Nothing is delivered until he does.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy the number at `"chat":{"id":` . That is the chat ID.

### 2. GitHub repository
1. Create a new **public** repository (free GitHub Pages needs a public repo; no secrets are in the code).
2. Upload `index.html`, `alert.mjs`, `state.json` and `README.md`.
3. Add file → Create new file, name it `.github/workflows/alert.yml`, paste in the contents of `alert-workflow.yml`, commit.

### 3. Secrets
Settings → Secrets and variables → Actions → New repository secret:
- `TELEGRAM_BOT_TOKEN` : the token from BotFather
- `TELEGRAM_CHAT_ID` : the chat ID

Optional, on the Variables tab: `ROUTE` (`USD` or `EUR`, default `USD`) and `APP_URL` (the page link, added to each alert).

### 4. Switch the page on
Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`. The link appears there after a minute.

### 5. Test
Actions → FX alert → Run workflow → tick **Send a test message** → Run. The client should get a message within a minute.

## How an alert is decided
Each morning the job takes 90 days of mid-market rates and asks, for each leg, "is today better than
75% of those days?" A leg that barely moves (under 1.5% swing in 90 days) is ignored. One message is
sent when a leg becomes good, and no more until it has stopped being good and become good again.

An alert describes where today's rate sits in its recent range. It is not a forecast, and it uses
reference rates, so Bakai's own quote should be checked before converting.
