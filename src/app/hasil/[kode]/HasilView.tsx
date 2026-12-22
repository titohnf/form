"use client";

import IsiSoal from "@/lib/isi-soal";
import { useEffect, useRef, useState } from "react";
import type { Simpul } from "@/lib/analisis-kompetensi";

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
  if (p < 55) return { bar: "bg-rose-500", teks: "text-rose-700", latar: "bg-rose-50", label: "Perlu diperkuat" };
  if (p < 70) return { bar: "bg-amber-500", teks: "text-amber-700", latar: "bg-amber-50", label: "Cukup" };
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

/* ===== Soal, jawaban siswa, dan kunci ===== */

/** Batang capaian: isi menurut warna capaian, garis merah = acuan nasional, garis abu-abu = rata-rata peserta lain. */
function Batang({ s, tinggi = "h-2.5", netral = false }: { s: Simpul; tinggi?: string; netral?: boolean }) {
  const p = Math.min(100, Math.max(0, s.persen ?? 0));
  return (
    <div className={`relative ${tinggi} rounded-full bg-gray-100`}>
      <div className={`${tinggi} rounded-full ${netral ? "bg-[#2a6ab5]" : warna(p).bar}`} style={{ width: `${p}%` }} />
      {s.pembanding !== null && (
        <span
          className="absolute -top-1 h-[calc(100%+8px)] w-[3px] -translate-x-1/2 rounded bg-slate-700 shadow-[0_0_0_1.5px_#fff]"
          style={{ left: `${Math.min(100, Math.max(0, s.pembanding))}%` }}
          title={`Rata-rata peserta lain ${f(s.pembanding)}%`}
        />
      )}
      {s.nasional !== null && (
        <span
          className="absolute -top-1 h-[calc(100%+8px)] w-[3px] -translate-x-1/2 rounded bg-red-600 shadow-[0_0_0_1.5px_#fff]"
          style={{ left: `${Math.min(100, Math.max(0, s.nasional))}%` }}
          title={`Nasional ${f(s.nasional)}%`}
        />
      )}
    </div>
  );
}

