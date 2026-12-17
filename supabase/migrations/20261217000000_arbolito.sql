-- ArbolitoTribu: árboles, notas y acceso del dueño.
-- Todo vive en el schema "arbolito" (no expuesto por la API).
-- El navegador solo puede usar las funciones public.arbolito_* de abajo.

create schema if not exists arbolito;
revoke all on schema arbolito from public, anon, authenticated;

create table arbolito.config (
  id boolean primary key default true check (id),
  unlock_at timestamptz not null
);
-- 25 de diciembre, 00:00 hora de Colombia (UTC-5, sin horario de verano)
insert into arbolito.config (unlock_at) values ('2026-12-25 00:00:00-05');

create table arbolito.trees (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) between 1 and 40),
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table arbolito.owner_tokens (
  token_hash text primary key,
  tree_id uuid not null references arbolito.trees(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on arbolito.owner_tokens (tree_id);

create table arbolito.notes (
  id uuid primary key default gen_random_uuid(),
  tree_id uuid not null references arbolito.trees(id) on delete cascade,
  author text not null check (char_length(author) between 1 and 40),
  message text not null check (char_length(message) between 1 and 600),
  ornament text not null check (ornament in ('mochila','bota','brujula','pina','linterna','montana')),
  slot int not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on arbolito.notes (tree_id);

alter table arbolito.config enable row level security;
alter table arbolito.trees enable row level security;
alter table arbolito.owner_tokens enable row level security;
alter table arbolito.notes enable row level security;

-- ---------- helpers (privados) ----------

create or replace function arbolito.unlock_at() returns timestamptz
language sql stable set search_path = '' as $$
  select unlock_at from arbolito.config limit 1
$$;

create or replace function arbolito.hash_token(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex')
$$;

create or replace function arbolito.new_token(p_tree_id uuid) returns text
language plpgsql set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into arbolito.owner_tokens (token_hash, tree_id)
  values (arbolito.hash_token(v_token), p_tree_id);
  return v_token;
end $$;

create or replace function arbolito.owner_tree(p_code text, p_token text) returns uuid
language sql stable set search_path = '' as $$
  select t.id from arbolito.trees t
  join arbolito.owner_tokens o on o.tree_id = t.id
  where t.code = upper(p_code) and o.token_hash = arbolito.hash_token(coalesce(p_token, ''))
  limit 1
$$;

revoke all on all functions in schema arbolito from public, anon, authenticated;

-- ---------- API pública ----------

create or replace function public.arbolito_create_tree(p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_id uuid;
  i int;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    raise exception 'nombre_invalido';
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    raise exception 'pin_invalido';
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from arbolito.trees where code = v_code);
  end loop;
  insert into arbolito.trees (code, name, pin_hash)
  values (v_code, v_name, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  returning id into v_id;
  return json_build_object('code', v_code, 'name', v_name, 'token', arbolito.new_token(v_id));
end $$;

create or replace function public.arbolito_get_tree(p_code text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_tree arbolito.trees;
begin
  select * into v_tree from arbolito.trees where code = upper(btrim(coalesce(p_code, '')));
  if not found then
    return null;
  end if;
  return json_build_object(
    'code', v_tree.code,
    'name', v_tree.name,
    'unlock_at', arbolito.unlock_at(),
    'server_now', now(),
    'notes', coalesce((
      select json_agg(json_build_object('id', n.id, 'ornament', n.ornament, 'slot', n.slot) order by n.slot)
      from arbolito.notes n where n.tree_id = v_tree.id and not n.hidden
    ), '[]'::json)
  );
end $$;

create or replace function public.arbolito_add_note(p_code text, p_author text, p_message text, p_ornament text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_tree_id uuid;
  v_slot int;
  v_author text := btrim(coalesce(p_author, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_note arbolito.notes;
begin
  select id into v_tree_id from arbolito.trees where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then
    raise exception 'arbol_no_existe';
  end if;
  if char_length(v_author) < 1 or char_length(v_author) > 40 then
    raise exception 'autor_invalido';
  end if;
  if char_length(v_message) < 1 or char_length(v_message) > 600 then
    raise exception 'mensaje_invalido';
  end if;
  select count(*) into v_slot from arbolito.notes where tree_id = v_tree_id;
  if v_slot >= 120 then
    raise exception 'arbol_lleno';
  end if;
  insert into arbolito.notes (tree_id, author, message, ornament, slot)
  values (v_tree_id, v_author, v_message, p_ornament, v_slot)
  returning * into v_note;
  return json_build_object('id', v_note.id, 'ornament', v_note.ornament, 'slot', v_note.slot);
end $$;

create or replace function public.arbolito_owner_login(p_code text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_tree arbolito.trees;
begin
  select * into v_tree from arbolito.trees where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then
    return json_build_object('ok', false, 'error', 'arbol_no_existe');
  end if;
  if v_tree.locked_until is not null and v_tree.locked_until > now() then
    return json_build_object('ok', false, 'error', 'bloqueado', 'locked_until', v_tree.locked_until);
  end if;
  if v_tree.pin_hash = extensions.crypt(coalesce(p_pin, ''), v_tree.pin_hash) then
    update arbolito.trees set failed_attempts = 0, locked_until = null where id = v_tree.id;
    return json_build_object('ok', true, 'code', v_tree.code, 'name', v_tree.name, 'token', arbolito.new_token(v_tree.id));
  end if;
  if v_tree.failed_attempts + 1 >= 5 then
    update arbolito.trees set failed_attempts = 0, locked_until = now() + interval '15 minutes' where id = v_tree.id;
    return json_build_object('ok', false, 'error', 'bloqueado', 'locked_until', now() + interval '15 minutes');
  end if;
  update arbolito.trees set failed_attempts = failed_attempts + 1 where id = v_tree.id;
  return json_build_object('ok', false, 'error', 'pin_incorrecto', 'remaining', 5 - (v_tree.failed_attempts + 1));
end $$;

create or replace function public.arbolito_is_owner(p_code text, p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select arbolito.owner_tree(p_code, p_token) is not null
$$;

create or replace function public.arbolito_get_notes(p_code text, p_token text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_tree_id uuid := arbolito.owner_tree(p_code, p_token);
begin
  if v_tree_id is null then
    raise exception 'no_autorizado';
  end if;
  if now() < arbolito.unlock_at() then
    return json_build_object('locked', true, 'unlock_at', arbolito.unlock_at());
  end if;
  return json_build_object('locked', false, 'notes', coalesce((
    select json_agg(json_build_object('id', n.id, 'author', n.author, 'message', n.message,
                                      'ornament', n.ornament, 'slot', n.slot, 'created_at', n.created_at)
                    order by n.slot)
    from arbolito.notes n where n.tree_id = v_tree_id and not n.hidden
  ), '[]'::json));
end $$;

create or replace function public.arbolito_hide_note(p_code text, p_token text, p_note_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_tree_id uuid := arbolito.owner_tree(p_code, p_token);
begin
  if v_tree_id is null then
    raise exception 'no_autorizado';
  end if;
  update arbolito.notes set hidden = true where id = p_note_id and tree_id = v_tree_id;
  return found;
end $$;

revoke all on function public.arbolito_create_tree(text, text) from public;
revoke all on function public.arbolito_get_tree(text) from public;
revoke all on function public.arbolito_add_note(text, text, text, text) from public;
revoke all on function public.arbolito_owner_login(text, text) from public;
revoke all on function public.arbolito_is_owner(text, text) from public;
revoke all on function public.arbolito_get_notes(text, text) from public;
revoke all on function public.arbolito_hide_note(text, text, uuid) from public;

grant execute on function public.arbolito_create_tree(text, text) to anon, authenticated;
grant execute on function public.arbolito_get_tree(text) to anon, authenticated;
grant execute on function public.arbolito_add_note(text, text, text, text) to anon, authenticated;
grant execute on function public.arbolito_owner_login(text, text) to anon, authenticated;
grant execute on function public.arbolito_is_owner(text, text) to anon, authenticated;
grant execute on function public.arbolito_get_notes(text, text) to anon, authenticated;
grant execute on function public.arbolito_hide_note(text, text, uuid) to anon, authenticated;
