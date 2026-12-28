"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Calculator,
  Copy,
  Check,
  DollarSign,
  FileSpreadsheet,
  Package,
  Settings,
  Plus,
  Trash2,
  X,
  Loader2,
  Save,
} from "lucide-react";
import { Project } from "./menu_project";

export interface PricingTier {
  id: string;
  label: string;
  rework?: number;
  replace_connector?: number;
  rework_and_replace_connector?: number;
  prices?: Record<string, number>;
}

interface ReportPriceAccess {
  email: string;
  tierId: string;
}

interface SheetUser {
  email: string;
  name: string;
  role: string;
}

interface MenuKalkulasiProps {
  projects: Project[];
  jobList: string[];
  theme: "light" | "soft";
}

const DEFAULT_PRICING_TIERS: PricingTier[] = [
  {
    id: "akum",
    label: "Akum",
    rework: 15000,
    replace_connector: 7500,
    rework_and_replace_connector: 22500,
    prices: {
      REWORK: 15000,
      REPLACE_CONNECTOR: 7500,
      REWORK_AND_REPLACE_CONNECTOR: 22500,
    },
  },
  {
    id: "pa_bimo",
    label: "Pa Bimo",
    rework: 20000,
    replace_connector: 15000,
    rework_and_replace_connector: 35000,
    prices: {
      REWORK: 20000,
      REPLACE_CONNECTOR: 15000,
      REWORK_AND_REPLACE_CONNECTOR: 35000,
    },
  },
];

interface PricingFieldDef {
  key: string;
  label: string;
}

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

function formatJobLabel(key: string): string {
  if (key === "REWORK") return "Rework";
  if (key === "REPLACE_CONNECTOR") return "Replace connector";
  if (key === "REWORK_AND_REPLACE_CONNECTOR") return "Replace connector + Rework";
  return key;
}

function getTierPrice(tier: PricingTier, key: string): number {
  if (tier.prices && typeof tier.prices[key] === "number") {
    return tier.prices[key];
  }
  if (key === "REWORK") return tier.rework || 0;
  if (key === "REPLACE_CONNECTOR") return tier.replace_connector || 0;
  if (key === "REWORK_AND_REPLACE_CONNECTOR") return tier.rework_and_replace_connector || 0;
  return 0;
}

function calculateComboPrice(tier: PricingTier, jobs: string[] = []): number {
  const cleaned = jobs
    .filter((j) => j && j !== "RETURN")
    .map((j) => j.trim().toUpperCase());

  if (cleaned.length === 0) return 0;

  const hasRework = cleaned.some(
    (j) => j === "REWORK_AE" || j === "REWORK_BA" || j.includes("REWORK")
  );
  const hasReplaceConnector = cleaned.some(
    (j) => j === "REPLACE_CONNECTOR" || (j.includes("REPLACE") && j.includes("CONNECTOR"))
  );
  const otherJobs = cleaned.filter(
    (j) =>
      !(j === "REWORK_AE" || j === "REWORK_BA" || j.includes("REWORK")) &&
      !(j === "REPLACE_CONNECTOR" || (j.includes("REPLACE") && j.includes("CONNECTOR")))
  );

  let total = 0;

  if (hasRework && hasReplaceConnector) {
    total += getTierPrice(tier, "REWORK_AND_REPLACE_CONNECTOR");
  } else if (hasRework) {
    total += getTierPrice(tier, "REWORK");
  } else if (hasReplaceConnector) {
    total += getTierPrice(tier, "REPLACE_CONNECTOR");
  }

  otherJobs.forEach((job) => {
    total += getTierPrice(tier, job);
  });

  return total;
}

