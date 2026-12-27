import type { Metadata } from "next";
import Link from "next/link";
import { requireContext } from "@/lib/tenant";
import { NavLinks } from "@/components/nav-links";
import { TenantSwitcher } from "@/components/tenant-switcher";

/** iPhone "Add to Home Screen" uses this title, so each doctor gets their own app name. */
export async function generateMetadata(): Promise<Metadata> {
  const ctx = await requireContext();
  return {
    title: { default: ctx.tenant.name, template: `%s · ${ctx.tenant.name}` },
    appleWebApp: { capable: true, title: ctx.tenant.name, statusBarStyle: "default" },
  };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const brand = ctx.tenant.theme_color || "#0f766e";

  return (
    <div style={{ ["--brand" as string]: brand }} className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="titlebar-safe hidden md:flex md:w-60 md:flex-col md:border-r md:border-slate-200 md:bg-white">
        <Link href="/" className="flex items-center gap-3 px-5 py-5">
          {ctx.tenant.logo_url ? (
            <img src={ctx.tenant.logo_url} alt="" className="h-9 w-9 rounded-lg object-contain" />
          ) : (
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-white font-bold">
              {ctx.tenant.name.slice(0, 1)}
            </span>
          )}
          <span className="font-semibold leading-tight line-clamp-2">{ctx.tenant.name}</span>
        </Link>
        <NavLinks variant="side" />
        <div className="mt-auto space-y-2 border-t border-slate-200 p-4 text-xs text-slate-500">
          <TenantSwitcher tenants={ctx.tenants} active={ctx.tenant.id} />
          <div className="truncate">{ctx.displayName || ctx.user.email}</div>
          <div className="capitalize">{ctx.role}</div>
          <form action="/auth/signout" method="post">
            <button className="text-slate-700 underline">Sign out</button>
          </form>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="titlebar-safe sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:hidden">
        <span className="font-semibold truncate">{ctx.tenant.name}</span>
        <form action="/auth/signout" method="post">
          <button className="text-xs text-slate-500 underline">Sign out</button>
        </form>
      </header>

      <main className="flex-1 px-4 pb-24 pt-4 md:px-8 md:pb-8 md:pt-6 max-w-6xl w-full mx-auto">{children}</main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        <NavLinks variant="bottom" />
      </nav>
    </div>
  );
}
