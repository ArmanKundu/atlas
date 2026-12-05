-- Course topics from each VCAA study design (unit -> area of study -> topics with dot points),
-- readable by approved Atlas accounts so the exam builder and topic pickers work without typing
-- topics in. Applied as migration vcaa_topics. Rows are loaded by an admin from the study
-- designs in the 'vcaa' bucket; their text is never committed to this repo.

create table public.vcaa_topics (
  subject text primary key check (subject in ('english','chemistry','mathematical-methods','specialist-mathematics','general-mathematics','accounting','biology')),
  -- Which study design the topics come from, e.g. "VCE Chemistry Study Design 2023–2027".
  source text not null,
  -- [{ unit, code, title, topics: [{ title, points: [text] }] }]
  areas jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.vcaa_topics enable row level security;
create policy "approved accounts read vcaa topics" on public.vcaa_topics
  for select to authenticated using ((select public.has_access()));
