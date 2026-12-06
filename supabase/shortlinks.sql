-- Wordzone v2.63 — короткие ссылки на домашки: wordzone-app.vercel.app/h/k3x9qa вместо длинной ссылки со словами.
-- Запустить ОДИН раз: Supabase → проект Wordzone → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск ничего не ломает (всё через "if not exists" / "or replace"). Старые таблицы не трогает.
--
-- Что создаётся:
--   1. short_links            — короткий код → те же данные, что раньше лежали в длинной ссылке (#deck=…).
--   2. create_short_link(...) — сайт сохраняет домашку и получает код. Одинаковые данные → тот же код.
--   3. get_short_link(...)    — ученик по коду получает данные домашки.
-- Таблицу напрямую не может читать или менять никто, кроме этих двух функций.
-- Если файл не запущен, сайт просто выдаёт длинные ссылки, как раньше.

-- ---------- 1. Короткие ссылки ----------
create table if not exists public.short_links (
  code         text        primary key check (code ~ '^[a-z0-9]{6,12}$'),
  payload      text        not null check (char_length(payload) between 8 and 9000),
  payload_hash text        not null unique,                 -- md5 данных: одна домашка — один код
  created_at   timestamptz not null default now()
);

alter table public.short_links enable row level security;
-- никаких политик: ни anon, ни authenticated не видят таблицу напрямую
revoke all on public.short_links from anon, authenticated;

-- ---------- 2. Сохранить и получить код ----------
create or replace function public.create_short_link(p_payload text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash     text := md5(coalesce(p_payload, ''));
  v_code     text;
  v_alphabet text := 'abcdefghijkmnpqrstuvwxyz23456789';  -- без похожих l/1, o/0
  i          int;
begin
  -- те же данные, что в длинной ссылке: «1.» + base64url
  if p_payload is null or char_length(p_payload) < 8 or char_length(p_payload) > 9000
     or p_payload !~ '^[0-9]+\.[A-Za-z0-9_-]+$' then
    raise exception 'invalid payload' using errcode = '22023';
  end if;
  select code into v_code from public.short_links where payload_hash = v_hash;
  if found then return v_code; end if;
  loop
    v_code := '';
    for i in 1..7 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    begin
      insert into public.short_links (code, payload, payload_hash) values (v_code, p_payload, v_hash);
      return v_code;
    exception when unique_violation then
      -- тот же код уже занят (редко) или эту домашку только что сохранили с другого устройства
      select code into v_code from public.short_links where payload_hash = v_hash;
      if found then return v_code; end if;
    end;
  end loop;
end;
$$;

create or replace function public.get_short_link(p_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select payload from public.short_links where code = lower(p_code) and p_code ~* '^[a-z0-9]{6,12}$';
$$;

revoke all on function public.create_short_link(text) from public;
revoke all on function public.get_short_link(text) from public;
grant execute on function public.create_short_link(text) to anon, authenticated;
grant execute on function public.get_short_link(text) to anon, authenticated;
