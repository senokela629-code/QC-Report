"use client";

import { useState } from "react";
import {
  Calculator, Plus, Trash2, CheckCircle2, AlertTriangle,
  Layers, Cpu, RefreshCw, Scale, RotateCcw, Image as ImageIcon,
  ZoomIn, ZoomOut, X
} from "lucide-react";

interface JobBomItem {
  stockId: string;
  name: string;
  category: "module" | "komponen";
  qtyPerJob: number;
}

type JobBomMap = {
  [jobName: string]: JobBomItem[];
};

interface StockOption {
  id: string;
  category: "module" | "komponen";
  name: string;
  quantity: number;
}

interface EstimasiRow {
  id: string;
  jobName: string;
  qty: string;
}

interface CalculatedComponent {
  key: string;
  stockId: string;
  name: string;
  category: "module" | "komponen";
  requiredQty: number;
  currentStock?: number;
  diff?: number; // positif/0 = cukup (hijau), negatif = kurang (merah)
}

interface PreviewImageItem {
  src: string;
  label: string;
}

const JOB_PREVIEW_IMAGES: Record<string, PreviewImageItem[]> = {
  rework_ae: [
    { src: "/images/estimasi/Rework_AE-Top.jpeg", label: "Top" },
    { src: "/images/estimasi/Rework_AE-Bot.jpeg", label: "Bottom" },
  ],
  rework_ba: [
    { src: "/images/estimasi/Rework_BA.jpeg", label: "Preview" },
  ],
  replace_connector: [
    { src: "/images/estimasi/Replace_Connector.png", label: "Preview" },
  ],
  assy_uart: [
    { src: "/images/estimasi/UART_Top.jpeg", label: "Top" },
    { src: "/images/estimasi/UART_Bot.jpeg", label: "Bottom" },
  ],
  assy_tes_box: [
    { src: "/images/estimasi/Control_Box.jpeg", label: "Preview" },
  ],
};

function getJobPreviewImages(jobName: string): PreviewImageItem[] {
  if (!jobName) return [];
  const normalized = jobName.trim().toLowerCase();
  return JOB_PREVIEW_IMAGES[normalized] || [];
}

interface MenuEstimasiProps {
  jobList: string[];
  jobBom: JobBomMap;
  theme: "light" | "soft";
}

