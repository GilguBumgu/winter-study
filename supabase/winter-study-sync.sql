-- 겨울방학 공부 관리 앱: 기기 간 동기화용 테이블·함수
-- Supabase 대시보드 → SQL Editor → New query 에 통째로 붙여 넣고 Run.
-- 여러 번 실행해도 안전합니다(이미 있으면 덮어씀).
--
-- 보안 구조
-- - 테이블은 RLS로 잠가서 공개 키(anon)로는 직접 읽고 쓸 수 없음
-- - 앱은 아래 세 함수로만 접근하고, 함수는 '동기화 코드'가 맞는 행만 다룸
-- - 서버에는 코드 원문이 아니라 SHA-256 해시만 저장

create table if not exists public.ws_sync (
  id         text primary key,             -- sha256(동기화 코드)
  rev        bigint      not null default 0,
  data       jsonb       not null,
  device     text,
  updated_at timestamptz not null default now()
);
alter table public.ws_sync enable row level security;
revoke all on public.ws_sync from anon, authenticated;

create or replace function public.ws_hash(p_key text) returns text
language plpgsql immutable as $$
begin
  if p_key is null or length(p_key) < 20 or length(p_key) > 64 then
    raise exception '동기화 코드 형식이 맞지 않습니다';
  end if;
  return encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
end $$;

-- 현재 버전 번호만(가벼운 확인용). 없으면 null
create or replace function public.ws_head(p_key text) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('rev', rev, 'device', device, 'updated_at', updated_at)
  from ws_sync where id = ws_hash(p_key);
$$;

-- 전체 데이터. 없으면 null
create or replace function public.ws_pull(p_key text) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('rev', rev, 'data', data, 'device', device, 'updated_at', updated_at)
  from ws_sync where id = ws_hash(p_key);
$$;

-- 올리기. p_base가 서버 버전과 같을 때만 덮어쓰고, 다르면 서버 데이터를 돌려줘서 앱이 병합하게 함
create or replace function public.ws_push(p_key text, p_base bigint, p_data jsonb, p_device text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h text := ws_hash(p_key);
  cur public.ws_sync;
begin
  if pg_column_size(p_data) > 4000000 then
    raise exception '데이터가 너무 큽니다';
  end if;
  select * into cur from ws_sync where id = h for update;
  if not found then
    insert into ws_sync (id, rev, data, device) values (h, 1, p_data, left(p_device, 40))
    on conflict (id) do nothing;
    if found then return jsonb_build_object('ok', true, 'rev', 1); end if;
    select * into cur from ws_sync where id = h for update;
  end if;
  if cur.rev <> p_base then
    return jsonb_build_object('ok', false, 'rev', cur.rev, 'data', cur.data, 'device', cur.device);
  end if;
  update ws_sync set rev = cur.rev + 1, data = p_data, device = left(p_device, 40), updated_at = now()
  where id = h;
  return jsonb_build_object('ok', true, 'rev', cur.rev + 1);
end $$;

revoke all on function public.ws_head(text), public.ws_pull(text), public.ws_push(text, bigint, jsonb, text) from public;
grant execute on function public.ws_head(text), public.ws_pull(text), public.ws_push(text, bigint, jsonb, text) to anon, authenticated;
grant execute on function public.ws_hash(text) to anon, authenticated;
