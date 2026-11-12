-- Split the shop: housemates, PayPal requests, learned item owners and push tokens.

-- Housemates you split shops with. They don't need a stoQr account.
CREATE TABLE IF NOT EXISTS housemates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  email text NOT NULL CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_housemates_user ON housemates (user_id);
ALTER TABLE housemates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own housemates" ON housemates
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- One row per shop you split.
CREATE TABLE IF NOT EXISTS splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  store text NOT NULL,
  total numeric(10,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_splits_user_time ON splits (user_id, created_at DESC);

-- Each item in a split and who it was for. The AI learns owners from these.
CREATE TABLE IF NOT EXISTS split_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  split_id uuid NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  amount numeric(10,2) NOT NULL,
  owner text NOT NULL, -- 'shared', 'you' or a housemate id
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_split_lines_user_time ON split_lines (user_id, created_at DESC);

-- One row per housemate asked to pay, linked to their PayPal invoice.
CREATE TABLE IF NOT EXISTS split_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  split_id uuid NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  housemate_id uuid REFERENCES housemates(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  paypal_invoice_id text,
  pay_link text,
  status text NOT NULL DEFAULT 'sending'
    CHECK (status IN ('sending', 'sent', 'paid', 'failed', 'cancelled')),
  paid_how text CHECK (paid_how IN ('paypal', 'other')),
  reminded_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_split_requests_split ON split_requests (split_id);
CREATE INDEX IF NOT EXISTS idx_split_requests_waiting ON split_requests (status) WHERE status = 'sent';

-- Expo push tokens, so the daily check can tell you when someone pays.
CREATE TABLE IF NOT EXISTS push_tokens (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own push tokens" ON push_tokens
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER TABLE splits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own splits" ON splits
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

ALTER TABLE split_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own split lines" ON split_lines
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

ALTER TABLE split_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own split requests" ON split_requests
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- No insert, update or delete policies on splits, split_lines or split_requests:
-- only the split Edge Function writes them, so the app can't mark its own requests as paid.