export default function MenuEstimasi({ jobList, jobBom, theme }: MenuEstimasiProps) {
  const defaultJob = jobList.length > 0 ? jobList[0] : "";

  const [rows, setRows] = useState<EstimasiRow[]>([
    { id: "1", jobName: defaultJob, qty: "1" },
  ]);

  const [results, setResults] = useState<CalculatedComponent[] | null>(null);
  const [hasCompared, setHasCompared] = useState(false);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [unconfiguredJobs, setUnconfiguredJobs] = useState<string[]>([]);

  // State modal zoom preview gambar
  const [zoomImage, setZoomImage] = useState<{ src: string; title: string } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);

  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-slate-50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      { id: Date.now().toString(), jobName: defaultJob, qty: "1" },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setResults(null);
    setHasCompared(false);
  };

  const handleRowChange = (id: string, field: "jobName" | "qty", value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    );
    // Reset hasil perbandingan jika input berubah agar tidak menampilkan data lama
    setHasCompared(false);
  };

  const handleReset = () => {
    setRows([{ id: Date.now().toString(), jobName: defaultJob, qty: "1" }]);
    setResults(null);
    setHasCompared(false);
    setUnconfiguredJobs([]);
  };

  const handleOpenZoom = (src: string, title: string) => {
    setZoomScale(1);
    setZoomImage({ src, title });
  };

  const handleCalculate = () => {
    const validRows = rows.filter((r) => r.jobName && (parseInt(r.qty, 10) || 0) > 0);
    if (validRows.length === 0) {
      alert("Pilih minimal 1 jenis job dan masukkan jumlah order (> 0).");
      return;
    }

    const totalMap: { [key: string]: CalculatedComponent } = {};
    const emptyJobs = new Set<string>();

    for (const row of validRows) {
      const orderQty = parseInt(row.qty, 10) || 0;
      const recipe = jobBom[row.jobName] || [];

      if (recipe.length === 0) {
        emptyJobs.add(row.jobName);
        continue;
      }

      for (const item of recipe) {
        const key = `${item.category}::${item.stockId || item.name.toLowerCase()}`;
        const needed = item.qtyPerJob * orderQty;

        if (!totalMap[key]) {
          totalMap[key] = {
            key,
            stockId: item.stockId,
            name: item.name,
            category: item.category || "komponen",
            requiredQty: 0,
          };
        }
        totalMap[key].requiredQty += needed;
      }
    }

    setUnconfiguredJobs(Array.from(emptyJobs));
    setResults(Object.values(totalMap));
    setHasCompared(false);
  };

  const handleCompareStock = async () => {
    if (!results || results.length === 0) return;

    setLoadingCompare(true);
    try {
      const res = await fetch("/api/stocks");
      const data = await res.json();
      if (!data.success || !Array.isArray(data.stocks)) {
        alert("Gagal mengambil data stok terbaru.");
        return;
      }

      const liveStocks: StockOption[] = data.stocks;

      const compared = results.map((reqItem) => {
        const found = liveStocks.find(
          (st) =>
            st.category === reqItem.category &&
            ((reqItem.stockId && st.id === reqItem.stockId) ||
              st.name.trim().toLowerCase() === reqItem.name.trim().toLowerCase())
        );

        const currentStock = found ? found.quantity : 0;
        const diff = currentStock - reqItem.requiredQty;

        return {
          ...reqItem,
          currentStock,
          diff,
        };
      });

      setResults(compared);
      setHasCompared(true);
    } catch (err) {
      console.error("Error compare stock:", err);
      alert("Terjadi kesalahan jaringan saat mengecek sisa stok.");
    } finally {
      setLoadingCompare(false);
    }
  };

  const shortageCount = hasCompared && results
    ? results.filter((r) => (r.diff ?? 0) < 0).length
    : 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. KALKULATOR INPUT JOB */}
      <div className={`border rounded-3xl p-5 sm:p-6 shadow-xs space-y-5 ${cardBg}`}>
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4 ${isSoft ? "border-slate-700" : "border-slate-100"}`}>
          <div>
            <h2 className={`text-base sm:text-lg font-extrabold flex items-center gap-2 ${textColor}`}>
              <Calculator className="text-indigo-500 shrink-0" size={20} />
              <span>Kalkulator Estimasi Kebutuhan Komponen</span>
            </h2>
            <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
              Pilih jenis job yang ingin diorder beserta jumlahnya, lalu klik <strong>Calculate</strong> untuk menghitung total kebutuhan komponen & module secara otomatis.
            </p>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold w-fit transition ${
              isSoft
                ? "bg-[#1a1f2c] border-slate-700 text-slate-300 hover:bg-[#2a3245]"
                : "bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        </div>

        {/* Baris Input Job */}
        <div className="space-y-4">
          {rows.map((row, idx) => {
            const previewImages = getJobPreviewImages(row.jobName);
            const isDouble = previewImages.length >= 2;

            return (
              <div
                key={row.id}
                className={`p-4 rounded-2xl border space-y-4 ${subBg}`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  <div className="sm:col-span-1 text-xs font-black text-indigo-500">
                    #{idx + 1}
                  </div>

                  <div className="sm:col-span-7">
                    <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                      Pilih Job Description
                    </label>
                    <select
                      value={row.jobName}
                      onChange={(e) => handleRowChange(row.id, "jobName", e.target.value)}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    >
                      <option value="">-- Pilih Jenis Job --</option>
                      {jobList.map((job) => (
                        <option key={job} value={job}>
                          {job} ({(jobBom[job] || []).length} item komponen)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                      Jumlah Order (Pcs/Job)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={row.qty}
                      onChange={(e) => handleRowChange(row.id, "qty", e.target.value)}
                      placeholder="Jumlah"
                      className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-extrabold border text-center focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end pt-2 sm:pt-5">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        className="p-2 text-slate-400 hover:text-rose-500 rounded-xl transition"
                        title="Hapus baris"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Preview Gambar Visual Ilustrasi (Dynamic 1 atau 2 Gambar) */}
                {previewImages.length > 0 && (
                  <div className={`pt-3 border-t ${isSoft ? "border-slate-700/70" : "border-slate-200"}`}>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className={`text-[11px] font-bold flex items-center gap-1.5 ${mutedText}`}>
                        <ImageIcon size={13} className="text-indigo-500" />
                        <span>Visual Ilustrasi: <strong className={textColor}>{row.jobName}</strong></span>
                      </span>
                      <span className={`text-[10px] ${mutedText}`}>
                        Klik gambar untuk memperbesar
                      </span>
                    </div>

                    <div
                      className={`grid gap-3 ${
                        isDouble
                          ? "grid-cols-1 sm:grid-cols-2"
                          : "grid-cols-1 max-w-md mx-auto"
                      }`}
                    >
                      {previewImages.map((img, iIdx) => (
                        <button
                          key={iIdx}
                          type="button"
                          onClick={() =>
                            handleOpenZoom(
                              img.src,
                              `${row.jobName}${isDouble ? ` — ${img.label}` : ""}`
                            )
                          }
                          className={`group relative rounded-2xl border overflow-hidden text-left transition hover:ring-2 hover:ring-indigo-500 ${
                            isSoft
                              ? "bg-[#222834] border-slate-700"
                              : "bg-white border-slate-200 shadow-2xs"
                          }`}
                        >
                          <div className={`w-full h-56 sm:h-64 flex items-center justify-center p-2 ${isSoft ? "bg-[#161b26]" : "bg-slate-100/80"}`}>
                            <img
                              src={img.src}
                              alt={`${row.jobName} ${img.label}`}
                              className="max-w-full max-h-full object-contain rounded-lg transition-transform duration-200 group-hover:scale-[1.02]"
                            />
                          </div>

                          <div className="flex items-center justify-between px-3 py-2 text-[11px] font-bold">
                            <span className={textColor}>
                              {isDouble ? img.label : row.jobName}
                            </span>
                            <span className="inline-flex items-center gap-1 text-indigo-500">
                              <ZoomIn size={13} />
                              <span>Zoom</span>
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Tombol Aksi: Tambah Baris & Calculate */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleAddRow}
            className={`w-full sm:w-auto flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border-2 border-dashed text-xs font-bold transition ${
              isSoft
                ? "border-slate-600 text-indigo-300 hover:bg-[#2a3245]"
                : "border-indigo-300 text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100"
            }`}
          >
            <Plus size={15} />
            <span>Tambah Baris Job</span>
          </button>

          <button
            type="button"
            onClick={handleCalculate}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-3 rounded-xl text-xs sm:text-sm transition shadow-md"
          >
            <Calculator size={16} />
            <span>Calculate Kebutuhan</span>
          </button>
        </div>
      </div>

      {/* Peringatan jika ada job yang belum diatur BOM-nya */}
      {unconfiguredJobs.length > 0 && (
        <div className={`p-4 rounded-2xl border flex items-start gap-3 text-xs ${
          isSoft
            ? "bg-amber-950/40 border-amber-800 text-amber-200"
            : "bg-amber-50 border-amber-200 text-amber-900"
        }`}>
          <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Catatan:</strong> Job{" "}
            <strong>{unconfiguredJobs.join(", ")}</strong> belum memiliki kuota komponen di menu{" "}
            <strong>Setting Job</strong> sehingga belum masuk dalam perhitungan.
          </div>
        </div>
      )}

      {/* 2. HASIL PERHITUNGAN & COMPARE STOK */}
      {results !== null && (
        <div className={`border rounded-3xl p-5 sm:p-6 shadow-xs space-y-5 ${cardBg}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className={`font-extrabold text-base sm:text-lg flex items-center gap-2 ${textColor}`}>
                <Layers className="text-emerald-500" size={20} />
                <span>Hasil Estimasi Kebutuhan ({results.length} Item)</span>
              </h3>
              <p className={`text-xs mt-0.5 ${mutedText}`}>
                Total gabungan komponen & module yang dibutuhkan untuk pesanan yang dipilih.
              </p>
            </div>

            <button
              type="button"
              disabled={loadingCompare || results.length === 0}
              onClick={handleCompareStock}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-extrabold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition shadow-md"
            >
              {loadingCompare ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : (
                <Scale size={16} />
              )}
              <span>
                {loadingCompare ? "Membandingkan Stok..." : "Compare dengan Sisa Stok"}
              </span>
            </button>
          </div>

          {/* Ringkasan Status setelah Compare */}
          {hasCompared && results.length > 0 && (
            <div
              className={`p-4 rounded-2xl border flex items-center gap-3 text-xs sm:text-sm font-bold ${
                shortageCount > 0
                  ? isSoft
                    ? "bg-rose-950/40 border-rose-800 text-rose-200"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                  : isSoft
                  ? "bg-emerald-950/40 border-emerald-800 text-emerald-200"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              {shortageCount > 0 ? (
                <>
                  <AlertTriangle size={20} className="text-rose-500 shrink-0" />
                  <span>
                    Perhatian: Ada <strong>{shortageCount} item</strong> yang stoknya tidak mencukupi (ditandai merah).
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={20} className="text-emerald-500 shrink-0" />
                  <span>
                    Semua stok komponen & module <strong>mencukupi (Aman)</strong> untuk order ini!
                  </span>
                </>
              )}
            </div>
          )}

          {results.length === 0 ? (
            <div className={`py-10 text-center text-xs rounded-2xl border border-dashed ${isSoft ? "border-slate-700 text-slate-400" : "border-slate-300 text-slate-400"}`}>
              Tidak ada kebutuhan komponen yang dapat dihitung. Pastikan job yang dipilih sudah diatur resep komponennya di menu Setting Job.
            </div>
          ) : (
            <div className={`overflow-x-auto rounded-2xl border ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className={isSoft ? "bg-[#1a1f2c] text-slate-300 border-b border-slate-700" : "bg-slate-100 text-slate-700 border-b border-slate-200"}>
                    <th className="py-3 px-4 font-extrabold">Kategori</th>
                    <th className="py-3 px-4 font-extrabold">Nama Komponen / Module</th>
                    <th className="py-3 px-4 font-extrabold text-center">Kebutuhan Order</th>
                    {hasCompared && (
                      <>
                        <th className="py-3 px-4 font-extrabold text-center">Sisa Stok Saat Ini</th>
                        <th className="py-3 px-4 font-extrabold text-right">Status / Selisih</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className={`divide-y ${isSoft ? "divide-slate-700/60" : "divide-slate-100"}`}>
                  {results.map((item) => {
                    const isShort = hasCompared && (item.diff ?? 0) < 0;
                    const isEnough = hasCompared && (item.diff ?? 0) >= 0;

                    return (
                      <tr
                        key={item.key}
                        className={`transition ${
                          isShort
                            ? isSoft
                              ? "bg-rose-950/30"
                              : "bg-rose-50/70"
                            : isEnough
                            ? isSoft
                              ? "bg-emerald-950/20"
                              : "bg-emerald-50/50"
                            : ""
                        }`}
                      >
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1 ${
                              item.category === "module"
                                ? isSoft
                                  ? "bg-amber-950 text-amber-300 border border-amber-800"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                                : isSoft
                                ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                                : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                            }`}
                          >
                            {item.category === "module" ? <Layers size={11} /> : <Cpu size={11} />}
                            {item.category}
                          </span>
                        </td>

                        <td className={`py-3 px-4 font-bold ${textColor}`}>
                          {item.name}
                        </td>

                        <td className="py-3 px-4 text-center">
                          <span className="font-black text-indigo-500">
                            {item.requiredQty} Pcs
                          </span>
                        </td>

                        {hasCompared && (
                          <>
                            <td className={`py-3 px-4 text-center font-bold ${textColor}`}>
                              {item.currentStock ?? 0} Pcs
                            </td>
                            <td className="py-3 px-4 text-right">
                              {isShort ? (
                                <span className="inline-flex items-center gap-1.5 font-extrabold px-3 py-1 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/30">
                                  <AlertTriangle size={13} />
                                  Kurang {Math.abs(item.diff ?? 0)} Pcs
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 font-extrabold px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                  <CheckCircle2 size={13} />
                                  Cukup (Sisa {item.diff ?? 0} Pcs)
                                </span>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL ZOOM PREVIEW GAMBAR */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex flex-col p-4"
          onClick={() => setZoomImage(null)}
        >
          <div
            className="flex items-center justify-between gap-3 bg-slate-900/90 border border-slate-700 text-white px-4 py-3 rounded-2xl max-w-5xl w-full mx-auto shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="font-extrabold text-xs sm:text-sm truncate">
              {zoomImage.title}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                title="Perkecil"
              >
                <ZoomOut size={16} />
              </button>
              <span className="text-xs font-bold w-12 text-center">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.min(4, Number((s + 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                title="Perbesar"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={() => setZoomScale(1)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 transition"
                title="Reset Zoom"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setZoomImage(null)}
                className="p-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white transition ml-1"
                title="Tutup"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div
            className="flex-1 overflow-auto flex items-center justify-center p-4 mt-2"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={zoomImage.src}
              alt={zoomImage.title}
              style={{ transform: `scale(${zoomScale})`, transformOrigin: "center center" }}
              className="max-w-full max-h-full object-contain rounded-xl transition-transform duration-150 shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
