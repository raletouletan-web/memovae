CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE vae_texts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL DEFAULT 'Présentation VAE',
  body TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE text_segments (
  id UUID PRIMARY KEY,
  text_id UUID NOT NULL REFERENCES vae_texts(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  weak_priority NUMERIC(5,2) NOT NULL DEFAULT 0
);

CREATE TABLE keywords (
  id UUID PRIMARY KEY,
  segment_id UUID NOT NULL REFERENCES text_segments(id) ON DELETE CASCADE,
  label VARCHAR(120) NOT NULL,
  normalized_label VARCHAR(120) NOT NULL,
  kind VARCHAR(40) NOT NULL,
  weight NUMERIC(4,2) NOT NULL DEFAULT 1
);

CREATE TABLE sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text_id UUID NOT NULL REFERENCES vae_texts(id) ON DELETE CASCADE,
  type VARCHAR(30) NOT NULL,
  transcript TEXT,
  score INTEGER NOT NULL,
  fidelity NUMERIC(5,2) NOT NULL,
  readiness VARCHAR(40) NOT NULL,
  duration_sec INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE session_paragraph_scores (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  segment_id UUID NOT NULL REFERENCES text_segments(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  missing_words JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_keywords JSONB NOT NULL DEFAULT '[]'::jsonb
);