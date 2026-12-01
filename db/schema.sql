CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  email         TEXT,
  password_hash TEXT NOT NULL,
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  notify_email  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username));

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS invites (
  id         SERIAL PRIMARY KEY,
  token      TEXT NOT NULL UNIQUE,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email      TEXT,
  note       TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at    TIMESTAMPTZ,
  revoked    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS games (
  id            TEXT PRIMARY KEY,
  white_id      INTEGER NOT NULL REFERENCES users(id),
  black_id      INTEGER NOT NULL REFERENCES users(id),
  created_by    INTEGER NOT NULL REFERENCES users(id),
  piece_set     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active',   -- active | finished
  result        TEXT,                              -- 1-0 | 0-1 | 1/2-1/2
  termination   TEXT,                              -- checkmate | resignation | stalemate | threefold | fifty-move | insufficient | agreement
  fen           TEXT NOT NULL,
  draw_offer_by INTEGER REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS games_white ON games (white_id);
CREATE INDEX IF NOT EXISTS games_black ON games (black_id);

CREATE TABLE IF NOT EXISTS moves (
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply        INTEGER NOT NULL,
  san        TEXT NOT NULL,
  uci        TEXT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, ply)
);
