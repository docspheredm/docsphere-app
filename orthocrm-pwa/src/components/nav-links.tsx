"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BarChart3, Camera, ClipboardList, Home, Settings, Sheet, Stethoscope, Users } from "lucide-react";

const LINKS = [
  { href: "/", label: "Today", icon: Home },
  { href: "/capture", label: "Capture", icon: Camera },
  { href: "/followups", label: "Follow-ups", icon: ClipboardList },
  { href: "/surgery", label: "Surgery", icon: Activity },
  { href: "/records", label: "Records", icon: Sheet, desktopOnly: true },
  { href: "/patients", label: "Patients", icon: Users, desktopOnly: true },
  { href: "/care-planner", label: "Care planner", icon: Stethoscope, desktopOnly: true },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings, desktopOnly: true },
];

export function NavLinks({ variant }: { variant: "side" | "bottom" }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  if (variant === "bottom") {
    return (
      <ul className="grid grid-cols-5">
        {LINKS.filter((l) => !l.desktopOnly).map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(href) ? "text-brand font-semibold" : "text-slate-500"}`}
            >
              <Icon size={20} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="space-y-1 px-3">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
              active(href) ? "bg-brand/10 text-brand font-semibold" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Icon size={18} />
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
