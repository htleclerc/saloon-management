-- ============================================================
-- Appointment reminders by e-mail and text message (lot 4b)
-- ============================================================

-- Language of the booking page when the client booked: confirmations sent later
-- (deposit webhook) and reminders are written in that language.
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS locale VARCHAR(5);

-- The client agreed to receive a reminder by text message (opt-in on the booking page)
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS sms_opt_in BOOLEAN NOT NULL DEFAULT FALSE;

-- Set when the reminder has been sent, so the scheduled job never sends it twice
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

-- The scheduled job only looks at upcoming bookings without a reminder
CREATE INDEX IF NOT EXISTS idx_bookings_reminder_pending
    ON bookings(date)
    WHERE reminder_sent_at IS NULL;

-- How long before the appointment the reminder is sent (hours)
ALTER TABLE salon_settings
    ADD COLUMN IF NOT EXISTS reminder_hours_before INTEGER NOT NULL DEFAULT 24;

ALTER TABLE salon_settings
    DROP CONSTRAINT IF EXISTS salon_settings_reminder_hours_range;

ALTER TABLE salon_settings
    ADD CONSTRAINT salon_settings_reminder_hours_range
    CHECK (reminder_hours_before BETWEEN 1 AND 168);

COMMENT ON COLUMN bookings.locale IS 'Language of the client when booking online (en, fr, es)';
COMMENT ON COLUMN bookings.sms_opt_in IS 'Client consent to a reminder by text message';
COMMENT ON COLUMN bookings.reminder_sent_at IS 'When the appointment reminder was sent (NULL = not sent)';
COMMENT ON COLUMN salon_settings.reminder_hours_before IS 'Hours before the appointment at which the reminder is sent';
