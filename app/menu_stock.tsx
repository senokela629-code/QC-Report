"use client";

import { useState, useEffect } from "react";
import {
  Plus, Trash2, Edit, Upload, X, Layers, Cpu, History,
  Search, Check, RefreshCw, ArrowUpRight, ArrowDownRight, Eye, Wrench, RotateCcw, Loader2, Copy
} from "lucide-react";

interface StockItem {
  id: string;
  category: "module" | "komponen";
  name: string;
  quantity: number;
  updatedAt: string;
}

interface SystemAutoDetailPayload {
  projectId: string;
  projectTitle: string;
  isRestore?: boolean;
  restoreReason?: string;
  jobBreakdown: {
    jobName: string;
    multiplier: number;
    items: {
      name: string;
      category: "module" | "komponen";
      qtyPerJob: number;
      subtotal: number;
    }[];
  }[];
  additionalComponents?: {
    itemLabel: string;
    name: string;
    qty: number;
  }[];
  componentTotals: {
    stockId: string;
    name: string;
    category: "module" | "komponen";
    usedQty: number;
    stockAfterTransaction: number;
  }[];
}

interface StockHistoryItem {
  id: string;
  timestamp: string;
  category: "module" | "komponen" | "project";
  itemName: string;
  actionType: "MASUK" | "KELUAR" | "KOREKSI";
  delta: number;
  finalStock: number;
  statusSource: string;
  autoDetail?: SystemAutoDetailPayload | null;
}

interface MenuStockProps {
  userRole: string;
  theme: "light" | "soft";
}

