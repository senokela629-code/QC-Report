"use client";

import { useState, useMemo } from "react";
import { Calculator, Copy, Check, DollarSign, FileSpreadsheet, Package } from "lucide-react";
import { Project } from "./menu_project";

interface MenuKalkulasiProps {
  projects: Project[];
  theme: "light" | "soft";
}

type PricingTierId = "akum" | "pa_bimo";

interface PriceMap {
  label: string;
  rework: number;
  replace_connector: number;
  rework_and_replace_connector: number;
}

const PRICING_TIERS: Record<PricingTierId, PriceMap> = {
  akum: {
    label: "Akum",
    rework: 15000,
    replace_connector: 7500,
    rework_and_replace_connector: 22500,
  },
  pa_bimo: {
    label: "Pa Bimo",
    rework: 20000,
    replace_connector: 15000,
    rework_and_replace_connector: 35000,
  },
};

interface CalculationRow {
  key: string;
  label: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

function formatRupiah(amount: number): string {
  return "Rp" + amount.toLocaleString("id-ID");
}

function classifyJobForPricing(jobs: string[] = []): {
  key: "rework_and_replace_connector" | "replace_connector" | "rework" | "other";
  label: string;
} {
  const cleaned = jobs
    .filter((j) => j && j !== "RETURN")
    .map((j) => j.toUpperCase());

  const hasRework = cleaned.some(
    (j) => j === "REWORK_AE" || j === "REWORK_BA" || j.includes("REWORK")
  );
  const hasReplaceConnector = cleaned.some(
    (j) => j === "REPLACE_CONNECTOR" || (j.includes("REPLACE") && j.includes("CONNECTOR"))
  );

  if (hasRework && hasReplaceConnector) {
    return {
      key: "rework_and_replace_connector",
      label: "Replace connector + Rework",
    };
  }
  if (hasReplaceConnector) {
    return {
      key: "replace_connector",
      label: "Replace connector",
    };
  }
  if (hasRework) {
    return {
      key: "rework",
      label: "Rework",
    };
  }
  return {
    key: "other",
    label: cleaned.length > 0 ? cleaned.join(" + ") : "Tanpa Job",
  };
}

export default function MenuKalkulasi({ projects, theme }: MenuKalkulasiProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    projects.length > 0 ? projects[0].projectId : ""
  );
  const [selectedTier, setSelectedTier] = useState<PricingTierId>("akum");
  const [hasCalculated, setHasCalculated] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-slate-50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  const selectedProject = useMemo(() => {
    return projects.find((p) => p.projectId === selectedProjectId) || null;
  }, [projects, selectedProjectId]);

  const calculationResult = useMemo(() => {
    if (!selectedProject) {
      return {
        rows: [] as CalculationRow[],
        totalQty: 0,
        grandTotal: 0,
        copyText: "",
      };
    }

    const tierPrices = PRICING_TIERS[selectedTier];
    const counts: Record<string, { label: string; qty: number; unitPrice: number }> = {};

    selectedProject.items.forEach((item) => {
      const classified = classifyJobForPricing(item.jobs);
      let unitPrice = 0;

      if (classified.key === "rework") unitPrice = tierPrices.rework;
      else if (classified.key === "replace_connector") unitPrice = tierPrices.replace_connector;
      else if (classified.key === "rework_and_replace_connector")
        unitPrice = tierPrices.rework_and_replace_connector;

      if (!counts[classified.key]) {
        counts[classified.key] = {
          label: classified.label,
          qty: 0,
          unitPrice,
        };
      }
      counts[classified.key].qty += 1;
    });

    // Urutkan agar rapi: Rework -> Replace connector -> Replace connector + Rework -> Lainnya
    const order = ["rework", "replace_connector", "rework_and_replace_connector", "other"];
    const rows: CalculationRow[] = Object.entries(counts)
      .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
      .map(([key, val]) => ({
        key,
        label: val.label,
        qty: val.qty,
        unitPrice: val.unitPrice,
        totalPrice: val.qty * val.unitPrice,
      }));

    const totalQty = rows.reduce((sum, r) => sum + r.qty, 0);
    const grandTotal = rows.reduce((sum, r) => sum + r.totalPrice, 0);

    // Format teks siap salin (lurus pakai spasi agar konsisten di semua editor)
    const GAP = "    "; // jarak 4 spasi antar kolom

    const col1Texts = ["Pekerjaan", ...rows.map((r) => r.label), "Total"];
    const col2Texts = ["Qty", ...rows.map((r) => String(r.qty)), String(totalQty)];
    const col3Texts = ["Harga/pcs", ...rows.map((r) => formatRupiah(r.unitPrice)), "-"];

    const maxCol1 = Math.max(...col1Texts.map((t) => t.length));
    const maxCol2 = Math.max(...col2Texts.map((t) => t.length));
    const maxCol3 = Math.max(...col3Texts.map((t) => t.length));

    const lines: string[] = [
      `Kalkulasi ${selectedProject.title} (${tierPrices.label})`,
      ``,
      `${"Pekerjaan".padEnd(maxCol1)}${GAP}${"Qty".padEnd(maxCol2)}${GAP}${"Harga/pcs".padEnd(maxCol3)}${GAP}Total`,
    ];

    rows.forEach((r) => {
      lines.push(
        `${r.label.padEnd(maxCol1)}${GAP}${String(r.qty).padEnd(maxCol2)}${GAP}${formatRupiah(r.unitPrice).padEnd(maxCol3)}${GAP}${formatRupiah(r.totalPrice)}`
      );
    });

    lines.push(
      `${"Total".padEnd(maxCol1)}${GAP}${String(totalQty).padEnd(maxCol2)}${GAP}${"-".padEnd(maxCol3)}${GAP}${formatRupiah(grandTotal)}`
    );

    return {
      rows,
      totalQty,
      grandTotal,
      copyText: lines.join("\n"),
    };
  }, [selectedProject, selectedTier]);