/** Satu baris selisih nilai terhadap acuan, dengan arah dan warna. */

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
function Tanda({ kelas, children }: { kelas: string; children: React.ReactNode }) {
  return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-sm font-semibold ${kelas}`}>{children}</span>;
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
        <p className="mb-2 text-sm text-gray-500">Pilih lebih dari satu jawaban.</p>
        {tampilKunci && status !== "benar" && (
          <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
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
      {!tampilKunci && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">Kunci jawaban soal ini sedang diverifikasi, jadi belum ditampilkan.</p>}
      {(b.sumber || tampilKunci) && (
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 border-t border-gray-100 pt-3 text-sm text-gray-500">
          {b.sumber && (
            <>
              <dt className="font-medium text-gray-600">Sumber soal</dt>
              <dd>{b.sumber}</dd>
            </>
          )}
          {tampilKunci && (
            <>
              <dt className="font-medium text-gray-600">Kunci jawaban</dt>
              <dd>{b.kunciResmi ? "Kunci resmi Pusat Asesmen Pendidikan" : "Disusun dan diperiksa tim Tera"}</dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}

type SelTopik = { persen: number; benar: number; total: number; butir: Butir[] } | null;
type TopikRinci = { nama: string; per: SelTopik[] };
type BidangRinci = { nama: string; persen: (number | null)[]; topik: TopikRinci[] };

/** Bidang (tingkat paling atas) -> topik (indikator), dengan capaian dan soal tiap try out; satu kolom per try out. */
function susunRincian(titik: RingkasanPaket[]): BidangRinci[] {
  const peta = new Map<string, BidangRinci>();
  titik.forEach((t, i) => {
    for (const atas of t.pohon) {
      let bd = peta.get(atas.nama);
      if (!bd) {
        bd = { nama: atas.nama, persen: titik.map(() => null), topik: [] };
        peta.set(atas.nama, bd);
      }
      bd.persen[i] = atas.persen;
      const daun: Simpul[] = [];
      const jalan = (x: Simpul) => {
        if (x.tingkat === "indikator") daun.push(x);
        else x.anak.forEach(jalan);
      };
      jalan(atas);
      for (const d of daun) {
        if (d.persen === null) continue;
        let tp = bd.topik.find((x) => x.nama === d.nama);
        if (!tp) {
          tp = { nama: d.nama, per: titik.map(() => null) };
          bd.topik.push(tp);
        }
        const butir = t.butir.filter((x) => d.nomorSoal.includes(x.nomor)).sort((x, y) => x.nomor - y.nomor);
        tp.per[i] = { persen: d.persen, benar: butir.filter((x) => x.skor >= x.bobot - 1e-9).length, total: butir.length, butir };
      }
    }
  });
  return [...peta.values()];
}

/** Pop up soal satu topik pada satu try out: deretan nomor soal, kartu soal, dan tombol sebelumnya/berikutnya. */
function PopupSoal({ judul, butir, onTutup }: { judul: string; butir: Butir[]; onTutup: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const isi = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    isi.current?.scrollTo({ top: 0 });
  }, [idx]);
  const sekarang = butir[Math.min(idx, butir.length - 1)];
  const tombol = "rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 disabled:opacity-40";
  const gaya = (b: Butir) => {
    if (b.ditinjau || b.kunci === null || b.kunci === undefined) return "border-gray-300 bg-gray-50 text-gray-700";
    if (b.skor >= b.bobot - 1e-9) return "border-emerald-300 bg-emerald-50 text-emerald-800";
    if (b.skor <= 0) return "border-rose-300 bg-rose-50 text-rose-800";
    return "border-amber-300 bg-amber-50 text-amber-800";
  };
  return (
    <dialog
      ref={dialog}
      onClose={onTutup}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current?.close();
      }}
      aria-label={judul}
      className="m-auto h-[100dvh] w-full max-w-2xl overflow-hidden rounded-none bg-white p-0 shadow-2xl backdrop:bg-black/50 sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
    >
      <div className="flex h-full max-h-[100dvh] flex-col sm:max-h-[90vh]">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <p className="min-w-0 text-sm font-semibold leading-snug text-gray-900">{judul}</p>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Tutup" className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-3">
          <span className="text-sm text-gray-600">Nomor soal</span>
          {butir.map((b, i) => (
            <button
              key={b.nomor}
              type="button"
              onClick={() => setIdx(i)}
              aria-label={`Soal ${b.nomor}`}
              aria-current={i === idx}
              className={`h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold ${gaya(b)} ${i === idx ? "ring-2 ring-[#1b4f94]" : ""}`}
            >
              {b.nomor}
            </button>
          ))}
        </div>
        <div ref={isi} className="min-h-0 flex-1 overflow-y-auto p-4">
          <SoalKartu b={sekarang} />
        </div>
        {butir.length > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
            <button type="button" className={tombol} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
              Sebelumnya
            </button>
            <button type="button" className={tombol} disabled={idx >= butir.length - 1} onClick={() => setIdx(idx + 1)}>
              Berikutnya
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

const TITIK_KATEGORI: Record<string, string> = { Istimewa: "bg-emerald-500", Baik: "bg-sky-500", Memadai: "bg-amber-500", Kurang: "bg-rose-500" };

/** Rincian satu try out: bidang (diketuk untuk membuka topiknya), tiap topik satu baris yang membuka soal, jawaban anak, dan kunci. */
function RincianTry({ p }: { p: RingkasanPaket }) {
  const bidang = susunRincian([p]);
  const [pilih, setPilih] = useState<{ judul: string; butir: Butir[] } | null>(null);
  return (
    <div>
      <div className="divide-y divide-gray-300 border-y border-gray-300">
        {bidang.map((bd, bi) => {
          const simpul = p.pohon.find((x) => x.nama === bd.nama);
          return (
            <details key={bd.nama} className="group/bd py-4">
              <summary className="relative block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="relative block pl-6 pr-8 text-sm font-semibold text-gray-900">
                  <span className="absolute left-0 top-0 tabular-nums">{bi + 1}.</span>
                  {bd.nama}
                </span>
                <span className={`mt-2 flex items-center gap-2.5 pl-6 ${simpul && (simpul.pembanding !== null || simpul.nasional !== null) ? "mb-7" : ""}`}>
                  <span className="relative min-w-0 flex-1">
                    {simpul ? <Batang s={simpul} netral /> : null}
                    {simpul && <LabelPembanding pem={simpul.pembanding} nas={simpul.nasional} />}
                  </span>
                  <span className="w-11 shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">{bd.persen[0] !== null ? `${f(bd.persen[0])}%` : "–"}</span>
                </span>
                <svg viewBox="0 0 20 20" className="absolute -right-1 top-0 h-5 w-5 text-gray-500 transition-transform group-open/bd:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <ul className="mt-4 space-y-5">
                {bd.topik.map((tp, ti) => {
                  const x = tp.per[0];
                  // Lebar kolom angka mengikuti jumlah digit terpanjang di bidang ini (mis. "2.10"), ditambah jarak ke deskripsi.
                  const kolomNo = `${(`${bi + 1}${bd.topik.length}`).length * 0.55 + 0.25 + 0.75}rem`;
                  return (
                    <li key={tp.nama} className="pl-6">
                      <p className="relative text-sm leading-snug text-gray-900" style={{ paddingLeft: kolomNo }}>
                        <span className="absolute left-0 top-0 font-semibold tabular-nums text-gray-700">
                          {bi + 1}.{ti + 1}
                        </span>
                        {tp.nama}
                      </p>
                      {x && x.butir.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPilih({ judul: `${bi + 1}.${ti + 1} ${tp.nama}`, butir: x.butir })}
                          aria-haspopup="dialog"
                          className="mt-2 flex min-h-12 items-center gap-3 rounded-xl border border-gray-300 px-3 py-2.5 text-left hover:bg-gray-50"
                          style={{ marginLeft: kolomNo, width: `calc(100% - ${kolomNo})` }}
                        >
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TITIK_KATEGORI[kategoriTka(x.persen).label]}`} aria-hidden="true" />
                          <span className="min-w-0 flex-1 text-sm text-gray-900">
                            {x.benar === 0 && x.persen > 0 ? "Benar sebagian" : `${x.benar} dari ${x.total} soal benar`}
                            {x.total >= 3 && <span className="text-gray-600"> ({f(x.persen)}%)</span>}
                          </span>
                          <span className="shrink-0 text-sm font-medium text-[#1b4f94]">Cek soal ›</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
      {pilih && <PopupSoal key={pilih.judul} judul={pilih.judul} butir={pilih.butir} onTutup={() => setPilih(null)} />}
    </div>
  );
}