export default function MenuStock({ userRole, theme }: MenuStockProps) {
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [stockHistory, setStockHistory] = useState<StockHistoryItem[]>([]);
  const [loadingStock, setLoadingStock] = useState(true);
  const [savingStock, setSavingStock] = useState(false);
  const [deletingStockId, setDeletingStockId] = useState<string | null>(null);
  const [syncingStock, setSyncingStock] = useState(false);
  const [stockSearch, setStockSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<"all" | "module" | "komponen" | "project">("all");

  const [selectedAutoLog, setSelectedAutoLog] = useState<StockHistoryItem | null>(null);

  const [copyStockModal, setCopyStockModal] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [copiedStockText, setCopiedStockText] = useState(false);

  const [batchCategory, setBatchCategory] = useState<"komponen" | "module">("komponen");
  const [batchRows, setBatchRows] = useState<
    { isNew: boolean; stockId: string; newName: string; amount: string }[]
  >([{ isNew: false, stockId: "", newName: "", amount: "" }]);

  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [editingStockName, setEditingStockName] = useState<string>("");
  const [editingStockQty, setEditingStockQty] = useState<string>("");

  const isSoft = theme === "soft";
  const cardBg = isSoft ? "bg-[#222834] border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft ? "bg-[#1a1f2c] border-slate-700/60" : "bg-slate-50/50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  useEffect(() => {
    fetchStocks();
  }, []);

  const fetchStocks = async () => {
    setLoadingStock(true);
    try {
      const res = await fetch("/api/stocks");
      const data = await res.json();
      if (data.success) {
        setStocks(data.stocks || []);
        setStockHistory(data.history || []);
      }
    } catch (err) {
      console.error("Gagal memuat stok:", err);
    } finally {
      setLoadingStock(false);
    }
  };

  const handleSyncStock = async () => {
    if (syncingStock) return;
    const confirmed = window.confirm(
      "Sinkronkan stok sekarang?\n\nSistem akan membaca ulang setting kuota komponen & module terbaru, lalu menghitung selisihnya terhadap seluruh laporan QC yang sudah ada."
    );
    if (!confirmed) return;

    setSyncingStock(true);
    try {
      const res = await fetch("/api/stocks", { method: "PUT" });
      const data = await res.json();
      if (data.success) {
        alert(data.message || "Sinkronisasi stok selesai.");
        await fetchStocks();
      } else {
        alert("Gagal menyinkronkan stok: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan saat menyinkronkan stok.");
    } finally {
      setSyncingStock(false);
    }
  };

  const handleOpenCopyStock = (category: "module" | "komponen") => {
    const list = stocks.filter((s) => s.category === category);
    if (list.length === 0) {
      alert(`Belum ada data ${category === "module" ? "module" : "komponen"} untuk di-copy.`);
      return;
    }

    let text = "";

    if (category === "module") {
      const lines = list.map((item) => `- ${item.name} = *${item.quantity}*`);
      text = `Stok Module:\n${lines.join("\n")}`;
    } else {
      const krisis = list.filter((item) => item.quantity <= 25);
      const aman = list.filter((item) => item.quantity > 25);


      const maxNameLen = Math.max(...list.map((i) => i.name.length), 0);
      const formatLine = (name: string, qty: number) =>
        `- ${name.padEnd(maxNameLen, " ")} = *${qty}*`;

      const sections: string[] = [];

      if (krisis.length > 0) {
        sections.push(
          `stok komponen yang krisis:\n${krisis
            .map((item) => formatLine(item.name, item.quantity))
            .join("\n")}`
        );
      } else {
        sections.push(`stok komponen yang krisis:\n- (Tidak ada)`);
      }

      if (aman.length > 0) {
        sections.push(
          `sisa komponen yang aman:\n${aman
            .map((item) => formatLine(item.name, item.quantity))
            .join("\n")}`
        );
      } else {
        sections.push(`sisa komponen yang aman:\n- (Tidak ada)`);
      }

      text = sections.join("\n\n");
    }

    setCopiedStockText(false);
    setCopyStockModal({
      title: category === "module" ? "Copy Stock Module" : "Copy Stock Komponen",
      text,
    });
  };

  const handleCopyStockToClipboard = async () => {
    if (!copyStockModal) return;
    try {
      await navigator.clipboard.writeText(copyStockModal.text);
      setCopiedStockText(true);
      setTimeout(() => setCopiedStockText(false), 2000);
    } catch {
      alert("Gagal menyalin otomatis. Silakan blok teksnya lalu copy manual.");
    }
  };

  const handleAddBatchRow = () => {
    setBatchRows((prev) => [...prev, { isNew: false, stockId: "", newName: "", amount: "" }]);
  };

  const handleRemoveBatchRow = (idx: number) => {
    setBatchRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleBatchRowChange = (
    idx: number,
    field: "isNew" | "stockId" | "newName" | "amount",
    value: any
  ) => {
    setBatchRows((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return copy;
    });
  };

  const handleSubmitBatchStock = async () => {
    const validEntries = batchRows
      .map((row) => {
        const amountNum = parseInt(row.amount);
        if (isNaN(amountNum) || amountNum <= 0) return null;

        if (row.isNew) {
          if (!row.newName.trim()) return null;
          return {
            category: batchCategory,
            isNew: true,
            name: row.newName.trim(),
            mode: "ADD" as const,
            amount: amountNum,
          };
        } else {
          const selected = stocks.find((s) => s.id === row.stockId);
          if (!selected) return null;
          return {
            category: batchCategory,
            isNew: false,
            stockId: selected.id,
            name: selected.name,
            mode: "ADD" as const,
            amount: amountNum,
          };
        }
      })
      .filter(Boolean);

    if (validEntries.length === 0) {
      alert("Lengkapi minimal 1 baris item dan jumlah yang valid (> 0).");
      return;
    }

    setSavingStock(true);
    try {
      const res = await fetch("/api/stocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: validEntries, sourceType: "Manual Edit" }),
      });
      const data = await res.json();
      if (data.success) {
        setBatchRows([{ isNew: false, stockId: "", newName: "", amount: "" }]);
        await fetchStocks();
      } else {
        alert("Gagal menyimpan stok: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan saat menyimpan stok.");
    } finally {
      setSavingStock(false);
    }
  };

  const handleSaveInlineStock = async (item: StockItem) => {
    const cleanName = editingStockName.trim();
    const newQty = parseInt(editingStockQty, 10);

    if (!cleanName) {
      alert("Nama item tidak boleh kosong.");
      return;
    }
    if (isNaN(newQty) || newQty < 0) {
      alert("Jumlah stok tidak valid.");
      return;
    }
    if (cleanName === item.name && newQty === item.quantity) {
      setEditingStockId(null);
      return;
    }

    setSavingStock(true);
    try {
      const res = await fetch("/api/stocks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stockId: item.id,
          name: cleanName,
          quantity: newQty,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setEditingStockId(null);
        await fetchStocks();
      } else {
        alert("Gagal update stok: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan saat memperbarui item.");
    } finally {
      setSavingStock(false);
    }
  };

  const handleDeleteStock = async (item: StockItem) => {
    if (deletingStockId) return;

    const confirmed = window.confirm(
      `Hapus "${item.name}" dari daftar Stock ${item.category === "module" ? "Module" : "Komponen"}?\n\nTindakan ini akan menghapus item beserta sisa stok (${item.quantity} Pcs) dan mencatatnya ke Riwayat.`
    );
    if (!confirmed) return;

    setDeletingStockId(item.id);
    try {
      const res = await fetch(
        `/api/stocks?stockId=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (data.success) {
        if (editingStockId === item.id) {
          setEditingStockId(null);
        }
        await fetchStocks();
      } else {
        alert("Gagal menghapus item: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan saat menghapus item.");
    } finally {
      setDeletingStockId(null);
    }
  };

  const getCurrentStockQty = (stockId: string, name: string, category: "module" | "komponen") => {
    const found = stocks.find(
      (s) =>
        s.category === category &&
        ((stockId && s.id === stockId) || s.name.toLowerCase() === name.toLowerCase())
    );
    return found ? found.quantity : null;
  };

  const filteredHistory = stockHistory.filter((h) => {
    if (historyFilter === "all") return true;
    if (historyFilter === "project") {
      return Boolean(h.autoDetail) || h.statusSource.toLowerCase().includes("system");
    }
    return h.category === historyFilter;
  });

  const isRestoreLog = Boolean(selectedAutoLog?.autoDetail?.isRestore);
  const hasJobBreakdown = Boolean(
    selectedAutoLog?.autoDetail?.jobBreakdown &&
      selectedAutoLog.autoDetail.jobBreakdown.length > 0
  );
  const hasAdditionalComps = Boolean(
    selectedAutoLog?.autoDetail?.additionalComponents &&
      selectedAutoLog.autoDetail.additionalComponents.length > 0
  );
  const totalStepNumber = (hasJobBreakdown ? 1 : 0) + (hasAdditionalComps ? 1 : 0) + 1;

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* 1. PANEL INPUT STOK (KHUSUS ADMIN & SUPER_ADMIN) */}
      {(userRole === "admin" || userRole === "super_admin") && (
        <div className={`border rounded-3xl p-5 sm:p-6 shadow-xs space-y-5 ${cardBg}`}>
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-5 ${isSoft ? "border-slate-700" : "border-slate-100"}`}>
            <div>
              <h2 className={`text-base sm:text-lg font-extrabold flex items-center gap-2 ${textColor}`}>
                <Plus className="text-emerald-500 shrink-0" size={20} />
                <span>Input Kedatangan / Restock Barang</span>
              </h2>
              <p className={`text-xs mt-1 leading-relaxed ${mutedText}`}>
                Pilih barang lama untuk menambah stok, atau pilih <strong>+ Item Baru</strong>. Bisa input 1 item maupun banyak sekaligus.
              </p>
            </div>

            <div className={`grid grid-cols-2 w-full sm:w-auto p-1.5 rounded-2xl border gap-1 ${
              isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"
            }`}>
              <button
                type="button"
                onClick={() => {
                  setBatchCategory("komponen");
                  setBatchRows([{ isNew: false, stockId: "", newName: "", amount: "" }]);
                }}
                className={`flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                  batchCategory === "komponen"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : isSoft
                    ? "text-slate-300 hover:text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Cpu size={15} className="shrink-0" />
                <span>Stock Komponen</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBatchCategory("module");
                  setBatchRows([{ isNew: false, stockId: "", newName: "", amount: "" }]);
                }}
                className={`flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                  batchCategory === "module"
                    ? "bg-amber-600 text-white shadow-xs"
                    : isSoft
                    ? "text-slate-300 hover:text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers size={15} className="shrink-0" />
                <span>Stock Module</span>
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {batchRows.map((row, idx) => {
              const availableItems = stocks.filter((s) => s.category === batchCategory);
              return (
                <div
                  key={idx}
                  className={`grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-2xl border items-center ${subBg}`}
                >
                  <div className={`md:col-span-3 grid grid-cols-2 rounded-xl overflow-hidden border ${isSoft ? "border-slate-700" : "border-slate-300"}`}>
                    <button
                      type="button"
                      onClick={() => handleBatchRowChange(idx, "isNew", false)}
                      className={`py-2.5 text-xs font-bold transition flex items-center justify-center ${
                        !row.isNew
                          ? "bg-indigo-600 text-white"
                          : isSoft
                          ? "bg-[#222834] text-slate-300"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      Item Lama
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchRowChange(idx, "isNew", true)}
                      className={`py-2.5 text-xs font-bold transition flex items-center justify-center ${
                        row.isNew
                          ? "bg-emerald-600 text-white"
                          : isSoft
                          ? "bg-[#222834] text-slate-300"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      + Item Baru
                    </button>
                  </div>

                  <div className="md:col-span-6">
                    {!row.isNew ? (
                      <select
                        value={row.stockId}
                        onChange={(e) => handleBatchRowChange(idx, "stockId", e.target.value)}
                        className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          isSoft
                            ? "bg-[#222834] border-slate-600 text-slate-100"
                            : "bg-white border-slate-300 text-slate-800"
                        }`}
                      >
                        <option value="">
                          -- Pilih {batchCategory === "module" ? "Module" : "Komponen"} Lama --
                        </option>
                        {availableItems.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} (Sisa stok: {item.quantity})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder={
                          batchCategory === "module"
                            ? "Nama Module Baru (misal: PCB Vario 160)"
                            : "Nama Komponen Baru (misal: Resistor 10K)"
                        }
                        value={row.newName}
                        onChange={(e) => handleBatchRowChange(idx, "newName", e.target.value)}
                        className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          isSoft
                            ? "bg-[#222834] border-slate-600 text-slate-100 placeholder:text-slate-500"
                            : "bg-white border-slate-300 text-slate-800"
                        }`}
                      />
                    )}
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      placeholder="Jumlah (+)"
                      value={row.amount}
                      onChange={(e) => handleBatchRowChange(idx, "amount", e.target.value)}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isSoft
                          ? "bg-[#222834] border-slate-600 text-slate-100"
                          : "bg-white border-slate-300 text-slate-800"
                      }`}
                    />
                    {batchRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBatchRow(idx)}
                        className="p-2 text-slate-400 hover:text-rose-500 rounded-lg transition shrink-0"
                        title="Hapus baris"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3.5 pt-2">
            <button
              type="button"
              onClick={handleAddBatchRow}
              className={`w-full sm:w-auto max-w-xs flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border-2 border-dashed text-xs font-bold transition ${
                isSoft
                  ? "border-slate-600 text-indigo-300 hover:bg-[#2a3245]"
                  : "border-indigo-300 text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100"
              }`}
            >
              <Plus size={15} />
              <span>Tambah Baris Item</span>
            </button>

            <button
              type="button"
              disabled={savingStock}
              onClick={handleSubmitBatchStock}
              className="w-full sm:w-auto max-w-xs flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-extrabold px-6 py-3 rounded-xl text-xs sm:text-sm transition shadow-md"
            >
              <Upload size={16} />
              <span>{savingStock ? "Menyimpan ke Database..." : `Kirim ke Database (${batchRows.length} Baris)`}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. BAR PENCARIAN & REFRESH */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
          <input
            type="text"
            placeholder="Cari nama module atau komponen..."
            value={stockSearch}
            onChange={(e) => setStockSearch(e.target.value)}
            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              isSoft
                ? "bg-[#222834] border-slate-700 text-slate-100 placeholder:text-slate-500"
                : "bg-white border-slate-200 text-slate-800"
            }`}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(userRole === "admin" || userRole === "super_admin") && (
            <button
              type="button"
              disabled={syncingStock || loadingStock}
              onClick={handleSyncStock}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold w-fit transition disabled:opacity-50 ${
                isSoft
                  ? "bg-indigo-950/60 border-indigo-700 text-indigo-300 hover:bg-indigo-900/70"
                  : "bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100"
              }`}
              title="Hitung ulang pemakaian module & komponen dari seluruh laporan QC sesuai kuota terbaru"
            >
              <RotateCcw size={14} className={syncingStock ? "animate-spin" : ""} />
              <span>{syncingStock ? "Menyinkronkan..." : "Sinkronkan Stok"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={fetchStocks}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold w-fit transition ${
              isSoft
                ? "bg-[#222834] border-slate-700 text-slate-300 hover:bg-[#2a3245]"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
            }`}
          >
            <RefreshCw size={14} className={loadingStock ? "animate-spin" : ""} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* 3. DUA KOLOM UTAMA: STOCK MODULE & STOCK KOMPONEN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(["module", "komponen"] as const).map((cat) => {
          const filteredList = stocks.filter(
            (s) =>
              s.category === cat &&
              s.name.toLowerCase().includes(stockSearch.toLowerCase())
          );
          const isModule = cat === "module";

          return (
            <div key={cat} className={`border rounded-2xl p-5 shadow-xs flex flex-col ${cardBg}`}>
              <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 mb-4 border-b ${isSoft ? "border-slate-700" : "border-slate-100"}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`p-2 rounded-xl shrink-0 ${isModule ? "bg-amber-500/15 text-amber-500" : "bg-indigo-500/15 text-indigo-500"}`}>
                    {isModule ? <Layers size={18} /> : <Cpu size={18} />}
                  </div>
                  <div className="min-w-0">
                    <h3 className={`font-extrabold text-base ${textColor}`}>
                      {isModule ? "Stock Module" : "Stock Komponen"}
                    </h3>
                    <span className={`text-[11px] block ${mutedText}`}>
                      {filteredList.length} jenis terdaftar
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-center sm:justify-end gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleOpenCopyStock(cat)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      isSoft
                        ? "bg-[#1a1f2c] border-slate-600 text-slate-200 hover:bg-slate-800"
                        : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
                    }`}
                    title={`Copy daftar stok ${isModule ? "module" : "komponen"}`}
                  >
                    <Copy size={12} />
                    <span>Copy Stock</span>
                  </button>

                  <span
                    className={`text-xs font-bold px-3 py-1.5 rounded-full ${
                      isModule
                        ? isSoft
                          ? "bg-amber-950 text-amber-300 border border-amber-800"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                        : isSoft
                        ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                        : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                    }`}
                  >
                    Total: {filteredList.reduce((acc, item) => acc + item.quantity, 0)} Pcs
                  </span>
                </div>
              </div>

              {loadingStock ? (
                <div className={`py-10 text-center text-xs ${mutedText}`}>Memuat data stok...</div>
              ) : filteredList.length === 0 ? (
                <div className={`py-10 text-center text-xs rounded-xl border border-dashed ${isSoft ? "border-slate-700 text-slate-400" : "border-slate-200 text-slate-400"}`}>
                  Belum ada data {isModule ? "module" : "komponen"}.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredList.map((item) => {
                    const isEditingThis = editingStockId === item.id;
                    const isDeletingThis = deletingStockId === item.id;
                    const isLowStock = isModule ? item.quantity === 0 : item.quantity <= 25;


                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border transition ${subBg} ${
                          isEditingThis
                            ? "flex flex-col sm:flex-row sm:items-center gap-2.5"
                            : "flex items-center justify-between gap-2.5"
                        } ${isDeletingThis ? "opacity-50 pointer-events-none" : ""}`}
                      >
                        {isEditingThis ? (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full">
                            <input
                              type="text"
                              value={editingStockName}
                              onChange={(e) => setEditingStockName(e.target.value)}
                              placeholder="Nama item..."
                              className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                isSoft
                                  ? "bg-[#222834] border-indigo-500 text-white"
                                  : "bg-white border-indigo-500 text-slate-900"
                              }`}
                            />
                            <div className="flex items-center justify-end gap-1.5 shrink-0">
                              <input
                                type="number"
                                min={0}
                                value={editingStockQty}
                                onChange={(e) => setEditingStockQty(e.target.value)}
                                className={`w-20 px-2.5 py-1.5 rounded-lg border text-xs font-extrabold text-center focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                  isSoft
                                    ? "bg-[#222834] border-indigo-500 text-white"
                                    : "bg-white border-indigo-500 text-slate-900"
                                }`}
                                title="Jumlah stok"
                              />
                              <button
                                type="button"
                                disabled={savingStock}
                                onClick={() => handleSaveInlineStock(item)}
                                className="p-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg"
                                title="Simpan perubahan"
                              >
                                {savingStock ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                              </button>
                              <button
                                type="button"
                                disabled={savingStock}
                                onClick={() => setEditingStockId(null)}
                                className="p-1.5 bg-slate-600 hover:bg-slate-700 text-white rounded-lg"
                                title="Batal"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <div className={`font-bold text-sm truncate ${textColor}`}>{item.name}</div>
                              <div className={`text-[11px] truncate ${mutedText}`}>
                                Update: {new Date(item.updatedAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                              <span
                                className={`px-2.5 sm:px-3 py-1 rounded-xl text-xs sm:text-[13px] font-black border whitespace-nowrap ${
                                  isLowStock
                                    ? isSoft
                                      ? "bg-rose-950/70 text-rose-300 border-rose-800"
                                      : "bg-rose-50 text-rose-700 border-rose-200"
                                    : isSoft
                                    ? "bg-emerald-950/60 text-emerald-300 border-emerald-800"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {item.quantity} Pcs
                              </span>

                              {(userRole === "admin" || userRole === "super_admin") && (
                                <div className="flex items-center gap-0.5 sm:gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingStockId(item.id);
                                      setEditingStockName(item.name);
                                      setEditingStockQty(item.quantity.toString());
                                    }}
                                    className={`p-1.5 rounded-lg transition ${
                                      isSoft
                                        ? "text-slate-400 hover:text-indigo-400 hover:bg-slate-800"
                                        : "text-slate-500 hover:text-indigo-600 hover:bg-slate-200/70"
                                    }`}
                                    title="Edit Nama / Jumlah Stok"
                                  >
                                    <Edit size={15} />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isDeletingThis}
                                    onClick={() => handleDeleteStock(item)}
                                    className={`p-1.5 rounded-lg transition ${
                                      isSoft
                                        ? "text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                                        : "text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                    }`}
                                    title="Hapus Item dari Daftar Stok"
                                  >
                                    {isDeletingThis ? (
                                      <Loader2 size={15} className="animate-spin text-rose-500" />
                                    ) : (
                                      <Trash2 size={15} />
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 4. RIWAYAT PERUBAHAN STOK (STOCK HISTORY) DI BAGIAN BAWAH */}
      <div className={`border rounded-2xl p-5 sm:p-6 shadow-xs space-y-4 ${cardBg}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="text-indigo-500" size={20} />
            <div>
              <h3 className={`font-extrabold text-base ${textColor}`}>
                Riwayat Perubahan Stock (Audit Log)
              </h3>
              <p className={`text-xs ${mutedText}`}>
                Setiap penambahan, pengurangan, maupun pemakaian otomatis project tercatat rapi ke Google Sheets.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", "project", "module", "komponen"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setHistoryFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition ${
                  historyFilter === f
                    ? "bg-indigo-600 text-white"
                    : isSoft
                    ? "bg-[#1a1f2c] text-slate-300 border border-slate-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {f === "all" ? "Semua" : f === "project" ? "Project Auto" : f}
              </button>
            ))}
          </div>
        </div>

        <div className={`overflow-x-auto rounded-xl border ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={isSoft ? "bg-[#1a1f2c] text-slate-300 border-b border-slate-700" : "bg-slate-100 text-slate-700 border-b border-slate-200"}>
                <th className="py-3 px-4 font-extrabold">Waktu</th>
                <th className="py-3 px-4 font-extrabold">Kategori</th>
                <th className="py-3 px-4 font-extrabold">Nama Item / Project</th>
                <th className="py-3 px-4 font-extrabold">Perubahan</th>
                <th className="py-3 px-4 font-extrabold">Stok Akhir</th>
                <th className="py-3 px-4 font-extrabold">Status Perubahan</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isSoft ? "divide-slate-700/60" : "divide-slate-100"}`}>
              {filteredHistory.map((log) => {
                const isSystem = Boolean(log.autoDetail) || log.statusSource.toLowerCase().includes("system");
                const isPositive = log.delta > 0;
                const isRestore = Boolean(log.autoDetail?.isRestore) || log.actionType === "MASUK";

                return (
                  <tr
                    key={log.id}
                    className={isSoft ? "hover:bg-[#1a1f2c]/60 transition" : "hover:bg-slate-50 transition"}
                  >
                    <td className={`py-3 px-4 whitespace-nowrap ${mutedText}`}>
                      {new Date(log.timestamp).toLocaleString("id-ID", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isSystem
                            ? isRestore
                              ? isSoft
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                                : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : isSoft
                              ? "bg-purple-950 text-purple-300 border border-purple-800"
                              : "bg-purple-50 text-purple-800 border border-purple-200"
                            : log.category === "module"
                            ? isSoft
                              ? "bg-amber-950 text-amber-300 border border-amber-800"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                            : isSoft
                            ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                            : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                        }`}
                      >
                        {isSystem ? "PROJECT QC" : log.category}
                      </span>
                    </td>

                    <td className={`py-3 px-4 font-bold ${textColor}`}>{log.itemName}</td>

                    <td className="py-3 px-4">
                      {isSystem ? (
                        <span
                          className={`inline-flex items-center gap-1 font-extrabold px-2.5 py-0.5 rounded-lg ${
                            isRestore
                              ? "text-emerald-500 bg-emerald-500/10"
                              : "text-rose-500 bg-rose-500/10"
                          }`}
                        >
                          {isRestore ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
                          {isRestore ? "MASUK (KEMBALI)" : log.actionType}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 font-extrabold px-2 py-0.5 rounded-lg ${
                            isPositive
                              ? "text-emerald-500 bg-emerald-500/10"
                              : "text-rose-500 bg-rose-500/10"
                          }`}
                        >
                          {isPositive ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
                          {isPositive ? `+${log.delta}` : log.delta} ({log.actionType})
                        </span>
                      )}
                    </td>

                    <td className={`py-3 px-4 font-black ${textColor}`}>
                      {isSystem ? (
                        <button
                          type="button"
                          onClick={() => setSelectedAutoLog(log)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-extrabold transition shadow-2xs ${
                            isRestore
                              ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                              : "bg-indigo-600 hover:bg-indigo-700 text-white"
                          }`}
                        >
                          <Eye size={13} />
                          <span>Detail</span>
                        </button>
                      ) : (
                        <span>{log.finalStock} Pcs</span>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                          isSystem
                            ? isRestore
                              ? isSoft
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                                : "bg-emerald-100 text-emerald-800"
                              : isSoft
                              ? "bg-purple-950 text-purple-300 border border-purple-800"
                              : "bg-purple-100 text-purple-800"
                            : isSoft
                            ? "bg-slate-800 text-slate-300 border border-slate-700"
                            : "bg-slate-200/80 text-slate-700"
                        }`}
                      >
                        {userRole === "super_admin"
                          ? log.statusSource
                          : log.statusSource.replace(/\s*\(.*?\)\s*$/, "")}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {filteredHistory.length === 0 && (
                <tr>
                  <td colSpan={6} className={`py-8 text-center ${mutedText}`}>
                    Belum ada riwayat perubahan stok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL DETAIL PERHITUNGAN SYSTEM AUTO */}
      {selectedAutoLog && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className={`rounded-3xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto border ${cardBg}`}>
            <div className={`px-6 py-4 flex items-center justify-between shrink-0 ${isSoft ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100" : "bg-slate-900 text-white"}`}>
              <div>
                <h3 className="font-extrabold text-base sm:text-lg flex items-center gap-2">
                  {isRestoreLog ? (
                    <RotateCcw size={19} className="text-emerald-400" />
                  ) : (
                    <Cpu size={19} className="text-purple-400" />
                  )}
                  <span>
                    {isRestoreLog
                      ? `Detail Pengembalian Stok — ${selectedAutoLog.autoDetail?.projectTitle || selectedAutoLog.itemName}`
                      : `Detail Pemakaian Stok — ${selectedAutoLog.autoDetail?.projectTitle || selectedAutoLog.itemName}`}
                  </span>
                </h3>
                <span className={`text-xs ${isSoft ? "text-slate-400" : "text-slate-300"}`}>
                  Waktu tercatat: {new Date(selectedAutoLog.timestamp).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAutoLog(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
              {isRestoreLog && (
                <div className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  isSoft
                    ? "bg-emerald-950/40 border-emerald-800 text-emerald-200"
                    : "bg-emerald-50 border-emerald-200 text-emerald-900"
                }`}>
                  <RotateCcw size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-extrabold text-xs uppercase tracking-wider text-emerald-500 mb-0.5">
                      Alasan Pengembalian Stok
                    </div>
                    <div className="font-semibold text-xs">
                      {selectedAutoLog.autoDetail?.restoreReason ||
                        "Project card dihapus (Dibatalkan) — seluruh komponen & module yang terpakai dikembalikan ke stok."}
                    </div>
                  </div>
                </div>
              )}

              {hasJobBreakdown && (
                <div className="space-y-3">
                  <div className={`font-extrabold text-sm flex items-center gap-2 ${textColor}`}>
                    <Wrench size={16} className="text-indigo-500" />
                    <span>
                      1. {isRestoreLog ? "Rincian Job yang Dibatalkan" : "Rincian Job & Perkalian Pemakaian"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedAutoLog.autoDetail!.jobBreakdown.map((jb, idx) => (
                      <div key={idx} className={`p-3.5 rounded-2xl border space-y-2 ${subBg}`}>
                        <div className="flex items-center justify-between border-b pb-2 border-slate-700/20">
                          <span className={`font-extrabold text-xs ${textColor}`}>{jb.jobName}</span>
                          <span className="bg-indigo-600 text-white font-black text-[11px] px-2.5 py-0.5 rounded-full">
                            &times; {Math.abs(jb.multiplier)} Job
                          </span>
                        </div>
                        <div className="space-y-1">
                          {jb.items.map((subItem, sIdx) => (
                            <div key={sIdx} className="flex items-center justify-between text-[11px]">
                              <span className={mutedText}>{subItem.name}</span>
                              <span className={`font-bold ${textColor}`}>
                                {subItem.qtyPerJob} &times; {Math.abs(jb.multiplier)} ={" "}
                                <strong className={isRestoreLog ? "text-emerald-500" : "text-rose-500"}>
                                  {isRestoreLog ? `+${Math.abs(subItem.subtotal)}` : Math.abs(subItem.subtotal)} Pcs
                                </strong>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasAdditionalComps && (
                <div className="space-y-3">
                  <div className={`font-extrabold text-sm flex items-center gap-2 ${textColor}`}>
                    <Plus size={16} className="text-amber-500" />
                    <span>
                      {hasJobBreakdown ? "2" : "1"}. Additional Component{" "}
                      {isRestoreLog ? "(Dikembalikan)" : "(Pemakaian Tambahan)"}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border space-y-2 ${
                    isSoft ? "bg-indigo-950/30 border-indigo-800/70" : "bg-indigo-50/60 border-indigo-200"
                  }`}>
                    {selectedAutoLog.autoDetail!.additionalComponents!.map((ac, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] py-1 border-b last:border-b-0 border-indigo-500/15">
                        <div className="flex items-center gap-2">
                          <span className="bg-indigo-600 text-white font-bold px-2 py-0.5 rounded text-[10px]">
                            {ac.itemLabel}
                          </span>
                          <span className={`font-bold ${textColor}`}>{ac.name}</span>
                        </div>
                        <span
                          className={`font-extrabold px-2 py-0.5 rounded ${
                            isRestoreLog
                              ? "text-emerald-500 bg-emerald-500/10"
                              : "text-rose-500 bg-rose-500/10"
                          }`}
                        >
                          +{ac.qty} Pcs
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className={`font-extrabold text-sm flex items-center gap-2 ${textColor}`}>
                  <Layers size={16} className="text-emerald-500" />
                  <span>
                    {totalStepNumber}.{" "}
                    {isRestoreLog
                      ? "Total Komponen / Module Dikembalikan & Sisa Stok Saat Ini"
                      : "Total Komponen / Module Terpakai & Sisa Stok Saat Ini"}
                  </span>
                </div>

                <div className={`overflow-x-auto rounded-2xl border ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className={isSoft ? "bg-[#1a1f2c] text-slate-300 border-b border-slate-700" : "bg-slate-100 text-slate-700 border-b border-slate-200"}>
                        <th className="py-2.5 px-3.5 font-extrabold">Kategori</th>
                        <th className="py-2.5 px-3.5 font-extrabold">Nama Item</th>
                        <th className="py-2.5 px-3.5 font-extrabold text-center">
                          {isRestoreLog ? "Jumlah Dikembalikan" : "Total Terpakai"}
                        </th>
                        <th className="py-2.5 px-3.5 font-extrabold text-right">Stok Akhir Saat Ini</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isSoft ? "divide-slate-700/60" : "divide-slate-100"}`}>
                      {(selectedAutoLog.autoDetail?.componentTotals || []).map((comp, idx) => {
                        const liveStock = getCurrentStockQty(comp.stockId, comp.name, comp.category);
                        const displayFinalStock = liveStock !== null ? liveStock : comp.stockAfterTransaction;
                        const isReturnedItem = comp.usedQty < 0;

                        return (
                          <tr key={idx}>
                            <td className="py-2.5 px-3.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  comp.category === "module"
                                    ? isSoft
                                      ? "bg-amber-950 text-amber-300 border border-amber-800"
                                      : "bg-amber-50 text-amber-800 border border-amber-200"
                                    : isSoft
                                    ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                                    : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                }`}
                              >
                                {comp.category}
                              </span>
                            </td>
                            <td className={`py-2.5 px-3.5 font-bold ${textColor}`}>{comp.name}</td>
                            <td className="py-2.5 px-3.5 text-center">
                              <span
                                className={`font-extrabold px-2.5 py-0.5 rounded-lg ${
                                  isReturnedItem
                                    ? "text-emerald-500 bg-emerald-500/10"
                                    : "text-rose-500 bg-rose-500/10"
                                }`}
                              >
                                {isReturnedItem
                                  ? `+${Math.abs(comp.usedQty)} Pcs`
                                  : `-${comp.usedQty} Pcs`}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-right">
                              <span
                                  className={`font-black px-2.5 py-0.5 rounded-lg ${
                                  (comp.category === "module" ? displayFinalStock === 0 : displayFinalStock <= 25)
                                    ? "bg-rose-500/15 text-rose-500"
                                    : "bg-emerald-500/15 text-emerald-500"
                                }`}
                              >
                                {displayFinalStock} Pcs
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className={`px-6 py-4 border-t flex items-center justify-end shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
              <button
                type="button"
                onClick={() => setSelectedAutoLog(null)}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition ${
                  isSoft ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700" : "bg-slate-800 hover:bg-slate-900 text-white"
                }`}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COPY STOCK */}
      {copyStockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`rounded-3xl max-w-lg w-full flex flex-col shadow-2xl overflow-hidden border ${cardBg}`}>
            <div className={`px-6 py-4 flex items-center justify-between border-b shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700 text-slate-100" : "bg-slate-900 text-white border-slate-800"}`}>
              <h3 className="font-extrabold text-base flex items-center gap-2">
                <Copy size={17} className="text-indigo-400" />
                <span>{copyStockModal.title}</span>
              </h3>
              <button
                type="button"
                onClick={() => setCopyStockModal(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5">
              <textarea
                readOnly
                value={copyStockModal.text}
                rows={12}
                className={`w-full rounded-2xl border p-4 font-mono text-xs leading-relaxed focus:outline-none ${
                  isSoft
                    ? "bg-[#1a1f2c] border-slate-700 text-slate-100"
                    : "bg-slate-50 border-slate-200 text-slate-800"
                }`}
              />
            </div>

            <div className={`px-6 py-4 border-t flex items-center justify-end gap-2 shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
              <button
                type="button"
                onClick={() => setCopyStockModal(null)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  isSoft ? "text-slate-300 hover:bg-slate-800" : "text-slate-600 hover:bg-slate-200"
                }`}
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleCopyStockToClipboard}
                className={`px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition shadow-sm ${
                  copiedStockText
                    ? "bg-emerald-600 text-white"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white"
                }`}
              >
                {copiedStockText ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedStockText ? "Tersalin!" : "Copy Teks"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
