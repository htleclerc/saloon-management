-- ============================================================
-- Revenue split of a shared booking (RG-B09)
-- ============================================================
-- When several stylists work on the same booking, the manager can decide which
-- percentage of the revenue goes to each of them. NULL on every row of a booking
-- means "no decision": the application then splits equally between the stylists.

ALTER TABLE booking_workers
    ADD COLUMN IF NOT EXISTS share_pct NUMERIC(5,2);

ALTER TABLE booking_workers
    DROP CONSTRAINT IF EXISTS booking_workers_share_pct_range;

ALTER TABLE booking_workers
    ADD CONSTRAINT booking_workers_share_pct_range
    CHECK (share_pct IS NULL OR (share_pct >= 0 AND share_pct <= 100));

COMMENT ON COLUMN booking_workers.share_pct IS 'Share of the booking revenue for this stylist, in percent. NULL = default equal split. The rows of a booking add up to 100 (checked by the application).';
