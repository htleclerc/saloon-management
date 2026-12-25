-- ============================================================
-- Service unavailability over a period (RG-B14)
-- e.g. "Not available from 03/01 to 04/14"
-- ============================================================

-- JSON array of { "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "reason": "..." }, both bounds inclusive
ALTER TABLE services
    ADD COLUMN IF NOT EXISTS unavailable_periods JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE services
    DROP CONSTRAINT IF EXISTS services_unavailable_periods_is_array;
ALTER TABLE services
    ADD CONSTRAINT services_unavailable_periods_is_array CHECK (jsonb_typeof(unavailable_periods) = 'array');

COMMENT ON COLUMN services.unavailable_periods IS 'Periods when the service cannot be booked: [{startDate, endDate, reason?}], inclusive ISO dates';
