"use client";

import { useEffect, useRef, useState } from "react";
import type { Simpul } from "@/lib/analisis-kompetensi";
import IsiSoal from "@/lib/isi-soal";

/** Data satu try out yang sudah dihitung di server; semuanya bisa diserialkan. */
/** Satu soal beserta jawaban siswa dan kuncinya (kunci null bila masih ditinjau). */
export interface Butir {
  nomor: number;
  tipe: string;
  prompt: string;
  opsi: unknown;
  jawaban: unknown;
  kunci: unknown;
  ditinjau: boolean;
  kunciResmi?: boolean;
  sumber?: string | null;
  skor: number;
  bobot: number;
}

export interface RingkasanPaket {
  id: string;
  judul: string;
  dikirim: string;
  tanggal: string;
  nilai: number;
  skor: number;
  skorMaks: number;
  jumlahPeserta: number;
  /** Banyak soal yang kuncinya masih diverifikasi (kunci belum ditampilkan). */
  soalDitinjau: number;
  rataNilai: number | null;
  /** Perkiraan rata-rata nasional (0–100), null bila datanya tidak tersedia. */
  nasionalNilai: number | null;
  /** Capaian tiap indikator (belum digabung), untuk menemukan yang salah berulang antar-try out. */
  indikator: { nama: string; persen: number; nomorSoal: number[]; jumlahSoal: number }[];
  butir: Butir[];
  pohon: Simpul[];
  terlemah: Simpul[];
  terkuat: Simpul[];
  jumlahSoal: number;
  jumlahBerpeta: number;
  pesanWa: string;
}

const f = (n: number, d = 0) => n.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });

/** "Try Out TKA Matematika SD Kelas 6 (Simulasi Paket 1)" → { nama, ket }. */
function pecahJudul(judul: string) {
  const bersih = judul.replace(/^Try Out TKA\s+/i, "");
  const m = bersih.match(/^(.*?)\s*\((.*)\)\s*$/);
  return m ? { nama: m[1], ket: m[2] } : { nama: bersih, ket: "Paket kisi-kisi" };
}

/** Warna menurut capaian: merah = perlu perhatian, kuning = cukup, hijau = kuat. */
function warna(p: number) {
  if (p < 50) return { bar: "bg-rose-500", teks: "text-rose-700", latar: "bg-rose-50", label: "Perlu diperkuat" };
  if (p < 75) return { bar: "bg-amber-500", teks: "text-amber-700", latar: "bg-amber-50", label: "Cukup" };
  return { bar: "bg-emerald-500", teks: "text-emerald-700", latar: "bg-emerald-50", label: "Kuat" };
}

/** Kategori nilai TKA: 85–100 Istimewa, 70–84 Baik, 55–69 Memadai, 0–54 Kurang (menurut angka yang tampil, dibulatkan). */
function kategoriTka(nilai: number) {
  const n = Math.round(nilai);
  if (n >= 85) return { label: "Istimewa", teks: "text-emerald-700", latar: "bg-emerald-50", berikut: null as null | { label: string; selisih: number } };
  if (n >= 70) return { label: "Baik", teks: "text-sky-700", latar: "bg-sky-50", berikut: { label: "Istimewa", selisih: 85 - n } };
  if (n >= 55) return { label: "Memadai", teks: "text-amber-700", latar: "bg-amber-50", berikut: { label: "Baik", selisih: 70 - n } };
  return { label: "Kurang", teks: "text-rose-700", latar: "bg-rose-50", berikut: { label: "Memadai", selisih: 55 - n } };
}

const TINGKAT_KALIMAT: Record<string, string> = {
  Istimewa: "sangat kuat",
  Baik: "sudah baik",
  Memadai: "cukup memadai",
  Kurang: "masih perlu banyak penguatan",
};

