-- ============================================================
-- Stylist time off (holidays, sick leave...) used by the planning and online availability
-- ============================================================

CREATE TABLE IF NOT EXISTS worker_time_off (
    id BIGSERIAL PRIMARY KEY,
    salon_id BIGINT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    worker_id BIGINT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
    decision_note TEXT,
    created_by VARCHAR(100),
    updated_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT worker_time_off_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_worker_time_off_salon_dates ON worker_time_off(salon_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_worker_time_off_worker ON worker_time_off(worker_id);

COMMENT ON TABLE worker_time_off IS 'Days off of a stylist; approved entries remove the stylist from the planning and from online availability';

ALTER TABLE worker_time_off ENABLE ROW LEVEL SECURITY;

-- Same open policy as the other v2 tables (tenant filtering is done by the application layer)
DROP POLICY IF EXISTS "Allow all access to worker_time_off" ON worker_time_off;
CREATE POLICY "Allow all access to worker_time_off" ON worker_time_off FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON worker_time_off TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON worker_time_off TO anon;
GRANT USAGE, SELECT ON SEQUENCE worker_time_off_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE worker_time_off_id_seq TO anon;
