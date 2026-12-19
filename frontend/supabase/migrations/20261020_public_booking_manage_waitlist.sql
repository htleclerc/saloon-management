-- ============================================================
-- Public booking v2: client self-service link, cancellation policy, waitlist
-- ============================================================

-- Bookings: secret token used in the "manage my appointment" link sent to the client
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS manage_token UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_manage_token ON bookings(manage_token);

COMMENT ON COLUMN bookings.manage_token IS 'Secret token of the public self-service link (/book/<slug>/manage/<token>)';

-- Salon settings: how long before the appointment a client may still cancel or reschedule online
ALTER TABLE salon_settings
    ADD COLUMN IF NOT EXISTS cancellation_hours INTEGER NOT NULL DEFAULT 24 CHECK (cancellation_hours >= 0);

COMMENT ON COLUMN salon_settings.cancellation_hours IS 'Minimum notice (hours) for a client to cancel or reschedule from the public link';

-- Waitlist: clients who wanted a day with no slot left
CREATE TABLE IF NOT EXISTS booking_waitlist (
    id BIGSERIAL PRIMARY KEY,
    salon_id BIGINT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    client_id BIGINT REFERENCES clients(id) ON DELETE SET NULL,
    client_name VARCHAR(255) NOT NULL,
    client_phone VARCHAR(50) NOT NULL,
    client_email VARCHAR(255),
    preferred_date DATE NOT NULL,
    worker_id BIGINT REFERENCES workers(id) ON DELETE SET NULL,
    service_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    addon_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    duration INTEGER NOT NULL DEFAULT 0,
    total_price NUMERIC(10,2) NOT NULL DEFAULT 0,
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'contacted', 'booked', 'cancelled')),
    booking_id BIGINT REFERENCES bookings(id) ON DELETE SET NULL,
    created_by VARCHAR(100),
    updated_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_waitlist_salon_date ON booking_waitlist(salon_id, preferred_date);
CREATE INDEX IF NOT EXISTS idx_booking_waitlist_status ON booking_waitlist(status);

ALTER TABLE booking_waitlist ENABLE ROW LEVEL SECURITY;

-- Same open policy as the other v2 tables (tenant filtering is done by the application layer)
DROP POLICY IF EXISTS "Allow all access to booking_waitlist" ON booking_waitlist;
CREATE POLICY "Allow all access to booking_waitlist" ON booking_waitlist FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON booking_waitlist TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON booking_waitlist TO anon;
GRANT USAGE, SELECT ON SEQUENCE booking_waitlist_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE booking_waitlist_id_seq TO anon;
