import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PitaBiru from "@/app/q/[code]/PitaBiru";
import { NOMOR_WA_ADMIN } from "@/lib/kontak";
import HasilView, { type RingkasanPaket } from "./HasilView";
import {
  sisipkanPembanding,
  susunPohon,
  type PetaKompetensi,
  type Simpul,
  type SkorAnalisis,
  type SoalAnalisis,
} from "@/lib/analisis-kompetensi";

export const metadata = { title: "Hasil Try Out" };
export const dynamic = "force-dynamic";

interface SoalHasil {
  id: string;
  nomor: number;
  bobot: number;
  kompetensi: PetaKompetensi | null;
  skor: number;
  skor_rata: number | null;
  tipe: string;
  prompt: string;
  opsi: unknown;
  jawaban: unknown;
  kunci: unknown;
  kunci_ditinjau: boolean;
  kunci_resmi?: boolean;
}
interface PaketHasil {
  quiz_id: string;
  judul: string;
  sumber?: string;
  dikirim: string;
  skor: number | null;
  jumlah_peserta: number;
  soal: SoalHasil[];
}
interface HasilPeserta {
  nama: string;
  paket: PaketHasil[];
  menunggu: { judul: string }[];
}

const MIN_PEMBANDING = 3;

/** Semua indikator (daun pohon) yang punya capaian. */
function daunIndikator(pohon: Simpul[]): Simpul[] {
  const daun: Simpul[] = [];
  const telusuri = (s: Simpul[]) => {
    for (const x of s) {
      if (x.tingkat === "indikator") daun.push(x);
      else telusuri(x.anak);
    }
  };
  telusuri(pohon);
  // Indikator bernama sama yang muncul di beberapa kompetensi digabung jadi satu baris:
  // nomor soal disatukan, capaian dirata-rata menurut jumlah soalnya.
  const gabung = new Map<string, Simpul>();
  for (const d of daun) {
    if (d.persen === null) continue;
    const ada = gabung.get(d.nama);
    if (!ada) {
      gabung.set(d.nama, { ...d, anak: [] });
      continue;
    }
    const total = ada.jumlahSoal + d.jumlahSoal;
    ada.persen = ((ada.persen as number) * ada.jumlahSoal + d.persen * d.jumlahSoal) / total;
    ada.jumlahSoal = total;
    ada.nomorSoal = [...new Set([...ada.nomorSoal, ...d.nomorSoal])].sort((x, y) => x - y);
  }
  return [...gabung.values()];
}

/** Semua indikator mentah (tanpa digabung) dengan capaiannya, untuk membandingkan antar-try out di layar. */
function indikatorMentah(pohon: Simpul[]) {
  const hasil: { nama: string; persen: number; nomorSoal: number[]; jumlahSoal: number }[] = [];
  const telusuri = (s: Simpul[]) => {
    for (const x of s) {
      if (x.tingkat === "indikator") {
        if (x.persen !== null) hasil.push({ nama: x.nama, persen: x.persen, nomorSoal: x.nomorSoal, jumlahSoal: x.jumlahSoal });
      } else telusuri(x.anak);
    }
  };
  telusuri(pohon);
  return hasil;
}

