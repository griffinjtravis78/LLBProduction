-- Profile photos may only point at our own public doula-photos bucket.
alter table public.doula_profiles drop constraint if exists doula_profiles_photo_url_ours;
alter table public.doula_profiles add constraint doula_profiles_photo_url_ours check (
  photo_url is null or photo_url like 'https://fcinvuixymytouzgvzzi.supabase.co/storage/v1/object/public/doula-photos/%'
);
