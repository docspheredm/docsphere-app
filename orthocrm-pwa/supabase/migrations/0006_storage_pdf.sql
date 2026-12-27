-- Allow PDF uploads (reports, referral letters) in the private captures bucket.
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'],
    file_size_limit = 20971520
where id = 'captures';