function ringkas(p: PaketHasil, nama: string, kode: string): RingkasanPaket {
  // Persentase nasional hanya ada untuk soal yang diambil dari portal TKA (bukan Simulasi): untuk paket
  // Simulasi angka nasional per indikator tidak boleh dipakai sebagai acuan.
  const dariPortal = !/simulasi/i.test(p.judul);
  if (!dariPortal) {
    p = {
      ...p,
      soal: p.soal.map((s) =>
        s.kompetensi
          ? {
              ...s,
              kompetensi: {
                ...s.kompetensi,
                elemen: { ...s.kompetensi.elemen, nasional: null },
                subelemen: { ...s.kompetensi.subelemen, nasional: null },
                kompetensi: { ...s.kompetensi.kompetensi, nasional: null },
                indikator: { ...s.kompetensi.indikator, nasional: null },
              },
            }
          : s,
      ),
    };
  }
  const soal: SoalAnalisis[] = p.soal.map((s) => ({ id: s.id, nomor: s.nomor, bobot: s.bobot, kompetensi: s.kompetensi }));
  const skorSaya: SkorAnalisis[] = p.soal.map((s) => ({ attemptId: "saya", questionId: s.id, skor: s.skor }));
  let pohon: Simpul[] = susunPohon(soal, skorSaya, ["saya"]);

  const bobotTotal = p.soal.reduce((a, s) => a + s.bobot, 0);
  const skor = p.skor ?? p.soal.reduce((a, s) => a + s.skor, 0);
  const nilai = bobotTotal > 0 ? (skor / bobotTotal) * 100 : 0;

  let rataNilai: number | null = null;
  if (p.jumlah_peserta >= MIN_PEMBANDING && p.soal.every((s) => s.skor_rata !== null)) {
    const skorRata: SkorAnalisis[] = p.soal.map((s) => ({ attemptId: "rata", questionId: s.id, skor: s.skor_rata as number }));
    pohon = sisipkanPembanding(pohon, susunPohon(soal, skorRata, ["rata"]));
    rataNilai = bobotTotal > 0 ? (p.soal.reduce((a, s) => a + (s.skor_rata as number), 0) / bobotTotal) * 100 : null;
  }

  // Perkiraan nilai nasional: persentase nasional tiap indikator, dibobotkan per soal. Hanya dipakai bila
  // soal yang punya data nasional mencakup minimal separuh bobot (SMK, misalnya, tidak punya data nasional).
  const bobotNasional = p.soal.reduce((a, s) => a + (s.kompetensi?.indikator.nasional != null ? s.bobot : 0), 0);
  const nasionalNilai =
    bobotTotal > 0 && bobotNasional / bobotTotal >= 0.5
      ? p.soal.reduce((a, s) => a + (s.kompetensi?.indikator.nasional != null ? s.bobot * (s.kompetensi.indikator.nasional as number) : 0), 0) / bobotNasional
      : null;

  const daun = daunIndikator(pohon);
  // Hanya yang benar-benar lemah (<75%) disebut "perlu diperkuat"; hanya yang benar-benar kuat (>=75%) disebut "kuat".
  const terlemah = [...daun].sort((a, b) => (a.persen as number) - (b.persen as number)).filter((d) => (d.persen as number) < 75).slice(0, 3);
  const terkuat = [...daun].sort((a, b) => (b.persen as number) - (a.persen as number)).filter((d) => (d.persen as number) >= 75).slice(0, 3);

  const pesanWa = encodeURIComponent(
    `Halo Bimbel Tera, saya orang tua ${nama} (kode peserta ${kode}). Setelah melihat hasil ${p.judul}, saya ingin tahu info berlangganan Tera untuk latihan yang sesuai.`,
  );

  return {
    id: p.quiz_id,
    judul: p.judul,
    dikirim: p.dikirim,
    tanggal: p.dikirim
      ? new Date(p.dikirim).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })
      : "",
    nilai,
    skor,
    skorMaks: bobotTotal,
    jumlahPeserta: p.jumlah_peserta,
    soalDitinjau: p.soal.filter((s) => s.kunci_ditinjau).length,
    rataNilai,
    nasionalNilai,
    indikator: indikatorMentah(pohon),
    butir: p.soal.map((s) => ({
      nomor: s.nomor,
      tipe: s.tipe,
      prompt: s.prompt,
      opsi: s.opsi,
      jawaban: s.jawaban,
      kunci: s.kunci,
      ditinjau: s.kunci_ditinjau,
      kunciResmi: s.kunci_resmi === true,
      sumber: p.sumber ?? null,
      skor: s.skor,
      bobot: s.bobot,
    })),
    pohon,
    terlemah,
    terkuat,
    jumlahSoal: p.soal.length,
    jumlahBerpeta: p.soal.filter((s) => s.kompetensi).length,
    pesanWa,
  };
}

export default async function HasilKodePage({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("hasil_peserta_tryout", { p_kode: decodeURIComponent(kode) });
  const hasil = (data as HasilPeserta | null) ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-[#eef3f8]">
      <PitaBiru subjudul="HASIL TRY OUT" kanan={hasil ? <span className="text-sm font-medium">{hasil.nama}</span> : undefined} />
      <main className="mx-auto w-full max-w-3xl flex-1 p-4 py-8">
        {!hasil ? (
          <div className="rounded-lg bg-white p-6 text-center shadow">
            <p className="font-medium text-gray-900">Kode tidak dikenal.</p>
            <p className="mt-1 text-sm text-gray-500">Periksa lagi kodenya, atau tanya tutor.</p>
            <Link href="/hasil" className="mt-4 inline-block text-sm font-medium text-[#1b4f94] underline">
              Coba lagi
            </Link>
          </div>
        ) : hasil.paket.length === 0 ? (
          <div className="rounded-lg bg-white p-6 text-center shadow">
            <p className="font-medium text-gray-900">Halo, {hasil.nama}!</p>
            <p className="mt-2 text-sm text-gray-600">
              {hasil.menunggu.length > 0
                ? "Jawabanmu sudah kami terima. Hasil akan dibuka setelah seluruh sesi try out selesai. Simpan kode pesertamu dan buka halaman ini lagi nanti."
                : "Belum ada try out yang selesai dikerjakan dengan kode ini."}
            </p>
          </div>
        ) : (
          <HasilView
            nama={hasil.nama}
            kode={decodeURIComponent(kode).toUpperCase()}
            waAdmin={NOMOR_WA_ADMIN}
            paket={hasil.paket.map((p) => ringkas(p, hasil.nama, decodeURIComponent(kode).toUpperCase()))}
          />
        )}
      </main>
      <footer className="pb-4 text-center">
        <span className="rounded-full bg-white px-4 py-1.5 text-sm text-gray-600 shadow">© Bimbel Tera</span>
      </footer>
    </div>
  );
}
