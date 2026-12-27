-- Ink & Saffron brand: new default theme colour; move workspaces still on the old teal default.
alter table public.tenants alter column theme_color set default '#14213d';
update public.tenants set theme_color = '#14213d' where lower(theme_color) = '#0f766e';
