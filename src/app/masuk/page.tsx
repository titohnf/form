import { headers } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Pintu ke halaman masuk Tera. Di balik rewrite, aplikasi ini tidak tahu alamat yang sedang dibuka peserta
 * (tka., sora., app.), jadi halaman kuis cukup mengalihkan ke jalur relatif `/tryout/masuk`; Tera menangkap
 * jalur itu dan mengantar ke `/login` di alamat yang sama. Halaman ini hanya cadangan untuk Tera versi lama.
 */
export default async function Masuk() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "bimbeltera.vercel.app";
  const protokol = h.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  redirect(`${protokol}://${host}/login`);
}
