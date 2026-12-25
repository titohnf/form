"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Branching, Question } from "@/lib/types";
import { BRANCH_END } from "@/lib/types";
import QuestionInput from "@/lib/QuestionInput";
import TampilanCbt, { type KondisiCbt } from "./TampilanCbt";
import MasukCbt from "./MasukCbt";
import LayarKirim from "./LayarKirim";
import type { PembukaSiapTka } from "./SiapSiapTka";
import { GAGAL_MULAI, paketSiapTka } from "@/lib/siaptka";
import { percobaanMasihBerjalan, startAttempt, startAssessmentAttempt, mulaiDenganKode, mulaiDenganAkun, saveAnswer, finalizeAttempt, kirimPercobaan, jawabanTersimpan, catatKejadian, catatPosisi } from "./actions";
import { susunUntukPeserta } from "@/lib/acak";
import { terjawab } from "@/lib/terjawab";
import { AntreanJawaban, type IsiAntrean } from "@/lib/antrean-jawaban";

interface Student {
  id: string;
  name: string;
}

function resolveNext(
  question: Question,
  response: unknown,
  questions: Question[],
): string | null {
  const branching = question.branching as Branching | null;
  const target = branching?.[String(response)];
  if (target === BRANCH_END) return null;
  if (target) return target;

  const currentIndex = questions.findIndex((q) => q.id === question.id);
  const next = questions[currentIndex + 1];
  return next ? next.id : null;
}

