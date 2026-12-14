import Link from 'next/link';
import { FiArrowUpRight, FiSearch } from 'react-icons/fi';

export default function DrawingExample() {
  return (
    <figure className="min-w-0 border border-cyan-200/20 bg-[#09182b] shadow-2xl">
      <div className="flex items-center gap-3 border-b border-cyan-200/20 bg-white/[0.04] px-4 py-4 sm:px-6">
        <FiSearch className="shrink-0 text-accent-cyan" aria-hidden="true" />
        <span className="text-sm text-white sm:text-base">Standing seam roof at eaves</span>
        <span className="ml-auto text-xs uppercase tracking-widest text-slate-300">Example</span>
      </div>
      <svg viewBox="0 0 560 330" className="block w-full" aria-hidden="true" fill="none" stroke="#a9deec" strokeLinejoin="round">
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" strokeOpacity=".13" />
          </pattern>
          <pattern id="cladding" width="5" height="10" patternUnits="userSpaceOnUse">
            <path d="M0 0V10" strokeOpacity=".32" />
          </pattern>
          <pattern id="seams" width="16" height="160" patternTransform="skewX(44)" patternUnits="userSpaceOnUse">
            <path d="M0 0V160M2 0V160" strokeOpacity=".52" />
          </pattern>
        </defs>
        <rect width="560" height="330" fill="url(#grid)" stroke="none" />
        <g strokeOpacity=".45" strokeWidth=".8">
          <path d="M25 268H535M25 274H535M84 46V294M248 46V294M472 46V294M55 150H503M55 62H503" strokeDasharray="7 4 1 4" />
          <path d="M66 292H491M79 297l10-10m154 10 10-10m214 10 10-10M57 268V62m-5 5 10-10m-10 98 10-10m-10 128 10-10" />
          <path d="M24 24h16m-8-8v16m488-8h16m-8-8v16M24 306h16m-8-8v16m488-8h16m-8-8v16" />
        </g>
        <path d="M84 268V150l82-88 82 88h224v118Z" fill="#10283c" />
        <path d="M84 268V150l82-88 82 88h224v118Z" fill="url(#cladding)" />
        <path d="M166 62h224l90 88H248Z" fill="#16354b" />
        <path d="M166 62h224l90 88H248Z" fill="url(#seams)" />
        <path d="M74 154l92-99 88 94h229v6H251l-85-91-87 94Z" fill="#0e2438" strokeWidth="1.6" />
        <path d="M166 55h226l91 94M392 55l-2 7" strokeWidth="1.6" />
        <path d="M101 258V157l65-70 65 70v101Z" fill="#071625" />
        <path d="M106 255v-96l60-65 60 65v96ZM166 95v161m-30 0V127m60 0v129m-90-94h120m-120 5h120M84 264h388M248 155v109" />
        <path d="M275 184h110v74H275zm130 0h46v74h-46z" fill="#081829" />
        <path d="M279 188h102v66H279zm130 0h38v66h-38zM313 188v66m34 0v-66m-38 0v66m42 0v-66M267 258h193" />
        <path d="M111 211l19-19m-19 27 19-19m62-23-18 18m201 11-18 18m-67 4 18-18" strokeOpacity=".4" />
        <g stroke="#fbbf24" strokeWidth="1.6">
          <circle cx="471" cy="151" r="25" fill="#fbbf24" fillOpacity=".08" />
          <circle cx="471" cy="151" r="3" fill="#fbbf24" />
          <path d="M471 151l45-45V48h-68" />
        </g>
        <text x="449" y="40" fill="#fbbf24" stroke="none" fontSize="15" fontFamily="monospace">A–502</text>
      </svg>
      <figcaption className="border-t border-cyan-200/20 px-4 py-4 sm:px-6">
        <p className="text-xs tracking-widest text-slate-300">FICTIONAL DRAWING · A–502 · REV C</p>
        <Link href="/services/technical-detail-search#demo" className="mt-1 flex min-h-11 items-center justify-between gap-3 font-semibold text-accent-cyan hover:underline">
          Try the drawing search <FiArrowUpRight aria-hidden="true" />
        </Link>
      </figcaption>
    </figure>
  );
}
