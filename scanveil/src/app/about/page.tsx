import Link from "next/link";
import { BRAND } from "@/brand";

export const metadata = { title: "How it protects patients" };

export default function About() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 text-sm leading-relaxed text-white/80">
      <Link href="/" className="text-white/60 underline">← Back</Link>
      <h1 className="text-2xl font-semibold text-white">How {BRAND.name} protects patients</h1>
      <section className="space-y-2">
        <h2 className="font-semibold text-white">Your image never leaves your device</h2>
        <p>Cropping, text detection and redaction all run inside your browser. The app is not allowed to send data to any other server (its security policy blocks it), and it works with the internet switched off.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-white">What it removes</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Background</strong> around the film or screen — crop and straighten.</li>
          <li><strong>Burned-in text</strong> — names, IDs, dates, hospital names are painted solid black (not blurred, which can be reversed). Side and view markers (L, R, AP, LAT) and measurements are kept.</li>
          <li><strong>Hidden photo data</strong> — the saved file is rebuilt from pixels only, so GPS location, camera details and original dates are gone. The file name is random.</li>
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-white">What you still need to check</h2>
        <p>Automatic detection is not perfect. Before sharing, look for faces, tattoos, jewellery, unusual implants, handwriting, or anything else that could identify the patient — and get consent where your regulator requires it.</p>
      </section>
    </main>
  );
}
