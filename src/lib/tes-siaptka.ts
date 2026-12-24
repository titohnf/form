/**
 * Tes lanjutan paket SiapTKA, dikenali dari judulnya. Judul lama ("Tes Perkembangan 1 Matematika SD") dan judul baru
 * ("Try Out 2 Matematika SD") sama-sama diterima. Aturannya sama dengan `lib/persiapan-tka/judul-tes.ts` di repo Tera.
 */
export const tesSiapTka = (judul: string | null | undefined): boolean =>
  /^(?:Tes Perkembangan [12]|Try Out [23]) Matematika SD$/.test(judul ?? "");

/** Judul yang dibaca anak: judul lama ditampilkan dengan nama barunya, judul lain apa adanya. */
export const judulTampil = (judul: string): string =>
  judul.replace(/^Tes Perkembangan ([12]) (?=Matematika SD$)/, (_, n) => `Try Out ${Number(n) + 1} `);
