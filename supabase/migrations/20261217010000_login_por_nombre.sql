-- Entrar con nombre + PIN (sin código). Los nombres pasan a ser únicos
-- (sin importar mayúsculas, tildes ni espacios extra).

create or replace function arbolito.name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select lower(translate(
    regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'),
    'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑáàäâéèëêíìïîóòöôúùüûñ',
    'AAAAEEEEIIIIOOOOUUUUNaaaaeeeeiiiioooouuuun'))
$$;
revoke all on function arbolito.name_key(text) from public, anon, authenticated;

create unique index if not exists trees_name_key on arbolito.trees (arbolito.name_key(name));

create or replace function public.arbolito_create_tree(p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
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
  if exists (select 1 from arbolito.trees where arbolito.name_key(name) = arbolito.name_key(v_name)) then
    raise exception 'nombre_ocupado';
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

create or replace function public.arbolito_login_by_name(p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  select code into v_code from arbolito.trees where arbolito.name_key(name) = arbolito.name_key(p_name);
  if not found then
    return json_build_object('ok', false, 'error', 'nombre_no_existe');
  end if;
  return public.arbolito_owner_login(v_code, p_pin);
end $$;

revoke all on function public.arbolito_login_by_name(text, text) from public;
grant execute on function public.arbolito_login_by_name(text, text) to anon, authenticated;
