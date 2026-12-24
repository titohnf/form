import localFont from "next/font/local";

const nunito = localFont({ src: "./huruf/nunito-latin.woff2", weight: "200 1000", variable: "--font-nunito", display: "swap" });

/** Layar yang dilihat murid memakai huruf dan warna yang sama dengan Tera (`docs/desain-siswa.md` di repo tera). */
export default function LayoutMurid({ children }: { children: React.ReactNode }) {
  return <div className={`tampilan-siswa ${nunito.variable}`}>{children}</div>;
}
