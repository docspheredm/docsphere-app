import { setActiveTenant } from "@/app/(app)/actions";

export function TenantSwitcher({ tenants, active }: { tenants: { id: string; name: string }[]; active: string }) {
  if (tenants.length < 2) return null;
  return (
    <form action={setActiveTenant} className="flex gap-1">
      <select name="tenant_id" defaultValue={active} className="input py-1 text-xs">
        {tenants.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </select>
      <button className="btn-ghost px-2 py-1 text-xs">Go</button>
    </form>
  );
}
