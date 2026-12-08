-- Tasks board (D-092): friends transcribe and explain VCAA exams on their own Claude plan.
-- The admin opens "campaigns" (a kind of work for a subject and year range); approved accounts
-- claim one exam at a time, run it in Atlas with their own Claude Code sign-in, and save the
-- results through functions that only ever fill empty fields. Applied as a migration.

create table if not exists public.board_campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('transcribe', 'explain')),
  subject text not null check (subject in ('english','chemistry','mathematical-methods',
    'specialist-mathematics','general-mathematics','accounting','biology')),
  year_from int not null default 2002,
  year_to int not null default 2100,
  note text not null default '',
  open boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (kind, subject, year_from, year_to)
);
alter table public.board_campaigns enable row level security;
create policy "approved accounts read campaigns" on public.board_campaigns
  for select to authenticated using ((select public.has_access()));
create policy "admin writes campaigns" on public.board_campaigns
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- One claim per exam and kind, so two people never work on the same paper. A claim older than
-- 45 minutes with no save is treated as abandoned.
create table if not exists public.board_claims (
  doc_id uuid not null references public.vcaa_documents (id) on delete cascade,
  kind text not null,
  claimed_by uuid not null default auth.uid(),
  claimed_at timestamptz not null default now(),
  primary key (doc_id, kind)
);
alter table public.board_claims enable row level security;
create policy "approved accounts read claims" on public.board_claims
  for select to authenticated using ((select public.has_access()));

