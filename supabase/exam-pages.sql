-- Phone pages for printed exams: the QR code on an exam's cover opens a web page with the paper
-- and its solutions. Applied as migration exam_pages.
--
-- Files live in the public 'exam-pages' bucket under a random 16-character folder per exam
-- (<slug>/paper.pdf, <slug>/solutions.pdf, <slug>/meta.json). Public means anyone with the link
-- can read a file; there is no listing, so a folder can only be found from its QR code.
-- Only approved Atlas accounts can upload, and only the uploader can replace or delete a file.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-pages', 'exam-pages', true, 26214400, array['application/pdf','application/json']);

create policy "approved accounts add exam pages" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'exam-pages' and (select public.has_access())
    and (storage.foldername(name))[1] ~ '^[A-Za-z0-9_-]{16}$'
  );
create policy "owners read own exam pages" on storage.objects
  for select to authenticated using (bucket_id = 'exam-pages' and owner_id = (select auth.uid())::text);
create policy "owners replace own exam pages" on storage.objects
  for update to authenticated using (bucket_id = 'exam-pages' and owner_id = (select auth.uid())::text);
create policy "owners delete own exam pages" on storage.objects
  for delete to authenticated using (bucket_id = 'exam-pages' and owner_id = (select auth.uid())::text);
