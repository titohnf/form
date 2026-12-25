"use client";

/** Yang dibaca anak sebelum try out SiapTKA dimulai. */
export interface PembukaSiapTka {
  judul: string;
  isi: string;
  tombol: string;
}

/**
 * Layar "Siap?" untuk Try Out 1, 2, dan 3 SiapTKA, menggantikan halaman konfirmasi. Menekan tombolnya memulai waktu dan
 * membuka layar penuh. Bila gagal dimulai, penyebabnya tampil tepat di atas tombol.
 */
export default function SiapSiapTka({ p, jumlahSoal, menit, penguji, galat, memulai, onMulai, onNanti }: { p: PembukaSiapTka; jumlahSoal: number; menit: number | null; penguji: boolean; galat: string | null; memulai: boolean; onMulai: () => void; onNanti: () => void }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-100 text-slate-900">
      <div className="mx-auto flex min-h-full max-w-xl flex-col">
        <main className="flex flex-1 flex-col items-center px-4 pb-6 pt-8 text-center">
          <svg width="112" height="112" viewBox="0 0 136 136" aria-hidden="true" className="shrink-0">
            <g transform="rotate(-6 62 68)">
              <rect x="24" y="20" width="76" height="102" rx="12" fill="#a9c8f5" />
              <rect x="24" y="14" width="76" height="102" rx="12" fill="#fff" />
              <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M36 38l5 5 9-10M36 63l5 5 9-10" stroke="#2fd08a" strokeWidth="6" />
                <circle cx="43" cy="90" r="6" stroke="#cad5e2" strokeWidth="4" />
                <path d="M60 39h27M60 64h27M60 90h14" stroke="#cad5e2" strokeWidth="6" />
              </g>
            </g>
            <g transform="translate(78 114) rotate(-48)">
              <path d="M0 0L17-9V9Z" fill="#ffe2b8" />
              <path d="M0 0L7-3.7V3.7Z" fill="#0f172b" />
              <rect x="17" y="-9" width="42" height="18" fill="#ffd02e" />
              <rect x="59" y="-9" width="6" height="18" fill="#cad5e2" />
              <path d="M65-9h4a7 7 0 0 1 7 7v4a7 7 0 0 1-7 7h-4Z" fill="#ff8fb1" />
            </g>
          </svg>
          <h1 className="mt-3 text-[2rem] font-black leading-[38px]">{p.judul}</h1>
          <p className="mt-2 text-base leading-6 text-slate-700">{p.isi}</p>
          <p className="mt-3.5 flex gap-2 text-sm font-extrabold leading-[22px] text-[#0f2344]">
            <span className="rounded-full bg-[#fdb913] px-3 py-0.5">{jumlahSoal} soal</span>
            {menit && <span className="rounded-full bg-[#fdb913] px-3 py-0.5">{menit} menit</span>}
          </p>
          <section className="mt-5 w-full rounded-2xl border-2 border-slate-200 bg-white p-5 text-left">
            <h2 className="text-base font-extrabold">Yang perlu kamu tahu</h2>
            <ul className="mt-2.5 list-disc space-y-2 pl-5 text-base leading-[22px] text-slate-700">
              <li>Soal tampil satu per satu. Kamu bisa kembali ke soal sebelumnya.</li>
              <li>Belum yakin? Tandai dengan Ragu-ragu, lalu cek lagi lewat Daftar soal.</li>
              <li>Tekan gambar untuk memperbesarnya.</li>
              {menit && <li>Waktu berjalan begitu kamu menekan tombol di bawah. Kalau habis, jawabanmu terkirim sendiri.</li>}
              <li>Tetap di halaman soal. Pindah tab atau aplikasi akan dicatat dan bisa dilihat tutor.</li>
            </ul>
          </section>
          {penguji && (
            <p role="note" className="mt-4 w-full rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900">
              <strong className="font-extrabold">Ini akun penguji.</strong> Jadwal tidak berlaku, dan jawabannya tidak dihitung sebagai pengerjaan siswa.
            </p>
          )}
        </main>
        <div className="sticky bottom-0 rounded-t-[28px] border-t-2 border-slate-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-4 text-center">
          {galat ? (
            <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-left text-base leading-[22px] text-red-700">{galat}</p>
          ) : (
            <p className="mb-3 text-base text-slate-600">Siapkan kertas dan pensil, ya.</p>
          )}
          <button type="button" onClick={onMulai} disabled={memulai} className="tebing flex min-h-12 w-full items-center justify-center rounded-xl bg-tera px-5 py-3 text-base font-extrabold text-white disabled:opacity-60">
            {memulai ? "Membuka Soal…" : p.tombol}
          </button>
          <button type="button" onClick={onNanti} disabled={memulai} className="mt-2 flex min-h-11 w-full items-center justify-center text-base font-extrabold text-tera-tua underline underline-offset-4">
            Nanti Saja
          </button>
        </div>
      </div>
    </div>
  );
}
