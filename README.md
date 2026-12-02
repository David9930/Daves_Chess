# Dave's Chess

Private, invite-only online chess. Play live or over days; the board is a sharp 2D board (SVG pieces, 6 colour themes, 5 piece sets) or 3D (three.js) with 6 piece sets. Each device remembers its choice under "Board look" beside the board; phones default to 2D.

There are two versions in this repo:

- **Free static version** (`docs/` + `apps-script/`): GitHub Pages front end, a Google Sheet as the record, Google Apps Script as the server, Firebase for instant move updates. Costs nothing. Setup guide below.
- **Full server version** (`src/`): Next.js + Postgres. Needs a paid host. See "Server version" further down.

## Free static version: setup guide

About 20 minutes. You need a Google account and this GitHub repo.

### 1. Google Sheet + Apps Script (the server)

1. Create a new Google Sheet, e.g. "Dave's Chess data". The app creates its own tabs (Users, Sessions, Invites, Games, Moves) on first use. Don't rename them.
2. In the Sheet: **Extensions > Apps Script**.
3. Replace the contents of `Code.gs` with [`apps-script/Code.js`](apps-script/Code.js).
4. Click **+ > Script**, name it `ChessLib`, and paste [`apps-script/ChessLib.js`](apps-script/ChessLib.js) into it (the chess rules engine, used to check every move).
5. **Project Settings (gear) > Script properties > Add**:
   - `SETUP_TOKEN`: any secret phrase. You type it once to create your admin account.
   - `APP_URL`: your Pages address from step 3, e.g. `https://david9930.github.io/Daves_Chess/`
   - `FIREBASE_URL` and `FIREBASE_SECRET`: from step 2 (optional, leave out for now if you like).
6. Back in the editor, pick `testSetup` in the function menu and click **Run**. Approve the permission prompt (Google will warn that the app isn't verified: **Advanced > Go to project**). The log should say "Sheets ready".
7. **Deploy > New deployment > Select type: Web app**. Execute as: **Me**. Who has access: **Anyone**. Click Deploy and copy the **Web app URL** (ends in `/exec`).
   - After any later code change: **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**. The URL stays the same.

### 2. Firebase Realtime Database (instant updates, optional)

Without this the board checks for your opponent's move every 30 seconds while you're waiting. With it, moves show up within a second.

1. Go to https://console.firebase.google.com, **Add project** (Analytics not needed). The free Spark plan is enough.
2. **Build > Realtime Database > Create database**, any location, start in **locked mode**.
3. **Rules** tab, paste and **Publish**:
   ```json
   { "rules": { ".read": false, ".write": false, "games": { "$id": { ".read": true } } } }
   ```
   Only a move counter is stored there (no moves, names or emails), and only the Apps Script can write.
4. Copy the database URL shown at the top of the Data tab (e.g. `https://daves-chess-default-rtdb.firebaseio.com`) into the `FIREBASE_URL` script property and into `docs/config.js`.
5. **Project settings (gear) > Service accounts > Database secrets > Show**, copy it into the `FIREBASE_SECRET` script property.

### 3. GitHub Pages (the website)

1. Edit [`docs/config.js`](docs/config.js): set `API_URL` to the Web app URL from step 1.7, and `FIREBASE_URL` if you did step 2. Commit.
2. Repo **Settings > Pages > Build and deployment**: Source **Deploy from a branch**, Branch **main**, folder **/docs**, Save. (Pages on a private repo needs a paid GitHub plan; on a public repo it's free.)
3. After a minute, open `https://david9930.github.io/Daves_Chess/#/setup`, enter your `SETUP_TOKEN`, and create your admin account. Then use **Invites** to send links by text or email.

### Play the computer

**Play computer** in the menu starts a game against Stockfish 18 running inside your browser (`docs/engine/`, a 7 MB WebAssembly file loaded once). Pick a level from 1 (beginner) to 8 (full strength), your colour and a piece set. Nothing is sent to the Sheet or Apps Script, so it uses no quota. The game is saved in that browser, so you can close the tab and continue later on the same device. Take back, resign, flip board and New game are on the side panel.

Stockfish is GPL-3.0 licensed; its licence is in `docs/engine/COPYING.txt`.

### Limits (free Google account)

- Email: 100 per day. A move email is only sent when your opponent hasn't been active in the last 4 minutes, so live games don't send any.
- Apps Script: about 90 minutes of run time per day. Each move or page load uses around 1 to 2 seconds, so that's thousands of moves a day.
- Each move takes 1 to 3 seconds to save (Apps Script is not fast). The board shows the move right away and says "Saving move…".

### How it works

- `docs/` is plain HTML/JS: `board.js` (picks 2D or 3D + Board look picker), `board2d.js` (flat SVG board), `board3d.js` (three.js board), `pieces/` (SVG sets from lichess, licenses in `pieces/LICENSE.md`), `app.js` (pages: sign in, invites, dashboard, new game, game, settings), `config.js`.
- `apps-script/Code.js` handles every request: accounts (salted, iterated SHA-256 passwords; session tokens stored hashed), single-use invites that expire after 14 days, game creation, move validation with chess.js (illegal and out-of-turn moves are rejected), checkmate/stalemate/repetition/50-move/insufficient material, resign and draw offers, and emails via MailApp. After each saved move it writes `{ply, t}` to Firebase, and the open board listens to that over a plain EventSource connection, then fetches the new state.
- Local testing without Google: `node tools/mock-apps-script.js` runs the Apps Script code against an in-memory sheet and serves `docs/` at http://localhost:8800 (setup token `tok`).

## Server version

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
