-- Every question of every VCAA paper in the shared library, transcribed once for all approved
-- accounts: where it sits on the page, its text, the examiner report's statistics and comments,
-- and a difficulty worked out from those statistics. Filled by scripts/vcaa/ (stage A reads the
-- PDF text layer; stage B rewrites each question as clean Markdown with LaTeX).
create function public.words_of(text[]) returns text language sql immutable parallel safe
  set search_path = '' as $$ select array_to_string($1, ' ') $$;

create table public.vcaa_questions (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.vcaa_documents (id) on delete cascade,
  report_id uuid references public.vcaa_documents (id) on delete set null,
  subject text not null,
  year integer,
  sitting text not null default 'main' check (sitting in ('main', 'nht')),
  exam_no integer,
  section text not null default '',
  number text not null,
  label text,
  qtype text not null check (qtype in ('mc', 'written', 'essay')),
  marks integer,
  -- Stage A: raw text from the PDF; stage B: clean Markdown with $LaTeX$.
  stem text not null default '',
  stem_md text,
  options jsonb not null default '[]',
  parts jsonb not null default '[]',
  regions jsonb not null default '[]',
  -- From the examiner report.
  answer text,
  mc_pct jsonb,
  report_md text,
  sample_md text,
  mistakes jsonb not null default '[]',
  average numeric,
  full_pct numeric,
  -- 0–100: how well the state did (see scripts/vcaa/difficulty.mjs); easy / medium / hard.
  score numeric,
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  -- 'report' when worked out from the statistics; 'ai' when the report has none (NHT papers) and
  -- stage B estimated it.
  difficulty_source text check (difficulty_source in ('report', 'ai')),
  -- Stage B: study-design topic titles (filter chips) and short skill keywords ("integration").
  topics text[] not null default '{}',
  keywords text[] not null default '{}',
  ai_model text,
  transcribed_at timestamptz,
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('english'::regconfig, coalesce(stem_md, stem) || ' ' || coalesce(report_md, '') ||
      ' ' || public.words_of(topics) || ' ' || public.words_of(keywords))
  ) stored,
  unique (doc_id, section, number)
);

create index vcaa_questions_subject on public.vcaa_questions (subject, year desc);
create index vcaa_questions_search on public.vcaa_questions using gin (search);

alter table public.vcaa_questions enable row level security;
create policy "approved accounts read vcaa questions" on public.vcaa_questions
  for select using (public.has_access());
