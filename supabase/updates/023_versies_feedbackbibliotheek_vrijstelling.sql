-- 023: versiegeschiedenis van de casus, feedbackbibliotheek, status per stap en vrijstellingschecklist met werkvorm
-- Veilig om meer dan één keer uit te voeren. Bestaande gegevens blijven staan.
-- Vereist: setup.sql en updates 020 t/m 022.

-- ---------- 1. versiegeschiedenis ----------
-- Elke inlevering, feedbackronde en eindcontrole bewaart een momentopname. Alleen toevoegen, nooit overschrijven.
create table if not exists public.casus_versies (
  id           bigint generated always as identity primary key,
  kandidaat_id uuid not null references public.leden(id) on delete cascade,
  nummer       integer not null check (nummer >= 1),
  aanleiding   text not null check (aanleiding in ('inlevering', 'feedback', 'eindcontrole', 'handmatig')),
  casus        jsonb not null default '{}'::jsonb check (octet_length(casus::text) < 2000000),
  voortgang    integer not null default 0,
  feedback     jsonb check (feedback is null or octet_length(feedback::text) < 500000),
  stap_status  jsonb,
  gemaakt      timestamptz not null default now(),
  gemaakt_door uuid references auth.users(id) on delete set null,
  unique (kandidaat_id, nummer)
);
create index if not exists casus_versies_door_idx on public.casus_versies (gemaakt_door);
alter table public.casus_versies enable row level security;
drop policy if exists versie_lezen on public.casus_versies;
create policy versie_lezen on public.casus_versies for select to authenticated
  using (kandidaat_id = (select private.mijn_lid_id()) or (select private.is_medewerker()) or private.mag_kandidaat(kandidaat_id));
revoke all on public.casus_versies from anon, authenticated;
grant select on public.casus_versies to authenticated;

-- status per stap (af, deels, leeg), berekend door de site bij het opslaan
alter table public.casussen add column if not exists stap_status jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'casussen_stap_status_check') then
    alter table public.casussen add constraint casussen_stap_status_check
      check (stap_status is null or octet_length(stap_status::text) < 4000);
  end if;
end $$;

