"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BERANDA_SIAPTKA, GAGAL_MULAI, paketSiapTka } from "@/lib/siaptka";
import SiapSiapTka, { type PembukaSiapTka } from "./SiapSiapTka";
import PitaBiru from "./PitaBiru";

interface Student {
  id: string;
  name: string;
}

/**
 * Alur masuk ala TKA/ANBK, sebelum soal tampil: (1) halaman "Selamat Datang"
 * tempat peserta mengisi namanya, lalu (2) halaman konfirmasi yang memuat data
 * peserta dan petunjuk pengerjaan. Waktu baru berjalan setelah tombol mulai di
 * halaman kedua ditekan.
 */
export default function MasukCbt({
  judul,
  kode,
  paket,
  jumlahSoal,
  menit,
  namaAsesmen,
  namaIdentitas,
  dariMenu = false,
  penguji = false,
  pembuka = null,
  students,
  studentId,
  onStudentId,
  guestName,
  onGuestName,
  error,
  onMulai,
}: {
  judul: string;
  /** Kode bagikan paket yang sedang dibuka. */
  kode: string;
  /** Paket try out TKA yang bisa dipilih; mengganti pilihan membuka paket itu. */
  paket: { kode: string; judul: string; jenjang?: string; mapel?: string }[];
  jumlahSoal: number;
  menit: number | null;
  /** Nama murid yang sudah login (penugasan asesmen); mengabaikan isian nama. */
  namaAsesmen: string | null;
  /** Nama peserta yang sudah dikenali (dari kode atau akun), untuk layar konfirmasi. */
  namaIdentitas: string | null;
  /** Peserta datang dari menu Try Out Tera (sudah dikenali): Kembali membawanya ke menu itu, bukan ke layar masuk lama. */
  dariMenu?: boolean;
  /** Akun penguji: tampilkan banner di layar konfirmasi. */
  penguji?: boolean;
  /** Peserta SiapTKA: layar "Siap?" menggantikan halaman konfirmasi. */
  pembuka?: PembukaSiapTka | null;
  students: Student[];
  studentId: string;
  onStudentId: (id: string) => void;
  guestName: string;
  onGuestName: (nama: string) => void;
  error: string | null;
  onMulai: () => Promise<void> | void;
}) {
  const router = useRouter();
  // Paket yang sedang dibuka selalu ada di daftar, walau belum tercatat di sana.
  const daftarPaket = paket.some((p) => p.kode === kode) ? paket : [{ kode, judul }, ...paket];
  const [tahap, setTahap] = useState<"masuk" | "konfirmasi">(namaAsesmen || namaIdentitas ? "konfirmasi" : "masuk");
  const [galatLokal, setGalatLokal] = useState<string | null>(null);
  const [memulai, setMemulai] = useState(false);

  // Try out terbuka (tanpa roster kelas): peserta dikenali dari kode atau akun, tidak mengetik nama.
  const pakaiIdentitas = !namaAsesmen && students.length === 0;

  const nama = namaAsesmen ?? (pakaiIdentitas ? namaIdentitas ?? "" : students.length > 0 ? students.find((s) => s.id === studentId)?.name ?? "" : guestName.trim());

  /**
   * Layar penuh baru diminta saat tombol Mulai Mengerjakan ditekan, bukan di
   * halaman Selamat Datang. Browser hanya mengizinkannya di dalam penekanan
   * tombol, dan percobaan memintanya dari tombol Lanjut ditolak browser
   * ("not granted"). Perangkat yang tidak mendukungnya (iPhone) dilewati.
   */
  function mintaLayarPenuh() {
    try {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {
      /* tidak didukung */
    }
  }

  function lanjut() {
    if (!nama) {
      setGalatLokal(students.length > 0 ? "Pilih namamu dulu." : "Nama wajib diisi.");
      return;
    }
    setGalatLokal(null);
    setTahap("konfirmasi");
  }

  /** Kembali ke menu Try Out Tera (halaman asal), bukan ke layar masuk kode + pilih paket yang sudah tidak dipakai. */
  function kembaliKeMenu() {
    try {
      const asal = document.referrer ? new URL(document.referrer) : null;
      if (asal && asal.origin === window.location.origin && !asal.pathname.startsWith("/tryout/q")) {
        window.location.href = asal.pathname + asal.search;
        return;
      }
    } catch {
      /* abaikan */
    }
    window.location.href = "/";
  }

  async function mulai() {
    mintaLayarPenuh();
    setGalatLokal(null);
    setMemulai(true);
    try {
      await onMulai();
    } catch {
      setGalatLokal(pembuka ? GAGAL_MULAI : "Try out belum bisa dimulai. Periksa internetmu, lalu coba lagi.");
    } finally {
      setMemulai(false);
    }
  }

  const pesan = galatLokal ?? error;
  // SiapTKA: kartu dan tombol kedua datar, hanya tombol utama yang bertepi bawah tebal. Try out bimbel tetap seperti semula.
  const siapTka = paketSiapTka(judul);

  // Gagal dimulai: keluar lagi dari layar penuh, supaya anak bisa memeriksa internetnya.
  useEffect(() => {
    if (pembuka && pesan && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, [pembuka, pesan]);

  if (pembuka) {
    return <SiapSiapTka p={pembuka} jumlahSoal={jumlahSoal} menit={menit} penguji={penguji} galat={pesan} memulai={memulai} onMulai={mulai} onNanti={() => (window.location.href = BERANDA_SIAPTKA)} />;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-slate-100">
      <PitaBiru />
      <main className="flex flex-1 items-center justify-center p-4">
        <div className={`w-full max-w-md rounded-2xl border-2 border-slate-200 bg-white p-5 sm:p-8 ${siapTka ? "" : "border-b-4 border-b-slate-300"}`}>
          {tahap === "masuk" ? (
            <>
              <div className="flex flex-col items-center text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-tera text-white">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
                    <path d="M12 3 1 9l11 6 9-4.9V17h2V9L12 3Z" />
                    <path d="M5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8l-7 3.8-7-3.8Z" />
                  </svg>
                </span>
                <h1 className="mt-3 text-xl font-extrabold text-slate-900">Selamat Datang</h1>
                <p className="mt-1 text-base text-slate-700">
                  Isi data dan pilih paket soal yang akan dikerjakan untuk memulai try out.
                </p>
              </div>

              <form
                className="mt-6 flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  lanjut();
                }}
              >
                {!pakaiIdentitas && (
                <div>
                  <label htmlFor="nama-peserta" className="text-base font-bold text-slate-900">
                    {students.length > 0 ? "Nama Peserta:" : "Nama Lengkap:"}
                  </label>
                  {students.length > 0 ? (
                    <select
                      id="nama-peserta"
                      value={studentId}
                      onChange={(e) => onStudentId(e.target.value)}
                      className="mt-1.5 min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base outline-none focus:border-tera"
                    >
                      <option value="">Pilih nama</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="nama-peserta"
                      value={guestName}
                      onChange={(e) => onGuestName(e.target.value)}
                      placeholder="Tulis nama lengkap"
                      autoComplete="name"
                      className="mt-1.5 min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base outline-none focus:border-tera"
                    />
                  )}
                </div>

                )}

                <div>
                  <label htmlFor="paket-soal" className="text-base font-bold text-slate-900">
                    Paket Soal:
                  </label>
                  <select
                    id="paket-soal"
                    value={kode}
                    onChange={(e) => {
                      if (e.target.value !== kode) router.push(`/q/${e.target.value}`);
                    }}
                    className="mt-1.5 min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base outline-none focus:border-tera"
                  >
                    {[...new Set(daftarPaket.map((p) => p.jenjang ?? ""))].map((j) => {
                      const isi = daftarPaket.filter((p) => (p.jenjang ?? "") === j);
                      const opsi = isi.map((p) => (
                        <option key={p.kode} value={p.kode}>
                          {p.judul}
                        </option>
                      ));
                      // Dikelompokkan per jenjang supaya tidak salah memilih paket jenjang lain.
                      return j ? (
                        <optgroup key={j} label={`Try Out ${j}`}>
                          {opsi}
                        </optgroup>
                      ) : (
                        opsi
                      );
                    })}
                  </select>
                </div>

                {pesan && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{pesan}</p>}

                <button
                  type="submit"
                  className="tebing flex min-h-12 items-center justify-center rounded-xl bg-tera px-5 py-3 text-base font-extrabold text-white mt-1 w-full"
                >
                  Lanjut
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-xl font-extrabold text-slate-900">Siap mulai?</h1>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
                <dt className="text-slate-600">Nama</dt>
                <dd className="font-bold text-slate-900">{nama}</dd>
                <dt className="text-slate-600">Paket</dt>
                <dd className="font-bold text-slate-900">{judul}</dd>
                <dt className="text-slate-600">Jumlah soal</dt>
                <dd className="font-bold text-slate-900">{jumlahSoal}</dd>
                {menit && (
                  <>
                    <dt className="text-slate-600">Waktu</dt>
                    <dd className="font-bold text-slate-900">{menit} menit</dd>
                  </>
                )}
              </dl>

              <div className="mt-5 rounded-xl bg-slate-100 p-4">
                <p className="text-base font-extrabold text-slate-900">Yang perlu kamu tahu</p>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base leading-snug text-slate-800">
                  <li>Soal tampil satu per satu, dan kamu bisa kembali ke soal sebelumnya.</li>
                  <li>Belum yakin? Tandai dengan Ragu-ragu, lalu cek lagi lewat Daftar soal.</li>
                  <li>Tekan gambar untuk memperbesarnya. Tombol A mengubah ukuran huruf.</li>
                  {menit && <li>Waktu berjalan sejak kamu menekan Mulai. Saat waktu habis, jawabanmu terkirim sendiri.</li>}
                  <li>Tetap di halaman ini sampai selesai. Berpindah tab atau aplikasi akan dicatat dan bisa dilihat tutor.</li>
                </ul>
              </div>

              {penguji && (
                <p role="note" className="mt-4 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                  <strong className="font-semibold">Ini akun penguji.</strong> Jadwal buka dan tutup tidak berlaku untukmu, supaya kamu bisa melihat soal dan menguji kunci jawaban. Jawabanmu hanya untuk menguji dan tidak perlu disimpan: jangan dihitung sebagai nilai atau pengerjaan siswa.
                </p>
              )}

              {pesan && <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{pesan}</p>}

              <div className="mt-5 flex gap-2">
                {!namaAsesmen && (
                  <button
                    type="button"
                    onClick={dariMenu ? kembaliKeMenu : () => setTahap("masuk")}
                    disabled={memulai}
                    className={`min-h-12 rounded-xl border-2 bg-white px-4 text-base font-bold text-slate-800 active:bg-slate-100 ${siapTka ? "border-slate-300" : "border-b-4 border-slate-200 border-b-slate-300"}`}
                  >
                    Kembali
                  </button>
                )}
                <button
                  type="button"
                  onClick={mulai}
                  disabled={memulai}
                  className="tebing flex min-h-12 items-center justify-center rounded-xl bg-tera px-5 py-3 text-base font-extrabold text-white flex-1 disabled:opacity-60"
                >
                  {memulai ? "Memulai…" : "Mulai Mengerjakan"}
                </button>
              </div>
            </>
          )}
        </div>
      </main>
      <footer className="pb-4 text-center">
        <span className="rounded-full bg-white px-4 py-1.5 text-xs text-slate-600">© Bimbel Tera</span>
      </footer>
    </div>
  );
}
