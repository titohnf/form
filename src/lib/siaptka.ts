import { tesSiapTka } from "./tes-siaptka";

/** Paket try out milik SiapTKA (Matematika SD), dikenali dari judulnya: Try Out 1, lalu Try Out 2 dan 3. */
export const TRY_OUT_1 = "Try Out TKA Matematika SD Kelas 6";
export const paketSiapTka = (judul: string | null | undefined) => judul === TRY_OUT_1 || tesSiapTka(judul);

/** Beranda SiapTKA di Tera (di luar basePath aplikasi ini): dibuka dengan muat penuh, bukan router. */
export const BERANDA_SIAPTKA = "/umum/persiapan";
/** Dipasang Tera saat anak berangkat ke try out dari SiapTKA. */
export const COOKIE_BERANGKAT = "siaptka_berangkat";
