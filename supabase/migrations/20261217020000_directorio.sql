-- Directorio de la tribu: lista pública de arbolitos (nombre + cuántas notas tiene).
create or replace function public.arbolito_list_trees() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object('code', t.code, 'name', t.name, 'notes', t.notes)
                           order by arbolito.name_key(t.name)), '[]'::json)
  from (
    select tr.code, tr.name,
           (select count(*) from arbolito.notes n where n.tree_id = tr.id and not n.hidden) as notes
    from arbolito.trees tr
  ) t
$$;
revoke all on function public.arbolito_list_trees() from public;
grant execute on function public.arbolito_list_trees() to anon, authenticated;