/** Perubahan antara dua try out terakhir yang menguji topik, dalam kata; kosong bila belum ada dua titik atau nilainya tetap. */
function kataPerubahan(nilai: (number | null)[]) {
  const ada = nilai.filter((v): v is number => v !== null);
  if (ada.length < 2) return null;
  const r = Math.round(ada[ada.length - 1]) - Math.round(ada[ada.length - 2]);
  if (r === 0) return null;
  return { naik: r > 0, teks: `${r > 0 ? "▲ Naik" : "▼ Turun"} ${Math.abs(r)} poin` };
}

/** Tombol dan lembar layar penuh: perkembangan tiap topik di semua try out sekaligus, satu kolom per try out. */
function PerkembanganLengkap({ titik }: { titik: RingkasanPaket[] }) {
  const bidang = susunRincian(titik);
  const [buka, setBuka] = useState(false);
  const [pilih, setPilih] = useState<{ judul: string; butir: Butir[] } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (buka && !d.open) d.showModal();
    if (!buka && d.open) d.close();
  }, [buka]);
  const kolom = titik.map((_, i) => i);
  const lebarMin = 190 + titik.length * 76;
  const Perubahan = ({ nilai }: { nilai: (number | null)[] }) => {
    const k = kataPerubahan(nilai);
    return k ? <span className={`mt-0.5 block text-sm font-semibold ${k.naik ? "text-emerald-700" : "text-rose-700"}`}>{k.teks}</span> : null;
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setBuka(true)}
        className="mt-4 w-full rounded-xl border border-[#1b4f94] px-4 py-2.5 text-sm font-semibold text-[#1b4f94] hover:bg-blue-50"
      >
        Lihat perkembangan lengkap per topik
      </button>
      <dialog
        ref={dialog}
        onClose={() => setBuka(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setBuka(false);
        }}
        aria-label="Perkembangan per topik"
        className="m-auto h-[100dvh] w-full max-w-3xl overflow-hidden rounded-none bg-white p-0 shadow-2xl backdrop:bg-black/50 sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
      >
        {buka && (
          <div className="flex h-full max-h-[100dvh] flex-col sm:max-h-[90vh]">
            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">Perkembangan per topik</p>
                <p className="mt-0.5 text-sm text-gray-600">Ketuk sebuah persentase untuk melihat soal dan jawabannya.</p>
              </div>
              <button type="button" onClick={() => setBuka(false)} aria-label="Tutup" className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full table-fixed border-separate border-spacing-0 text-left" style={{ minWidth: lebarMin }}>
                <thead>
                  <tr>
                    <th scope="col" className="sticky top-0 z-10 w-[46%] border-b border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-600">
                      Topik
                    </th>
                    {kolom.map((i) => (
                      <th key={i} scope="col" className="sticky top-0 z-10 border-b border-l border-gray-200 bg-white px-1 py-2.5 text-center">
                        <span className="block text-sm font-medium leading-tight text-gray-600">Try Out {i + 1}</span>
                        <span className="block text-sm font-semibold tabular-nums text-gray-900">{f(titik[i].nilai, 0)}</span>
                        <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold ${kategoriTka(titik[i].nilai).latar} ${kategoriTka(titik[i].nilai).teks}`}>{kategoriTka(titik[i].nilai).label}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                {bidang.map((bd, bi) => (
                  <tbody key={bd.nama}>
                    <tr className="bg-gray-50">
                      <th scope="row" className="border-b border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-semibold leading-snug text-gray-900">
                        {bi + 1}. {bd.nama}
                        <Perubahan nilai={bd.persen} />
                      </th>
                      {kolom.map((i) => (
                        <td key={i} className="border-b border-l border-gray-200 bg-gray-50 px-1 py-2.5 text-center text-sm font-semibold tabular-nums text-gray-900">
                          {bd.persen[i] !== null ? `${f(bd.persen[i] as number)}%` : "–"}
                        </td>
                      ))}
                    </tr>
                    {bd.topik.map((tp, ti) => (
                      <tr key={tp.nama}>
                        <th scope="row" className="border-b border-gray-200 px-3 py-2.5 text-sm font-normal leading-snug text-gray-800">
                          <span className="mr-2 font-semibold tabular-nums text-gray-700">
                            {bi + 1}.{ti + 1}
                          </span>
                          {tp.nama}
                          <Perubahan nilai={tp.per.map((x) => (x ? x.persen : null))} />
                        </th>
                        {kolom.map((i) => {
                          const x = tp.per[i];
                          if (!x || x.butir.length === 0)
                            return (
                              <td key={i} className="border-b border-l border-gray-200 px-1 py-2.5 text-center text-sm text-gray-400" aria-label="Tidak diuji">
                                –
                              </td>
                            );
                          return (
                            <td key={i} className={`border-b border-l border-gray-200 p-0 ${kategoriTka(x.persen).latar}`}>
                              <button
                                type="button"
                                aria-haspopup="dialog"
                                aria-label={`Cek soal: ${bi + 1}.${ti + 1} ${tp.nama}, Try Out ${i + 1}, ${f(x.persen)} persen, kategori ${kategoriTka(x.persen).label}`}
                                onClick={() => setPilih({ judul: `${bi + 1}.${ti + 1} ${tp.nama} · Try Out ${i + 1}`, butir: x.butir })}
                                className="block min-h-14 w-full px-1 py-2 text-center hover:brightness-95"
                              >
                                <span className="block text-sm font-semibold tabular-nums text-gray-900">{f(x.persen)}%</span>
                                <span className="block text-sm tabular-nums text-gray-600">
                                  {x.benar}/{x.total}
                                </span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
              <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-4 text-sm text-gray-600">
                {[
                  ["bg-emerald-200", "85–100, Istimewa"],
                  ["bg-sky-200", "70–84, Baik"],
                  ["bg-amber-200", "55–69, Memadai"],
                  ["bg-rose-200", "0–54, Kurang"],
                ].map(([warnaKotak, teks]) => (
                  <li key={teks} className="flex items-center gap-1.5">
                    <span className={`h-3 w-3 rounded-sm ${warnaKotak}`} />
                    {teks}
                  </li>
                ))}
              </ul>
            </div>
            {pilih && <PopupSoal key={pilih.judul} judul={pilih.judul} butir={pilih.butir} onTutup={() => setPilih(null)} />}
          </div>
        )}
      </dialog>
    </>
  );
}

function PanelLemah({ titik }: { titik: RingkasanPaket[] }) {
  const { berulang, baru } = hitungLemah(titik);
  const satu = titik.length === 1;
  const daftar = satu ? baru : berulang;
  return (
    <div className="min-w-0">
      <p className="text-sm text-gray-500">
        {satu ? "Topik yang jawabannya salah di try out ini." : "Topik yang salah di setiap try out yang menguji."}
      </p>
      {daftar.length > 0 ? (
        <ul className="mt-3 space-y-5">
          {daftar.slice(0, 5).map((e) => (
            <li key={e.nama} className="flex gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug text-gray-900">{e.nama}</p>
                <p className="mt-0.5 text-sm text-gray-500">{satu ? "Salah di Try Out 1" : `Salah di ${gabungLabel(e.per.map((x) => x.label))}`}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {satu ? "Tidak ada topik yang salah." : "Tidak ada topik yang salah di semua try out. Bagus!"}
        </p>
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
    // Penanda pembanding di batang hanya dipakai bila meliputi SEMUA try out bagian itu; kalau sebagian, nilainya ditulis per try out.
    const nasPenuh = adaNas.length === per.length;
    const pemPenuh = adaPem.length === per.length;
    return { nm, rata, nas: nasPenuh ? nas : null, pem: pemPenuh ? pem : null, nasPenuh, pemPenuh, soal, per };
  });
  const adaNasional = baris.some((b) => b.per.some((x) => (x.e as Simpul).nasional !== null));
  const nasionalPenuh = baris.every((b) => b.nasPenuh);

  return (
    <div>
      {adaNasional && nasionalPenuh && <p className="text-sm text-gray-500">Garis merah = rata-rata se-Indonesia</p>}
      <ul className="mt-3 space-y-4">
        {baris.map((b) => (
          <li key={b.nm}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-sm font-medium text-gray-900">{b.nm} <span className="font-normal text-gray-500">· {b.soal} soal</span></span>
              <span className="shrink-0 text-sm font-semibold text-gray-900">{f(b.rata)}%</span>
            </div>
            <div className={`mt-1.5 ${b.pem !== null ? "pb-7" : ""}`}>
              <div className="relative">
                <Batang s={{ persen: b.rata, nasional: b.nas, pembanding: b.pem } as Simpul} netral />
                {b.pem !== null && <LabelGaris posisi={b.pem}>Peserta lain {f(b.pem)}%</LabelGaris>}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Satu kartu per mapel, dengan tab: Ringkasan (grafik + titik lemah) lalu satu tab per try out. */
function BagianMapel({ id, nama, titik, ringkasan }: { id: string; nama: string; titik: RingkasanPaket[]; ringkasan: RingkasanMapel }) {
  const [tab, setTab] = useState<string>("ringkasan");
  const p = titik.find((x) => x.id === tab);
  const label = (pid: string) => `Try Out ${titik.findIndex((x) => x.id === pid) + 1}`;
  const semuaTab = [{ id: "ringkasan", nama: "Ringkasan" }, ...titik.map((x) => ({ id: x.id, nama: label(x.id) }))];

  return (
    <section id={`mapel-${id}`} aria-label={nama} className="scroll-mt-16 rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-300 px-4 pt-4 sm:px-5">
        <p className="text-sm font-semibold uppercase tracking-wide text-[#1b4f94]">{judulAtas(nama)}</p>
        <h2 className="text-lg font-semibold leading-snug text-gray-900">{namaPendek(nama)}</h2>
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

      <div className="p-4 sm:p-5">
        {!p ? (
          <IsiRingkasan r={ringkasan} titik={titik} />
        ) : (
          <div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              {label(p.id)} <span className="font-normal normal-case tracking-normal">· dikerjakan {p.tanggal}</span>
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <div>
                <span className={`text-5xl font-bold leading-none ${kategoriTka(p.nilai).teks}`}>{f(p.nilai, 0)}</span>
                <span className="ml-2 text-sm text-gray-500">dari 100</span>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-sm font-semibold ${kategoriTka(p.nilai).latar} ${kategoriTka(p.nilai).teks}`}>
                {kategoriTka(p.nilai).label}
              </span>
            </div>
            <p className="mt-2 text-sm text-gray-700">
              {f(p.skor, p.skor % 1 === 0 ? 0 : 1)} dari {f(p.skorMaks)} soal terjawab benar
            </p>
            {(p.nasionalNilai !== null || p.rataNilai !== null) && (
              <div className="mt-4 pb-7">
                <div className="relative">
                  <Batang s={{ persen: Math.round(p.nilai), pembanding: p.rataNilai !== null ? Math.round(p.rataNilai) : null, nasional: p.nasionalNilai !== null ? Math.round(p.nasionalNilai) : null } as Simpul} netral />
                  <LabelPembanding pem={p.rataNilai} nas={p.nasionalNilai} satuan="" />
                </div>
              </div>
            )}
            {p.nasionalNilai !== null && <p className="text-sm text-gray-500">*Rata-rata siswa se-Indonesia, dari data portal TKA.</p>}
          </div>

          {p.pohon.length > 0 ? (
            <div className="mt-5 border-t border-gray-300 pt-5">
              <h3 className="text-sm font-semibold text-gray-900">Persentase benar per bagian materi</h3>
              <div className="mt-3">
                <RincianTry p={p} />
              </div>
              {p.jumlahBerpeta < p.jumlahSoal && (
                <p className="mt-3 text-sm text-gray-500">
                  {p.jumlahBerpeta} dari {p.jumlahSoal} soal terhitung di rincian ini. Sisanya tetap masuk ke nilai.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-5 border-t border-gray-300 pt-5 text-sm text-gray-600">
              Rincian per bagian materi belum tersedia untuk try out ini. Nilai di atas tetap dihitung dari seluruh soal.
            </p>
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
  nasional: { selisih: number; nilaiNasional: number; siswa: number; dari: string; semua: boolean } | null;
  terakhir: number;
  selisih: number | null;
  /** Selisih nilai siswa terhadap rata-rata semua peserta try out lain, dihitung di try out yang punya pembanding. */
  peserta: { selisih: number; nilai: number; siswa: number; dari: string; semua: boolean } | null;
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
  const adaPeserta = titik.map((t, idx) => ({ t, idx })).filter((x) => x.t.rataNilai !== null);
  const peserta =
    adaPeserta.length > 0
      ? {
          selisih:
            Math.round(adaPeserta.reduce((a, x) => a + x.t.nilai, 0) / adaPeserta.length) -
            Math.round(adaPeserta.reduce((a, x) => a + (x.t.rataNilai as number), 0) / adaPeserta.length),
          nilai: Math.round(adaPeserta.reduce((a, x) => a + (x.t.rataNilai as number), 0) / adaPeserta.length),
          siswa: Math.round(adaPeserta.reduce((a, x) => a + x.t.nilai, 0) / adaPeserta.length),
          dari: adaPeserta.map((x) => `Try Out ${x.idx + 1}`).join(" dan "),
          semua: adaPeserta.length === titik.length,
        }
      : null;

  const bagian = hitungBagian(titik).sort((a, b) => b.rata - a.rata);
  const kuatBagian = bagian.filter((b) => b.rata >= 60).slice(0, 2);
  // Belum ada yang mencapai 60%: tampilkan bagian terbaiknya sebagai titik awal, asal tidak terlalu rendah.
  const awalBagian = kuatBagian.length === 0 ? bagian.filter((b) => b.rata >= 40).slice(0, 1) : [];
  const { berulang, baru } = hitungLemah(titik);
  const prioritas = (berulang.length > 0 ? berulang : baru).slice(0, 3).map((e) => e.nama);

  const tingkat = TINGKAT_KALIMAT[kategoriTka(rataNilai).label];
  let kalimat = `${namaDepan} ${tingkat} di ${namaPendek(nama)} (rata-rata nilai ${f(rataNilai)}).`;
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
      return { selisih: Math.round(siswa) - Math.round(nas), nilaiNasional: nas, siswa: Math.round(siswa), dari: ada.map((x) => `Try Out ${x.idx + 1}`).join(" dan "), semua: ada.length === titik.length };
    })(),
    terakhir,
    selisih,
    peserta,
    kuat: kuatBagian.map((b) => `${b.nama} (${f(b.rata)}%)`),
    awal: awalBagian.map((b) => `${b.nama} (${f(b.rata)}%)`),
    prioritas,
    kalimat,
  };
}

/** Grafik kecil nilai tiap try out. */
function GrafikMini({ nilai, tanggal }: { nilai: number[]; tanggal: string[] }) {
  const W = 300;
  const H = 164;
  const kiri = 36;
  const kanan = 36;
  const atas = 26;
  const bawah = 48;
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
    <div className="mt-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-sm" role="img" aria-label={`Grafik nilai: ${nilai.map((n) => f(n)).join(", ")}`}>
        <path d={garis} fill="none" stroke="#2a6ab5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {nilai.map((n, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(n)} r="5.5" fill="#fff" stroke="#2a6ab5" strokeWidth="3" />
            <text x={x(i)} y={y(n) - 11} textAnchor="middle" fontSize="14" fontWeight="700" fill="#111827">
              {f(n)}
            </text>
            <text x={x(i)} y={H - 23} textAnchor="middle" fontSize="14" fontWeight="600" fill="#374151">
              {`Try Out ${i + 1}`}
            </text>
            <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="14" fill="#9ca3af">
              {tanggal[i]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Satu perbandingan yang berdiri sendiri: nilai siswa dan nilai pembanding dalam dua batang, dengan kesimpulan satu baris. */
/** Tulisan di bawah sebuah garis pembanding pada batang; menempel ke tepi bila garisnya dekat ujung supaya tidak terpotong. */
function LabelGaris({ posisi, children }: { posisi: number; children: React.ReactNode }) {
  const p = Math.min(100, Math.max(0, posisi));
  return (
    <span className="absolute top-full mt-2 whitespace-nowrap text-sm text-gray-600" style={{ left: `${p}%`, transform: `translateX(${p > 75 ? "-100%" : p < 25 ? "0%" : "-50%"})` }}>
      {children}
    </span>
  );
}

/** Tulisan pembanding di bawah batang: bila dua garis berjauhan, masing-masing di bawah garisnya; bila berdekatan, digabung satu baris di tengah. */
function LabelPembanding({ pem, nas, satuan = "%" }: { pem: number | null; nas: number | null; satuan?: string }) {
  const a = pem !== null ? Math.round(pem) : null;
  const b = nas !== null ? Math.round(nas) : null;
  if (a !== null && b !== null) {
    if (Math.abs(a - b) >= 45) {
      return (
        <>
          <LabelGaris posisi={a}>Peserta lain {f(a)}{satuan}</LabelGaris>
          <LabelGaris posisi={b}>Se-Indonesia{satuan === "%" ? "" : "*"} {f(b)}{satuan}</LabelGaris>
        </>
      );
    }
    return (
      <span className="absolute left-1/2 top-full mt-2 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap text-sm text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-[3px] rounded bg-slate-700" />
          Peserta lain {f(a)}{satuan}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-[3px] rounded bg-red-600" />
          Se-Indonesia{satuan === "%" ? "" : "*"} {f(b)}{satuan}
        </span>
      </span>
    );
  }
  if (a !== null) return <LabelGaris posisi={a}>Peserta lain {f(a)}{satuan}</LabelGaris>;
  if (b !== null) return <LabelGaris posisi={b}>Se-Indonesia{satuan === "%" ? "" : "*"} {f(b)}{satuan}</LabelGaris>;
  return null;
}

/** Bagian yang bisa dibuka-tutup, tertutup secara bawaan. */
function Akordeon({ judul, ket, children }: { judul: string; ket?: string; children: React.ReactNode }) {
  return (
    <details className="group py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold uppercase tracking-wide text-gray-700">
          {judul}
          {ket && <span className="ml-2 font-normal normal-case tracking-normal text-gray-500">· {ket}</span>}
        </span>
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-gray-500 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function IsiRingkasan({ r, titik }: { r: RingkasanMapel; titik: RingkasanPaket[] }) {
  const totalSoal = titik.reduce((a, t) => a + t.pohon.reduce((b, e) => b + e.jumlahSoal, 0), 0);
  const kecil = "rounded-full px-2.5 py-1 text-sm font-semibold";
  // Pembanding se-Indonesia hanya dipakai di ringkasan bila berlaku untuk semua try out; kalau sebagian, ada di tab try out terkait.
  const tampilNasional = !!r.nasional && r.nasional.semua;
  const lemah = hitungLemah(titik);
  const jumlahLemah = (titik.length === 1 ? lemah.baru : lemah.berulang).length;
  return (
    <div>
      <p className="text-base leading-relaxed text-gray-900">{r.kalimat}</p>

      <div className="mt-4 border-t border-gray-300 pt-4">
        {r.nilaiPer.length > 1 ? (
          <>
            <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">Perkembangan nilai</p>
            <GrafikMini nilai={r.nilaiPer} tanggal={r.tanggalPer} />
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-gray-300 pt-4">
              <div className="min-w-0">
                <p className="text-sm text-gray-500">Rata-rata {r.jumlah} try out</p>
                <p className="flex items-baseline gap-1.5">
                  <span className={`text-4xl font-bold leading-none ${kategoriTka(r.rataNilai).teks}`}>{f(r.rataNilai)}</span>
                  <span className="text-sm text-gray-500">dari 100</span>
                </p>
              </div>
              <span className={`${kecil} shrink-0 ${kategoriTka(r.rataNilai).latar} ${kategoriTka(r.rataNilai).teks}`}>{kategoriTka(r.rataNilai).label}</span>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">Nilai try out</p>
            <div className="mt-1.5">
              <span className={`${kecil} ${kategoriTka(r.rataNilai).latar} ${kategoriTka(r.rataNilai).teks}`}>{kategoriTka(r.rataNilai).label}</span>
            </div>
            <p className="mt-2 flex items-baseline gap-1.5">
              <span className={`text-6xl font-bold leading-none ${kategoriTka(r.rataNilai).teks}`}>{f(r.rataNilai)}</span>
              <span className="text-sm text-gray-500">dari 100</span>
            </p>
          </>
        )}
        {r.peserta && (
          <div className="mt-4 pb-7">
            <div className="relative">
              <Batang s={{ persen: Math.round(r.rataNilai), pembanding: Math.round(r.peserta.nilai), nasional: null } as Simpul} netral />
              <LabelGaris posisi={Math.round(r.peserta.nilai)}>Peserta lain {f(Math.round(r.peserta.nilai))}</LabelGaris>
            </div>
            {!r.peserta.semua && (
              <p className="mt-3 text-sm leading-snug text-gray-500">Pembanding peserta lain hanya dari {r.peserta.dari} (nilai {r.peserta.dari}: {f(r.peserta.siswa)}).</p>
            )}
          </div>
        )}
        {tampilNasional && r.nasional && (
          <div className="border-t border-gray-300 pt-4">
            <div className="flex items-baseline justify-between gap-4">
              <p className="min-w-0 text-sm font-semibold text-gray-900">Dibanding siswa se-Indonesia*</p>
              <span className="shrink-0 text-sm font-semibold text-gray-900">{f(r.nasional.siswa)}</span>
            </div>
            <div className="mt-3 pb-7 pt-1">
              <div className="relative">
                <Batang s={{ persen: r.nasional.siswa, pembanding: null, nasional: Math.round(r.nasional.nilaiNasional) } as Simpul} netral />
                <LabelGaris posisi={Math.round(r.nasional.nilaiNasional)}>Se-Indonesia {f(Math.round(r.nasional.nilaiNasional))}</LabelGaris>
              </div>
            </div>
            <p className="text-sm leading-snug text-gray-500">*Rata-rata siswa se-Indonesia, dari data portal TKA.</p>
          </div>
        )}
        {!r.peserta && !tampilNasional && (
          <p className="mt-4 text-sm text-gray-700">
            {kategoriTka(r.rataNilai).berikut
              ? `${f((kategoriTka(r.rataNilai).berikut as { selisih: number }).selisih)} poin lagi menuju ${(kategoriTka(r.rataNilai).berikut as { label: string }).label}.`
              : "Sudah di kategori tertinggi. Tinggal dijaga."}
          </p>
        )}
      </div>

      <div className="mt-5 divide-y divide-gray-300 border-y border-gray-300">
        {titik.length > 1 && (
          <Akordeon judul="Persentase benar per bagian materi" ket={`${totalSoal} soal`}>
            <BidangRata titik={titik} />
          </Akordeon>
        )}
        <Akordeon judul="Paling perlu didampingi" ket={jumlahLemah > 0 ? `${jumlahLemah} topik` : undefined}>
          <PanelLemah titik={titik} />
        </Akordeon>
      </div>
      {titik.length > 1 && titik.some((t) => t.pohon.length > 0) && <PerkembanganLengkap titik={titik} />}

    </div>
  );
}

/** "Matematika SD Kelas 6" → "Matematika" untuk kalimat pembuka. */
const namaPendek = (nm: string) => nm.replace(/\s+(SD|SMP|SMA|SMK|MA)(\s.*)?$/i, "");
/** "Matematika SD Kelas 6" → "Hasil Try Out TKA SD" (jenjang diambil dari nama paket). */
const judulAtas = (nm: string) => {
  const j = nm.match(/\b(SD|SMP|SMA|SMK|MA)\b/i)?.[1]?.toUpperCase();
  return `Hasil Try Out TKA${j ? ` ${j}` : ""}`;
};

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
        <p className="mt-0.5 text-sm text-gray-600">{paket.length} try out TKA sudah selesai dikerjakan. Berikut gambaran kesiapan {namaDepan} menghadapi TKA.</p>
      </div>

      <p className="rounded-2xl bg-[#1b4f94] px-5 py-4 text-base font-semibold leading-snug text-white shadow-sm">{kalimatGabungan(namaDepan, ringkasan)}</p>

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
        <BagianMapel key={nm} id={String(i)} nama={nm} titik={titik} ringkasan={ringkasan[i]} />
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

      {(adaDitinjau || adaSmaSmk) && (
        <div className="space-y-1 text-sm leading-relaxed text-gray-500">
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
