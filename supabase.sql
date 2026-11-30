-- ============================================================
-- Terrarium — banco de dados (Supabase)
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run
-- ============================================================

create table if not exists public.readings (
    id            bigint generated always as identity primary key,
    device_id     text        not null default 'estufa-1',
    temperature   real,          -- °C           (null = sensor falhou)
    air_humidity  real,          -- %
    soil_moisture real,          -- %
    luminosity    real,          -- unidade do sensor (ex.: lux)
    wifi_rssi     integer,       -- dBm
    uptime_sec    integer,       -- segundos desde que o ESP32 ligou
    created_at    timestamptz not null default now()   -- horário definido pelo servidor
);

create index if not exists readings_device_time_idx
    on public.readings (device_id, created_at desc);

-- Segurança: a chave PÚBLICA (usada pelo site) só pode LER.
-- Quem escreve é o ESP32 com a chave SECRETA, que ignora estas regras.
alter table public.readings enable row level security;

drop policy if exists "site pode ler leituras" on public.readings;
create policy "site pode ler leituras"
    on public.readings for select
    to anon
    using (true);

-- ------------------------------------------------------------
-- Opcional: apagar leituras com mais de 7 dias (mantém o banco pequeno).
-- Rode este bloco separadamente quando quiser, ou agende em
-- Database > Cron (extensão pg_cron).
--
-- delete from public.readings where created_at < now() - interval '7 days';
-- ------------------------------------------------------------
