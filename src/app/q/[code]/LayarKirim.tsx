"use client";

import type { CSSProperties, ReactNode } from "react";

/** Keadaan sesudah jawaban try out dikirim: sedang dinilai, terkirim sendiri karena waktu habis, atau belum terkirim. */
export type KeadaanKirim = { jenis: "menilai" } | { jenis: "habis"; dijawab: number; total: number; lanjut: () => void } | { jenis: "belum"; kirimLagi: () => void };

const HURUF: CSSProperties = { fontFamily: "'Nunito', system-ui, sans-serif" };

function Lingkaran({ siapTka, children }: { siapTka: boolean; children: ReactNode }) {
  return <div className={`relative flex h-40 w-40 items-center justify-center rounded-full ${siapTka ? "bg-slate-200" : "bg-blue-50"}`}>{children}</div>;
}

/** Layar penuh dengan satu pesan dan paling banyak satu tombol, menutupi soal yang sudah tidak bisa diubah. */
export default function LayarKirim({ k, siapTka = false }: { k: KeadaanKirim; /** Paket SiapTKA: latar abu muda. Try out bimbel tetap putih. */ siapTka?: boolean }) {
  const tombol = k.jenis === "habis" ? { teks: "Lihat Hasilku", aksi: k.lanjut } : k.jenis === "belum" ? { teks: "Kirim Lagi", aksi: k.kirimLagi } : null;
  return (
    <div role={k.jenis === "belum" ? "alert" : "status"} className={`fixed inset-0 z-[100] flex flex-col overflow-y-auto text-slate-900 ${siapTka ? "bg-slate-100" : "bg-white"}`} style={HURUF}>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-7 py-10 text-center">
        {k.jenis === "menilai" && (
          <>
            <Lingkaran siapTka={siapTka}>
              <span className="absolute inset-0 animate-spin rounded-full border-[8px] border-transparent border-t-[#0060f0] motion-reduce:animate-none" aria-hidden="true" />
              <svg width="104" height="104" viewBox="0 0 136 136" aria-hidden="true">
                <g transform="rotate(-6 62 68)">
                  <rect x="24" y="20" width="76" height="102" rx="12" fill="#a9c8f5" />
                  <rect x="24" y="14" width="76" height="102" rx="12" fill="#fff" />
                  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M36 38l5 5 9-10M36 63l5 5 9-10" stroke="#2fd08a" strokeWidth="6" />
                    <circle cx="43" cy="90" r="6" stroke="#cad5e2" strokeWidth="4" />
                    <path d="M60 39h27M60 64h27M60 90h14" stroke="#cad5e2" strokeWidth="6" />
                  </g>
                </g>
              </svg>
            </Lingkaran>
            <h1 className="mt-7 text-2xl font-extrabold">Menilai jawabanmu…</h1>
            <p className="mt-2 text-base text-slate-600">Sebentar ya, jangan tutup halaman ini.</p>
          </>
        )}
        {k.jenis === "habis" && (
          <>
            <Lingkaran siapTka={siapTka}>
              <svg width="92" height="92" viewBox="0 0 92 92" fill="none" aria-hidden="true">
                <circle cx="46" cy="50" r="34" fill="#fff" stroke="#0060f0" strokeWidth="7" />
                <path d="M46 31v19h-15" stroke="#0f172b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M36 7h20" stroke="#0060f0" strokeWidth="7" strokeLinecap="round" />
                <circle cx="46" cy="50" r="4.5" fill="#fbbf24" />
              </svg>
            </Lingkaran>
            <h1 className="mt-7 text-[1.625rem] font-extrabold leading-tight">Waktunya habis</h1>
            <p className="mt-2.5 text-[1.0625rem] leading-relaxed text-slate-700">
              Jawabanmu sudah terkirim sendiri. {k.dijawab} dari {k.total} soal sempat kamu jawab.
            </p>
            {k.dijawab < k.total && <p className="mt-2.5 text-[1.0625rem] leading-relaxed text-slate-700">Soal yang kosong dihitung belum tepat.</p>}
          </>
        )}
        {k.jenis === "belum" && (
          <>
            <Lingkaran siapTka={siapTka}>
              <svg width="104" height="92" viewBox="0 0 104 92" fill="none" aria-hidden="true">
                <path d="M28 66a19 19 0 0 1-2-37.8A27 27 0 0 1 78 33a17 17 0 0 1 0 33Z" fill="#fff" stroke="#0060f0" strokeWidth="7" strokeLinejoin="round" />
                <path d="M18 82 88 12" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
                <path d="M18 82 88 12" stroke="#f59e0b" strokeWidth="6" strokeLinecap="round" />
              </svg>
            </Lingkaran>
            <h1 className="mt-7 text-[1.625rem] font-extrabold leading-tight">Jawabanmu belum terkirim</h1>
            <p className="mt-2.5 text-[1.0625rem] leading-relaxed text-slate-700">Internetnya terputus. Tenang, semua jawabanmu tersimpan di perangkat ini.</p>
            <ul className="mt-3.5 list-disc pl-5 text-left text-base leading-relaxed text-slate-700">
              <li>Jangan tutup halaman ini.</li>
              <li>Sambungkan internet, lalu kirim lagi.</li>
            </ul>
          </>
        )}
      </div>
      {tombol && (
        <div className="sticky bottom-0 border-t-2 border-slate-200 bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
          <button type="button" onClick={tombol.aksi} className="mx-auto flex min-h-[52px] w-full max-w-xl items-center justify-center rounded-xl bg-[#0060f0] text-lg font-extrabold text-white shadow-[0_4px_0_#0048b8] active:translate-y-[3px] active:shadow-[0_1px_0_#0048b8]">
            {tombol.teks}
          </button>
        </div>
      )}
    </div>
  );
}