-- Questions a kind still has to do: transcribe → no stem_md; explain → a transcribed multiple-
-- choice question with an answer and no option explanations.
create or replace function public.board_pending(q public.vcaa_questions, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case k
    when 'transcribe' then q.stem_md is null
    when 'explain' then q.qtype = 'mc' and q.stem_md is not null and q.answer is not null
      and q.options_md is null
    else false end
$$;

create or replace function public.board_counts(q public.vcaa_questions, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case k when 'explain' then q.qtype = 'mc' else true end
$$;

-- Every open campaign with its progress. Access is checked once and only a few narrow columns
-- are read (whole rows made this time out for signed-in users).
create or replace function public.board_overview()
returns table (id uuid, kind text, subject text, year_from int, year_to int, note text,
  open boolean, sort int, total int, pending int, exams int, exams_left int, claimed int)
language sql stable security definer set search_path = '' as $$
  with ok as (select public.has_access() as yes, public.is_admin() as admin),
  q as (
    select q.subject, q.year, q.doc_id,
      q.stem_md is null as need_t,
      q.qtype = 'mc' as is_mc,
      (q.qtype = 'mc' and q.stem_md is not null and q.answer is not null and q.options_md is null) as need_e
    from public.vcaa_questions q
  ),
  live as (
    select d.subject, d.year, b.kind
    from public.board_claims b join public.vcaa_documents d on d.id = b.doc_id
    where b.claimed_at > now() - interval '45 minutes'
  )
  select c.id, c.kind, c.subject, c.year_from, c.year_to, c.note, c.open, c.sort,
    count(q.doc_id) filter (where c.kind = 'transcribe' or q.is_mc)::int,
    count(q.doc_id) filter (where case c.kind when 'transcribe' then q.need_t else q.need_e end)::int,
    count(distinct q.doc_id) filter (where c.kind = 'transcribe' or q.is_mc)::int,
    count(distinct q.doc_id) filter (where case c.kind when 'transcribe' then q.need_t else q.need_e end)::int,
    (select count(*) from live l where l.kind = c.kind and l.subject = c.subject
      and l.year between c.year_from and c.year_to)::int
  from ok, public.board_campaigns c
  left join q on q.subject = c.subject and q.year between c.year_from and c.year_to
  where ok.yes and (c.open or ok.admin)
  group by c.id
  order by c.sort, c.kind desc, c.subject
$$;

-- The exams in one campaign, newest first, with how much is left and whether someone has it.
create or replace function public.board_exams(p_campaign uuid)
returns table (doc_id uuid, year int, sitting text, exam_no int, title text, total int,
  pending int, claimed boolean)
language sql stable security definer set search_path = '' as $$
  with ok as (select public.has_access() as yes),
  c as (select * from public.board_campaigns where id = p_campaign),
  q as (
    select q.doc_id,
      count(*) filter (where c.kind = 'transcribe' or q.qtype = 'mc') as total,
      count(*) filter (where case c.kind when 'transcribe' then q.stem_md is null
        else q.qtype = 'mc' and q.stem_md is not null and q.answer is not null and q.options_md is null end) as pending
    from c join public.vcaa_questions q on q.subject = c.subject and q.year between c.year_from and c.year_to
    group by q.doc_id
  )
  select d.id, d.year, d.sitting, d.exam_no, d.title, q.total::int, q.pending::int,
    exists (select 1 from public.board_claims b, c where b.doc_id = d.id and b.kind = c.kind
      and b.claimed_at > now() - interval '45 minutes')
  from ok, q join public.vcaa_documents d on d.id = q.doc_id
  where ok.yes and q.total > 0
  order by d.year desc, d.sitting, d.exam_no nulls last
$$;

-- Claims the next exam with work left (or the one asked for) that nobody else is working on.
create or replace function public.board_claim(p_campaign uuid, p_doc uuid default null,
  p_skip uuid[] default '{}')
returns table (doc_id uuid, pdf_path text, kind text, subject text, title text)
language plpgsql security definer set search_path = '' as $$
declare c public.board_campaigns; picked uuid;
begin
  if not public.has_access() then return; end if;
  select * into c from public.board_campaigns where id = p_campaign and open;
  if not found then return; end if;
  -- Serialise claims for this campaign so two people never get the same exam.
  perform pg_advisory_xact_lock(hashtext(p_campaign::text));
  select d.id into picked
  from public.vcaa_documents d
  join public.vcaa_questions q on q.doc_id = d.id
  where q.subject = c.subject and q.year between c.year_from and c.year_to
    and public.board_pending(q, c.kind) and d.pdf_path is not null
    and (p_doc is null or d.id = p_doc)
    and not (d.id = any(coalesce(p_skip, '{}'))) -- exams that failed in this run
    and not exists (select 1 from public.board_claims b where b.doc_id = d.id and b.kind = c.kind
      and b.claimed_at > now() - interval '45 minutes' and b.claimed_by <> auth.uid())
  group by d.id, d.year, d.sitting, d.exam_no
  order by d.year desc, d.sitting, d.exam_no nulls last
  limit 1;
  if picked is null then return; end if;
  insert into public.board_claims (doc_id, kind, claimed_by, claimed_at)
    values (picked, c.kind, auth.uid(), now())
    on conflict on constraint board_claims_pkey
    do update set claimed_by = auth.uid(), claimed_at = now();
  return query select d.id, d.pdf_path, c.kind, c.subject, d.title
    from public.vcaa_documents d where d.id = picked;
end $$;

-- Gives an exam back (finished, paused or failed). Only the claimer's own claim.
create or replace function public.board_release(p_doc uuid, p_kind text)
returns void language sql security definer set search_path = '' as $$
  delete from public.board_claims where doc_id = p_doc and kind = p_kind and claimed_by = auth.uid()
$$;

-- Saves transcriptions (same rules as scripts/vcaa/stage-b.mjs), only into questions that have
-- none yet. Keeps the claim fresh. Returns how many were saved.
create or replace function public.board_save_transcription(rows jsonb, p_model text)
returns int language plpgsql security definer set search_path = '' as $$
declare saved int;
begin
  if not public.has_access() then return 0; end if;
  if jsonb_array_length(rows) > 20 then return 0; end if;
  update public.vcaa_questions q set
    stem_md = left(r.stem_md, 100000),
    sample_md = left(r.sample_md, 50000),
    topics = coalesce(r.topics[1:3], '{}'),
    keywords = coalesce(r.keywords[1:6], '{}'),
    ai_model = left(p_model, 40), transcribed_at = now(), updated_at = now(),
    answer = case when q.qtype = 'mc' and q.answer is null and r.answer ~ '^[A-E]$' then r.answer
      else q.answer end,
    score = case when q.difficulty is null and (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric is not null
      then (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric else q.score end,
    difficulty = case
      when q.difficulty is not null and q.difficulty_source = 'report' then q.difficulty
      when (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric is not null then
        case when (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric >= 70 then 'easy'
          when (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric < 40 then 'hard' else 'medium' end
      when r.difficulty in ('easy', 'medium', 'hard') then r.difficulty else q.difficulty end,
    difficulty_source = case
      when q.difficulty is not null and q.difficulty_source = 'report' then 'report'
      when (q.mc_pct ->> coalesce(q.answer, r.answer))::numeric is not null then 'report'
      when r.difficulty in ('easy', 'medium', 'hard') then 'ai' else q.difficulty_source end
  from jsonb_to_recordset(rows) as r(id uuid, stem_md text, sample_md text, topics text[],
    keywords text[], answer text, difficulty text)
  where q.id = r.id and q.stem_md is null and length(coalesce(r.stem_md, '')) >= 5;
  get diagnostics saved = row_count;
  update public.board_claims b set claimed_at = now()
    from public.vcaa_questions q, jsonb_to_recordset(rows) as r(id uuid)
    where q.id = r.id and b.doc_id = q.doc_id and b.kind = 'transcribe' and b.claimed_by = auth.uid();
  return saved;
end $$;

-- Saves option explanations (scripts/vcaa/stage-c.mjs), only where there are none yet.
create or replace function public.board_save_explanations(rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare saved int;
begin
  if not public.has_access() then return 0; end if;
  if jsonb_array_length(rows) > 20 then return 0; end if;
  update public.vcaa_questions q set options_md = left(r.options_md, 20000), updated_at = now()
  from jsonb_to_recordset(rows) as r(id uuid, options_md text)
  where q.id = r.id and q.options_md is null and q.qtype = 'mc' and length(coalesce(r.options_md, '')) >= 40;
  get diagnostics saved = row_count;
  update public.board_claims b set claimed_at = now()
    from public.vcaa_questions q, jsonb_to_recordset(rows) as r(id uuid)
    where q.id = r.id and b.doc_id = q.doc_id and b.kind = 'explain' and b.claimed_by = auth.uid();
  return saved;
end $$;

revoke all on function public.board_overview() from public, anon;
revoke all on function public.board_exams(uuid) from public, anon;
revoke all on function public.board_claim(uuid, uuid, uuid[]) from public, anon;
revoke all on function public.board_release(uuid, text) from public, anon;
revoke all on function public.board_save_transcription(jsonb, text) from public, anon;
revoke all on function public.board_save_explanations(jsonb) from public, anon;
grant execute on function public.board_overview() to authenticated;
grant execute on function public.board_exams(uuid) to authenticated;
grant execute on function public.board_claim(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.board_release(uuid, text) to authenticated;
grant execute on function public.board_save_transcription(jsonb, text) to authenticated;
grant execute on function public.board_save_explanations(jsonb) to authenticated;

-- Starting campaigns: every subject, every year, both kinds. The admin narrows or closes them.
insert into public.board_campaigns (kind, subject, sort)
select k.kind, s.subject, k.sort
from (values ('transcribe', 0), ('explain', 1)) as k(kind, sort),
  (values ('chemistry'), ('mathematical-methods'), ('specialist-mathematics'),
    ('general-mathematics'), ('biology'), ('accounting'), ('english')) as s(subject)
on conflict do nothing;
