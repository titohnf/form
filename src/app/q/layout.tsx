import localFont from "next/font/local";

const jakarta = localFont({ src: "./huruf/jakarta-latin.woff2", weight: "200 800", variable: "--font-jakarta", display: "swap" });

/** Layar yang dilihat murid memakai huruf dan warna yang sama dengan Tera (`docs/desain-siswa.md` di repo tera). */
export default function LayoutMurid({ children }: { children: React.ReactNode }) {
  return <div className={`tampilan-siswa ${jakarta.variable}`}>{children}</div>;
}
