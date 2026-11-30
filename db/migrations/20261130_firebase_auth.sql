-- XVSTASK Firebase Authentication migration foundation.
-- Adds owner-role support while keeping PostgreSQL as the source of truth
-- for workspace roles and business assignments.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users
  ADD CONSTRAINT users_role_check CHECK (role IN ('member','owner'));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq
  ON public.users (lower(email))
  WHERE email IS NOT NULL;
