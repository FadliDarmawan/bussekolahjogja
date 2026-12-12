-- Skema Bus Sekolah Hub (PostgreSQL / Neon). Aman dijalankan berulang (IF NOT EXISTS).

create table if not exists regions (            -- kabupaten
  id serial primary key,
  slug text unique not null,
  name text not null
);

create table if not exists services (           -- SiBulan, SiBONA, PANGKAS, Bus Sekolahku
  id serial primary key,
  slug text unique not null,
  name text not null,
  region_id int not null references regions(id),
  color text not null,
  center_lng double precision,
  center_lat double precision,
  zoom double precision,
  sort int not null default 0
);

create table if not exists routes (
  id serial primary key,
  slug text unique not null,
  service_id int not null references services(id),
  depart_from text,                              -- berangkat bersamaan dari dua ujung (mis. "Pakem dan Adisutjipto")
  program text,                                  -- badge khusus (mis. Transigrak)
  name text not null,
  from_name text,
  to_name text,
  color text not null,
  length_km numeric(6,1),
  geometry_quality text not null default 'detailed',
  note text,
  sort int not null default 0,
  active boolean not null default true,
  operating_days int[] not null default '{0,1,2,3,4,5,6}'   -- 0 = Minggu ... 6 = Sabtu
);

create table if not exists directions (
  id serial primary key,
  route_id int not null references routes(id) on delete cascade,
  key text not null,
  label text not null,
  from_name text,
  to_name text,
  times_note text,
  geometry jsonb not null,
  stop_names jsonb,
  sort int not null default 0,
  unique (route_id, key)
);

create table if not exists departures (         -- jadwal dasar (jam biasa)
  id serial primary key,
  direction_id int not null references directions(id) on delete cascade,
  time text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  unique (direction_id, time)
);

create table if not exists stops (
  id serial primary key,
  route_id int not null references routes(id) on delete cascade,
  name text not null,
  lng double precision not null,
  lat double precision not null,
  sort int not null default 0
);

-- Pengumuman (popup di situs publik)
create table if not exists announcements (
  id serial primary key,
  kind text not null default 'info' check (kind in ('info','libur','perubahan','penting')),
  layout text not null default 'text' check (layout in ('text','image')),
  title text not null,
  body text,
  image_url text,
  image_alt text,
  scope_type text not null default 'all' check (scope_type in ('all','region','service','route')),
  scope_id int,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  popup boolean not null default true,
  active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Libur / tidak beroperasi pada rentang tanggal (tanggal WIB)
create table if not exists closures (
  id serial primary key,
  scope_type text not null check (scope_type in ('all','region','service','route')),
  scope_id int,
  start_date date not null,
  end_date date not null,
  reason text not null,
  announcement_id int references announcements(id) on delete set null,
  created_by text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

-- Penyesuaian jadwal sementara / berulang: geser menit atau ganti jam
create table if not exists schedule_changes (
  id serial primary key,
  scope_type text not null check (scope_type in ('service','route')),
  scope_id int not null,
  direction_key text,                            -- null = semua arah
  valid_from date not null,
  valid_to date,                                 -- null = tanpa batas akhir
  weekdays int[],                                -- null = setiap hari; mis. {5} = hanya Jumat
  mode text not null check (mode in ('shift','replace')),
  shift_minutes int,
  times text[],
  note text,
  created_by text,
  created_at timestamptz not null default now()
);

-- Admin: login username + kata sandi, dibatasi per kabupaten kecuali superadmin
create table if not exists admin_users (
  id serial primary key,
  username text unique not null,
  password_hash text,
  failed_logins int not null default 0,
  locked_until timestamptz,
  name text,
  role text not null check (role in ('superadmin','admin')),
  region_id int references regions(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (role = 'superadmin' or region_id is not null)
);

create table if not exists audit_log (
  id serial primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb
);

create index if not exists idx_closures_dates on closures (start_date, end_date);
create index if not exists idx_changes_dates on schedule_changes (valid_from, valid_to);
create index if not exists idx_announcements_window on announcements (starts_at, ends_at);

-- Posisi GPS terakhir tiap bus (satu baris per bus). Diisi lewat POST /api/live/ingest.
create table if not exists bus_positions (
  bus_id text primary key,
  route_slug text not null,
  direction_key text,
  lng double precision not null,
  lat double precision not null,
  heading real,
  speed_kmh real,
  updated_at timestamptz not null default now()
);

-- Migrasi untuk database yang dibuat sebelum kolom ini ada
alter table routes add column if not exists depart_from text;