  const handleCalculate = () => {
    if (!selectedProjectId) {
      alert("Pilih project terlebih dahulu!");
      return;
    }
    setHasCalculated(true);
    setIsCopied(false);
  };

  const handleCopyText = async () => {
    if (!calculationResult.copyText) return;
    try {
      await navigator.clipboard.writeText(calculationResult.copyText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = calculationResult.copyText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* CARD FILTER & PEMILIHAN */}
      <div className={`border rounded-2xl p-6 shadow-xs space-y-5 ${cardBg}`}>
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-600 text-white">
            <Calculator size={18} />
          </div>
          <div>
            <h2 className={`font-extrabold text-base ${textColor}`}>
              Kalkulasi Harga Project QC
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Pilih project QC dan tingkatan harga (Akum / Pa Bimo) untuk menghitung total biaya pekerjaan.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Pilih Project */}
          <div className="md:col-span-5">
            <label className={`block text-xs font-bold mb-1.5 ${textColor}`}>
              1. Pilih Project QC
            </label>
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setHasCalculated(false);
              }}
              className={`w-full border rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isSoft
                  ? "bg-[#1a1f2c] border-slate-600 text-slate-100"
                  : "bg-white border-slate-300 text-slate-800"
              }`}
            >
              <option value="">-- Pilih Project --</option>
              {projects.map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.title} ({p.totalPcs} pcs) —{" "}
                  {new Date(p.date).toLocaleDateString("id-ID", { dateStyle: "medium" })}
                </option>
              ))}
            </select>
          </div>

          {/* Pilih Tingkatan Harga */}
          <div className="md:col-span-4">
            <label className={`block text-xs font-bold mb-1.5 ${textColor}`}>
              2. Pilih Hitungan Harga
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedTier("akum");
                  setIsCopied(false);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition flex items-center justify-center gap-1.5 ${
                  selectedTier === "akum"
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : isSoft
                    ? "bg-[#1a1f2c] border-slate-600 text-slate-300 hover:bg-slate-700"
                    : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <DollarSign size={14} /> Akum
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedTier("pa_bimo");
                  setIsCopied(false);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition flex items-center justify-center gap-1.5 ${
                  selectedTier === "pa_bimo"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                    : isSoft
                    ? "bg-[#1a1f2c] border-slate-600 text-slate-300 hover:bg-slate-700"
                    : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <DollarSign size={14} /> Pa Bimo
              </button>
            </div>
          </div>

          {/* Tombol Kalkulasi */}
          <div className="md:col-span-3">
            <button
              type="button"
              onClick={handleCalculate}
              className="w-full py-2.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-sm shadow-sm transition flex items-center justify-center gap-2"
            >
              <Calculator size={16} />
              Kalkulasi
            </button>
          </div>
        </div>

        {/* Info Tarif Aktif */}
        <div className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center gap-x-6 gap-y-2 ${subBg}`}>
          <span className={`font-bold ${textColor}`}>
            Tarif {PRICING_TIERS[selectedTier].label}:
          </span>
          <span className={mutedText}>
            Rework:{" "}
            <strong className={textColor}>
              {formatRupiah(PRICING_TIERS[selectedTier].rework)}
            </strong>
          </span>
          <span className={mutedText}>
            Replace connector:{" "}
            <strong className={textColor}>
              {formatRupiah(PRICING_TIERS[selectedTier].replace_connector)}
            </strong>
          </span>
          <span className={mutedText}>
            Replace connector + Rework:{" "}
            <strong className={textColor}>
              {formatRupiah(PRICING_TIERS[selectedTier].rework_and_replace_connector)}
            </strong>
          </span>
        </div>
      </div>

      {/* HASIL KALKULASI */}
      {hasCalculated && selectedProject ? (
        <div className={`border rounded-2xl p-6 shadow-xs space-y-5 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="text-emerald-500" size={20} />
              <div>
                <h3 className={`font-extrabold text-base ${textColor}`}>
                  Hasil Kalkulasi — {selectedProject.title} ({PRICING_TIERS[selectedTier].label})
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  Total item project: {calculationResult.totalQty} pcs
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyText}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition shadow-sm ${
                isCopied
                  ? "bg-emerald-600 text-white"
                  : "bg-indigo-600 hover:bg-indigo-700 text-white"
              }`}
            >
              {isCopied ? (
                <>
                  <Check size={14} />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy size={14} />
                  <span>Salin Teks</span>
                </>
              )}
            </button>
          </div>

          {/* Tabel Hasil */}
          <div className={`rounded-2xl border overflow-x-auto ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
            <table className="w-full text-sm text-left">
              <thead className={isSoft ? "bg-[#1a1f2c] text-slate-300" : "bg-slate-100 text-slate-700"}>
                <tr>
                  <th className="px-4 py-3 font-extrabold">Pekerjaan</th>
                  <th className="px-4 py-3 font-extrabold text-center">Qty</th>
                  <th className="px-4 py-3 font-extrabold text-right">Harga/pcs</th>
                  <th className="px-4 py-3 font-extrabold text-right">Total</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isSoft ? "divide-slate-700/70" : "divide-slate-200"}`}>
                {calculationResult.rows.map((row) => (
                  <tr
                    key={row.key}
                    className={isSoft ? "hover:bg-[#1a1f2c]/50" : "hover:bg-slate-50"}
                  >
                    <td className={`px-4 py-3 font-semibold ${textColor}`}>{row.label}</td>
                    <td className={`px-4 py-3 text-center font-bold ${textColor}`}>{row.qty}</td>
                    <td className={`px-4 py-3 text-right ${mutedText}`}>
                      {formatRupiah(row.unitPrice)}
                    </td>
                    <td className={`px-4 py-3 text-right font-bold ${textColor}`}>
                      {formatRupiah(row.totalPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot
                className={
                  isSoft
                    ? "bg-emerald-950/40 border-t-2 border-emerald-800"
                    : "bg-emerald-50 border-t-2 border-emerald-200"
                }
              >
                <tr>
                  <td className="px-4 py-3.5 font-black text-emerald-500">Total</td>
                  <td className="px-4 py-3.5 text-center font-black text-emerald-500">
                    {calculationResult.totalQty}
                  </td>
                  <td className="px-4 py-3.5"></td>
                  <td className="px-4 py-3.5 text-right font-black text-emerald-500 text-base">
                    {formatRupiah(calculationResult.grandTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Preview Teks Siap Salin */}
          <div>
            <label className={`block text-xs font-bold mb-1.5 ${mutedText}`}>
              Preview Teks (Siap copy-paste):
            </label>
            <textarea
              readOnly
              value={calculationResult.copyText}
              rows={Math.max(5, calculationResult.rows.length + 4)}
              className={`w-full rounded-xl border p-3.5 text-xs font-mono leading-relaxed focus:outline-none resize-none ${
                isSoft
                  ? "bg-[#1a1f2c] border-slate-700 text-slate-100"
                  : "bg-slate-50 border-slate-200 text-slate-800"
              }`}
            />
          </div>
        </div>
      ) : (
        <div
          className={`rounded-2xl border border-dashed p-12 text-center ${
            isSoft
              ? "bg-[#222834] border-slate-700 text-slate-400"
              : "bg-white border-slate-300 text-slate-400"
          }`}
        >
          <Package size={44} className="mx-auto mb-3 opacity-40" />
          <p className={`font-semibold text-sm ${textColor}`}>
            Pilih project dan hitungan harga lalu klik tombol Kalkulasi
          </p>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Hasil tabel dan teks yang siap disalin akan muncul di sini.
          </p>
        </div>
      )}
    </div>
  );
}