export default function QuizForm({
  quizId,
  shareCode,
  questions,
  students,
  sequential,
  cbt,
  tandaAir,
  acakSoal,
  acakPilihan,
  timeLimitMinutes,
  judul,
  kode,
  paket,
  assessment,
  identitasAwal,
  penguji = false,
  pembuka = null,
}: {
  quizId: string;
  shareCode: string;
  questions: Question[];
  students: Student[];
  sequential: boolean;
  /** Tampilan ala TKA: satu soal per layar, timer, daftar soal. */
  cbt: boolean;
  /** Tanda air nama peserta di layar ujian (mati bawaannya). */
  tandaAir: boolean;
  /** Acak urutan soal / pilihan per peserta (hanya tampilan TKA; stabil per percobaan). */
  acakSoal: boolean;
  acakPilihan: boolean;
  timeLimitMinutes: number | null;
  /** Judul paket, ditampilkan di bilah atas tampilan TKA. */
  judul: string;
  /** Kode bagikan paket ini, dan daftar paket try out TKA yang bisa dipilih di halaman masuk. */
  kode: string;
  paket: { kode: string; judul: string; jenjang?: string; mapel?: string }[];
  /**
   * Nama murid yang sedang login, kalau kode ini sebuah penugasan asesmen.
   * Identitasnya sudah pasti dari sesi login, jadi langkah isi nama / pilih
   * roster dilewati sama sekali.
   */
  assessment: { studentName: string } | null;
  /** Nama siswa Tera yang sedang login (try out TKA), atau null. */
  /** Peserta yang dibawa dari Tera dengan `?kode=`: identitas sudah pasti, layar masuk dilewati. */
  /** Akun penguji: layar konfirmasi memberi tahu bahwa jadwal diabaikan. */
  penguji?: boolean;
  /** Peserta SiapTKA: isi layar "Siap?" yang menggantikan halaman konfirmasi. */
  pembuka?: PembukaSiapTka | null;
  identitasAwal: { tipe: "kode"; kode: string; nama: string } | { tipe: "akun"; nama: string } | null;
}) {
  const [step, setStep] = useState<"name" | "quiz" | "submitting">("name");
  const router = useRouter();
  const [galatKirim, setGalatKirim] = useState(false);
  /** Terkirim sendiri karena waktu habis: hasilnya dibuka sesudah anak membaca pemberitahuannya. */
  const [habis, setHabis] = useState<(() => void) | null>(null);
  const [guestName, setGuestName] = useState("");
  const [studentId, setStudentId] = useState("");
  // Identitas peserta try out TKA: kode peserta (murid luar) atau akun Tera.
  const [identitas] = useState<{ tipe: "kode"; kode: string; nama: string } | { tipe: "akun"; nama: string } | null>(identitasAwal);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [responses, setResponses] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(questions[0]?.id ?? null);
  const [visited, setVisited] = useState(1);
  // Hanya dipakai tampilan TKA. `skew` = jam server dikurangi jam perangkat.
  const [mulaiMs, setMulaiMs] = useState<number | null>(null);
  const [skew, setSkew] = useState(0);
  // Urutan yang diacak per peserta, dengan benih id percobaannya.
  const soalCbt = useMemo(
    () => (cbt && attemptId ? susunUntukPeserta(questions, attemptId, acakSoal, acakPilihan) : questions),
    [cbt, attemptId, questions, acakSoal, acakPilihan],
  );
  const [kondisi, setKondisi] = useState<KondisiCbt>({ nomor: 0, ragu: [] });
  // Jawaban yang belum diterima server menunggu di antrean ini, dicoba lagi sampai sampai
  // (lihat `lib/antrean-jawaban.ts`). Penilaian membaca dari database, jadi jawaban yang
  // hanya ada di perangkat sama dengan jawaban yang hilang.
  const attemptIdRef = useRef<string | null>(null);
  const [tertunda, setTertunda] = useState(0);
  const [antrean] = useState(
    () =>
      new AntreanJawaban(
        async (soalId, jawaban, indeks) => {
          const id = attemptIdRef.current;
          if (!id) throw new Error("percobaan belum dimulai");
          return saveAnswer(quizId, id, soalId, jawaban, indeks);
        },
        (isi) => {
          setTertunda(Object.keys(isi).length);
          if (cbt) {
            try {
              const lama = JSON.parse(localStorage.getItem(`cbt:${shareCode}`) ?? "{}");
              localStorage.setItem(`cbt:${shareCode}`, JSON.stringify({ ...lama, tunda: isi }));
            } catch {
              /* tanpa penyimpanan, hanya pemulihan antrean yang hilang */
            }
          }
        },
      ),
  );
  const [peringatanTunda, setPeringatanTunda] = useState(false);
  useEffect(() => {
    attemptIdRef.current = attemptId;
    if (attemptId) void antrean.siramkan();
  }, [attemptId, antrean]);
  // Peringatan baru muncul bila antrean tak kunjung kosong (sinyal benar-benar bermasalah),
  // bukan setiap kali satu jawaban sedang dalam perjalanan.
  const adaTunda = tertunda > 0;
  useEffect(() => {
    if (!adaTunda) return;
    const t = setTimeout(() => setPeringatanTunda(true), 4000);
    return () => {
      clearTimeout(t);
      setPeringatanTunda(false);
    };
  }, [adaTunda]);
  // Dicoba lagi saat jaringan kembali dan berkala selama ujian berjalan.
  useEffect(() => {
    if (!attemptId) return;
    const coba = () => void antrean.siramkan();
    window.addEventListener("online", coba);
    const t = setInterval(coba, 15000);
    return () => {
      window.removeEventListener("online", coba);
      clearInterval(t);
    };
  }, [attemptId, antrean]);

  // Kalau halaman dimuat ulang di tengah ujian (tab tertutup, HP kehabisan
  // memori), murid melanjutkan percobaan yang sama dengan waktu yang tetap
  // berjalan, bukan memulai ulang dengan waktu penuh.
  const kunciSimpan = `cbt:${shareCode}`;

  // Kode tidak perlu tertinggal di alamat (riwayat, tangkapan layar).
  useEffect(() => {
    if (identitasAwal && window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, [identitasAwal]);

  useEffect(() => {
    if (!cbt) return;
    try {
      const raw = localStorage.getItem(kunciSimpan);
      if (!raw) return;
      const d = JSON.parse(raw) as {
        attemptId: string;
        mulaiMs: number;
        skew: number;
        responses: Record<string, unknown>;
        kondisi: KondisiCbt;
        nama?: string;
        tunda?: IsiAntrean;
      };
      // Tanya server dulu: sisa percobaan yang sudah dihapus, terkirim, atau
      // kehabisan waktu dibuang, dan peserta mulai dari halaman persiapan.
      // Koneksi yang putus sebentar TIDAK boleh dibaca sebagai "tidak layak": panggilannya
      // diulang, dan salinan di perangkat dibuang hanya bila server benar-benar menjawab tidak.
      void (async () => {
        let layak: boolean | null = null;
        for (let i = 0; i < 4 && layak === null; i++) {
          try {
            layak = await percobaanMasihBerjalan(shareCode, d.attemptId);
          } catch {
            await new Promise((r) => setTimeout(r, 800 * (i + 1)));
          }
        }
        if (layak === null) return; // server tak terjangkau: biarkan di persiapan, salinan tetap ada
        if (!layak) {
          try {
            localStorage.removeItem(kunciSimpan);
          } catch {
            /* tidak ada yang bisa dibersihkan */
          }
          return;
        }
        setAttemptId(d.attemptId);
        setMulaiMs(d.mulaiMs);
        setSkew(d.skew);
        setResponses(d.responses ?? {});
        antrean.pulihkan(d.tunda);
        setKondisi(d.kondisi ?? { nomor: 0, ragu: [] });
        if (d.nama) setGuestName(d.nama);
        setStep("quiz");
      })();
    } catch {
      /* penyimpanan tidak tersedia atau rusak: mulai dari awal */
    }
  }, [cbt, kunciSimpan, shareCode, antrean]);

  function simpanCbt(patch: Record<string, unknown>) {
    try {
      const lama = JSON.parse(localStorage.getItem(kunciSimpan) ?? "{}");
      localStorage.setItem(kunciSimpan, JSON.stringify({ ...lama, ...patch }));
    } catch {
      /* tanpa penyimpanan, pemulihan saja yang hilang */
    }
  }

  async function handleStart() {
    if (assessment) {
      setError(null);
      const result = await startAssessmentAttempt(shareCode);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setAttemptId(result.attemptId);
      setStep("quiz");
      return;
    }

    const pakaiIdentitas = cbt && students.length === 0;
    const name = pakaiIdentitas
      ? identitas?.nama ?? ""
      : students.length > 0 ? students.find((s) => s.id === studentId)?.name ?? "" : guestName.trim();
    if (!name) {
      setError(pakaiIdentitas ? "Masuk dulu dengan kode peserta atau akun Tera." : "Nama wajib diisi");
      return;
    }
    setError(null);
    // Koneksi putus melempar galat. Dengan identitas, "mulai" berarti mulai ATAU lanjutkan percobaan yang sama, jadi
    // aman diulang; tanpa penangkap ini tombolnya macet di "Memulai…".
    let result: Awaited<ReturnType<typeof startAttempt>> | null = null;
    for (let i = 0; i < (pakaiIdentitas ? 3 : 1) && !result; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 800 * i));
      try {
        result = pakaiIdentitas
          ? identitas?.tipe === "kode"
            ? await mulaiDenganKode(shareCode, identitas.kode)
            : await mulaiDenganAkun(shareCode)
          : await startAttempt(shareCode, name, students.length > 0 ? studentId : null);
      } catch {
        result = null;
      }
    }
    if (!result) {
      setError(pembuka ? GAGAL_MULAI : "Try out belum bisa dimulai karena koneksi bermasalah. Periksa internetmu, muat ulang halaman, lalu coba lagi.");
      return;
    }
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setAttemptId(result.attemptId);
    if (cbt) {
      simpanCbt({ nama: name });
      const mulai = result.startedAt ? Date.parse(result.startedAt) : Date.now();
      const selisih = result.serverNow ? Date.parse(result.serverNow) - Date.now() : 0;
      setMulaiMs(mulai);
      setSkew(selisih);
      // Melanjutkan percobaan yang sudah ada (salinan di perangkat hilang): ambil jawaban yang
      // sudah tersimpan di server, supaya peserta tidak mengisi ulang dari nomor 1.
      let tersimpan: Record<string, unknown> = {};
      try {
        const t = await jawabanTersimpan(result.attemptId);
        if (t) tersimpan = t.responses;
      } catch {
        /* tanpa pemulihan: lanjut dengan jawaban kosong */
      }
      setResponses(tersimpan);
      simpanCbt({ attemptId: result.attemptId, mulaiMs: mulai, skew: selisih, responses: tersimpan, kondisi: { nomor: 0, ragu: [] } });
    }
    setStep("quiz");
  }

  function handleAnswer(questionId: string, response: unknown, index: number) {
    setResponses((prev) => {
      const baru = { ...prev, [questionId]: response };
      if (cbt) simpanCbt({ responses: baru });
      return baru;
    });
    antrean.tambah(questionId, response, index);
    // Waktu sudah habis menurut server: kirim apa yang sudah tersimpan.
    void antrean.siramkan().then(() => {
      if (antrean.habis) void handleSubmit();
    });
  }

  async function handleSubmit() {
    if (!attemptId || step === "submitting") return;
    const waktuHabis = cbt && timeLimitMinutes !== null && mulaiMs !== null && Date.now() + skew >= mulaiMs + timeLimitMinutes * 60000;
    setStep("submitting");
    setGalatKirim(false);
    // Semua jawaban harus sudah diterima server SEBELUM dinilai. Antrean dicoba beberapa kali;
    // bila masih ada yang tertunda, pengiriman ditahan dan peserta diberi tahu (bukan dikirim
    // diam-diam dengan jawaban yang kurang).
    for (let i = 0; i < 4 && antrean.jumlah > 0; i++) {
      await antrean.siramkan();
      if (antrean.jumlah > 0) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
    if (cbt && antrean.jumlah > 0 && !antrean.habis) {
      setStep("quiz");
      setGalatKirim(true);
      return;
    }
    // Untuk TKA: salinan di perangkat BARU dihapus setelah server menjawab sukses. Dulu dihapus
    // lebih dulu, jadi pengiriman yang putus di tengah jalan meninggalkan jawaban di server tanpa
    // percobaan yang terkirim, dan peserta tidak punya jalan kembali.
    if (cbt) {
      for (let i = 0; i < 5; i++) {
        try {
          const r = await kirimPercobaan(shareCode, attemptId);
          if ("url" in r) {
            try {
              localStorage.removeItem(kunciSimpan);
            } catch {
              /* abaikan */
            }
            // Keluar dari layar penuh supaya halaman hasil tampil biasa.
            if (typeof document !== "undefined" && document.fullscreenElement) {
              void document.exitFullscreen().catch(() => {});
            }
            // Di luar basePath aplikasi ini (SiapTKA di Tera): muat penuh.
            const luar = r.luar;
            const buka = () => {
              setHabis(null);
              if (luar) return window.location.assign(luar);
              router.push(r.url);
              // Jawaban sudah diterima. Bila perpindahan halaman di browser tersangkut, buka halaman hasil dengan muat penuh
              // supaya anak tidak menatap "Mengirim…" tanpa akhir.
              const tujuan = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${r.url}`;
              setTimeout(() => {
                if (!window.location.pathname.includes("/result/")) window.location.assign(tujuan);
              }, 3000);
            };
            if (waktuHabis) setHabis(() => buka);
            else buka();
            return;
          }
          if (r.galat === "tidak_ditemukan") break;
        } catch {
          /* koneksi putus: coba lagi */
        }
        await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
      }
      setStep("quiz");
      setGalatKirim(true);
      return;
    }
    await finalizeAttempt(shareCode, attemptId);
  }

  function handleNext(question: Question) {
    const nextId = resolveNext(question, responses[question.id], questions);
    if (nextId) {
      setCurrentId(nextId);
      setVisited((v) => v + 1);
    } else {
      handleSubmit();
    }
  }

  if (step === "name" && cbt) {
    return (
      <MasukCbt
        judul={judul}
        kode={kode}
        paket={paket}
        jumlahSoal={questions.length}
        menit={timeLimitMinutes}
        namaAsesmen={assessment?.studentName ?? null}
        namaIdentitas={identitas?.nama ?? null}
        dariMenu={identitasAwal !== null}
        penguji={penguji}
        pembuka={pembuka}
        students={students}
        studentId={studentId}
        onStudentId={setStudentId}
        guestName={guestName}
        onGuestName={setGuestName}
        error={error}
        onMulai={handleStart}
      />
    );
  }

  if (step === "name") {
    return (
      <div className="flex flex-col gap-4">
        {error && <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {assessment ? (
          <p className="rounded bg-gray-50 p-3 text-sm">
            Masuk sebagai <span className="font-medium">{assessment.studentName}</span>
          </p>
        ) : students.length > 0 ? (
          <label className="flex flex-col gap-1 text-sm">
            Pilih namamu
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="rounded border border-gray-300 px-3 py-2"
            >
              <option value="">— Pilih nama —</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-sm">
            Nama kamu
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="rounded border border-gray-300 px-3 py-2"
              placeholder="Tulis nama lengkap"
            />
          </label>
        )}
        {cbt && (
          <ul className="list-disc space-y-1 rounded bg-blue-50 p-3 pl-7 text-sm text-blue-900">
            <li>Jumlah soal: {questions.length}</li>
            {timeLimitMinutes && <li>Waktu mengerjakan: {timeLimitMinutes} menit, mulai berjalan setelah kamu menekan tombol di bawah.</li>}
            <li>Soal tampil satu per satu. Kamu bisa kembali ke soal sebelumnya dan menandai soal yang masih ragu-ragu.</li>
            <li>Tekan sebuah gambar untuk memperbesarnya. Ukuran huruf soal bisa diubah dengan tombol A di bagian atas.</li>
            <li>Jangan menutup atau memuat ulang halaman selama mengerjakan.</li>
          </ul>
        )}
        <button
          type="button"
          onClick={handleStart}
          className="self-start tebing min-h-12 rounded-xl bg-tera px-5 text-base font-extrabold text-white"
        >
          {assessment ? "Mulai Asesmen" : "Mulai Mengerjakan"}
        </button>
      </div>
    );
  }

  if (cbt) {
    return (
      <>
      {galatKirim ? (
        <LayarKirim siapTka={paketSiapTka(judul)} k={{ jenis: "belum", kirimLagi: () => void handleSubmit() }} />
      ) : (
        peringatanTunda && (
          <div role="status" className="fixed inset-x-0 top-0 z-[60] bg-amber-500 px-4 py-2 text-center text-sm font-medium text-white shadow-lg">
            {tertunda} jawaban belum tersimpan ke server. Tetap kerjakan; akan dicoba lagi otomatis saat koneksi kembali.
          </div>
        )
      )}
      {step === "submitting" && <LayarKirim siapTka={paketSiapTka(judul)} k={habis ? { jenis: "habis", dijawab: Object.values(responses).filter(terjawab).length, total: questions.length, lanjut: habis } : { jenis: "menilai" }} />}
      <TampilanCbt
        tandaAir={tandaAir}
        onPosisi={(nomorAsli) => {
          if (attemptId) void catatPosisi(attemptId, nomorAsli);
        }}
        onKejadian={(jenis, durasi) => {
          if (attemptId) void catatKejadian(quizId, attemptId, jenis, durasi);
        }}
        judul={judul}
        nama={assessment?.studentName ?? (students.length > 0 ? students.find((s) => s.id === studentId)?.name : undefined) ?? guestName}
        questions={soalCbt}
        responses={responses}
        onAnswer={handleAnswer}
        onSubmit={handleSubmit}
        submitting={step === "submitting"}
        deadline={timeLimitMinutes && mulaiMs !== null ? mulaiMs + timeLimitMinutes * 60000 : null}
        skew={skew}
        kondisiAwal={kondisi}
        onKondisi={(k) => {
          setKondisi(k);
          simpanCbt({ kondisi: k });
        }}
      />
      </>
    );
  }

  if (sequential) {
    const question = questions.find((q) => q.id === currentId);
    if (!question) {
      return (
        <p className="rounded bg-yellow-50 p-4 text-sm text-yellow-700">
          Tidak ada soal untuk ditampilkan.
        </p>
      );
    }
    return (
      <div className="flex flex-col gap-6">
        <p className="text-xs text-gray-400">Soal ke-{visited}</p>
        <QuestionInput
          question={question}
          label={`Soal ${visited}`}
          value={responses[question.id]}
          onChange={(value) => handleAnswer(question.id, value, questions.indexOf(question))}
        />
        <button
          type="button"
          disabled={step === "submitting"}
          onClick={() => handleNext(question)}
          className="tebing min-h-12 rounded-xl bg-tera px-5 text-base font-extrabold text-white disabled:opacity-50"
        >
          {step === "submitting" ? "Mengirim…" : "Lanjut →"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {questions.map((question, index) => (
        <QuestionInput
          key={question.id}
          question={question}
          label={`Soal ${index + 1}`}
          value={responses[question.id]}
          onChange={(value) => handleAnswer(question.id, value, index)}
        />
      ))}

      <button
        type="button"
        disabled={step === "submitting"}
        onClick={handleSubmit}
        className="tebing min-h-12 rounded-xl bg-tera px-5 text-base font-extrabold text-white disabled:opacity-50"
      >
        {step === "submitting" ? "Mengirim…" : "Kirim Jawaban"}
      </button>
    </div>
  );
}

