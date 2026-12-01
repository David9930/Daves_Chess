# Dave's Chess

Private, invite-only online chess. Play live or over days; the board is 3D (three.js) with 6 piece sets.

## Plan / feature scope (v1)

- **Invite-only accounts.** The admin creates an invite link and sends it by text (`sms:` share link) or email (Resend). The invitee opens it, picks a username + password (+ email for move notifications). Links are single-use and expire after 14 days.
- **Sign in / sign out**, cookie sessions (httpOnly, DB-backed), bcrypt passwords.
- **First-run setup** at `/setup` creates the admin account (only while no users exist; guarded by `ADMIN_SETUP_TOKEN` if set).
- **New game:** pick opponent, your colour (white / black / random) and one of 6 piece sets: Classic Staunton, Walnut & Maple (wood), Marble, Glass, Gold & Silver (metal), Minimalist.
- **Live + over-time play in the same game.** Both players connected = real-time (Server-Sent Events, fanned out via Postgres `LISTEN/NOTIFY`). Leave and come back any time; the game is saved in Postgres after every move.
- **Email notifications** (Resend) to the opponent when a move is made and they aren't currently viewing the game; also on new challenge, draw offer and game end. Per-user on/off in Settings. SMS is planned for later.
- **Rules:** full legal-move validation server-side (chess.js), check, checkmate, stalemate, threefold repetition, 50-move rule, insufficient material, promotion picker.
- **Game controls:** resign, offer / accept / decline draw, flip board, move list with click-to-review, captured pieces + material count, last-move and check highlights, PGN copy.
- **Dashboard:** your-turn games first, then waiting, then finished games.
- **Persistence:** games stay until checkmate/draw or until a player resigns.

Later: SMS notifications (Twilio), clocks / time controls, rematch, sounds, analysis board.

## Stack

Next.js 15 (App Router, TypeScript) · Postgres (`pg`) · three.js · chess.js · Resend (HTTP API, no SDK).

Realtime uses SSE rather than websockets so it runs on a plain `next start` server with no custom server. It needs a long-running Node host (Railway, Render, Fly.io, a VPS). Serverless hosts like Vercel will work for play-over-time but SSE connections get cut, so the page falls back to polling.

## Setup

```bash
cp .env.example .env.local   # fill in DATABASE_URL etc.
npm install
npm run db:migrate
npm run dev                  # http://localhost:3000 -> /setup on first run
```

Production: `npm run build && npm start` (`start` runs migrations first).

### Environment variables

| Var | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `APP_URL` | yes | Public base URL, used in invite/email links |
| `ADMIN_SETUP_TOKEN` | recommended | Required on `/setup` to create the admin account |
| `RESEND_API_KEY` | no | If unset, emails are logged to the console instead |
| `EMAIL_FROM` | with Resend | e.g. `Dave's Chess <chess@yourdomain.com>` (verified domain) |
| `DATABASE_SSL` | no | `true` to enable SSL (most hosted Postgres) |

## Board demo

`demo/index.html` is a standalone, no-backend pass-and-play demo of the 3D board and the 6 piece sets (three.js + chess.js from a CDN). Open it directly or serve the folder statically.
