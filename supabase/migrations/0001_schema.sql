-- Mesa de soporte Nomadia Travel. Esquema, RLS y triggers.

create type public.user_role as enum ('admin', 'owner');
create type public.ticket_status as enum ('nuevo', 'en_curso', 'esperando_cliente', 'resuelto');
create type public.ticket_source as enum ('email', 'manual');
create type public.classification_status as enum ('pending', 'classified', 'failed');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role public.user_role not null
);

create table public.categories (
  id text primary key,
  name text not null,
  description text not null,
  owner_id uuid references public.profiles (id) on delete set null
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  source public.ticket_source not null,
  source_id text unique, -- MAIL-001..., garantiza importacion idempotente
  from_name text not null,
  from_email text not null,
  subject text not null,
  body text not null,
  received_at timestamptz not null default now(),
  status public.ticket_status not null default 'nuevo',
  classification_status public.classification_status not null default 'pending',
  classification_error text,
  category_id text references public.categories (id),
  assignee_id uuid references public.profiles (id) on delete set null,
  model_category_id text references public.categories (id), -- propuesta del modelo, nunca se sobrescribe tras corregir
  confidence numeric(3, 2) check (confidence between 0 and 1),
  reason text,
  injection_suspected boolean not null default false,
  category_overridden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint classified_has_category check (
    classification_status <> 'classified'
    or (category_id is not null and model_category_id is not null and confidence is not null and reason is not null)
  )
);

create index tickets_assignee_idx on public.tickets (assignee_id);
create index tickets_status_idx on public.tickets (status);
create index tickets_category_idx on public.tickets (category_id);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null, -- null = sistema
  event_type text not null,
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);

create index ticket_events_ticket_idx on public.ticket_events (ticket_id, created_at);

-- Categorias y su descripcion. El responsable se asigna con `npm run seed`.
insert into public.categories (id, name, description) values
  ('reservas', 'Reservas y modificaciones',
   'Crear, modificar, cancelar o confirmar una reserva antes del viaje: fechas, nombres, ocupacion, regimen, peticiones especiales, bonos, grupos.'),
  ('facturacion', 'Facturación y pagos',
   'Facturas, cargos, reembolsos, extractos, comisiones, credito y forma de pago.'),
  ('incidencias', 'Incidencias en destino',
   'Fallos del servicio prestado por el proveedor, durante el viaje o despues: el hotel no tiene la reserva, overbooking, habitacion distinta a la contratada, traslado que no aparece, reclamaciones por la estancia.'),
  ('acceso', 'Acceso y soporte técnico',
   'Problemas con la plataforma: acceso al portal, usuarios y permisos, errores del portal o de la API, credenciales e integraciones.');

-- Helpers
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Antes de actualizar: un responsable solo puede cambiar el estado.
-- auth.uid() es null cuando escribe el servidor con la service role (clasificacion).
create or replace function public.tickets_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'Solo puedes cambiar el estado del ticket';
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create trigger tickets_before_update
  before update on public.tickets
  for each row execute function public.tickets_before_update();

-- Despues de escribir: historial.
create or replace function public.tickets_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_events (ticket_id, actor_id, event_type, to_value)
    values (new.id, auth.uid(), 'created', new.source::text);
    return new;
  end if;

  if new.classification_status = 'classified' and old.classification_status <> 'classified' then
    insert into public.ticket_events (ticket_id, actor_id, event_type, to_value)
    values (new.id, auth.uid(), 'classified', new.category_id);
  end if;

  if new.status is distinct from old.status then
    insert into public.ticket_events (ticket_id, actor_id, event_type, from_value, to_value)
    values (new.id, auth.uid(), 'status_change', old.status::text, new.status::text);
  end if;

  if new.category_id is distinct from old.category_id and old.category_id is not null then
    insert into public.ticket_events (ticket_id, actor_id, event_type, from_value, to_value)
    values (new.id, auth.uid(), 'category_change', old.category_id, new.category_id);
  end if;

  return new;
end;
$$;

create trigger tickets_after_write
  after insert or update on public.tickets
  for each row execute function public.tickets_after_write();

-- RLS
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;

create policy profiles_read on public.profiles
  for select to authenticated using (true);

create policy categories_read on public.categories
  for select to authenticated using (true);

create policy categories_admin_update on public.categories
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy tickets_select on public.tickets
  for select to authenticated
  using (public.is_admin() or assignee_id = auth.uid());

create policy tickets_update on public.tickets
  for update to authenticated
  using (public.is_admin() or assignee_id = auth.uid())
  with check (public.is_admin() or assignee_id = auth.uid());

-- Sin politicas de insert/delete: los tickets solo se crean desde el servidor (service role).

create policy events_select on public.ticket_events
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.tickets t where t.id = ticket_id and t.assignee_id = auth.uid())
  );