function classifyJobForPricing(jobs: string[] = []): {
  key: string;
  label: string;
} {
  const cleaned = jobs
    .filter((j) => j && j !== "RETURN")
    .map((j) => j.toUpperCase());

  if (cleaned.length === 0) {
    return { key: "TANPA_JOB", label: "Tanpa Job" };
  }

  const hasRework = cleaned.some(
    (j) => j === "REWORK_AE" || j === "REWORK_BA" || j.includes("REWORK")
  );
  const hasReplaceConnector = cleaned.some(
    (j) => j === "REPLACE_CONNECTOR" || (j.includes("REPLACE") && j.includes("CONNECTOR"))
  );
  const otherJobs = cleaned.filter(
    (j) =>
      !(j === "REWORK_AE" || j === "REWORK_BA" || j.includes("REWORK")) &&
      !(j === "REPLACE_CONNECTOR" || (j.includes("REPLACE") && j.includes("CONNECTOR")))
  );

  if (hasRework && hasReplaceConnector && otherJobs.length === 0) {
    return {
      key: "REWORK_AND_REPLACE_CONNECTOR",
      label: "Replace connector + Rework",
    };
  }
  if (hasReplaceConnector && !hasRework && otherJobs.length === 0) {
    return {
      key: "REPLACE_CONNECTOR",
      label: "Replace connector",
    };
  }
  if (hasRework && !hasReplaceConnector && otherJobs.length === 0) {
    return {
      key: "REWORK",
      label: "Rework",
    };
  }

  if (!hasRework && !hasReplaceConnector && otherJobs.length === 1) {
    return {
      key: otherJobs[0],
      label: otherJobs[0],
    };
  }

  const combinedKey = cleaned.sort().join(" + ");
  return {
    key: combinedKey,
    label: combinedKey,
  };
}

