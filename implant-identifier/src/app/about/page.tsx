import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/brand";

export const metadata: Metadata = { title: "How it works" };

const REFS = [
  "Gruen TA, McNeice GM, Amstutz HC. “Modes of failure” of cemented stem-type femoral components. Clin Orthop Relat Res 1979;(141):17-27.",
  "DeLee JG, Charnley J. Radiological demarcation of cemented sockets in total hip replacement. Clin Orthop Relat Res 1976;(121):20-32.",
  "Harris WH, McCarthy JC, O'Neill DA. Femoral component loosening using contemporary techniques of femoral cement fixation. J Bone Joint Surg Am 1982;64:1063-7.",
  "Hodgkinson JP, Shelley P, Wroblewski BM. The correlation between the roentgenographic appearance and operative findings at the bone-cement junction of the socket in Charnley low friction arthroplasties. Clin Orthop Relat Res 1988;(228):105-9.",
  "Engh CA, Massin P, Suthers KE. Roentgenographic assessment of the biologic fixation of porous-surfaced femoral components. Clin Orthop Relat Res 1990;(257):107-28.",
  "Ewald FC. The Knee Society total knee arthroplasty roentgenographic evaluation and scoring system. Clin Orthop Relat Res 1989;(248):9-12.",
  "Meneghini RM, Mont MA, Backstein DB, et al. Development of a modern Knee Society radiographic evaluation system and methodology for total knee arthroplasty. J Arthroplasty 2015;30:2311-4.",
  "Parvizi J, Tan TL, Goswami K, et al. The 2018 definition of periprosthetic hip and knee infection: an evidence-based and validated criteria. J Arthroplasty 2018;33:1309-1314.e2.",
];

export default function About() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 pb-24 pt-6 text-sm leading-relaxed">
      <Link href="/" className="text-gray-400 underline">← Back</Link>
      <h1 className="text-2xl font-semibold">{BRAND.name} {BRAND.version} — how it works</h1>
      <p>{BRAND.description}</p>

      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">What it measures</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li><b>Metal.</b> The implant is the brightest material on the film. You tap it; the app finds every connected pixel brighter than the bone (threshold adjustable).</li>
          <li><b>Zones.</b> From the implant&apos;s shape the app lays out the zones: Gruen 1–7 (AP) and 8–14 (lateral) for the femoral stem, DeLee–Charnley I–III for the cup, plateau and keel zones for the tibial component, and zones around a bone point you tap for the femoral knee component and the patella.</li>
          <li><b>Radiolucent lines.</b> In each zone, short lines are sampled outward from the implant (or cement) edge. A band darker than the surrounding bone, before bone resumes, is a radiolucent line; its width is measured in pixels.</li>
          <li><b>Millimetres.</b> Pixels become millimetres from the scale or calibration marker on the film, corrected by the magnification factor you enter. If only one film has a scale, the other is matched through the implant&apos;s own size (it does not change between films).</li>
          <li><b>Change over time.</b> The baseline and current films are compared zone by zone; bony landmarks you tap on both AP films give subsidence or cup migration.</li>
          <li><b>Classification.</b> Results are graded with the published systems below. When a component falls above the lowest category, the infection work-up is highlighted.</li>
        </ol>
      </section>

      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Default thresholds</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Radiolucent line wider than 2 mm is significant.</li>
          <li>Widening by more than 1 mm between the two films is progressive.</li>
          <li>Cup migration more than 5 mm, or change of inclination more than 5°.</li>
          <li>Stem or tibial subsidence more than 5 mm.</li>
        </ul>
      </section>

      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Films</h2>
        <p>Hip: AP pelvis or hip AP, plus a lateral. Knee: AP and lateral, plus a patella skyline when the patella is resurfaced. Use the whole film with its scale or calibration marker in view. Total, revision and hemiarthroplasty hips and total, revision and unicondylar knees are supported.</p>
      </section>

      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Privacy and where it runs</h2>
        <p>Every film is processed inside the browser. Nothing is uploaded: the page is only allowed to talk to its own origin, and X-rays are never stored. The same build runs on a phone (install it from the browser menu), on DocSphere&apos;s cloud, or on a hospital&apos;s own server — it is a set of static files that any web server can host, so it can sit inside a hospital network with no internet access.</p>
      </section>

      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Intended use</h2>
        <p>Decision support for orthopaedic surgeons reviewing serial radiographs of hip and knee arthroplasty. It reports measurements and classification categories; it does not make a diagnosis. The surgeon confirms every zone on the films and correlates with the clinical picture and the infection work-up.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">References</h2>
        <ol className="list-decimal space-y-1 pl-5 text-gray-300">{REFS.map((r) => <li key={r}>{r}</li>)}</ol>
      </section>
    </main>
  );
}
