BEGIN;
SET LOCAL lock_timeout='6s';
ALTER TABLE platform_plans ADD COLUMN IF NOT EXISTS audio_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN IF NOT EXISTS audio_count integer,
 ADD COLUMN IF NOT EXISTS audio_minutes integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS audio_seconds integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS audio_manual boolean NOT NULL DEFAULT true;
UPDATE platform_plans SET audio_count=images WHERE audio_count IS NULL;
COMMIT;
