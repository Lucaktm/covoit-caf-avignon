-- Covoit CAF Avignon: struttura del database (Fase 2, passo 8).
--
-- Come usarlo: Supabase -> SQL Editor -> New query -> incollare tutto -> Run.
-- Da eseguire UNA SOLA VOLTA su un progetto nuovo.
--
-- Principio di sicurezza: la chiave pubblica dell'app è visibile a tutti,
-- quindi la protezione sta qui, nelle regole RLS (Row Level Security):
-- ognuno vede e modifica solo le uscite di cui fa parte.

create extension if not exists pgcrypto with schema extensions;


-- =====================================================================
-- 1. TABELLE
-- =====================================================================

-- Un profilo per ogni account (creato in automatico all'iscrizione).
create table public.profils (
  id      uuid primary key references auth.users (id) on delete cascade,
  nom     text not null check (char_length(trim(nom)) between 1 and 60),
  role    text not null default 'membre' check (role in ('membre', 'encadrant', 'admin')),
  cree_le timestamptz not null default now()
);

-- Un'uscita del club.
create table public.sorties (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null default '' check (char_length(nom) <= 120),
  date        date,
  arrivee     text not null default '' check (char_length(arrivee) <= 300),
  arrivee_lon double precision,
  arrivee_lat double precision,
  reglages    jsonb not null default '{}'::jsonb,  -- impostazioni del calcolo
  cree_par    uuid references auth.users (id) on delete set null,
  cree_le     timestamptz not null default now(),
  modifie_le  timestamptz not null default now()
);

-- Le persone di un'uscita. user_id vuoto = persona senza account
-- (resta nel calcolo delle quote). organisateur = può invitare e modificare l'uscita.
create table public.participants (
  id           uuid primary key default gen_random_uuid(),
  sortie_id    uuid not null references public.sorties (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,
  nom          text not null check (char_length(trim(nom)) between 1 and 60),
  organisateur boolean not null default false,
  unique (sortie_id, user_id)
);
create index on public.participants (user_id);

-- Le auto di un'uscita (stessi campi della Fase 1, vedi js/donnees.js).
create table public.voitures (
  id             uuid primary key default gen_random_uuid(),
  sortie_id      uuid not null references public.sorties (id) on delete cascade,
  conducteur     uuid references public.participants (id) on delete set null,
  passagers      uuid[] not null default '{}',     -- id dei participants
  depart         text not null default '' check (char_length(depart) <= 300),
  depart_lon     double precision,
  depart_lat     double precision,
  categorie      text not null default 'compacte',
  consommation   numeric,
  carburant      text not null default 'gazole',
  aller_retour   boolean not null default true,
  km             numeric,
  prix_carburant numeric,
  peages         numeric,
  cout_manuel    numeric,
  info_auto      jsonb,                            -- spiegazioni del calcolo automatico
  modifie_le     timestamptz not null default now()
);
create index on public.voitures (sortie_id);

-- Rimborsi segnati "payé": chi ha pagato chi, quanto, chi l'ha segnato e quando.
create table public.paiements (
  id         uuid primary key default gen_random_uuid(),
  sortie_id  uuid not null references public.sorties (id) on delete cascade,
  de         uuid not null references public.participants (id) on delete cascade,
  a          uuid not null references public.participants (id) on delete cascade,
  montant    numeric(10, 2) not null check (montant > 0),
  marque_par uuid default auth.uid() references auth.users (id) on delete set null,
  marque_le  timestamptz not null default now()
);
create index on public.paiements (sortie_id);

-- Codice segreto del link di invito (uno per uscita), visibile solo agli organizzatori.
create table public.invitations (
  sortie_id uuid primary key references public.sorties (id) on delete cascade,
  code      text not null unique default encode(extensions.gen_random_bytes(18), 'hex')
);


-- =====================================================================
-- 2. FUNZIONI DI CONTROLLO (usate dalle regole RLS)
-- "security definer": la funzione legge le tabelle senza passare dalle
-- regole RLS, così le regole non si richiamano all'infinito tra loro.
-- =====================================================================

-- Ruolo di chi è collegato ('membre', 'encadrant', 'admin'), null se non collegato.
create function public.mon_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profils where id = auth.uid()
$$;

-- Chi è collegato fa parte dell'uscita?
create function public.est_membre(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants where sortie_id = s and user_id = auth.uid())
$$;

-- Chi è collegato è organizzatore dell'uscita?
create function public.est_organisateur(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants
                 where sortie_id = s and user_id = auth.uid() and organisateur)
$$;

-- Chi è collegato condivide almeno un'uscita con l'utente u? (per vederne il nome)
create function public.partage_une_sortie(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants a
                 join public.participants b on a.sortie_id = b.sortie_id
                 where a.user_id = auth.uid() and b.user_id = u)
$$;


-- =====================================================================
-- 3. AZIONI (chiamate dall'app con supabase.rpc('nome', {...}))
-- =====================================================================

-- Crea un'uscita: solo encadrant e admin. Chi la crea ne diventa organizzatore
-- e viene creato il codice di invito. Restituisce l'id della nuova uscita.
create function public.creer_sortie(p_nom text, p_date date, p_arrivee text default '',
                                    p_lon double precision default null,
                                    p_lat double precision default null,
                                    p_reglages jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  nouvelle uuid;
begin
  if coalesce(public.mon_role(), '') not in ('encadrant', 'admin') then
    raise exception 'Seuls les encadrants peuvent créer une sortie';
  end if;
  insert into public.sorties (nom, date, arrivee, arrivee_lon, arrivee_lat, reglages, cree_par)
    values (p_nom, p_date, coalesce(p_arrivee, ''), p_lon, p_lat, coalesce(p_reglages, '{}'::jsonb), auth.uid())
    returning id into nouvelle;
  insert into public.participants (sortie_id, user_id, nom, organisateur)
    select nouvelle, p.id, p.nom, true from public.profils p where p.id = auth.uid();
  insert into public.invitations (sortie_id) values (nouvelle);
  return nouvelle;
end $$;

-- Entra in un'uscita con il codice del link di invito. Se nell'uscita c'è già
-- una persona senza account con lo stesso nome, la si collega all'account.
create function public.rejoindre_sortie(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s uuid;
  mon_nom text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select sortie_id into s from public.invitations where code = p_code;
  if s is null then raise exception 'Invitation invalide ou expirée'; end if;
  if public.est_membre(s) then return s; end if;

  select nom into mon_nom from public.profils where id = auth.uid();
  update public.participants set user_id = auth.uid()
    where id = (select id from public.participants
                where sortie_id = s and user_id is null and lower(trim(nom)) = lower(trim(mon_nom))
                limit 1);
  if not found then
    insert into public.participants (sortie_id, user_id, nom) values (s, auth.uid(), mon_nom);
  end if;
  return s;
end $$;

-- Nuovo codice di invito (il vecchio link smette di funzionare). Solo organizzatori.
create function public.nouveau_code(s uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c text;
begin
  if not public.est_organisateur(s) then raise exception 'Réservé aux organisateurs'; end if;
  update public.invitations set code = encode(extensions.gen_random_bytes(18), 'hex')
    where sortie_id = s returning code into c;
  return c;
end $$;

-- Cambia il ruolo di un utente. Solo admin, e non su sé stesso
-- (così il club non resta per errore senza admin).
create function public.definir_role(u uuid, r text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.mon_role(), '') <> 'admin' then raise exception 'Réservé aux administrateurs'; end if;
  if u = auth.uid() then raise exception 'Impossible de modifier son propre rôle'; end if;
  update public.profils set role = r where id = u;
end $$;

-- Cancella il proprio account. Il nome resta nelle uscite passate come
-- persona senza account, così i conti degli altri non cambiano.
create function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = auth.uid();
end $$;


-- =====================================================================
-- 4. AUTOMATISMI (trigger)
-- =====================================================================

-- All'iscrizione si crea il profilo, con il nome scritto nel modulo
-- (o, se manca, la parte dell'e-mail prima della @).
create function public.creer_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, nom)
    values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nom'), ''),
                                  split_part(new.email, '@', 1)), 60));
  return new;
end $$;
create trigger apres_inscription after insert on auth.users
  for each row execute function public.creer_profil();

-- Se una persona viene tolta dall'uscita, la si toglie anche dai passeggeri.
create function public.retirer_passager() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.voitures set passagers = array_remove(passagers, old.id)
    where sortie_id = old.sortie_id and old.id = any (passagers);
  return old;
end $$;
create trigger apres_suppression_participant after delete on public.participants
  for each row execute function public.retirer_passager();

-- Data dell'ultima modifica, aggiornata da sola.
create function public.maj_modifie_le() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifie_le = now();
  return new;
end $$;
create trigger maj_sorties before update on public.sorties
  for each row execute function public.maj_modifie_le();
create trigger maj_voitures before update on public.voitures
  for each row execute function public.maj_modifie_le();


-- =====================================================================
-- 5. REGOLE DI ACCESSO (RLS)
-- =====================================================================

alter table public.profils      enable row level security;
alter table public.sorties      enable row level security;
alter table public.participants enable row level security;
alter table public.voitures     enable row level security;
alter table public.paiements    enable row level security;
alter table public.invitations  enable row level security;

-- Profili: il proprio, quelli delle persone con cui si condivide un'uscita,
-- tutti per l'admin (per nominare gli encadrants). Si modifica solo il proprio nome.
create policy "voir profils" on public.profils for select to authenticated
  using (id = auth.uid() or public.partage_une_sortie(id) or public.mon_role() = 'admin');
create policy "modifier son profil" on public.profils for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Uscite: le vedono i membri, le modificano e cancellano gli organizzatori.
-- La creazione passa solo da creer_sortie().
create policy "voir sorties" on public.sorties for select to authenticated
  using (public.est_membre(id));
create policy "modifier sorties" on public.sorties for update to authenticated
  using (public.est_organisateur(id)) with check (public.est_organisateur(id));
create policy "supprimer sorties" on public.sorties for delete to authenticated
  using (public.est_organisateur(id));

-- Persone dell'uscita: i membri le vedono e aggiungono persone senza account.
-- Si rinominano solo le persone senza account. Si toglie: chi è senza account
-- (qualsiasi membro), sé stessi (lasciare l'uscita), chiunque (organizzatori).
create policy "voir participants" on public.participants for select to authenticated
  using (public.est_membre(sortie_id));
create policy "ajouter participants" on public.participants for insert to authenticated
  with check (public.est_membre(sortie_id) and user_id is null and not organisateur);
create policy "renommer participants" on public.participants for update to authenticated
  using (public.est_membre(sortie_id) and user_id is null)
  with check (public.est_membre(sortie_id) and user_id is null);
create policy "retirer participants" on public.participants for delete to authenticated
  using (public.est_organisateur(sortie_id) or user_id = auth.uid()
         or (user_id is null and public.est_membre(sortie_id)));

-- Auto: tutti i membri dell'uscita le gestiscono.
create policy "voir voitures" on public.voitures for select to authenticated
  using (public.est_membre(sortie_id));
create policy "ajouter voitures" on public.voitures for insert to authenticated
  with check (public.est_membre(sortie_id));
create policy "modifier voitures" on public.voitures for update to authenticated
  using (public.est_membre(sortie_id)) with check (public.est_membre(sortie_id));
create policy "supprimer voitures" on public.voitures for delete to authenticated
  using (public.est_membre(sortie_id));

-- Pagamenti: ogni membro segna e annulla "payé" (decisione del 2026-12-03).
create policy "voir paiements" on public.paiements for select to authenticated
  using (public.est_membre(sortie_id));
create policy "marquer paiements" on public.paiements for insert to authenticated
  with check (public.est_membre(sortie_id) and marque_par = auth.uid());
create policy "annuler paiements" on public.paiements for delete to authenticated
  using (public.est_membre(sortie_id));

-- Codice di invito: solo gli organizzatori lo leggono.
create policy "voir invitation" on public.invitations for select to authenticated
  using (public.est_organisateur(sortie_id));


-- =====================================================================
-- 6. PERMESSI SULLE COLONNE
-- Seconda protezione: anche se una regola RLS lo permettesse, nessuno può
-- cambiare da sé il proprio ruolo, l'account collegato a una persona o il
-- flag organizzatore. I visitatori non collegati (anon) non hanno accesso.
-- =====================================================================

revoke all on public.profils, public.sorties, public.participants,
              public.voitures, public.paiements, public.invitations from anon, authenticated;

grant select on public.profils to authenticated;
grant update (nom) on public.profils to authenticated;

grant select, delete on public.sorties to authenticated;
grant update (nom, date, arrivee, arrivee_lon, arrivee_lat, reglages) on public.sorties to authenticated;

grant select, delete on public.participants to authenticated;
grant insert (sortie_id, nom) on public.participants to authenticated;
grant update (nom) on public.participants to authenticated;

grant select, insert, update, delete on public.voitures to authenticated;

grant select, delete on public.paiements to authenticated;
grant insert (sortie_id, de, a, montant) on public.paiements to authenticated;

grant select on public.invitations to authenticated;

-- Le azioni si possono chiamare solo da collegati.
revoke execute on function public.creer_sortie(text, date, text, double precision, double precision, jsonb),
                           public.rejoindre_sortie(text), public.nouveau_code(uuid),
                           public.definir_role(uuid, text), public.supprimer_mon_compte()
  from public, anon;
grant execute on function public.creer_sortie(text, date, text, double precision, double precision, jsonb),
                          public.rejoindre_sortie(text), public.nouveau_code(uuid),
                          public.definir_role(uuid, text), public.supprimer_mon_compte()
  to authenticated;


-- =====================================================================
-- 7. PRIMO ADMIN (da fare a mano DOPO aver creato il proprio account nell'app)
-- Sostituire l'e-mail e lanciare solo questa riga:
--
--   update public.profils set role = 'admin'
--   where id = (select id from auth.users where email = 'mia@email.fr');
-- =====================================================================