function Cincin({ nilai, ukuran = 112 }: { nilai: number; ukuran?: number }) {
  const r = ukuran / 2 - 9;
  const keliling = 2 * Math.PI * r;
  const w = warna(nilai);
  const stroke = nilai < 50 ? "#f43f5e" : nilai < 75 ? "#f59e0b" : "#10b981";
  return (
    <div className="relative shrink-0" style={{ width: ukuran, height: ukuran }}>
      <svg width={ukuran} height={ukuran} className="-rotate-90">
        <circle cx={ukuran / 2} cy={ukuran / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth="9" />
        <circle
          cx={ukuran / 2}
          cy={ukuran / 2}
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={keliling}
          strokeDashoffset={keliling * (1 - Math.min(100, Math.max(0, nilai)) / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-3xl font-bold leading-none ${w.teks}`}>{f(nilai, 0)}</span>
        <span className="mt-1 text-[11px] text-gray-500">dari 100</span>
      </div>
    </div>
  );
}

/* ===== Soal, jawaban siswa, dan kunci ===== */

function Tanda({ kelas, children }: { kelas: string; children: React.ReactNode }) {
  return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${kelas}`}>{children}</span>;
}

/** Satu pilihan jawaban: ditandai bila dipilih siswa dan/atau kunci. */
function Pilihan({ teks, dipilih, kunci, tampilKunci }: { teks: string; dipilih: boolean; kunci: boolean; tampilKunci: boolean }) {
  const benar = tampilKunci && kunci;
  const salah = tampilKunci && dipilih && !kunci;
  return (
    <li
      className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
        benar ? "border-emerald-300 bg-emerald-50" : salah ? "border-rose-300 bg-rose-50" : dipilih ? "border-[#2a6ab5]/40 bg-blue-50" : "border-gray-200 bg-white"
      }`}
    >
      <span className="min-w-0 flex-1 text-gray-900">
        <IsiSoal text={teks} />
      </span>
      <span className="flex shrink-0 gap-1">
        {dipilih && <Tanda kelas={salah ? "bg-rose-600 text-white" : benar ? "bg-emerald-600 text-white" : "bg-[#1b4f94] text-white"}>Jawabanmu</Tanda>}
        {benar && !dipilih && <Tanda kelas="bg-emerald-100 text-emerald-800">Kunci</Tanda>}
        {benar && dipilih && <Tanda kelas="bg-emerald-100 text-emerald-800">Kunci</Tanda>}
      </span>
    </li>
  );
}

function SoalKartu({ b, sembunyikanJudul }: { b: Butir; sembunyikanJudul?: boolean }) {
  const opsi = (b.opsi ?? {}) as { choices?: string[]; statements?: string[]; answer_labels?: string[]; statement_label?: string };
  const tampilKunci = !b.ditinjau && b.kunci !== null && b.kunci !== undefined;
  const tidakDijawab = b.jawaban === null || b.jawaban === undefined || (Array.isArray(b.jawaban) && b.jawaban.length === 0);
  const status = !tampilKunci ? null : b.skor >= b.bobot - 1e-9 ? "benar" : b.skor <= 0 ? "salah" : "sebagian";

  let isi: React.ReactNode = null;
  if (b.tipe === "mcq_single") {
    isi = (
      <ul className="space-y-2">
        {(opsi.choices ?? []).map((c, i) => (
          <Pilihan key={i} teks={c} dipilih={b.jawaban === c} kunci={b.kunci === c} tampilKunci={tampilKunci} />
        ))}
      </ul>
    );
  } else if (b.tipe === "mcq_multi") {
    const dip = Array.isArray(b.jawaban) ? (b.jawaban as string[]) : [];
    const kun = Array.isArray(b.kunci) ? (b.kunci as string[]) : [];
    const tepat = dip.filter((d) => kun.includes(d)).length;
    const keliru = dip.length - tepat;
    const kurang = kun.length - tepat;
    const rincian = [
      `Kunci ada ${kun.length}`,
      dip.length === 0 ? "kamu belum memilih" : `kamu memilih ${dip.length}, ${tepat} tepat`,
      keliru > 0 ? `${keliru} pilihan keliru` : null,
      kurang > 0 ? `kurang ${kurang} kunci` : null,
    ].filter(Boolean).join(", ");
    isi = (
      <>
        <p className="mb-2 text-xs text-gray-500">Pilih lebih dari satu jawaban.</p>
        {tampilKunci && status !== "benar" && (
          <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {rincian}. Soal ini bernilai penuh hanya bila semua kunci dipilih dan tidak ada pilihan yang keliru.
          </p>
        )}
        <ul className="space-y-2">
          {(opsi.choices ?? []).map((c, i) => (
            <Pilihan key={i} teks={c} dipilih={dip.includes(c)} kunci={kun.includes(c)} tampilKunci={tampilKunci} />
          ))}
        </ul>
      </>
    );
  } else if (b.tipe === "statement_grid") {
    const label = opsi.answer_labels && opsi.answer_labels.length >= 2 ? opsi.answer_labels : ["Benar", "Salah"];
    const dip = Array.isArray(b.jawaban) ? (b.jawaban as boolean[]) : [];
    const kun = ((b.kunci as { answers?: boolean[] } | null)?.answers ?? []) as boolean[];
    const nama = (v: boolean | undefined) => (v === undefined || v === null ? "Tidak dijawab" : v ? label[0] : label[1]);
    isi = (
      <ul className="space-y-2">
        {(opsi.statements ?? []).map((s, i) => {
          const cocok = tampilKunci && dip[i] !== undefined && dip[i] === kun[i];
          const keliru = tampilKunci && dip[i] !== undefined && dip[i] !== kun[i];
          return (
            <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${cocok ? "border-emerald-300 bg-emerald-50" : keliru ? "border-rose-300 bg-rose-50" : "border-gray-200 bg-white"}`}>
              <div className="text-gray-900">
                <IsiSoal text={s} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Tanda kelas={keliru ? "bg-rose-600 text-white" : cocok ? "bg-emerald-600 text-white" : "bg-[#1b4f94] text-white"}>Jawabanmu: {nama(dip[i])}</Tanda>
                {tampilKunci && <Tanda kelas="bg-emerald-100 text-emerald-800">Kunci: {nama(kun[i])}</Tanda>}
              </div>
            </li>
          );
        })}
      </ul>
    );
  } else {
    isi = <p className="text-sm text-gray-500">Tipe soal ini belum bisa ditampilkan.</p>;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        {sembunyikanJudul ? <span /> : <p className="text-sm font-semibold text-gray-900">Soal no. {b.nomor}</p>}
        {status === "benar" && <Tanda kelas="bg-emerald-100 text-emerald-800">Benar</Tanda>}
        {status === "salah" && <Tanda kelas="bg-rose-100 text-rose-800">Salah</Tanda>}
        {status === "sebagian" && <Tanda kelas="bg-amber-100 text-amber-800">Sebagian benar</Tanda>}
        {tidakDijawab && <Tanda kelas="bg-gray-100 text-gray-700">Tidak dijawab</Tanda>}
      </div>
      <div className="mt-2 text-sm leading-relaxed text-gray-900">
        <IsiSoal text={b.prompt} />
      </div>
      <div className="mt-3">{isi}</div>
      {!tampilKunci && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">Kunci jawaban soal ini sedang diverifikasi, jadi belum ditampilkan.</p>}
      {(b.sumber || tampilKunci) && (
        <dl className="mt-3 space-y-0.5 border-t border-gray-100 pt-3 text-xs text-gray-500">
          {b.sumber && (
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-medium text-gray-600">Sumber soal:</dt>
              <dd>{b.sumber}</dd>
            </div>
          )}
          {tampilKunci && (
            <div className="flex gap-1.5">
              <dt className="shrink-0 font-medium text-gray-600">Kunci jawaban:</dt>
              <dd>{b.kunciResmi ? "Kunci resmi Pusat Asesmen Pendidikan" : "Disusun dan diperiksa tim Tera"}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

/** Tombol yang membuka pop up berisi soal, jawaban siswa, dan kunci. Bisa beberapa try out sekaligus. */
function LihatSoal({ kelompok, topik }: { kelompok: { label?: string; butir: Butir[] }[]; topik?: string }) {
  const daftar = kelompok.flatMap((k) => k.butir.map((b) => ({ label: k.label, b })));
  const [buka, setBuka] = useState(false);
  const [idx, setIdx] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const isi = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (buka && !d.open) d.showModal();
    if (!buka && d.open) d.close();
  }, [buka]);
  useEffect(() => {
    isi.current?.scrollTo({ top: 0 });
  }, [idx, buka]);

  if (daftar.length === 0) return null;
  const sekarang = daftar[Math.min(idx, daftar.length - 1)];
  const tombol = "rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 disabled:opacity-40";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIdx(0);
          setBuka(true);
        }}
        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#1b4f94] underline"
      >
        Lihat soal dan jawaban ({daftar.length})
      </button>
      <dialog
        ref={dialog}
        onClose={() => setBuka(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setBuka(false);
        }}
        className="m-auto h-[100dvh] w-full max-w-2xl overflow-hidden rounded-none bg-white p-0 shadow-2xl backdrop:bg-black/50 sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
      >
        {buka && (
          <div className="flex h-full max-h-[100dvh] flex-col sm:max-h-[90vh]">
            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3">
              <div className="min-w-0">
                {topik && (
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Topik yang diuji</p>
                )}
                {topik && <p className="mt-0.5 text-sm font-semibold leading-snug text-gray-900">{topik}</p>}
                <p className={`text-xs text-gray-600 ${topik ? "mt-1" : "text-sm font-semibold text-gray-900"}`}>
                  {sekarang.label ? `${sekarang.label} · ` : ""}Soal no. {sekarang.b.nomor}
                  {daftar.length > 1 && <span className="ml-1.5 text-gray-500">({idx + 1} dari {daftar.length})</span>}
                </p>
              </div>
              <button type="button" onClick={() => setBuka(false)} aria-label="Tutup" className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div ref={isi} className="min-h-0 flex-1 overflow-y-auto p-4">
              <SoalKartu b={sekarang.b} sembunyikanJudul />
            </div>
            {daftar.length > 1 && (
              <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
                <button type="button" className={tombol} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
                  Sebelumnya
                </button>
                <button type="button" className={tombol} disabled={idx >= daftar.length - 1} onClick={() => setIdx(idx + 1)}>
                  Berikutnya
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

/** Batang capaian: isi menurut warna capaian, garis putus-putus oranye = acuan nasional, garis abu-abu = rata-rata peserta lain. */
function Batang({ s, tinggi = "h-2.5" }: { s: Simpul; tinggi?: string }) {
  const p = Math.min(100, Math.max(0, s.persen ?? 0));
  return (
    <div className={`relative ${tinggi} rounded-full bg-gray-100`}>
      <div className={`${tinggi} rounded-full ${warna(p).bar}`} style={{ width: `${p}%` }} />
      {s.pembanding !== null && (
        <span
          className="absolute top-0 h-full w-0.5 -translate-x-1/2 rounded bg-slate-500"
          style={{ left: `${Math.min(100, Math.max(0, s.pembanding))}%` }}
          title={`Rata-rata peserta lain ${f(s.pembanding)}%`}
        />
      )}
      {s.nasional !== null && (
        <span
          className="absolute -top-1 h-[calc(100%+8px)] w-0.5 -translate-x-1/2"
          style={{ left: `${Math.min(100, Math.max(0, s.nasional))}%`, background: "repeating-linear-gradient(to bottom, #d97706 0 3px, transparent 3px 5px)" }}
          title={`Nasional ${f(s.nasional)}%`}
        />
      )}
    </div>
  );
}

function Keterangan({ s }: { s: Simpul }) {
  return (
    <p className="mt-1.5 text-xs text-gray-500">
      {s.jumlahSoal} soal · no. {s.nomorSoal.join(", ")}
      {s.nasional !== null && <> · nasional {f(s.nasional)}%</>}
      {s.pembanding !== null && <> · rata-rata peserta {f(s.pembanding)}%</>}
    </p>
  );
}

/** Satu baris pohon; yang punya anak bisa dibuka. Tingkat paling atas tampil sebagai kartu. */
function Baris({ s, dalam, induk, butir }: { s: Simpul; dalam: number; induk?: string; butir?: Butir[] }) {
  const p = s.persen ?? 0;
  const w = warna(p);
  // Butir paling bawah yang namanya sama dengan induknya diberi judul nomor soal, supaya tidak tampak berulang.
  const judul = s.anak.length === 0 && induk === s.nama ? `Soal no. ${s.nomorSoal.join(", ")}` : s.nama;
  const kepala = (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className={`text-sm text-gray-900 ${dalam === 0 ? "font-semibold" : "font-medium"}`}>{judul}</p>
        <p className={`shrink-0 text-sm font-semibold ${w.teks}`}>{f(p)}%</p>
      </div>
      <div className="mt-2">
        <Batang s={s} tinggi={dalam === 0 ? "h-3" : "h-2"} />
      </div>
      <Keterangan s={s} />
    </div>
  );

  if (s.anak.length === 0) {
    return (
      <div className={dalam === 0 ? "rounded-xl border border-gray-200 bg-white p-4" : "py-3"}>
        {kepala}
        {butir && <LihatSoal topik={s.nama} kelompok={[{ butir: butir.filter((x) => s.nomorSoal.includes(x.nomor)) }]} />}
      </div>
    );
  }
  return (
    <details className={`group ${dalam === 0 ? "rounded-xl border border-gray-200 bg-white" : ""}`}>
      <summary className={`flex cursor-pointer list-none items-start gap-3 ${dalam === 0 ? "p-4" : "py-3"} [&::-webkit-details-marker]:hidden`}>
        {kepala}
        <svg
          viewBox="0 0 20 20"
          className="mt-0.5 h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className={`divide-y divide-gray-100 border-l-2 border-gray-100 pl-4 ${dalam === 0 ? "mx-4 mb-3" : "ml-1"}`}>
        {s.anak.map((a) => (
          <Baris key={a.kunci} s={a} dalam={dalam + 1} induk={s.nama} butir={butir} />
        ))}
      </div>
    </details>
  );
}

/** "8 peserta" atau "7–8 peserta": jumlah pembanding di balik garis rata-rata. */
function ketPeserta(titik: RingkasanPaket[]) {
  const n = titik.map((t) => t.jumlahPeserta);
  const a = Math.min(...n);
  const b = Math.max(...n);
  return a === b ? `${a} peserta` : `${a}–${b} peserta`;
}

function Legenda() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> di bawah 50%
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> 50–74%
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> 75% ke atas
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3.5 w-0.5" style={{ background: "repeating-linear-gradient(to bottom, #d97706 0 3px, transparent 3px 5px)" }} /> perkiraan rata-rata nasional
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3.5 w-0.5 rounded bg-slate-500" /> rata-rata peserta lain
      </span>
    </div>
  );
}


/** Grafik garis nilai per mapel dari try out pertama ke terakhir: garis penuh = nilai siswa, putus-putus = rata-rata peserta. */
function TrenMapel({ nama, titik, onPilih, children }: { nama: string; titik: RingkasanPaket[]; onPilih: (id: string) => void; children?: React.ReactNode }) {
  const W = 300;
  const H = 190;
  const kiri = 36;
  const kanan = 24;
  const atas = 22;
  const bawah = 42;
  const lebar = W - kiri - kanan;
  const tinggi = H - atas - bawah;
  const jarak = 18; // ruang antara sumbu dan titik pertama/terakhir, supaya label nilai tidak menimpa angka sumbu
  const x = (i: number) => (titik.length === 1 ? kiri + lebar / 2 : kiri + jarak + ((lebar - 2 * jarak) * i) / (titik.length - 1));
  // Sumbu menyesuaikan sebaran nilai (rentang minimal 30 poin) supaya naik-turunnya terlihat, bukan selalu 0–100.
  const semua = titik.flatMap((t) => [t.nilai, ...(t.rataNilai !== null ? [t.rataNilai] : []), ...(t.nasionalNilai !== null ? [t.nasionalNilai] : [])]);
  let bawahY = Math.max(0, Math.floor((Math.min(...semua) - 10) / 10) * 10);
  let atasY = Math.min(100, Math.ceil((Math.max(...semua) + 10) / 10) * 10);
  if (atasY - bawahY < 30) {
    bawahY = Math.max(0, atasY - 30);
    atasY = Math.min(100, bawahY + 30);
  }
  const y = (v: number) => atas + tinggi * (1 - (Math.min(atasY, Math.max(bawahY, v)) - bawahY) / (atasY - bawahY));
  const tick = [bawahY, (bawahY + atasY) / 2, atasY];

  const rataNilaiSiswa = titik.reduce((a, t) => a + t.nilai, 0) / titik.length;
  const awal = titik[0].nilai;
  const akhir = titik[titik.length - 1].nilai;
  const selisih = akhir - awal;
  const arah = titik.length < 2 ? "satu" : Math.abs(selisih) < 0.05 ? "tetap" : selisih > 0 ? "naik" : "turun";
  // Satu warna untuk nilai siswa di semua mapel; naik atau turun ditunjukkan lencana di kanan atas.
  const warnaGaris = "#2a6ab5";
  const garis = titik.map((t, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(t.nilai)}`).join(" ");
  const adaRata = titik.filter((t) => t.rataNilai !== null);
  const garisRata = adaRata.map((t, i) => `${i === 0 ? "M" : "L"}${x(titik.indexOf(t))},${y(t.rataNilai as number)}`).join(" ");

  const adaNas = titik.filter((t) => t.nasionalNilai !== null);
  const garisNas = adaNas.map((t, i) => `${i === 0 ? "M" : "L"}${x(titik.indexOf(t))},${y(t.nasionalNilai as number)}`).join(" ");

  return (
    <div className="space-y-5">
      <div className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-gray-500">
            {titik.length} try out
            {titik.length > 1 && (
              <>
                {" "}· rata-rata nilai <span className="font-semibold text-gray-800">{f(rataNilaiSiswa, 1)}</span>
              </>
            )}
          </p>
        </div>
        {arah === "satu" ? (
          <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">Baru satu try out</span>
        ) : arah === "tetap" ? (
          <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">Tetap</span>
        ) : (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${arah === "naik" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
          >
            {arah === "naik" ? "▲ Naik" : "▼ Turun"} {f(Math.abs(selisih), 1)} poin
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto mt-2 w-full max-w-sm" role="img" aria-label={`Grafik nilai ${nama}`}>
        {tick.map((g, gi) => (
          <g key={g}>
            <line x1={kiri} x2={W - kanan} y1={y(g)} y2={y(g)} stroke="#e5e7eb" strokeDasharray={gi === 1 ? "3 3" : undefined} />
            <text x={kiri - 6} y={y(g) + 3} textAnchor="end" fontSize="11" fill="#9ca3af">
              {f(g, 0)}
            </text>
          </g>
        ))}
        {garisRata && adaRata.length > 1 && <path d={garisRata} fill="none" stroke="#9ca3af" strokeWidth="1.5" strokeDasharray="4 3" />}
        {adaRata.map((t) => (
          <rect key={`r-${t.id}`} x={x(titik.indexOf(t)) - 3} y={y(t.rataNilai as number) - 3} width="6" height="6" fill="#fff" stroke="#9ca3af" strokeWidth="1.5" transform={`rotate(45 ${x(titik.indexOf(t))} ${y(t.rataNilai as number)})`} />
        ))}
        {garisNas && adaNas.length > 1 && <path d={garisNas} fill="none" stroke="#d97706" strokeWidth="1.5" strokeDasharray="1.5 3" strokeLinecap="round" />}
        {adaNas.map((t) => (
          <circle key={`n-${t.id}`} cx={x(titik.indexOf(t))} cy={y(t.nasionalNilai as number)} r="3.5" fill="#d97706" />
        ))}
        {titik.length > 1 && <path d={garis} fill="none" stroke={warnaGaris} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
        {titik.map((t, i) => (
          <g key={t.id} className="cursor-pointer" onClick={() => onPilih(t.id)}>
            <circle cx={x(i)} cy={y(t.nilai)} r="14" fill="transparent" />
            <circle cx={x(i)} cy={y(t.nilai)} r="6" fill="#fff" stroke={warnaGaris} strokeWidth="3" />
            <text x={x(i)} y={y(t.nilai) - 11} textAnchor="middle" fontSize="14" fontWeight="700" fill="#111827">
              {f(t.nilai, 0)}
            </text>
            <text x={x(i)} y={H - 22} textAnchor="middle" fontSize="11" fontWeight="600" fill="#374151">
              {`Try Out ${i + 1}`}
            </text>
            <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="10.5" fill="#9ca3af">
              {t.tanggal}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0 w-4 border-t-[3px]" style={{ borderColor: warnaGaris }} /> nilai siswa
        </span>
        {adaRata.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0 w-4 border-t-2 border-dashed border-gray-400" /> rata-rata peserta lain ({ketPeserta(adaRata)})
          </span>
        )}
        {adaNas.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0 w-4 border-t-2 border-dotted border-amber-600" /> perkiraan rata-rata nasional (hanya soal dari portal TKA)
          </span>
        )}
      </div>
      </div>
      {children}
    </div>
  );
}

/** Topik dianggap "salah" bila capaiannya di try out itu di bawah ini. */
const BATAS_SALAH = 50;

interface TitikLemah {
  nama: string;
  /** Capaian per try out yang menguji indikator ini (urut pengerjaan). */
  per: { id: string; label: string; persen: number; nomorSoal: number[] }[];
}

/** Titik lemah satu mapel: indikator yang salah di SEMUA try out yang mengujinya (minimal dua), plus yang baru salah di try out terakhir. */
function hitungLemah(titik: RingkasanPaket[]) {
  const peta = new Map<string, TitikLemah>();
  titik.forEach((t, i) => {
    const perNama = new Map<string, { skor: number; soal: number; nomor: number[] }>();
    for (const d of t.indikator) {
      const a = perNama.get(d.nama) ?? { skor: 0, soal: 0, nomor: [] };
      a.skor += d.persen * d.jumlahSoal;
      a.soal += d.jumlahSoal;
      a.nomor = [...a.nomor, ...d.nomorSoal];
      perNama.set(d.nama, a);
    }
    for (const [nama, a] of perNama) {
      const e = peta.get(nama) ?? { nama, per: [] };
      e.per.push({ id: t.id, label: `Try Out ${i + 1}`, persen: a.skor / a.soal, nomorSoal: [...new Set(a.nomor)].sort((x, y) => x - y) });
      peta.set(nama, e);
    }
  });
  const rata = (e: TitikLemah) => e.per.reduce((a, x) => a + x.persen, 0) / e.per.length;
  const semua = [...peta.values()];
  const berulang = semua.filter((e) => e.per.length >= 2 && e.per.every((x) => x.persen < BATAS_SALAH)).sort((a, b) => rata(a) - rata(b));
  const terakhir = titik[titik.length - 1].id;
  const baru = semua
    .filter((e) => !berulang.includes(e) && e.per[e.per.length - 1].id === terakhir && e.per[e.per.length - 1].persen < BATAS_SALAH)
    .sort((a, b) => rata(a) - rata(b));
  return { berulang, baru };
}

function gabungLabel(labels: string[]) {
  return labels.length <= 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} dan ${labels[labels.length - 1]}`;
}

/** Daftar indikator yang perlu perhatian, dua tab: salah berulang (dilatih lagi) dan baru salah di try out terakhir (dipantau). */
function PanelLemah({ titik }: { titik: RingkasanPaket[]; onPilih: (id: string) => void }) {
  const { berulang, baru } = hitungLemah(titik);
  const satu = titik.length === 1;
  const [tab, setTab] = useState<"latih" | "pantau">("latih");

  const Butir = ({ e, warnaTitik, ket }: { e: TitikLemah; warnaTitik: string; ket: string }) => (
    <li className="flex gap-2.5">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${warnaTitik}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug text-gray-900">{e.nama}</p>
        <p className="mt-0.5 text-xs text-gray-500">{ket}</p>
        <LihatSoal
          topik={e.nama}
          kelompok={e.per.map((x) => ({
            label: `${x.label}`,
            butir: (titik.find((t) => t.id === x.id)?.butir ?? []).filter((b) => x.nomorSoal.includes(b.nomor)),
          }))}
        />
      </div>
    </li>
  );

  // Satu try out saja: tidak ada pembanding antar try out, cukup satu daftar.
  if (satu) {
    return (
      <div className="min-w-0 border-t border-gray-100 pt-5">
        <p className="text-sm font-semibold text-gray-900">Perlu dilatih lagi</p>
        <p className="mt-0.5 text-xs text-gray-500">Topik yang jawabannya salah di try out ini.</p>
        {baru.length > 0 ? (
          <ul className="mt-3 space-y-3">
            {baru.slice(0, 5).map((e) => (
              <Butir key={e.nama} e={e} warnaTitik="bg-rose-500" ket="Salah di Try Out 1" />
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Tidak ada topik yang salah.</p>
        )}
      </div>
    );
  }

  const daftarTab = [
    { id: "latih" as const, nama: "Perlu dilatih lagi", jumlah: berulang.length },
    { id: "pantau" as const, nama: "Perlu dipantau", jumlah: baru.length },
  ];

  return (
    <div className="min-w-0 border-t border-gray-100 pt-5">
      <div role="tablist" aria-label="Titik lemah" className="flex gap-1.5">
        {daftarTab.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                on ? "border-[#1b4f94] bg-[#1b4f94] text-white" : "border-gray-300 bg-white text-gray-700 hover:border-[#2a6ab5]"
              }`}
            >
              {t.nama}
              <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${on ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"}`}>{t.jumlah}</span>
            </button>
          );
        })}
      </div>

      {tab === "latih" ? (
        <>
          <p className="mt-3 text-xs text-gray-500">Topik yang salah di setiap try out yang menguji.</p>
          {berulang.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {berulang.slice(0, 5).map((e) => (
                <Butir key={e.nama} e={e} warnaTitik="bg-rose-500" ket={`Salah di ${gabungLabel(e.per.map((x) => x.label))}`} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Tidak ada topik yang salah di semua try out. Bagus!</p>
          )}
        </>
      ) : (
        <>
          <p className="mt-3 text-xs text-gray-500">Baru salah di Try Out {titik.length}, belum teruji ulang atau sebelumnya masih benar.</p>
          {baru.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {baru.slice(0, 5).map((e) => {
                const sebelum = e.per.filter((x) => x.label !== `Try Out ${titik.length}` && x.persen >= BATAS_SALAH);
                return (
                  <Butir
                    key={e.nama}
                    e={e}
                    warnaTitik="bg-amber-400"
                    ket={sebelum.length > 0 ? `Benar di ${gabungLabel(sebelum.map((x) => x.label))}, salah di Try Out ${titik.length}` : `Salah di Try Out ${titik.length}`}
                  />
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Tidak ada yang perlu dipantau.</p>
          )}
        </>
      )}
    </div>
  );
}

/** Rata-rata capaian per bagian materi (tingkat paling atas) dari SEMUA try out mapel ini; soal tiap try out digabung. */
function BidangRata({ titik }: { titik: RingkasanPaket[] }) {
  if (titik.length < 2) return null; // satu try out saja: isinya sama dengan tab Try Out 1
  const nama: string[] = [];
  for (const t of titik) for (const e of t.pohon) if (!nama.includes(e.nama)) nama.push(e.nama);
  if (nama.length === 0) return null;

  const baris = nama.map((nm) => {
    const per = titik.map((t, i) => ({ no: i + 1, e: t.pohon.find((x) => x.nama === nm) })).filter((x) => x.e && x.e.persen !== null);
    const soal = per.reduce((a, x) => a + (x.e as Simpul).jumlahSoal, 0);
    const rata = per.reduce((a, x) => a + ((x.e as Simpul).persen as number) * (x.e as Simpul).jumlahSoal, 0) / soal;
    const adaNas = per.filter((x) => (x.e as Simpul).nasional !== null);
    const nasSoal = adaNas.reduce((a, x) => a + (x.e as Simpul).jumlahSoal, 0);
    const nas = nasSoal > 0 ? adaNas.reduce((a, x) => a + ((x.e as Simpul).nasional as number) * (x.e as Simpul).jumlahSoal, 0) / nasSoal : null;
    const adaPem = per.filter((x) => (x.e as Simpul).pembanding !== null);
    const pemSoal = adaPem.reduce((a, x) => a + (x.e as Simpul).jumlahSoal, 0);
    const pem = pemSoal > 0 ? adaPem.reduce((a, x) => a + ((x.e as Simpul).pembanding as number) * (x.e as Simpul).jumlahSoal, 0) / pemSoal : null;
    return { nm, rata, nas, pem, soal, per };
  });

  return (
    <div className="border-t border-gray-100 pt-5 md:border-l md:border-t-0 md:pl-6 md:pt-0">
      <p className="text-sm font-semibold text-gray-900">Rata-rata capaian per bagian materi</p>
      <p className="mt-0.5 text-xs text-gray-500">Gabungan {titik.length} try out. Garis putus-putus oranye = perkiraan rata-rata nasional (hanya dari soal portal TKA), garis abu-abu = rata-rata peserta lain.</p>
      <ul className="mt-3 space-y-4">
        {baris.map((b) => (
          <li key={b.nm}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-gray-900">{b.nm}</span>
              <span className={`shrink-0 text-sm font-semibold ${warna(b.rata).teks}`}>{f(b.rata)}%</span>
            </div>
            <div className="mt-1.5">
              <Batang s={{ persen: b.rata, nasional: b.nas, pembanding: b.pem } as Simpul} />
            </div>
            <p className="mt-1.5 text-xs text-gray-500">
              {b.per.map((x, i) => (
                <span key={x.no}>
                  {i > 0 && " · "}Try Out {x.no}: {f((x.e as Simpul).persen as number)}%
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Satu kartu per mapel, dengan tab: Ringkasan (grafik + titik lemah) lalu satu tab per try out. */
function BagianMapel({ id, nama, titik }: { id: string; nama: string; titik: RingkasanPaket[] }) {
  const [tab, setTab] = useState<string>("ringkasan");
  const p = titik.find((x) => x.id === tab);
  const label = (pid: string) => `Try Out ${titik.findIndex((x) => x.id === pid) + 1}`;
  const buka = (t: string) => {
    setTab(t);
    document.getElementById(`mapel-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const semuaTab = [{ id: "ringkasan", nama: "Ringkasan" }, ...titik.map((x) => ({ id: x.id, nama: label(x.id) }))];

  return (
    <section id={`mapel-${id}`} aria-label={nama} className="scroll-mt-16 rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-100 px-5 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1b4f94]">Try Out TKA</p>
        <h2 className="text-lg font-semibold leading-snug text-gray-900">{nama}</h2>
        <div role="tablist" aria-label={`Tampilan ${nama}`} className="-mb-px mt-3 flex gap-1 overflow-x-auto">
          {semuaTab.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={on}
                onClick={() => setTab(t.id)}
                className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  on ? "border-[#1b4f94] text-[#1b4f94]" : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {t.nama}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5">
        {/^(?:.*\s)?(SMA|SMK|MA)(?:\s.*)?$/i.test(nama) && (
          <p className="mb-5 rounded-lg bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-900">
            Nilai di sini dihitung dari poin soal, skala 0 sampai 100. Skor TKA resmi untuk SMA/SMK memakai skala 200 sampai 800 dengan metode IRT, jadi angka ini bukan skor TKA dan tidak bisa dikonversi langsung.
          </p>
        )}
        {titik.some((x) => x.soalDitinjau > 0) && (
          <p className="mb-5 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
            Catatan: kunci jawaban sebagian soal masih diverifikasi (
            {titik
              .filter((x) => x.soalDitinjau > 0)
              .map((x) => `${label(x.id)}: ${x.soalDitinjau} soal`)
              .join(", ")}
            ). Nilai dan daftar topik yang perlu dilatih dihitung memakai kunci sementara, jadi bisa sedikit bergeser setelah verifikasi selesai.
          </p>
        )}
        {!p ? (
          <div className="space-y-5">
            <div className={`grid gap-6 ${titik.length > 1 ? "md:grid-cols-2" : ""}`}>
              <TrenMapel nama={nama} titik={titik} onPilih={buka} />
              <BidangRata titik={titik} />
            </div>
            <PanelLemah titik={titik} onPilih={buka} />
          </div>
        ) : (
          <div className="space-y-5">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-gray-900">
              {label(p.id)} <span className="font-normal text-gray-500">· dikerjakan {p.tanggal}</span>
            </p>
            <div className="mt-4 flex items-center gap-5">
              <Cincin nilai={p.nilai} />
              <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-xs text-gray-500">Skor</dt>
                  <dd className="font-semibold text-gray-900">
                    {f(p.skor, p.skor % 1 === 0 ? 0 : 1)} <span className="font-normal text-gray-500">/ {f(p.skorMaks)}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Jumlah soal</dt>
                  <dd className="font-semibold text-gray-900">{p.jumlahSoal}</dd>
                </div>
                {p.nasionalNilai !== null && (
                  <div>
                    <dt className="text-xs text-gray-500">Perkiraan rata-rata nasional</dt>
                    <dd className="font-semibold text-gray-900">{f(p.nasionalNilai, 1)}</dd>
                  </div>
                )}
                {p.rataNilai !== null && (
                  <div>
                    <dt className="text-xs text-gray-500">Rata-rata {p.jumlahPeserta} peserta</dt>
                    <dd className="font-semibold text-gray-900">{f(p.rataNilai, 1)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          {p.pohon.length > 0 ? (
            <>
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Capaian per bagian materi</h3>
                  <p className="mt-0.5 text-xs text-gray-500">Ketuk sebuah bagian untuk melihat rinciannya sampai ke nomor soal.</p>
                </div>
                <Legenda />
                <div className="space-y-2">
                  {p.pohon.map((s) => (
                    <Baris key={s.kunci} s={s} dalam={0} butir={p.butir} />
                  ))}
                </div>
                {p.jumlahBerpeta < p.jumlahSoal && (
                  <p className="text-xs text-gray-500">
                    {p.jumlahBerpeta} dari {p.jumlahSoal} soal terhitung di rincian bagian materi. Sisanya belum dikelompokkan ke bidang tertentu,
                    tetapi tetap masuk ke nilai.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
              Rincian per bagian materi belum tersedia untuk try out ini. Nilai di atas tetap lengkap dan dihitung dari seluruh soal.
            </div>
          )}

          </div>
        )}
      </div>
    </section>
  );
}

/* ===== Ringkasan untuk orang tua ===== */

interface BagianRata {
  nama: string;
  rata: number;
}

/** Rata-rata capaian tiap bagian materi (tingkat paling atas) dari semua try out satu mapel. */
function hitungBagian(titik: RingkasanPaket[]): BagianRata[] {
  const nama: string[] = [];
  for (const t of titik) for (const e of t.pohon) if (!nama.includes(e.nama)) nama.push(e.nama);
  const hasil: BagianRata[] = [];
  for (const nm of nama) {
    const per = titik.map((t) => t.pohon.find((x) => x.nama === nm)).filter((e): e is Simpul => !!e && e.persen !== null);
    const soal = per.reduce((a, e) => a + e.jumlahSoal, 0);
    if (soal > 0) hasil.push({ nama: nm, rata: per.reduce((a, e) => a + (e.persen as number) * e.jumlahSoal, 0) / soal });
  }
  return hasil;
}

interface RingkasanMapel {
  nama: string;
  jumlah: number;
  rataNilai: number;
  /** Nilai tiap try out, urut pengerjaan. */
  nilaiPer: number[];
  tanggalPer: string[];
  /** Perbandingan dengan perkiraan rata-rata nasional, hanya dari try out yang punya data nasional (soal portal TKA). */
  nasional: { selisih: number; nilaiNasional: number; dari: string; semua: boolean } | null;
  terakhir: number;
  selisih: number | null;
  /** Selisih nilai terakhir siswa terhadap rata-rata peserta lain di try out yang sama; null bila belum ada pembanding. */
  banding: { selisih: number; n: number } | null;
  kuat: string[];
  /** Bagian terbaik bila belum ada yang mencapai 60%. */
  awal: string[];
  prioritas: string[];
  kalimat: string;
}

function susunRingkasan(nama: string, namaDepan: string, titik: RingkasanPaket[]): RingkasanMapel {
  const rataNilai = titik.reduce((a, t) => a + t.nilai, 0) / titik.length;
  const terakhir = titik[titik.length - 1].nilai;
  const selisih = titik.length > 1 ? terakhir - titik[0].nilai : null;
  const tAda = [...titik].reverse().find((t) => t.rataNilai !== null);
  const banding = tAda ? { selisih: tAda.nilai - (tAda.rataNilai as number), n: tAda.jumlahPeserta } : null;

  const bagian = hitungBagian(titik).sort((a, b) => b.rata - a.rata);
  const kuatBagian = bagian.filter((b) => b.rata >= 60).slice(0, 2);
  // Belum ada yang mencapai 60%: tampilkan bagian terbaiknya sebagai titik awal, asal tidak terlalu rendah.
  const awalBagian = kuatBagian.length === 0 ? bagian.filter((b) => b.rata >= 40).slice(0, 1) : [];
  const { berulang, baru } = hitungLemah(titik);
  const prioritas = (berulang.length > 0 ? berulang : baru).slice(0, 3).map((e) => e.nama);

  const tingkat = TINGKAT_KALIMAT[kategoriTka(rataNilai).label];
  let kalimat = `${namaDepan} ${tingkat} di try out TKA ${nama} (rata-rata nilai ${f(rataNilai)}).`;
  if (banding) {
    const d = banding.selisih;
    kalimat +=
      Math.abs(d) < 2
        ? " Nilainya sejajar dengan rata-rata peserta lain."
        : d > 0
          ? ` Nilainya ${f(d)} poin di atas rata-rata peserta lain.`
          : ` Nilainya ${f(-d)} poin di bawah rata-rata peserta lain.`;
  }
  if (bagian.length >= 2 && bagian[0].rata - bagian[bagian.length - 1].rata >= 10) {
    const lemah = bagian[bagian.length - 1];
    kalimat += ` Bagian yang paling perlu didampingi: ${lemah.nama} (${f(lemah.rata)}%).`;
  }
  return {
    nama,
    jumlah: titik.length,
    rataNilai,
    nilaiPer: titik.map((t) => t.nilai),
    tanggalPer: titik.map((t) => t.tanggal),
    nasional: (() => {
      const ada = titik.map((t, idx) => ({ t, idx })).filter((x) => x.t.nasionalNilai !== null);
      if (ada.length === 0) return null;
      const siswa = ada.reduce((a, x) => a + x.t.nilai, 0) / ada.length;
      const nas = ada.reduce((a, x) => a + (x.t.nasionalNilai as number), 0) / ada.length;
      return { selisih: Math.round(siswa) - Math.round(nas), nilaiNasional: nas, dari: ada.map((x) => `Try Out ${x.idx + 1}`).join(" dan "), semua: ada.length === titik.length };
    })(),
    terakhir,
    selisih,
    banding,
    kuat: kuatBagian.map((b) => `${b.nama} (${f(b.rata)}%)`),
    awal: awalBagian.map((b) => `${b.nama} (${f(b.rata)}%)`),
    prioritas,
    kalimat,
  };
}

/** Grafik kecil nilai tiap try out. */
function GrafikMini({ nilai, tanggal }: { nilai: number[]; tanggal: string[] }) {
  const W = 300;
  const H = 128;
  const kiri = 28;
  const kanan = 28;
  const atas = 26;
  const bawah = 34;
  let lo = Math.max(0, Math.min(...nilai) - 8);
  let hi = Math.min(100, Math.max(...nilai) + 8);
  if (hi - lo < 20) {
    const tengah = (hi + lo) / 2;
    lo = Math.max(0, tengah - 10);
    hi = Math.min(100, lo + 20);
  }
  const x = (i: number) => kiri + ((W - kiri - kanan) * i) / (nilai.length - 1);
  const y = (v: number) => atas + (H - atas - bawah) * (1 - (v - lo) / (hi - lo));
  const garis = nilai.map((n, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(n)}`).join(" ");
  return (
    <div className="mt-3 border-t border-gray-200/70 pt-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-sm" role="img" aria-label={`Grafik nilai: ${nilai.map((n) => f(n)).join(", ")}`}>
        <path d={garis} fill="none" stroke="#2a6ab5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {nilai.map((n, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(n)} r="5.5" fill="#fff" stroke="#2a6ab5" strokeWidth="3" />
            <text x={x(i)} y={y(n) - 11} textAnchor="middle" fontSize="14" fontWeight="700" fill="#111827">
              {f(n)}
            </text>
            <text x={x(i)} y={H - 17} textAnchor="middle" fontSize="11" fontWeight="600" fill="#374151">
              {`Try Out ${i + 1}`}
            </text>
            <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="10.5" fill="#9ca3af">
              {tanggal[i]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function KartuRingkasan({ r, i, onRincian }: { r: RingkasanMapel; i: number; onRincian: (i: number) => void }) {
  const kecil = "rounded-full px-2.5 py-1 text-xs font-semibold";
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-label={`Ringkasan TKA ${r.nama}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1b4f94]">Try Out TKA</p>
      <h2 className="text-base font-semibold leading-snug text-gray-900">{r.nama}</h2>

      <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50/60 p-4">
        <div className="flex items-center gap-4">
          <div className="shrink-0 text-center">
            <p className={`text-5xl font-bold leading-none ${kategoriTka(r.rataNilai).teks}`}>{f(r.rataNilai)}</p>
            <p className="mt-1 text-[11px] text-gray-500">dari 100</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold leading-snug text-gray-900">{r.jumlah > 1 ? `Rata-rata ${r.jumlah} try out TKA` : "Nilai try out TKA"}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className={`${kecil} ${kategoriTka(r.rataNilai).latar} ${kategoriTka(r.rataNilai).teks}`}>{kategoriTka(r.rataNilai).label}</span>
            </div>
            {r.nasional ? (
              <>
                <p className="mt-2 text-sm font-medium leading-snug text-gray-900">
                  {(() => {
                    const n = r.nasional;
                    const awal = n.semua ? "" : `Di ${n.dari}, nilainya `;
                    const isi =
                      Math.abs(n.selisih) < 2
                        ? "sama dengan rata-rata siswa se-Indonesia"
                        : n.selisih > 0
                          ? `lebih tinggi ${f(n.selisih)} angka dari rata-rata siswa se-Indonesia`
                          : `lebih rendah ${f(-n.selisih)} angka dari rata-rata siswa se-Indonesia`;
                    const kalimat = awal + isi;
                    return kalimat.charAt(0).toUpperCase() + kalimat.slice(1);
                  })()}
                </p>
                <p className="mt-0.5 text-xs text-gray-500">Perkiraan, dari soal portal TKA.</p>
              </>
            ) : (
              <p className="mt-2 text-sm leading-snug text-gray-700">
                {kategoriTka(r.rataNilai).berikut
                  ? `${f((kategoriTka(r.rataNilai).berikut as { selisih: number }).selisih)} poin lagi menuju ${(kategoriTka(r.rataNilai).berikut as { label: string }).label}.`
                  : "Sudah di kategori tertinggi. Tinggal dijaga."}
              </p>
            )}
          </div>
        </div>
        {r.nilaiPer.length > 1 && <GrafikMini nilai={r.nilaiPer} tanggal={r.tanggalPer} />}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-gray-800">{r.kalimat}</p>

      <div className="mt-4 space-y-3">
        <div className="rounded-xl bg-emerald-50 p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Yang sudah baik</p>
          {r.kuat.length > 0 ? (
            <ul className="mt-1.5 space-y-1 text-sm text-emerald-950">
              {r.kuat.map((k) => (
                <li key={k}>✓ {k}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-emerald-950">
              {r.awal.length > 0 ? (
                <>Belum ada bagian yang menonjol. Titik awal yang paling menjanjikan: <span className="font-medium">{r.awal[0]}</span>.</>
              ) : (
                "Belum ada bagian yang menonjol di try out ini. Itu wajar di tahap awal persiapan."
              )}
            </p>
          )}
        </div>
        <div className="rounded-xl bg-amber-50 p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Paling perlu didampingi</p>
          {r.prioritas.length > 0 ? (
            <ul className="mt-1.5 space-y-1.5 text-sm text-amber-950">
              {r.prioritas.map((k) => (
                <li key={k} className="flex gap-1.5">
                  <span aria-hidden="true">•</span>
                  <span>{k}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-amber-950">Tidak ada topik yang salah berulang. Tinggal dijaga dan diasah dengan soal yang lebih menantang.</p>
          )}
        </div>
      </div>

      <button type="button" onClick={() => onRincian(i)} className="mt-4 text-sm font-medium text-[#1b4f94] underline">
        Lihat rincian TKA {r.nama}
      </button>
    </section>
  );
}

/** "Matematika SD Kelas 6" → "Matematika" untuk kalimat pembuka. */
const namaPendek = (nm: string) => nm.replace(/\s+(SD|SMP|SMA|SMK|MA)(\s.*)?$/i, "");

/** Satu kalimat gambaran besar lintas mapel. */
function kalimatGabungan(namaDepan: string, r: RingkasanMapel[]) {
  if (r.length === 1) return `${namaDepan} ${TINGKAT_KALIMAT[kategoriTka(r[0].rataNilai).label]} di ${namaPendek(r[0].nama)}.`;
  const urut = [...r].sort((a, b) => b.rataNilai - a.rataNilai);
  const atas = urut[0];
  const bawah = urut[urut.length - 1];
  if (atas.rataNilai - bawah.rataNilai < 8) return `${namaDepan} punya kesiapan yang seimbang di ${r.map((x) => namaPendek(x.nama)).join(" dan ")}.`;
  return `${namaDepan} paling kuat di ${namaPendek(atas.nama)} (${f(atas.rataNilai)}) dan paling perlu didampingi di ${namaPendek(bawah.nama)} (${f(bawah.rataNilai)}).`;
}

export default function HasilView({ nama, kode, paket, waAdmin }: { nama: string; kode: string; paket: RingkasanPaket[]; waAdmin: string }) {
  const namaDepan = nama.trim().split(/\s+/)[0] || nama;
  // Kelompokkan per mapel, tiap kelompok diurut dari pengerjaan paling awal.
  const kelompok = new Map<string, RingkasanPaket[]>();
  for (const x of paket) {
    const nm = pecahJudul(x.judul).nama;
    kelompok.set(nm, [...(kelompok.get(nm) ?? []), x]);
  }
  // Matematika selalu di depan, mapel lain mengikuti urutan pengerjaan pertama.
  const mapel = [...kelompok.entries()]
    .map(([nm, t]) => [nm, [...t].sort((a, b) => a.dikirim.localeCompare(b.dikirim))] as const)
    .sort((a, b) => Number(!/^Matematika/i.test(a[0])) - Number(!/^Matematika/i.test(b[0])));
  const ringkasan = mapel.map(([nm, t]) => susunRingkasan(nm, namaDepan, t));
  const adaDitinjau = paket.some((x) => x.soalDitinjau > 0);
  const adaSmaSmk = mapel.some(([nm]) => /^(?:.*\s)?(SMA|SMK|MA)(?:\s.*)?$/i.test(nm));

  const [rincian, setRincian] = useState(false);
  const [aktifMapel, setAktifMapel] = useState("0");
  // Tab mapel ikut berganti sesuai bagian yang sedang dibaca.
  useEffect(() => {
    if (!rincian) return;
    const bagian = mapel.map((_, i) => document.getElementById(`mapel-${i}`)).filter((e): e is HTMLElement => !!e);
    if (bagian.length < 2) return;
    const pengamat = new IntersectionObserver(
      (entri) => {
        const terlihat = entri.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (terlihat) setAktifMapel(terlihat.target.id.replace("mapel-", ""));
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    bagian.forEach((e) => pengamat.observe(e));
    return () => pengamat.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapel.length, rincian]);

  const keMapel = (i: number) => {
    setAktifMapel(String(i));
    document.getElementById(`mapel-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const bukaRincian = (i: number) => {
    setRincian(true);
    setTimeout(() => keMapel(i), 60);
  };

  // Pesan WhatsApp memuat topik prioritas, supaya admin langsung tahu konteksnya.
  const topikPesan = ringkasan.flatMap((r) => r.prioritas.slice(0, 2).map((t) => `TKA ${r.nama}: ${t}`));
  const pesanWa = encodeURIComponent(
    `Halo Bimbel Tera, saya orang tua ${nama} (kode peserta ${kode}). Saya sudah membaca hasil try out TKA ${namaDepan}` +
      (topikPesan.length > 0 ? ` dan ingin tahu rencana belajar menuju TKA untuk topik yang masih lemah:\n- ${topikPesan.join("\n- ")}\n` : ". ") +
      `Mohon info berlangganan Tera yang sesuai.`,
  );
  const hrefWa = `https://wa.me/${waAdmin}?text=${pesanWa}`;

  // Bilah ajakan di bawah layar disembunyikan saat kartu ajakan utama sedang terlihat.
  const kartuCta = useRef<HTMLDivElement>(null);
  const [ctaTerlihat, setCtaTerlihat] = useState(false);
  useEffect(() => {
    const el = kartuCta.current;
    if (!el) return;
    const pengamat = new IntersectionObserver(([e]) => setCtaTerlihat(e.isIntersecting), { threshold: 0.2 });
    pengamat.observe(el);
    return () => pengamat.disconnect();
  }, []);

  return (
    <div className="space-y-6 pb-20">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Hasil Try Out TKA {nama}</h1>
        <p className="mt-0.5 text-sm text-gray-600">{paket.length} try out TKA sudah selesai dikerjakan. Berikut ringkasan kesiapan {namaDepan} menghadapi TKA, dan rinciannya ada di bawah.</p>
      </div>

      <p className="rounded-2xl bg-[#1b4f94] px-5 py-4 text-base font-semibold leading-snug text-white shadow-sm">{kalimatGabungan(namaDepan, ringkasan)}</p>

      {ringkasan.map((r, i) => (
        <KartuRingkasan key={r.nama} r={r} i={i} onRincian={bukaRincian} />
      ))}

      <div ref={kartuCta} className="rounded-2xl border border-[#2a6ab5]/30 bg-gradient-to-br from-blue-50 to-white p-5">
        <h3 className="text-base font-semibold text-[#1b4f94]">Rencana belajar menuju TKA untuk {namaDepan}</h3>
        {topikPesan.length > 0 ? (
          <p className="mt-2 text-sm text-gray-700">
            Di Tera, latihan soal dan materi disusun per topik, jadi persiapan TKA bisa langsung difokuskan ke {topikPesan.length} topik yang paling perlu didampingi (tercantum di atas).
          </p>
        ) : (
          <p className="mt-2 text-sm text-gray-700">Hasil {namaDepan} sudah baik. Di Tera, latihan soal dan materi bisa dipakai untuk menjaga dan mengasah kesiapannya menghadapi TKA.</p>
        )}
        <p className="mt-3 text-sm text-gray-700">Riwayat try out TKA ini ikut tersimpan di akun Tera, lengkap dengan laporan kemajuan persiapan TKA.</p>
        <a
          href={hrefWa}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block rounded-full bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
        >
          Tanyakan rencana belajar TKA lewat WhatsApp
        </a>
      </div>

      <div>
        <button
          type="button"
          aria-expanded={rincian}
          onClick={() => setRincian((v) => !v)}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-4 text-left shadow-sm"
        >
          <span>
            <span className="block text-sm font-semibold text-gray-900">{rincian ? "Sembunyikan rincian" : "Lihat rincian lengkap"}</span>
            <span className="block text-xs text-gray-500">Grafik nilai, capaian per bagian materi, serta soal dan jawaban</span>
          </span>
          <svg viewBox="0 0 20 20" className={`h-5 w-5 shrink-0 text-gray-400 transition-transform ${rincian ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {rincian && (
        <div className="space-y-8">
          {mapel.length > 1 && (
            <nav aria-label="Pilih mapel" className="sticky top-0 z-10 -mx-4 border-b border-gray-200 bg-[#eef3f8]/95 px-4 py-3 backdrop-blur">
              <div role="tablist" className="flex gap-2 overflow-x-auto">
                {mapel.map(([nm], i) => {
                  const on = aktifMapel === String(i);
                  return (
                    <button
                      key={nm}
                      role="tab"
                      type="button"
                      aria-selected={on}
                      onClick={() => keMapel(i)}
                      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${
                        on ? "border-[#1b4f94] bg-[#1b4f94] text-white" : "border-gray-300 bg-white text-gray-700 hover:border-[#2a6ab5]"
                      }`}
                    >
                      {namaPendek(nm)}
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
          {mapel.map(([nm, titik], i) => (
            <BagianMapel key={nm} id={String(i)} nama={nm} titik={titik} />
          ))}
        </div>
      )}

      {(adaDitinjau || adaSmaSmk) && (
        <div className="space-y-1 text-[11px] leading-relaxed text-gray-500">
          {adaDitinjau && (
            <p>Catatan data: kunci jawaban sebagian soal masih diverifikasi, jadi nilai dan daftar topik bisa sedikit bergeser setelah verifikasi selesai.</p>
          )}
          {adaSmaSmk && (
            <p>Nilai di halaman ini dihitung dari poin soal (skala 0–100). Skor TKA resmi SMA/SMK memakai skala 200–800 dengan metode IRT, jadi angkanya tidak bisa dikonversi langsung.</p>
          )}
        </div>
      )}

      {!ctaTerlihat && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-gray-800">
              Ingin {namaDepan} lebih siap TKA? <span className="hidden sm:inline">Tanya rencana belajarnya.</span>
            </p>
            <a
              href={hrefWa}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-full bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              Tanya via WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
