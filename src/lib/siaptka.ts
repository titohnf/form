import { judulTampil, tesSiapTka } from "./tes-siaptka";

/** Paket try out milik SiapTKA (Matematika SD), dikenali dari judulnya: Try Out 1, lalu Try Out 2 dan 3. */
export const TRY_OUT_1 = "Try Out TKA Matematika SD Kelas 6";
export const paketSiapTka = (judul: string | null | undefined) => judul === TRY_OUT_1 || tesSiapTka(judul);

/** Beranda SiapTKA di Tera (di luar basePath aplikasi ini): dibuka dengan muat penuh, bukan router. */
export const BERANDA_SIAPTKA = "/umum/persiapan";
/** Dipasang Tera saat anak berangkat ke try out dari SiapTKA. */
export const COOKIE_BERANGKAT = "siaptka_berangkat";

/** Nomor try out SiapTKA (1, 2, atau 3) dari judulnya. */
export const nomorSiapTka = (judul: string): number => Number(/^Try Out ([23]) /.exec(judulTampil(judul))?.[1] ?? 1);

/** Try out gagal dibuka karena koneksi. Waktunya belum berjalan, dan itu yang paling perlu diketahui anak. */
export const GAGAL_MULAI = "Soalnya belum terbuka, dan waktunya belum berjalan. Periksa internetmu, lalu tekan lagi.";

/**
 * Kalimat pembuka layar "Siap?". `banding` diisi Tera lewat alamat: "1" bila anak tidak mengerjakan Try Out 2, jadi try out
 * terakhirnya hanya dibandingkan dengan Try Out 1. `akhir`: rencananya pendek dan try out ini memang disebut "terakhir".
 */
export function pembukaSiapTka(judul: string, nama: string, tanda: { banding?: string; akhir?: string } = {}) {
  const n = nomorSiapTka(judul);
  const panggilan = nama.trim().split(/\s+/)[0];
  if (n === 1) return { judul: `Halo, ${panggilan}!`, isi: "Kerjakan Try Out 1 dulu. Dari hasilnya, kami tahu topik mana yang perlu kamu latih.", tombol: "Kerjakan Try Out 1" };
  if (n === 2) return { judul: `Siap, ${panggilan}?`, isi: "Try Out 2 memakai soal baru. Hasilnya dipakai untuk menyusun latihanmu berikutnya.", tombol: "Kerjakan Try Out 2" };
  return {
    judul: `Siap, ${panggilan}?`,
    isi: `Ini try out terakhir sebelum TKA. Hasilnya dibandingkan dengan Try Out 1${tanda.banding === "1" ? "" : " dan Try Out 2"}.`,
    tombol: tanda.akhir === "1" ? "Kerjakan Try Out Terakhir" : "Kerjakan Try Out 3",
  };
}
