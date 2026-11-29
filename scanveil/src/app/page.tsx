import Link from "next/link";
import { BRAND } from "@/brand";
import { Studio } from "@/components/studio";

export default function Home() {
  return (
    <>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element -- static icon in a static export */}
          <img src="/icons/icon-192.png" alt="" width={28} height={28} className="rounded-lg" />
          {BRAND.name}
        </Link>
        <Link href="/about" className="text-sm text-white/60 hover:text-white">How it protects patients</Link>
      </header>
      <Studio />
    </>
  );
}