-- intern: maakt een momentopname van de huidige casus en feedback. Geeft het versienummer terug (null als er geen casus is).
-- Is de casus sinds de vorige versie met dezelfde aanleiding niet veranderd, dan komt er geen dubbele versie bij.
create or replace function private.versie_maken(p_kid uuid, p_aanleiding text, p_door uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare c record; f jsonb; laatste record; n int;
begin
  select casus, voortgang, stap_status into c from public.casussen where kandidaat_id = p_kid;
  if not found then return null; end if;
  select stappen into f from public.feedback where kandidaat_id = p_kid;
  perform pg_advisory_xact_lock(hashtext('casus_versie:' || p_kid::text));
  select nummer, aanleiding, casus into laatste from public.casus_versies
   where kandidaat_id = p_kid order by nummer desc limit 1;
  if found and laatste.aanleiding = p_aanleiding and laatste.casus = c.casus then
    return laatste.nummer;
  end if;
  n := coalesce(laatste.nummer, 0) + 1;
  insert into public.casus_versies (kandidaat_id, nummer, aanleiding, casus, voortgang, feedback, stap_status, gemaakt_door)
  values (p_kid, n, p_aanleiding, c.casus, c.voortgang, f, c.stap_status, p_door);
  return n;
end $$;
revoke all on function private.versie_maken(uuid, text, uuid) from public, anon, authenticated;

-- vastleggen vanuit de site: inlevering door de kandidaat zelf of door een medewerker/leermeester;
-- feedback, eindcontrole en handmatig alleen door een medewerker of gekoppelde leermeester
create or replace function public.versie_vastleggen(p_kandidaat uuid, p_aanleiding text)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if p_aanleiding not in ('inlevering', 'feedback', 'eindcontrole', 'handmatig') then
    raise exception 'Onbekende aanleiding.' using errcode = '22023';
  end if;
  if not (private.mag_kandidaat(p_kandidaat)
          or (p_aanleiding = 'inlevering' and p_kandidaat = private.mijn_lid_id()
              and exists (select 1 from public.leden where id = p_kandidaat and rol = 'kandidaat' and status <> 'geslaagd'))) then
    raise exception 'Je hebt geen toegang tot deze casus.' using errcode = '42501';
  end if;
  return private.versie_maken(p_kandidaat, p_aanleiding, auth.uid());
end $$;
revoke all on function public.versie_vastleggen(uuid, text) from public, anon;
grant execute on function public.versie_vastleggen(uuid, text) to authenticated;

-- inleveren door de kandidaat legt nu ook meteen een versie vast
create or replace function public.lever_in() returns void
language plpgsql security definer set search_path = '' as $$
declare kid uuid;
begin
  update public.leden set status = 'ingeleverd', ingeleverd_op = now()
   where user_id = auth.uid() and rol = 'kandidaat' and status in ('uitgenodigd', 'bezig')
  returning id into kid;
  if kid is not null then perform private.versie_maken(kid, 'inlevering', auth.uid()); end if;
end $$;

-- opslaan met de status per stap; zonder p_status werkt het zoals voorheen
drop function if exists public.bewaar_casus(uuid, jsonb, integer, text);
create or replace function public.bewaar_casus(p_id uuid, p_patch jsonb, p_voortgang int, p_rev text, p_status jsonb default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.casussen as c (kandidaat_id, casus, voortgang, rev, bijgewerkt, bijgewerkt_door, stap_status)
  values (p_id, coalesce(p_patch, '{}'::jsonb), coalesce(p_voortgang, 0), p_rev, now(), auth.uid(), p_status)
  on conflict (kandidaat_id) do update
    set casus = c.casus || excluded.casus, voortgang = excluded.voortgang, rev = excluded.rev,
        bijgewerkt = now(), bijgewerkt_door = auth.uid(), stap_status = coalesce(excluded.stap_status, c.stap_status);
end $$;
revoke all on function public.bewaar_casus(uuid, jsonb, int, text, jsonb) from public, anon;
grant execute on function public.bewaar_casus(uuid, jsonb, int, text, jsonb) to authenticated;

-- ---------- 2. feedbackbibliotheek ----------
create table if not exists public.feedback_blokken (
  id              uuid primary key default gen_random_uuid(),
  stap            text not null check (stap ~ '^[a-z]{3,20}$'),
  titel           text not null check (char_length(titel) between 1 and 80),
  tekst           text not null check (char_length(tekst) between 1 and 2000),
  gebied          text references public.gebieden(slug) on update cascade on delete cascade,
  als_controle    boolean not null default false,
  actief          boolean not null default true,
  gebruikt        integer not null default 0,
  aangemaakt      timestamptz not null default now(),
  aangemaakt_door uuid references auth.users(id) on delete set null,
  bijgewerkt      timestamptz not null default now()
);
create index if not exists feedback_blokken_stap_idx on public.feedback_blokken (stap);
create index if not exists feedback_blokken_gebied_idx on public.feedback_blokken (gebied);
create index if not exists feedback_blokken_door_idx on public.feedback_blokken (aangemaakt_door);
alter table public.feedback_blokken enable row level security;
drop policy if exists fbb_lezen on public.feedback_blokken;
drop policy if exists fbb_nieuw on public.feedback_blokken;
drop policy if exists fbb_wijzigen on public.feedback_blokken;
drop policy if exists fbb_weg on public.feedback_blokken;
-- medewerkers en leermeesters lezen alles; kandidaten alleen actieve blokken die als controlepunt zijn aangezet
create policy fbb_lezen on public.feedback_blokken for select to authenticated
  using ((select private.is_medewerker())
         or exists (select 1 from public.leden l where l.user_id = (select auth.uid()) and l.rol = 'leermeester')
         or (actief and als_controle));
create policy fbb_nieuw on public.feedback_blokken for insert to authenticated with check ((select private.is_medewerker()));
create policy fbb_wijzigen on public.feedback_blokken for update to authenticated
  using ((select private.is_medewerker())) with check ((select private.is_medewerker()));
create policy fbb_weg on public.feedback_blokken for delete to authenticated using ((select private.is_medewerker()));
revoke all on public.feedback_blokken from anon, authenticated;
grant select, insert, update, delete on public.feedback_blokken to authenticated;

-- welk blok bij welke kandidaat en ronde is gebruikt (ronde = aantal inleveringen tot dat moment)
create table if not exists public.feedback_blok_gebruik (
  id           bigint generated always as identity primary key,
  blok_id      uuid not null references public.feedback_blokken(id) on delete cascade,
  kandidaat_id uuid not null references public.leden(id) on delete cascade,
  stap         text not null,
  ronde        integer not null default 0,
  op           timestamptz not null default now(),
  door         uuid references auth.users(id) on delete set null
);
create index if not exists fbg_blok_idx on public.feedback_blok_gebruik (blok_id);
create index if not exists fbg_kandidaat_idx on public.feedback_blok_gebruik (kandidaat_id);
create index if not exists fbg_door_idx on public.feedback_blok_gebruik (door);
alter table public.feedback_blok_gebruik enable row level security;
drop policy if exists fbg_lezen on public.feedback_blok_gebruik;
create policy fbg_lezen on public.feedback_blok_gebruik for select to authenticated using ((select private.is_medewerker()));
revoke all on public.feedback_blok_gebruik from anon, authenticated;
grant select on public.feedback_blok_gebruik to authenticated;

create or replace function public.feedback_blok_gebruikt(p_blok uuid, p_kandidaat uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare st text; r int;
begin
  if not private.mag_kandidaat(p_kandidaat) then
    raise exception 'Je hebt geen toegang tot deze kandidaat.' using errcode = '42501';
  end if;
  select stap into st from public.feedback_blokken where id = p_blok;
  if st is null then raise exception 'Dit feedbackblok bestaat niet.' using errcode = '22023'; end if;
  select count(*) into r from public.casus_versies where kandidaat_id = p_kandidaat and aanleiding = 'inlevering';
  insert into public.feedback_blok_gebruik (blok_id, kandidaat_id, stap, ronde, door) values (p_blok, p_kandidaat, st, r, auth.uid());
  update public.feedback_blokken set gebruikt = gebruikt + 1 where id = p_blok;
  return r;
end $$;
revoke all on function public.feedback_blok_gebruikt(uuid, uuid) from public, anon;
grant execute on function public.feedback_blok_gebruikt(uuid, uuid) to authenticated;

-- ---------- 7. vrijstellingschecklist met werkvorm ----------
alter table public.leden add column if not exists werkvorm text;
alter table public.leden add column if not exists vrij_stappen jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'leden_werkvorm_check') then
    alter table public.leden add constraint leden_werkvorm_check
      check (werkvorm is null or werkvorm in ('flagship', 'extern', 'zzp', 'eigen', 'vrijwilliger'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'leden_vrij_stappen_check') then
    alter table public.leden add constraint leden_vrij_stappen_check
      check (jsonb_typeof(vrij_stappen) = 'object' and octet_length(vrij_stappen::text) < 4000);
  end if;
end $$;

-- de kandidaat kiest zijn werkvorm en vinkt eigen stappen af (medewerkers wijzigen leden rechtstreeks)
create or replace function public.vrijstelling_zetten(p_werkvorm text, p_stap text, p_aan boolean)
returns public.leden language plpgsql security definer set search_path = '' as $$
declare r public.leden;
begin
  if p_werkvorm is not null and p_werkvorm not in ('flagship', 'extern', 'zzp', 'eigen', 'vrijwilliger') then
    raise exception 'Onbekende werkvorm.' using errcode = '22023';
  end if;
  if p_stap is not null and p_stap !~ '^[a-z_]{2,30}$' then
    raise exception 'Onbekende stap.' using errcode = '22023';
  end if;
  update public.leden
     set werkvorm = coalesce(p_werkvorm, werkvorm),
         vrij_stappen = case
           when p_stap is null then vrij_stappen
           when coalesce(p_aan, false) then vrij_stappen || jsonb_build_object(p_stap, coalesce(vrij_stappen->>p_stap, current_date::text))
           else vrij_stappen - p_stap end
   where user_id = auth.uid() and rol = 'kandidaat' and status <> 'geslaagd'
  returning * into r;
  if r.id is null then
    raise exception 'Alleen kandidaten kunnen dit aanpassen.' using errcode = '42501';
  end if;
  return r;
end $$;
revoke all on function public.vrijstelling_zetten(text, text, boolean) from public, anon;
grant execute on function public.vrijstelling_zetten(text, text, boolean) to authenticated;

-- ---------- instellingen: ruimte voor de nieuwe onderdelen ----------
-- vrijstelling: filmpje en voorbeeld per stap; mail en herinnering: sjablonen (komen in update 024)
do $$
declare cn text;
begin
  select conname into cn from pg_constraint
   where conrelid = 'public.instellingen'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%sleutel%';
  if cn is not null then execute format('alter table public.instellingen drop constraint %I', cn); end if;
  alter table public.instellingen add constraint instellingen_sleutel_check
    check (sleutel in ('privacy', 'ai', 'opslag', 'vrijstelling', 'mail', 'herinnering', 'cbr'));
end $$;
insert into public.instellingen (sleutel, waarde) values ('vrijstelling', '{}'::jsonb) on conflict (sleutel) do nothing;

-- ---------- live bijwerken ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['casus_versies', 'feedback_blokken'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