export default function MenuKalkulasi({ projects, jobList, theme }: MenuKalkulasiProps) {
  const [pricingTiers, setPricingTiers] = useState<PricingTier[]>(DEFAULT_PRICING_TIERS);
  const [loadingTiers, setLoadingTiers] = useState(true);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    projects.length > 0 ? projects[0].projectId : ""
  );
  const [selectedTierId, setSelectedTierId] = useState<string>("akum");
  const [hasCalculated, setHasCalculated] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  // State Modal Kelola Tarif
  const [isSettingOpen, setIsSettingOpen] = useState(false);
  const [draftTiers, setDraftTiers] = useState<PricingTier[]>([]);
  const [isSavingTiers, setIsSavingTiers] = useState(false);

  // State Akses Hitung pada Laporan Teks (Admin dari sheet Users)
  const [usersList, setUsersList] = useState<SheetUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [reportAccessList, setReportAccessList] = useState<ReportPriceAccess[]>([]);
  const [newAccessEmail, setNewAccessEmail] = useState("");
  const [newAccessTierId, setNewAccessTierId] = useState("");
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-slate-50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  const pricingFields: PricingFieldDef[] = useMemo(() => {
    const fields: PricingFieldDef[] = [
      { key: "REWORK", label: "Rework" },
      { key: "REPLACE_CONNECTOR", label: "Replace connector" },
      { key: "REWORK_AND_REPLACE_CONNECTOR", label: "Replace connector + Rework" },
    ];
    const usedKeys = new Set(fields.map((f) => f.key));

    jobList.forEach((rawJob) => {
      const upper = rawJob.trim().toUpperCase();
      if (!upper || upper === "RETURN") return;
      if (upper.includes("REWORK") || upper === "REPLACE_CONNECTOR") return;
      if (!usedKeys.has(upper)) {
        usedKeys.add(upper);
        fields.push({ key: upper, label: upper });
      }
    });

    return fields;
  }, [jobList]);

  useEffect(() => {
    const loadSettingsAndUsers = async () => {
      try {
        const [settingsRes, usersRes] = await Promise.all([
          fetch("/api/settings"),
          fetch("/api/users"),
        ]);

        const settingsData = await settingsRes.json();
        if (
          settingsData.success &&
          Array.isArray(settingsData.pricingTiers) &&
          settingsData.pricingTiers.length > 0
        ) {
          setPricingTiers(settingsData.pricingTiers);
          setSelectedTierId(settingsData.pricingTiers[0].id);
        }
        if (settingsData.success && Array.isArray(settingsData.reportPriceAccess)) {
          setReportAccessList(settingsData.reportPriceAccess);
        }

        const usersData = await usersRes.json();
        if (usersData.success && Array.isArray(usersData.users)) {
          // Tampilkan admin & observer (non super_admin), urutkan admin di atas
          const filtered = (usersData.users as SheetUser[])
            .filter((u) => u.role.toLowerCase() !== "super_admin")
            .sort((a, b) => {
              if (a.role === "admin" && b.role !== "admin") return -1;
              if (a.role !== "admin" && b.role === "admin") return 1;
              return a.name.localeCompare(b.name);
            });
          setUsersList(filtered);
        }
      } catch (err) {
        console.error("Gagal memuat tarif/users:", err);
      } finally {
        setLoadingTiers(false);
        setLoadingUsers(false);
      }
    };
    loadSettingsAndUsers();
  }, []);

  const selectedProject = useMemo(() => {
    return projects.find((p) => p.projectId === selectedProjectId) || null;
  }, [projects, selectedProjectId]);

  const activeTier = useMemo(() => {
    return (
      pricingTiers.find((t) => t.id === selectedTierId) ||
      pricingTiers[0] ||
      DEFAULT_PRICING_TIERS[0]
    );
  }, [pricingTiers, selectedTierId]);

  const calculationResult = useMemo(() => {
    if (!selectedProject || !activeTier) {
      return {
        rows: [] as CalculationRow[],
        totalQty: 0,
        grandTotal: 0,
        copyText: "",
      };
    }

    const counts: Record<string, { label: string; qty: number; unitPrice: number }> = {};

    selectedProject.items.forEach((item) => {
      const classified = classifyJobForPricing(item.jobs);
      const unitPrice = calculateComboPrice(activeTier, item.jobs);

      if (!counts[classified.key]) {
        counts[classified.key] = {
          label: classified.label,
          qty: 0,
          unitPrice,
        };
      }
      counts[classified.key].qty += 1;
    });

    const priority = ["REWORK", "REPLACE_CONNECTOR", "REWORK_AND_REPLACE_CONNECTOR"];
    const rows: CalculationRow[] = Object.entries(counts)
      .sort(([a], [b]) => {
        const ia = priority.indexOf(a);
        const ib = priority.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
      })
      .map(([key, val]) => ({
        key,
        label: val.label,
        qty: val.qty,
        unitPrice: val.unitPrice,
        totalPrice: val.qty * val.unitPrice,
      }));

    const totalQty = rows.reduce((sum, r) => sum + r.qty, 0);
    const grandTotal = rows.reduce((sum, r) => sum + r.totalPrice, 0);

    const GAP = "    ";

    const col1Texts = ["Pekerjaan", ...rows.map((r) => r.label), "Total"];
    const col2Texts = ["Qty", ...rows.map((r) => String(r.qty)), String(totalQty)];
    const col3Texts = ["Harga/pcs", ...rows.map((r) => formatRupiah(r.unitPrice)), "-"];

    const maxCol1 = Math.max(...col1Texts.map((t) => t.length));
    const maxCol2 = Math.max(...col2Texts.map((t) => t.length));
    const maxCol3 = Math.max(...col3Texts.map((t) => t.length));

    const lines: string[] = [
      `Kalkulasi ${selectedProject.title} (${activeTier.label})`,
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
  }, [selectedProject, activeTier]);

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

  // Handler Modal Kelola Tarif
  const handleOpenSettingModal = () => {
    const normalized: PricingTier[] = pricingTiers.map((t) => {
      const map: Record<string, number> = { ...(t.prices || {}) };
      pricingFields.forEach((f) => {
        if (typeof map[f.key] !== "number") {
          map[f.key] = getTierPrice(t, f.key);
        }
      });
      return {
        ...t,
        prices: map,
      };
    });
    setDraftTiers(JSON.parse(JSON.stringify(normalized)));
    setIsSettingOpen(true);
  };

  const handleAddTier = () => {
    const newId = `tier_${Date.now()}`;
    const emptyPrices: Record<string, number> = {};
    pricingFields.forEach((f) => {
      emptyPrices[f.key] = 0;
    });

    setDraftTiers((prev) => [
      ...prev,
      {
        id: newId,
        label: "Kategori Baru",
        rework: 0,
        replace_connector: 0,
        rework_and_replace_connector: 0,
        prices: emptyPrices,
      },
    ]);
  };

  const handleUpdateDraftLabel = (index: number, label: string) => {
    setDraftTiers((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], label };
      return updated;
    });
  };

  const handleUpdateDraftPrice = (index: number, fieldKey: string, value: string) => {
    const numVal = Math.max(0, Number(value) || 0);
    setDraftTiers((prev) => {
      const updated = [...prev];
      const current = updated[index];
      const nextPrices = { ...(current.prices || {}), [fieldKey]: numVal };

      updated[index] = {
        ...current,
        prices: nextPrices,
        rework: fieldKey === "REWORK" ? numVal : current.rework,
        replace_connector:
          fieldKey === "REPLACE_CONNECTOR" ? numVal : current.replace_connector,
        rework_and_replace_connector:
          fieldKey === "REWORK_AND_REPLACE_CONNECTOR"
            ? numVal
            : current.rework_and_replace_connector,
      };
      return updated;
    });
  };

  const handleRemoveDraftTier = (index: number) => {
    if (draftTiers.length <= 1) {
      alert("Minimal harus ada 1 kategori tarif.");
      return;
    }
    setDraftTiers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveTiersToSheet = async () => {
    const cleaned = draftTiers.map((t) => ({
      ...t,
      label: t.label.trim() || "Tanpa Nama",
      rework: getTierPrice(t, "REWORK"),
      replace_connector: getTierPrice(t, "REPLACE_CONNECTOR"),
      rework_and_replace_connector: getTierPrice(t, "REWORK_AND_REPLACE_CONNECTOR"),
      prices: t.prices || {},
    }));

    setIsSavingTiers(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pricingTiers: cleaned }),
      });
      const data = await res.json();
      if (data.success) {
        setPricingTiers(cleaned);
        if (!cleaned.some((t) => t.id === selectedTierId)) {
          setSelectedTierId(cleaned[0].id);
        }
        setIsSettingOpen(false);
        setIsCopied(false);
      } else {
        alert("Gagal menyimpan tarif: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan saat menyimpan tarif.");
    } finally {
      setIsSavingTiers(false);
    }
  };

  // Handler Akses Hitung Laporan Teks (Admin)
  const handleSaveReportAccess = async (updatedList: ReportPriceAccess[]) => {
    setIsSavingAccess(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportPriceAccess: updatedList }),
      });
      const data = await res.json();
      if (data.success) {
        setReportAccessList(updatedList);
      } else {
        alert("Gagal menyimpan akses: " + (data.error || "Unknown error"));
      }
    } catch {
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setIsSavingAccess(false);
    }
  };

  const handleAddReportAccess = async () => {
    const cleanEmail = newAccessEmail.trim().toLowerCase();
    const chosenTierId = newAccessTierId || pricingTiers[0]?.id || "";
    if (!cleanEmail || !chosenTierId) {
      alert("Pilih admin dan tarif terlebih dahulu.");
      return;
    }
    const filtered = reportAccessList.filter((a) => a.email.toLowerCase() !== cleanEmail);
    const updated = [...filtered, { email: cleanEmail, tierId: chosenTierId }];
    setNewAccessEmail("");
    await handleSaveReportAccess(updated);
  };

  const handleRemoveReportAccess = async (emailToRemove: string) => {
    const updated = reportAccessList.filter(
      (a) => a.email.toLowerCase() !== emailToRemove.toLowerCase()
    );
    await handleSaveReportAccess(updated);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* CARD FILTER & PEMILIHAN */}
      <div className={`border rounded-2xl p-6 shadow-xs space-y-5 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <Calculator size={18} />
            </div>
            <div>
              <h2 className={`font-extrabold text-base ${textColor}`}>
                Kalkulasi Harga Project QC
              </h2>
              <p className={`text-xs ${mutedText}`}>
                Pilih project QC dan tingkatan harga untuk menghitung total biaya pekerjaan.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenSettingModal}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition ${
              isSoft
                ? "bg-[#1a1f2c] border-slate-600 text-slate-200 hover:border-indigo-400 hover:text-indigo-300"
                : "bg-slate-50 border-slate-300 text-slate-700 hover:border-indigo-400 hover:text-indigo-600"
            }`}
          >
            <Settings size={14} />
            <span>Kelola Tarif</span>
          </button>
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

          {/* Pilih Tingkatan Harga (Dinamis) */}
          <div className="md:col-span-4">
            <label className={`block text-xs font-bold mb-1.5 ${textColor}`}>
              2. Pilih Hitungan Harga
            </label>
            {loadingTiers ? (
              <div className={`text-xs py-2.5 ${mutedText}`}>Memuat daftar tarif...</div>
            ) : (
              <select
                value={activeTier.id}
                onChange={(e) => {
                  setSelectedTierId(e.target.value);
                  setIsCopied(false);
                }}
                className={`w-full border rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  isSoft
                    ? "bg-[#1a1f2c] border-slate-600 text-slate-100"
                    : "bg-white border-slate-300 text-slate-800"
                }`}
              >
                {pricingTiers.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.label}
                  </option>
                ))}
              </select>
            )}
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

        {/* Info Tarif Aktif (Semua Job) */}
        {activeTier && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center gap-x-5 gap-y-2 ${subBg}`}
          >
            <span className={`font-bold flex items-center gap-1 ${textColor}`}>
              <DollarSign size={14} className="text-emerald-500" />
              Tarif {activeTier.label}:
            </span>
            {pricingFields.map((field) => (
              <span key={field.key} className={mutedText}>
                {formatJobLabel(field.key)}:{" "}
                <strong className={textColor}>
                  {formatRupiah(getTierPrice(activeTier, field.key))}
                </strong>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* HASIL KALKULASI */}
      {hasCalculated && selectedProject ? (
        <div className={`border rounded-2xl p-6 shadow-xs space-y-5 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="text-emerald-500" size={20} />
              <div>
                <h3 className={`font-extrabold text-base ${textColor}`}>
                  Hasil Kalkulasi — {selectedProject.title} ({activeTier.label})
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
          <div
            className={`rounded-2xl border overflow-x-auto ${
              isSoft ? "border-slate-700" : "border-slate-200"
            }`}
          >
            <table className="w-full text-sm text-left">
              <thead
                className={
                  isSoft ? "bg-[#1a1f2c] text-slate-300" : "bg-slate-100 text-slate-700"
                }
              >
                <tr>
                  <th className="px-4 py-3 font-extrabold">Pekerjaan</th>
                  <th className="px-4 py-3 font-extrabold text-center">Qty</th>
                  <th className="px-4 py-3 font-extrabold text-right">Harga/pcs</th>
                  <th className="px-4 py-3 font-extrabold text-right">Total</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y ${
                  isSoft ? "divide-slate-700/70" : "divide-slate-200"
                }`}
              >
                {calculationResult.rows.map((row) => (
                  <tr
                    key={row.key}
                    className={isSoft ? "hover:bg-[#1a1f2c]/50" : "hover:bg-slate-50"}
                  >
                    <td className={`px-4 py-3 font-semibold ${textColor}`}>{row.label}</td>
                    <td className={`px-4 py-3 text-center font-bold ${textColor}`}>
                      {row.qty}
                    </td>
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

      {/* CARD AKSES HITUNG DI LAPORAN TEKS (KHUSUS ADMIN) */}
      <div className={`border rounded-2xl p-6 shadow-xs space-y-4 ${cardBg}`}>
        <div>
          <h3 className={`font-extrabold text-base ${textColor}`}>
            Akses Hitung pada Laporan Teks (Admin)
          </h3>
          <p className={`text-xs ${mutedText}`}>
            Admin yang didaftarkan di sini akan otomatis melihat blok kalkulasi harga di bawah
            laporan teks (tanpa membuka tab Kalkulasi).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-6">
            {loadingUsers ? (
              <div
                className={`w-full border rounded-xl px-3.5 py-2 text-xs ${mutedText} ${subBg}`}
              >
                Memuat daftar admin...
              </div>
            ) : (
              <select
                value={newAccessEmail}
                onChange={(e) => setNewAccessEmail(e.target.value)}
                className={`w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  isSoft
                    ? "bg-[#1a1f2c] border-slate-600 text-slate-100"
                    : "bg-white border-slate-300 text-slate-800"
                }`}
              >
                <option value="">-- Pilih Admin dari Spreadsheet --</option>
                {usersList.map((u) => (
                  <option key={u.email} value={u.email}>
                    {u.name} — {u.email} ({u.role})
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="sm:col-span-3">
            <select
              value={newAccessTierId || pricingTiers[0]?.id || ""}
              onChange={(e) => setNewAccessTierId(e.target.value)}
              className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isSoft
                  ? "bg-[#1a1f2c] border-slate-600 text-slate-100"
                  : "bg-white border-slate-300 text-slate-800"
              }`}
            >
              {pricingTiers.map((t) => (
                <option key={t.id} value={t.id}>
                  Tarif: {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <button
              type="button"
              disabled={isSavingAccess || !newAccessEmail}
              onClick={handleAddReportAccess}
              className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus size={14} /> Tambah Akses
            </button>
          </div>
        </div>

        {reportAccessList.length === 0 ? (
          <div
            className={`p-4 rounded-xl border border-dashed text-center text-xs ${mutedText} ${
              isSoft ? "border-slate-700" : "border-slate-300"
            }`}
          >
            Belum ada admin yang diberi akses hitung di laporan teks.
          </div>
        ) : (
          <div className="space-y-2">
            {reportAccessList.map((entry) => {
              const tierLabel =
                pricingTiers.find((t) => t.id === entry.tierId)?.label || entry.tierId;
              const matchedUser = usersList.find(
                (u) => u.email.toLowerCase() === entry.email.toLowerCase()
              );
              return (
                <div
                  key={entry.email}
                  className={`flex items-center justify-between px-4 py-2.5 rounded-xl border text-xs ${subBg}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-bold ${textColor}`}>
                      {matchedUser ? `${matchedUser.name} (${entry.email})` : entry.email}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 font-bold border border-emerald-500/30">
                      Tarif: {tierLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingAccess}
                    onClick={() => handleRemoveReportAccess(entry.email)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                    title="Cabut akses"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL KELOLA TARIF */}
      {isSettingOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div
            className={`rounded-3xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto border ${cardBg}`}
          >
            <div
              className={`px-6 py-4 flex items-center justify-between shrink-0 ${
                isSoft
                  ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100"
                  : "bg-slate-900 text-white"
              }`}
            >
              <h3 className="font-extrabold text-base flex items-center gap-2">
                <Settings size={18} className="text-indigo-400" />
                Kelola Kategori & Tarif Harga (Semua Job)
              </h3>
              <button
                type="button"
                disabled={isSavingTiers}
                onClick={() => setIsSettingOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <p className={`text-xs ${mutedText}`}>
                Daftar job otomatis mengikuti menu <strong>Setting Job</strong>. Perubahan akan
                disimpan ke Google Sheets (tab <strong>Settings</strong>, key{" "}
                <strong>PRICING_TIERS</strong>).
              </p>

              {draftTiers.map((tier, idx) => (
                <div
                  key={tier.id}
                  className={`p-4 rounded-2xl border space-y-3 ${subBg}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1">
                      <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                        Nama Kategori Tarif
                      </label>
                      <input
                        type="text"
                        value={tier.label}
                        onChange={(e) => handleUpdateDraftLabel(idx, e.target.value)}
                        className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          isSoft
                            ? "bg-[#222834] border-slate-600 text-slate-100"
                            : "bg-white border-slate-300 text-slate-800"
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftTier(idx)}
                      className="mt-5 p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                      title="Hapus kategori tarif"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {pricingFields.map((field) => (
                      <div key={field.key}>
                        <label
                          className={`block text-[11px] font-semibold mb-1 truncate ${mutedText}`}
                          title={field.label}
                        >
                          {field.label} (Rp)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={getTierPrice(tier, field.key)}
                          onChange={(e) =>
                            handleUpdateDraftPrice(idx, field.key, e.target.value)
                          }
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            isSoft
                              ? "bg-[#222834] border-slate-600 text-slate-100"
                              : "bg-white border-slate-300 text-slate-800"
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddTier}
                className={`w-full py-2.5 border-2 border-dashed rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                  isSoft
                    ? "border-slate-600 text-indigo-300 hover:bg-[#1a1f2c]"
                    : "border-indigo-300 text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100"
                }`}
              >
                <Plus size={14} /> Tambah Kategori Tarif Baru
              </button>
            </div>

            <div
              className={`px-6 py-4 border-t flex items-center justify-end gap-2 shrink-0 ${
                isSoft
                  ? "bg-[#1a1f2c] border-slate-700"
                  : "bg-slate-100 border-slate-200"
              }`}
            >
              <button
                type="button"
                disabled={isSavingTiers}
                onClick={() => setIsSettingOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition disabled:opacity-40 ${
                  isSoft
                    ? "text-slate-300 hover:bg-slate-800"
                    : "text-slate-600 hover:bg-slate-200"
                }`}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingTiers}
                onClick={handleSaveTiersToSheet}
                className="px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSavingTiers ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    <span>Simpan ke Sheets</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
