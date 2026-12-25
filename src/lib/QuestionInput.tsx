"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type {
  MatchingOptions,
  McqOptions,
  OrderingOptions,
  Question,
  StatementGridOptions,
  TwoTierOptions,
} from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { MathText } from "@/lib/latex";
import IsiSoal from "@/lib/isi-soal";
import { pisahKonteks } from "@/lib/isi-soal-teks";

/**
 * Renders the answer widget for any question type. Shared by the quiz page and
 * by practice mode so a question behaves identically wherever a student meets
 * it — the two flows differ in when answers are submitted, not in how they are
 * entered.
 */
export default function QuestionInput({
  question,
  label,
  value,
  onChange,
  tabel = false,
  kolom,
}: {
  question: Question;
  /** Heading for this question, e.g. "Soal 3" or "Soal 3 dari 10". */
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
  /**
   * Soal pernyataan (Benar/Salah, Mungkin/Tidak Mungkin) disajikan sebagai
   * tabel berkepala dan bergaris, seperti di soal TKA. Bawaannya daftar biasa,
   * yang dipakai latihan mandiri.
   */
  tabel?: boolean;
  /**
   * Tampilan dua kolom seperti soal TKA: konteks soal di kolom kiri, pertanyaan
   * dan pilihan jawaban di kolom kanan, masing-masing bergulir sendiri supaya
   * konteks tetap terlihat saat murid menggulir pilihannya. Batasnya penanda
   * `[pertanyaan]` di dalam soal. `gaya` dan `kelas` dipasang di isi tiap kolom
   * (ukuran font dan batas tinggi gambar milik pemanggil).
   */
  kolom?: { gaya: CSSProperties; kelas: string };
}) {
  // Di tampilan dua kolom, pilihan jawaban dan tabel pernyataan memakai ukuran
  // DAN ketebalan huruf yang sama dengan teks soalnya (`text-sm font-medium`);
  // sebelumnya soal 500 dan pilihannya 400, jadi pilihan tampak lebih kecil.
  const teksIsi = kolom ? "text-sm font-medium" : "text-sm";
  // Pilihan yang seluruhnya gambar diberi huruf A, B, C, D sebagai TEKS di
  // sebelah gambarnya, seukuran teks soal. Dulu huruf itu digambar di dalam
  // gambar dan ikut menyusut atau membesar mengikuti gambarnya.
  const pilihanSoal = (question.options as McqOptions | null)?.choices ?? [];
  const hurufPilihan = pilihanSoal.length > 0 && pilihanSoal.every((c) => /^\s*\[gambar:/i.test(c));
  const dua = kolom ? pisahKonteks(question.prompt) : null;
  const isi = (
    <>
      {question.type !== "fill_blank" && (
        <IsiSoal text={dua ? dua.pertanyaan : question.prompt} className="text-sm font-medium" />
      )}

      {question.type === "mcq_single" && (
        <div className={`mt-2 ${kelasPilihan(question)}`}>
          {(question.options as McqOptions | null)?.choices?.map((choice, i) => (
            // `items-start`: pilihan boleh memuat gambar atau tabel, dan
            // lingkaran yang dipusatkan terhadap gambar setinggi 200px akan
            // melayang jauh dari baris pertamanya.
            <label key={choice} className={`flex items-start gap-2 ${teksIsi}`}>
              <input
                type="radio"
                name={`q_${question.id}`}
                checked={value === choice}
                onChange={() => onChange(choice)}
                className="mt-1"
              />
              {hurufPilihan && <span className="mt-px shrink-0">{String.fromCharCode(65 + i)}.</span>}
              <IsiSoal text={choice} />
            </label>
          ))}
        </div>
      )}

      {question.type === "mcq_multi" && (
        <div className={`mt-2 ${kelasPilihan(question)}`}>
          {(question.options as McqOptions | null)?.choices?.map((choice, i) => {
            const selected = Array.isArray(value) ? (value as string[]) : [];
            return (
              <label key={choice} className={`flex items-start gap-2 ${teksIsi}`}>
                <input
                  type="checkbox"
                  checked={selected.includes(choice)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [...selected, choice]
                        : selected.filter((c) => c !== choice),
                    )
                  }
                  className="mt-1"
                />
                {hurufPilihan && <span className="mt-px shrink-0">{String.fromCharCode(65 + i)}.</span>}
                <IsiSoal text={choice} />
              </label>
            );
          })}
        </div>
      )}

      {question.type === "true_false" && (
        <div className="mt-2 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name={`q_${question.id}`} checked={value === "true"} onChange={() => onChange("true")} />
            Benar
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name={`q_${question.id}`} checked={value === "false"} onChange={() => onChange("false")} />
            Salah
          </label>
        </div>
      )}

      {question.type === "true_false_two_tier" && (
        <TwoTier
          id={question.id}
          options={question.options as TwoTierOptions | null}
          value={value}
          onChange={onChange}
        />
      )}

      {question.type === "short_answer" && (
        <input
          defaultValue={typeof value === "string" ? value : ""}
          onBlur={(e) => onChange(e.target.value)}
          className="mt-2 w-full rounded border border-gray-300 px-3 py-2 text-sm"
          placeholder="Jawaban singkat"
        />
      )}

      {question.type === "essay" && (
        <textarea
          defaultValue={typeof value === "string" ? value : ""}
          onBlur={(e) => onChange(e.target.value)}
          rows={4}
          className="mt-2 w-full rounded border border-gray-300 px-3 py-2 text-sm"
          placeholder="Tulis jawabanmu"
        />
      )}

      {question.type === "matching" && (
        <MatchingInput question={question} value={value} onChange={onChange} />
      )}

      {question.type === "ordering" && (
        <OrderingInput question={question} value={value} onChange={onChange} />
      )}

      {question.type === "fill_blank" && (
        <FillBlankInput question={question} value={value} onChange={onChange} />
      )}

      {question.type === "upload_file" && (
        <UploadFileInput value={value} onChange={onChange} />
      )}

      {question.type === "statement_grid" && (
        <StatementGridInput question={question} value={value} onChange={onChange} tabel={tabel} teksIsi={teksIsi} zoom={Number(kolom?.gaya.zoom ?? 1)} />
      )}
    </>
  );

  if (kolom && dua) {
    // Pilihan berupa gambar butuh lebar: kolom kanan dilebarkan bila ada.
    const gambarPilihan = pilihanSoal.some((c) => /^\s*\[gambar:/i.test(c));
    return (
      <div
        className={`grid h-full min-h-0 grid-cols-1 overflow-y-auto rounded border border-gray-200 md:overflow-hidden ${
          dua.konteks
            ? gambarPilihan
              ? "md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
              : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
            : ""
        }`}
      >
        {dua.konteks && (
          <div className="border-b-2 border-dotted border-gray-300 p-4 md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r-2">
            <div style={kolom.gaya} className={kolom.kelas}>
              <IsiSoal text={dua.konteks} className="text-sm font-medium" />
            </div>
          </div>
        )}
        <div className="p-4 md:min-h-0 md:overflow-y-auto">
          <div style={kolom.gaya} className={kolom.kelas}>
            {isi}
          </div>
        </div>
      </div>
    );
  }

  return (
    <fieldset className="rounded border border-gray-200 p-4">
      {label && <legend className="px-1 text-sm font-medium">{label}</legend>}
      {isi}
    </fieldset>
  );
}

/** Susunan pilihan: satu kolom, atau dua kolom di layar lebar kalau soalnya meminta. */
function kelasPilihan(question: Question): string {
  const kolom = (question.options as McqOptions | null)?.columns ?? 1;
  return kolom >= 2 ? "grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3" : "flex flex-col gap-2";
}

/**
 * One two-way choice per statement. The response is an array of booleans aligned
 * by index with `options.statements`, with null for the rows left unanswered —
 * the same shape the answer key uses, so grading is a positional comparison.
 */
function StatementGridInput({
  question,
  value,
  onChange,
  tabel,
  teksIsi,
  zoom,
}: {
  question: Question;
  value: unknown;
  onChange: (value: unknown) => void;
  tabel: boolean;
  teksIsi: string;
  /** Perbesaran isi soal yang dipilih murid (1 = kecil, 1.3 = sedang). */
  zoom: number;
}) {
  const options = question.options as StatementGridOptions | null;
  const statements = options?.statements ?? [];
  const [trueLabel, falseLabel] = options?.answer_labels ?? ["Benar", "Salah"];
  const judulBaris = options?.statement_label?.trim();
  const answers = Array.isArray(value) ? (value as (boolean | null)[]) : [];

  function setAt(i: number, answer: boolean) {
    const next = statements.map((_, j) => answers[j] ?? null);
    next[i] = answer;
    onChange(next);
  }

  if (tabel) {
    // Di HP pun pernyataan disajikan sebagai tabel. Kolom jawabannya 56px di layar pada
    // ukuran font apa pun (dibagi --z), supaya kalimat mendapat sisa lebarnya. Kartu hanya
    // dipakai bila tabel tidak terbaca: judul kolom panjang, pernyataan bergambar, atau
    // murid memilih font besar.
    const judulPendek = [trueLabel, falseLabel].every(
      (l) => l.length <= 14 && l.split(/\s+/).every((kata) => kata.length <= 7),
    );
    const tabelDiHp = judulPendek && zoom < 1.5 && !statements.some((s) => /\[gambar:/i.test(s));
    return (
      <>
      {/* Kartu dan tabel membaca dan menulis jawaban yang sama. */}
      {!tabelDiHp && (
      <div className="mt-3 flex flex-col gap-3 sm:hidden">
        {judulBaris && (
          <p className="text-xs font-semibold text-gray-500">
            <MathText text={judulBaris} />
          </p>
        )}
        {statements.map((statement, i) => (
          <div key={i} className="rounded-lg border border-gray-300 p-3">
            <p className={teksIsi}>
              <MathText text={statement} />
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {([true, false] as const).map((answer) => {
                const pilih = answers[i] === answer;
                return (
                  <label
                    key={String(answer)}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-2 text-center text-sm font-medium ${
                      pilih ? "border-blue-600 bg-blue-50 text-blue-800" : "border-gray-300 bg-white text-gray-800"
                    }`}
                  >
                    <input
                      type="radio"
                      className="h-5 w-5 shrink-0"
                      name={`q_${question.id}_m_${i}`}
                      checked={pilih}
                      onChange={() => setAt(i, answer)}
                      aria-label={`${statement} — ${answer ? trueLabel : falseLabel}`}
                    />
                    <span>
                      <MathText text={answer ? trueLabel : falseLabel} />
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      )}
      <div className={`mt-3 max-w-full overflow-x-auto ${tabelDiHp ? "" : "hidden sm:block"}`}>
        <table className={`w-full border-collapse ${teksIsi}`}>
          <thead>
            <tr>
              <th className="border border-gray-400 bg-gray-100 px-2 py-2 text-left font-semibold sm:px-3">
                <MathText text={judulBaris || "Pernyataan"} />
              </th>
              {[trueLabel, falseLabel].map((label) => (
                <th key={label} className="w-[calc(56px/var(--z,1))] border border-gray-400 bg-gray-100 px-0.5 py-2 text-center text-[length:calc(12px/var(--z,1))] font-semibold sm:w-40 sm:px-2 sm:text-[length:inherit]">
                  <MathText text={label} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {statements.map((statement, i) => (
              <tr key={i}>
                <td className="border border-gray-400 px-2 py-2 align-middle sm:px-3">
                  <MathText text={statement} />
                </td>
                {([true, false] as const).map((answer) => (
                  <td key={String(answer)} className="border border-gray-400 p-0 text-center">
                    {/* Seluruh sel bisa ditekan, bukan hanya lingkarannya. */}
                    <label className="flex h-full min-h-11 cursor-pointer items-center justify-center py-2">
                      <input
                        type="radio"
                        className="h-5 w-5"
                        name={`q_${question.id}_s_${i}`}
                        checked={answers[i] === answer}
                        onChange={() => setAt(i, answer)}
                        aria-label={`${statement} — ${answer ? trueLabel : falseLabel}`}
                      />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
    );
  }

  return (
    <div className="mt-2 flex flex-col divide-y divide-gray-100">
      {/* Di sini grid-nya berupa daftar, bukan tabel — jadi judul kolom
          pernyataan tampil sebagai judul daftarnya. */}
      {judulBaris && (
        <p className="pb-1 text-xs font-medium text-gray-500">
          <MathText text={judulBaris} />
        </p>
      )}
      {statements.map((statement, i) => (
        <div key={i} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:gap-4">
          <span className="flex-1 text-sm">
            <MathText text={statement} />
          </span>
          <div className="flex shrink-0 gap-4 text-sm">
            {([true, false] as const).map((answer) => (
              <label key={String(answer)} className="flex items-center gap-1">
                <input
                  type="radio"
                  name={`q_${question.id}_s_${i}`}
                  checked={answers[i] === answer}
                  onChange={() => setAt(i, answer)}
                />
                {answer ? trueLabel : falseLabel}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MatchingInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const pairs = (question.options as MatchingOptions | null)?.pairs ?? [];
  const [rightChoices] = useState(() => [...pairs].map((p) => p.right).sort(() => Math.random() - 0.5));
  const mapping = (value as Record<string, string>) ?? {};

  return (
    <div className="mt-2 flex flex-col gap-2">
      {pairs.map((pair) => (
        <div key={pair.left} className="flex items-center gap-2 text-sm">
          <span className="flex-1">
            <MathText text={pair.left} />
          </span>
          <select
            value={mapping[pair.left] ?? ""}
            onChange={(e) => onChange({ ...mapping, [pair.left]: e.target.value })}
            className="flex-1 rounded border border-gray-300 px-2 py-1"
          >
            <option value="">— pilih —</option>
            {rightChoices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

function OrderingInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const items = (question.options as OrderingOptions | null)?.items ?? [];
  const [order, setOrder] = useState<string[]>(() => {
    if (Array.isArray(value)) return value as string[];
    return [...items].sort(() => Math.random() - 0.5);
  });

  function move(i: number, dir: -1 | 1) {
    const next = [...order];
    const swap = i + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[i], next[swap]] = [next[swap], next[i]];
    setOrder(next);
    onChange(next);
  }

  return (
    <div className="mt-2 flex flex-col gap-1">
      {order.map((item, i) => (
        <div key={item} className="flex items-center gap-2 rounded border border-gray-200 px-2 py-1 text-sm">
          <span className="flex-1">
            {i + 1}. <MathText text={item} />
          </span>
          <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-xs disabled:opacity-30">
            ▲
          </button>
          <button
            type="button"
            disabled={i === order.length - 1}
            onClick={() => move(i, 1)}
            className="text-xs disabled:opacity-30"
          >
            ▼
          </button>
        </div>
      ))}
    </div>
  );
}

function FillBlankInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const parts = question.prompt.split("___");
  const blanks = Array.isArray(value) ? (value as string[]) : Array(Math.max(parts.length - 1, 0)).fill("");

  function setBlank(i: number, text: string) {
    const next = [...blanks];
    next[i] = text;
    onChange(next);
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      {parts.map((part, i) => (
        <span key={i} className="flex items-center gap-2">
          <MathText text={part} />
          {i < parts.length - 1 && (
            <input
              defaultValue={blanks[i] ?? ""}
              onBlur={(e) => setBlank(i, e.target.value)}
              className="w-32 rounded border border-gray-300 px-2 py-1"
            />
          )}
        </span>
      ))}
    </div>
  );
}

function UploadFileInput({
  value,
  onChange,
}: {
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [uploading, setUploading] = useState(false);

  async function handleFile(file: File) {
    setUploading(true);
    const supabase = createClient();
    const path = `${Date.now()}-${file.name}`;
    const { data, error } = await supabase.storage.from("quiz-uploads").upload(path, file);
    setUploading(false);
    if (error || !data) return;
    const { data: publicUrl } = supabase.storage.from("quiz-uploads").getPublicUrl(data.path);
    onChange(publicUrl.publicUrl);
  }

  return (
    <div className="mt-2 text-sm">
      <input
        type="file"
        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
        className="text-sm"
      />
      {uploading && <p className="text-gray-500">Mengunggah…</p>}
      {typeof value === "string" && value && (
        <p className="mt-1 text-green-700">Sudah diunggah ✓</p>
      )}
    </div>
  );
}

/**
 * Soal Benar-Salah dua tingkat, dari sisi murid.
 *
 * Kedua tingkat ditampilkan SEKALIGUS, bukan tingkat 2 baru muncul sesudah
 * tingkat 1 dijawab. Memunculkannya bertahap memberi tahu murid bahwa alasannya
 * dinilai terpisah, dan itu mengubah cara ia menjawab tingkat 1 — persis
 * kontaminasi yang bentuk soal ini justru ada untuk menghindarinya.
 *
 * Jawabannya satu objek `{tier1, tier2}`, bentuk yang sama dengan yang dibaca
 * `nilai_jawaban()` di database.
 */
function TwoTier({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: TwoTierOptions | null;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const reasons = options?.tier2_choices ?? [];
  const kini = (value ?? {}) as { tier1?: unknown; tier2?: unknown };

  function ubah(patch: { tier1?: "true" | "false"; tier2?: string }) {
    onChange({ ...kini, ...patch });
  }

  return (
    <div className="mt-2 flex flex-col gap-4">
      <div className="flex gap-4 text-sm">
        {(["true", "false"] as const).map((v) => (
          <label key={v} className="flex items-center gap-2">
            <input
              type="radio"
              name={`q_${id}_t1`}
              checked={kini.tier1 === v}
              onChange={() => ubah({ tier1: v })}
            />
            {v === "true" ? "Benar" : "Salah"}
          </label>
        ))}
      </div>

      <div className="text-sm">
        <p className="text-gray-600">{options?.tier2_prompt || "Alasannya:"}</p>
        <div className="mt-2 flex flex-col gap-2">
          {reasons.map((alasan, i) => (
            <label key={i} className="flex items-start gap-2">
              <input
                type="radio"
                name={`q_${id}_t2`}
                /* Yang dikirim TEKS alasannya, bukan nomornya: itu yang
                   dibandingkan `nilai_jawaban()` dengan kuncinya, dan itu pula
                   yang dikirim permukaan latihan Tera untuk butir yang sama. */
                checked={kini.tier2 === alasan}
                onChange={() => ubah({ tier2: alasan })}
                className="mt-1"
              />
              <MathText text={alasan} />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
