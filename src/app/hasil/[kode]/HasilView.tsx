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
        <span className="h-3.5 w-0.5" style={{ background: "repeating-linear-gradient(to bottom, #d97706 0 3px, transparent 3px 5px)" }} /> acuan nasional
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
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${arah === "naik" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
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
            <span className="inline-block h-0 w-4 border-t-2 border-dotted border-amber-600" /> acuan nasional (perkiraan, hanya soal dari portal TKA)
          </span>
        )}
      </div>
      </div>
      {children}
    </div>
  );
}

/** Indikator dianggap "salah" bila capaiannya di try out itu di bawah ini. */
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
        <p className="mt-0.5 text-xs text-gray-500">Indikator yang jawabannya salah di try out ini.</p>
        {baru.length > 0 ? (
          <ul className="mt-3 space-y-3">
            {baru.slice(0, 5).map((e) => (
              <Butir key={e.nama} e={e} warnaTitik="bg-rose-500" ket="Salah di Try Out 1" />
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Tidak ada indikator yang salah.</p>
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
          <p className="mt-3 text-xs text-gray-500">Indikator yang salah di setiap try out yang menguji.</p>
          {berulang.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {berulang.slice(0, 5).map((e) => (
                <Butir key={e.nama} e={e} warnaTitik="bg-rose-500" ket={`Salah di ${gabungLabel(e.per.map((x) => x.label))}`} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Tidak ada indikator yang salah di semua try out. Bagus!</p>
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

/** Rata-rata capaian per bidang (tingkat paling atas) dari SEMUA try out mapel ini; soal tiap try out digabung. */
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
      <p className="text-sm font-semibold text-gray-900">Rata-rata capaian per bidang</p>
      <p className="mt-0.5 text-xs text-gray-500">Gabungan {titik.length} try out. Garis putus-putus oranye = acuan nasional (hanya dari soal portal TKA), garis abu-abu = rata-rata peserta lain.</p>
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
            ). Nilai dan daftar bidang yang perlu dilatih dihitung memakai kunci sementara, jadi bisa sedikit bergeser setelah verifikasi selesai.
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
                    <dt className="text-xs text-gray-500">Acuan nasional (perkiraan)</dt>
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
                  <h3 className="text-sm font-semibold text-gray-900">Capaian per bidang</h3>
                  <p className="mt-0.5 text-xs text-gray-500">Ketuk sebuah bidang untuk melihat rinciannya sampai ke nomor soal.</p>
                </div>
                <Legenda />
                <div className="space-y-2">
                  {p.pohon.map((s) => (
                    <Baris key={s.kunci} s={s} dalam={0} butir={p.butir} />
                  ))}
                </div>
                {p.jumlahBerpeta < p.jumlahSoal && (
                  <p className="text-xs text-gray-500">
                    {p.jumlahBerpeta} dari {p.jumlahSoal} soal terhitung di rincian bidang. Sisanya belum dikelompokkan ke bidang tertentu,
                    tetapi tetap masuk ke nilai.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
              Rincian per bidang belum tersedia untuk try out ini. Nilai di atas tetap lengkap dan dihitung dari seluruh soal.
            </div>
          )}

          </div>
        )}
      </div>
    </section>
  );
}

export default function HasilView({ nama, paket, waAdmin }: { nama: string; paket: RingkasanPaket[]; waAdmin: string }) {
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

  const [aktifMapel, setAktifMapel] = useState("0");
  // Tab mapel ikut berganti sesuai bagian yang sedang dibaca.
  useEffect(() => {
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
  }, [mapel.length]);

  const keMapel = (i: number) => {
    setAktifMapel(String(i));
    document.getElementById(`mapel-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Halo, {nama}</h1>
        <p className="mt-0.5 text-sm text-gray-600">{paket.length} try out sudah selesai dikerjakan</p>
      </div>

      {mapel.length > 1 && (
        <nav
          aria-label="Pilih mapel"
          className="sticky top-0 z-10 -mx-4 -mt-4 border-b border-gray-200 bg-[#eef3f8]/95 px-4 py-3 backdrop-blur"
        >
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
                  {nm}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {mapel.map(([nm, titik], i) => (
        <BagianMapel key={nm} id={String(i)} nama={nm} titik={titik} />
      ))}

          <div className="rounded-2xl border border-[#2a6ab5]/30 bg-gradient-to-br from-blue-50 to-white p-5">
            <h3 className="text-base font-semibold text-[#1b4f94]">Mau lebih siap menghadapi TKA?</h3>
            <p className="mt-2 text-sm text-gray-700">
              Dengan berlangganan Tera, {nama} bisa berlatih soal dan membuka materi belajar sesuai bidang yang masih lemah, lengkap dengan
              laporan kemajuannya. Semua riwayat try out ini ikut tersimpan di akun.
            </p>
            <a
              href={`https://wa.me/${waAdmin}?text=${paket[0].pesanWa}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block rounded-full bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
            >
              Tanya info berlangganan lewat WhatsApp
            </a>
          </div>
    </div>
  );
}
