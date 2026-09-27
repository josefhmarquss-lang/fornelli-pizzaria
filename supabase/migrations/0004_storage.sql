-- ============================================================================
-- 0004_storage.sql — Bucket público para upload de imagens pelo painel admin
--   (logo, banner da loja, fotos de produtos). Rode isso depois de
--   0001/0002/0003 no SQL Editor do Supabase.
-- ============================================================================

-- Bucket público: qualquer pessoa pode VER as imagens (necessário para elas
-- aparecerem no cardápio público), mas só admins autenticados podem enviar.
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do update set public = true;

-- Leitura pública (necessária para as fotos aparecerem no site)
drop policy if exists "uploads_public_read" on storage.objects;
create policy "uploads_public_read"
  on storage.objects for select
  using (bucket_id = 'uploads');

-- Só administradores (linha em public.admins) podem enviar/atualizar/apagar
drop policy if exists "uploads_admin_insert" on storage.objects;
create policy "uploads_admin_insert"
  on storage.objects for insert
  with check (bucket_id = 'uploads' and public.is_admin());

drop policy if exists "uploads_admin_update" on storage.objects;
create policy "uploads_admin_update"
  on storage.objects for update
  using (bucket_id = 'uploads' and public.is_admin());

drop policy if exists "uploads_admin_delete" on storage.objects;
create policy "uploads_admin_delete"
  on storage.objects for delete
  using (bucket_id = 'uploads' and public.is_admin());
