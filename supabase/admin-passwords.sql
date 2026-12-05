-- Email + password sign-in (Atlas sends no emails, so "Confirm email" is off in
-- Authentication → Sign In / Providers → Email). The admin's waitlist approval is the real gate.
--
-- admin_set_password(target, new_password): the admin resets a forgotten password.
-- admin_delete_account(target): the admin deletes an account; every table cascades from auth.users.

create or replace function public.admin_set_password(target uuid, new_password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Atlas admin can do that.';
  end if;
  if char_length(coalesce(new_password, '')) < 8 then
    raise exception 'Passwords need at least 8 characters.';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = target;
  if not found then
    raise exception 'That account no longer exists.';
  end if;
end;
$$;

create or replace function public.admin_delete_account(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Atlas admin can do that.';
  end if;
  if target = auth.uid() then
    raise exception 'The admin keeps access.';
  end if;
  delete from auth.users where id = target;
end;
$$;

revoke all on function public.admin_set_password(uuid, text) from public, anon;
revoke all on function public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated;
