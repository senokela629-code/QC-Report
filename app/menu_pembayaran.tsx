"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  Wallet,
  Pencil,
  X,
  Upload,
  Camera,
  Loader2,
  ArrowDownLeft,
  ArrowUpRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Calendar,
  Image as ImageIcon,
  Save,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { Project } from "./menu_project";

export interface PaymentRecord {
  id: string;
  date: string;
  type: "MASUK" | "DISTRIBUSI";
  title: string;
  amount: number;
  note: string;
  proofPhoto: string;
  createdAt: string;
  createdBy: string;
}

interface MenuPembayaranProps {
  projects: Project[];
  userEmail: string;
  theme: "light" | "soft";
}

function formatRupiah(amount: number): string {
  return "Rp" + Math.round(amount).toLocaleString("id-ID");
}

function formatMonthLabel(ym: string): string {
  if (ym === "ALL") return "Semua Bulan";
  const [year, month] = ym.split("-").map(Number);
  if (!year || !month) return ym;
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function MenuPembayaran({
  projects,
  userEmail,
  theme,
}: MenuPembayaranProps) {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");

  // Modal Isi / Edit per Project
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [masukDate, setMasukDate] = useState<string>(getTodayDateString());
  const [masukAmount, setMasukAmount] = useState<string>("");
  const [masukNote, setMasukNote] = useState<string>("");
  const [masukPhoto, setMasukPhoto] = useState<string>("");

  const [distDate, setDistDate] = useState<string>(getTodayDateString());
  const [distStaff, setDistStaff] = useState<string>("");
  const [distAmount, setDistAmount] = useState<string>("");
  const [distNote, setDistNote] = useState<string>("");
  const [distPhoto, setDistPhoto] = useState<string>("");

  const [isSaving, setIsSaving] = useState(false);

  const masukFileRef = useRef<HTMLInputElement | null>(null);
  const masukCamRef = useRef<HTMLInputElement | null>(null);
  const distFileRef = useRef<HTMLInputElement | null>(null);
  const distCamRef = useRef<HTMLInputElement | null>(null);

  // Modal Preview Gambar + Zoom
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(
    null
  );
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-slate-50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/payments");
      const data = await res.json();
      if (data.success && Array.isArray(data.payments)) {
        setPayments(data.payments);
      }
    } catch (err) {
      console.error("Gagal memuat pembayaran:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  // Petakan payments berdasarkan projectId (__MASUK dan __DISTRIBUSI)
  const paymentMap = useMemo(() => {
    const map: Record<string, PaymentRecord> = {};
    payments.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [payments]);

  // Gabungkan daftar project card (urutkan terlama ke terbaru seperti QC-01, QC-02...)
  const projectRows = useMemo(() => {
    const ordered = [...projects].reverse();
    return ordered.map((proj) => {
      const masuk = paymentMap[`${proj.projectId}__MASUK`] || null;
      const dist = paymentMap[`${proj.projectId}__DISTRIBUSI`] || null;
      const masukVal = masuk?.amount || 0;
      const distVal = dist?.amount || 0;
      const bersih = masukVal - distVal;
      const projectDate = proj.date ? proj.date.slice(0, 10) : "";
      const filterMonth = (masuk?.date || projectDate || "").slice(0, 7);

      return {
        project: proj,
        masuk,
        dist,
        masukVal,
        distVal,
        bersih,
        filterMonth,
      };
    });
  }, [projects, paymentMap]);

  // Daftar bulan unik dari project/pembayaran
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    projectRows.forEach((r) => {
      if (r.filterMonth && r.filterMonth.length === 7) {
        set.add(r.filterMonth);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [projectRows]);

  const filteredRows = useMemo(() => {
    if (selectedMonth === "ALL") return projectRows;
    return projectRows.filter((r) => r.filterMonth === selectedMonth);
  }, [projectRows, selectedMonth]);

  const summary = useMemo(() => {
    let totalMasuk = 0;
    let totalDistribusi = 0;
    filteredRows.forEach((r) => {
      totalMasuk += r.masukVal;
      totalDistribusi += r.distVal;
    });
    return {
      totalMasuk,
      totalDistribusi,
      bersih: totalMasuk - totalDistribusi,
    };
  }, [filteredRows]);

  const handleOpenEditProject = (proj: Project) => {
    const masuk = paymentMap[`${proj.projectId}__MASUK`];
    const dist = paymentMap[`${proj.projectId}__DISTRIBUSI`];
    const defaultDate = proj.date ? proj.date.slice(0, 10) : getTodayDateString();

    setEditingProject(proj);

    setMasukDate(masuk?.date || defaultDate);
    setMasukAmount(masuk?.amount ? String(masuk.amount) : "");
    setMasukNote(masuk?.note || "");
    setMasukPhoto(masuk?.proofPhoto || "");

    setDistDate(dist?.date || defaultDate);
    setDistStaff(dist?.title || "");
    setDistAmount(dist?.amount ? String(dist.amount) : "");
    setDistNote(dist?.note || "");
    setDistPhoto(dist?.proofPhoto || "");
  };

  const handleImagePick = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveProjectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;

    const masukNum = Number(masukAmount) || 0;
    const distNum = Number(distAmount) || 0;

    setIsSaving(true);
    try {
      const requests: Promise<Response>[] = [];

      // Simpan Uang Masuk jika diisi (nominal / catatan / foto)
      if (masukNum > 0 || masukNote.trim() || masukPhoto) {
        requests.push(
          fetch("/api/payments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: `${editingProject.projectId}__MASUK`,
              date: masukDate || getTodayDateString(),
              type: "MASUK",
              title: editingProject.title,
              amount: masukNum,
              note: masukNote.trim(),
              proofPhoto: masukPhoto,
              createdBy: userEmail || "super_admin",
            }),
          })
        );
      }

      // Simpan Distribusi jika diisi (nominal / nama staff / catatan / foto)
      if (distNum > 0 || distStaff.trim() || distNote.trim() || distPhoto) {
        requests.push(
          fetch("/api/payments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: `${editingProject.projectId}__DISTRIBUSI`,
              date: distDate || getTodayDateString(),
              type: "DISTRIBUSI",
              title: distStaff.trim() || `Distribusi ${editingProject.title}`,
              amount: distNum,
              note: distNote.trim(),
              proofPhoto: distPhoto,
              createdBy: userEmail || "super_admin",
            }),
          })
        );
      }

      if (requests.length > 0) {
        await Promise.all(requests);
        await fetchPayments();
      }
      setEditingProject(null);
    } catch {
      alert("Terjadi kesalahan jaringan saat menyimpan pembayaran.");
    } finally {
      setIsSaving(false);
    }
  };

  const openPhotoPreview = (url: string, title: string) => {
    setZoomLevel(1);
    setPreviewPhoto({ url, title });
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* RINGKASAN KAS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`border rounded-2xl p-5 shadow-xs ${cardBg}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-bold ${mutedText}`}>Total Uang Masuk</span>
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-500">
              <ArrowDownLeft size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-emerald-500">
            {formatRupiah(summary.totalMasuk)}
          </div>
          <div className={`text-[11px] mt-1 ${mutedText}`}>
            {formatMonthLabel(selectedMonth)}
          </div>
        </div>

        <div className={`border rounded-2xl p-5 shadow-xs ${cardBg}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-bold ${mutedText}`}>Total Distribusi Staff</span>
            <span className="p-2 rounded-xl bg-rose-500/15 text-rose-500">
              <ArrowUpRight size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-rose-500">
            {formatRupiah(summary.totalDistribusi)}
          </div>
          <div className={`text-[11px] mt-1 ${mutedText}`}>
            {formatMonthLabel(selectedMonth)}
          </div>
        </div>

        <div className={`border rounded-2xl p-5 shadow-xs ${cardBg}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-bold ${mutedText}`}>Total Bersih / Sisa</span>
            <span className="p-2 rounded-xl bg-indigo-500/15 text-indigo-500">
              <Wallet size={16} />
            </span>
          </div>
          <div
            className={`text-2xl font-black ${
              summary.bersih >= 0 ? "text-indigo-500" : "text-rose-500"
            }`}
          >
            {formatRupiah(summary.bersih)}
          </div>
          <div className={`text-[11px] mt-1 ${mutedText}`}>
            Masuk − Distribusi ({formatMonthLabel(selectedMonth)})
          </div>
        </div>
      </div>

      {/* TOOLBAR FILTER BULAN */}
      <div
        className={`border rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 ${cardBg}`}
      >
        <div className="flex items-center gap-2">
          <Calendar size={16} className={mutedText} />
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className={`border rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              isSoft
                ? "bg-[#1a1f2c] border-slate-600 text-slate-100"
                : "bg-white border-slate-300 text-slate-800"
            }`}
          >
            <option value="ALL">Semua Bulan</option>
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatMonthLabel(ym)}
              </option>
            ))}
          </select>
        </div>
        <span className={`text-xs ${mutedText}`}>
          Otomatis menampilkan <strong>{filteredRows.length}</strong> project card
        </span>
      </div>

      {/* TABEL PEMBAYARAN PER PROJECT CARD */}
      <div className={`border rounded-2xl shadow-xs overflow-hidden ${cardBg}`}>
        {loading ? (
          <div className="p-12 text-center">
            <Loader2 size={28} className="animate-spin mx-auto mb-2 text-indigo-500" />
            <p className={`text-xs ${mutedText}`}>Memuat data pembayaran...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-12 text-center">
            <Wallet size={40} className="mx-auto mb-3 opacity-30" />
            <p className={`font-bold text-sm ${textColor}`}>
              Belum ada project card pada periode ini
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead
                className={
                  isSoft ? "bg-[#1a1f2c] text-slate-300" : "bg-slate-100 text-slate-700"
                }
              >
                <tr>
                  <th className="px-4 py-3 font-extrabold whitespace-nowrap">Project</th>
                  <th className="px-4 py-3 font-extrabold whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 font-extrabold text-right whitespace-nowrap">
                    Uang Masuk
                  </th>
                  <th className="px-4 py-3 font-extrabold text-center whitespace-nowrap">
                    Bukti Masuk
                  </th>
                  <th className="px-4 py-3 font-extrabold whitespace-nowrap">
                    Staff Distribusi
                  </th>
                  <th className="px-4 py-3 font-extrabold text-right whitespace-nowrap">
                    Nominal Distribusi
                  </th>
                  <th className="px-4 py-3 font-extrabold text-center whitespace-nowrap">
                    Bukti Transfer
                  </th>
                  <th className="px-4 py-3 font-extrabold text-right whitespace-nowrap">
                    Bersih / Sisa
                  </th>
                  <th className="px-4 py-3 font-extrabold text-center whitespace-nowrap">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody
                className={`divide-y ${
                  isSoft ? "divide-slate-700/70" : "divide-slate-200"
                }`}
              >
                {filteredRows.map(({ project, masuk, dist, masukVal, distVal, bersih }) => {
                  const isFilled = masukVal > 0 || distVal > 0;
                  return (
                    <tr
                      key={project.projectId}
                      className={
                        isSoft
                          ? "hover:bg-[#1a1f2c]/60 transition"
                          : "hover:bg-slate-50 transition"
                      }
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className={`font-extrabold ${textColor}`}>{project.title}</div>
                        <div className={`text-[11px] ${mutedText}`}>
                          {project.totalPcs} pcs &bull;{" "}
                          {project.date
                            ? new Date(project.date).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "-"}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isFilled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 font-bold text-[11px] border border-emerald-500/30">
                            <CheckCircle2 size={12} /> Terisi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 font-bold text-[11px] border border-amber-500/30">
                            <Clock size={12} /> Belum Diisi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap text-emerald-500">
                        {masukVal > 0 ? formatRupiah(masukVal) : "-"}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {masuk?.proofPhoto ? (
                          <button
                            type="button"
                            onClick={() =>
                              openPhotoPreview(
                                masuk.proofPhoto,
                                `Bukti Masuk — ${project.title}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 font-bold text-[11px] border border-emerald-500/30 transition"
                          >
                            <ImageIcon size={12} /> Lihat
                          </button>
                        ) : (
                          <span className={`text-[11px] ${mutedText}`}>-</span>
                        )}
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap ${textColor}`}>
                        {dist?.title || "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap text-rose-500">
                        {distVal > 0 ? formatRupiah(distVal) : "-"}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {dist?.proofPhoto ? (
                          <button
                            type="button"
                            onClick={() =>
                              openPhotoPreview(
                                dist.proofPhoto,
                                `Bukti Transfer — ${project.title}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 font-bold text-[11px] border border-rose-500/30 transition"
                          >
                            <ImageIcon size={12} /> Lihat
                          </button>
                        ) : (
                          <span className={`text-[11px] ${mutedText}`}>-</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-extrabold whitespace-nowrap ${
                          bersih >= 0 ? "text-indigo-500" : "text-rose-500"
                        }`}
                      >
                        {isFilled ? formatRupiah(bersih) : "-"}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenEditProject(project)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs"
                        >
                          <Pencil size={12} /> {isFilled ? "Edit" : "Isi"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL ISI / EDIT PEMBAYARAN PER PROJECT */}
      {editingProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div
            className={`rounded-3xl max-w-2xl w-full flex flex-col shadow-2xl overflow-hidden my-auto max-h-[90vh] border ${cardBg}`}
          >
            <div
              className={`px-6 py-4 flex items-center justify-between shrink-0 ${
                isSoft
                  ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100"
                  : "bg-slate-900 text-white"
              }`}
            >
              <div>
                <h3 className="font-extrabold text-base flex items-center gap-2">
                  <Wallet size={18} className="text-emerald-400" />
                  Pembayaran — {editingProject.title}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Lengkapi detail uang masuk dan distribusi ke staff untuk project ini.
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setEditingProject(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSaveProjectPayment}
              className="p-6 space-y-5 overflow-y-auto flex-1"
            >
              {/* BAGIAN 1: UANG MASUK */}
              <div className={`p-4 rounded-2xl border space-y-3 ${subBg}`}>
                <div className="flex items-center gap-2 text-emerald-500 font-extrabold text-sm">
                  <ArrowDownLeft size={16} /> 1. Uang Masuk (Diterima)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                      Tanggal Diterima
                    </label>
                    <input
                      type="date"
                      value={masukDate}
                      onChange={(e) => setMasukDate(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                      Nominal Masuk (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Contoh: 500000"
                      value={masukAmount}
                      onChange={(e) => setMasukAmount(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Transfer BCA dari Akum"
                    value={masukNote}
                    onChange={(e) => setMasukNote(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-100"
                        : "bg-white border-slate-300 text-slate-800"
                    }`}
                  />
                </div>

                <input
                  ref={masukFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImagePick(e, setMasukPhoto)}
                  className="hidden"
                />
                <input
                  ref={masukCamRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleImagePick(e, setMasukPhoto)}
                  className="hidden"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => masukFileRef.current?.click()}
                    className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-200 hover:border-emerald-400"
                        : "bg-white border-slate-300 text-slate-700 hover:border-emerald-400"
                    }`}
                  >
                    <Upload size={14} /> Bukti dari Galeri
                  </button>
                  <button
                    type="button"
                    onClick={() => masukCamRef.current?.click()}
                    className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-200 hover:border-emerald-400"
                        : "bg-white border-slate-300 text-slate-700 hover:border-emerald-400"
                    }`}
                  >
                    <Camera size={14} /> Foto Kamera
                  </button>
                </div>

                {masukPhoto && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-500/30">
                    <img
                      src={masukPhoto}
                      alt="Bukti masuk"
                      className="w-full max-h-40 object-contain bg-black/5 cursor-zoom-in"
                      onClick={() =>
                        openPhotoPreview(masukPhoto, `Bukti Masuk — ${editingProject.title}`)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setMasukPhoto("")}
                      className="absolute top-2 right-2 p-1 rounded-full bg-rose-600 text-white shadow"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>

              {/* BAGIAN 2: DISTRIBUSI KE STAFF */}
              <div className={`p-4 rounded-2xl border space-y-3 ${subBg}`}>
                <div className="flex items-center gap-2 text-rose-500 font-extrabold text-sm">
                  <ArrowUpRight size={16} /> 2. Distribusi ke Staff
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                      Tanggal Transfer
                    </label>
                    <input
                      type="date"
                      value={distDate}
                      onChange={(e) => setDistDate(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                      Nama Staff
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Staff A"
                      value={distStaff}
                      onChange={(e) => setDistStaff(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                      Nominal Distribusi (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Contoh: 200000"
                      value={distAmount}
                      onChange={(e) => setDistAmount(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${textColor}`}>
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Tambahkan catatan transfer jika perlu..."
                    value={distNote}
                    onChange={(e) => setDistNote(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-100"
                        : "bg-white border-slate-300 text-slate-800"
                    }`}
                  />
                </div>

                <input
                  ref={distFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImagePick(e, setDistPhoto)}
                  className="hidden"
                />
                <input
                  ref={distCamRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleImagePick(e, setDistPhoto)}
                  className="hidden"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => distFileRef.current?.click()}
                    className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-200 hover:border-rose-400"
                        : "bg-white border-slate-300 text-slate-700 hover:border-rose-400"
                    }`}
                  >
                    <Upload size={14} /> Bukti dari Galeri
                  </button>
                  <button
                    type="button"
                    onClick={() => distCamRef.current?.click()}
                    className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      isSoft
                        ? "bg-[#222834] border-slate-600 text-slate-200 hover:border-rose-400"
                        : "bg-white border-slate-300 text-slate-700 hover:border-rose-400"
                    }`}
                  >
                    <Camera size={14} /> Foto Kamera
                  </button>
                </div>

                {distPhoto && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-500/30">
                    <img
                      src={distPhoto}
                      alt="Bukti transfer"
                      className="w-full max-h-40 object-contain bg-black/5 cursor-zoom-in"
                      onClick={() =>
                        openPhotoPreview(
                          distPhoto,
                          `Bukti Transfer — ${editingProject.title}`
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setDistPhoto("")}
                      className="absolute top-2 right-2 p-1 rounded-full bg-rose-600 text-white shadow"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>

              {/* PREVIEW BERSIH */}
              <div
                className={`px-4 py-3 rounded-2xl border flex items-center justify-between ${
                  isSoft
                    ? "bg-indigo-950/30 border-indigo-800/70"
                    : "bg-indigo-50 border-indigo-200"
                }`}
              >
                <span className={`text-xs font-bold ${textColor}`}>
                  Estimasi Bersih / Sisa ({editingProject.title}):
                </span>
                <span className="text-base font-black text-indigo-500">
                  {formatRupiah((Number(masukAmount) || 0) - (Number(distAmount) || 0))}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setEditingProject(null)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition disabled:opacity-40 ${
                    isSoft
                      ? "text-slate-300 hover:bg-slate-800"
                      : "text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save size={14} /> Simpan Pembayaran
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW FOTO + ZOOM IN / ZOOM OUT */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="font-bold text-sm truncate pr-4">{previewPhoto.title}</div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                }
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
                title="Zoom Out"
              >
                <ZoomOut size={16} />
              </button>
              <span className="text-xs font-bold w-12 text-center">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoomLevel((z) => Math.min(4, Number((z + 0.25).toFixed(2))))
                }
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
                title="Zoom In"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
                title="Reset Zoom"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-2 rounded-xl bg-rose-600 hover:bg-rose-700 transition ml-1"
                title="Tutup"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="w-full max-w-4xl flex-1 overflow-auto flex items-center justify-center rounded-2xl bg-black/40 border border-white/10 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewPhoto.url}
              alt={previewPhoto.title}
              style={{
                transform: `scale(${zoomLevel})`,
                transformOrigin: "center center",
              }}
              className="max-h-[75vh] object-contain transition-transform duration-150"
            />
          </div>
        </div>
      )}
    </div>
  );
}
