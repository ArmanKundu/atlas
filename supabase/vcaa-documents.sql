-- Official VCAA exams, examiner reports and study designs, readable by approved Atlas accounts.
-- Applied as migration vcaa_documents. The files themselves live in the private 'vcaa' bucket
-- and are never committed to this repo. Rows and files were loaded once from VCAA's site.

create table public.vcaa_documents (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (subject in ('english','chemistry','mathematical-methods','specialist-mathematics','general-mathematics','accounting','biology')),
  kind text not null check (kind in ('exam','report','study_design','sample','specs','aid','other')),
  year int check (year between 2000 and 2100),
  sitting text not null default 'main' check (sitting in ('main','nht')),
  exam_no int check (exam_no in (1,2)),
  title text not null,
  storage_path text not null,
  source_url text not null,
  size_bytes bigint,
  mime text,
  -- A PDF copy (Word reports converted once with docx-preview); null when there is none yet.
  pdf_path text,
  created_at timestamptz not null default now(),
  unique (subject, storage_path)
);
create index vcaa_documents_subject_year on public.vcaa_documents (subject, year desc);
alter table public.vcaa_documents enable row level security;
create policy "approved accounts read vcaa documents" on public.vcaa_documents
  for select to authenticated using ((select public.has_access()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vcaa', 'vcaa', false, 52428800,
  array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword']);
create policy "approved accounts read vcaa files" on storage.objects
  for select to authenticated using (bucket_id = 'vcaa' and (select public.has_access()));
