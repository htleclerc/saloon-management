-- ============================================================
-- Service catalog: cover photo per service (RG-B15)
-- ============================================================

ALTER TABLE services
    ADD COLUMN IF NOT EXISTS image_url TEXT;

COMMENT ON COLUMN services.image_url IS 'Cover photo shown in the booking catalog (public page and client booking)';

-- Public bucket for the photos uploaded from the service form.
-- Never fails the migration: when the role cannot manage storage, create the public
-- bucket "services" from the Supabase dashboard (Storage > New bucket > Public).
DO $$
BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('services', 'services', TRUE)
    ON CONFLICT (id) DO NOTHING;

    DROP POLICY IF EXISTS "Service photos are public" ON storage.objects;
    CREATE POLICY "Service photos are public" ON storage.objects
        FOR SELECT USING (bucket_id = 'services');

    DROP POLICY IF EXISTS "Signed-in users upload service photos" ON storage.objects;
    CREATE POLICY "Signed-in users upload service photos" ON storage.objects
        FOR INSERT TO authenticated WITH CHECK (bucket_id = 'services');

    DROP POLICY IF EXISTS "Signed-in users replace service photos" ON storage.objects;
    CREATE POLICY "Signed-in users replace service photos" ON storage.objects
        FOR UPDATE TO authenticated USING (bucket_id = 'services') WITH CHECK (bucket_id = 'services');

    DROP POLICY IF EXISTS "Signed-in users delete service photos" ON storage.objects;
    CREATE POLICY "Signed-in users delete service photos" ON storage.objects
        FOR DELETE TO authenticated USING (bucket_id = 'services');
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Storage bucket "services" not configured (%). Create a public bucket named "services" from the dashboard.', SQLERRM;
END;
$$;
