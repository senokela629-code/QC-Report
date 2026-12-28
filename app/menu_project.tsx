"use client";

import { useState, useEffect } from "react";
import {
  Upload, Plus, Trash2, Edit, CheckCircle, XCircle, Calendar,
  Package, ArrowRight, Image as ImageIcon, Camera, X, Info, Loader2, PenTool,
  FileText, Copy, Check, ZoomIn, ZoomOut, RotateCcw
} from "lucide-react";
import PhotoAnnotatorModal from "./components/PhotoAnnotatorModal";

export interface AdditionalComponentEntry {
  stockId: string;
  name: string;
  qty: number;
}

export interface QCItem {
  id: string;
  photo: string;
  jobs: string[];
  typeItem: string;
  optionQC: "Good" | "Not Good";
  ngReasons: {
    [key: string]: any;
  };
  kurangKomponen: boolean;
  kurangKomponenDetail: string;
  hasAdditionalComponent?: boolean;
  additionalComponents?: AdditionalComponentEntry[];
  note: string;
}

export interface Project {
  projectId: string;
  title: string;
  date: string;
  status: string;
  receiptPhoto: string;
  summaryGood: number;
  summaryNG: number;
  totalPcs: number;
  createdBy: string;
  items: QCItem[];
}

interface StockComponentOption {
  id: string;
  category: "module" | "komponen";
  name: string;
  quantity: number;
}

interface MenuProjectProps {
  projects: Project[];
  loading: boolean;
  jobList: string[];
  ngReasonList: string[];
  userRole: string;
  userEmail: string;
  theme: "light" | "soft";
  onRefreshProjects: () => Promise<void>;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
}

function deriveTypeFromJobs(jobs: string[] = [], fallback = "AE"): string {
  if (jobs.includes("REWORK_AE")) return "AE";
  if (jobs.includes("REWORK_BA")) return "BA";
  return fallback || "AE";
}

function formatSentenceCase(text: string): string {
  const cleaned = text.replace(/_/g, " ").trim().toLowerCase();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function formatJobTitle(job: string): string {
  return job
    .replace(/_/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function generateTextReport(proj: Project): string {
  interface GroupStats {
    total: number;
    normal: number;
    issues: Record<string, number>;
  }

  const reworkGroups: Record<string, GroupStats> = {};
  const comboGroups: Record<string, GroupStats> = {};

  const ensureGroup = (dict: Record<string, GroupStats>, key: string) => {
    if (!dict[key]) {
      dict[key] = { total: 0, normal: 0, issues: {} };
    }
    return dict[key];
  };

  proj.items.forEach((item) => {
    const jobs = Array.isArray(item.jobs)
      ? item.jobs.filter((j) => j && j !== "RETURN")
      : [];

    const activeReasons =
      item.optionQC === "Not Good" && item.ngReasons
        ? Object.entries(item.ngReasons)
            .filter(([_, val]) => Boolean(val))
            .map(([reason]) => formatSentenceCase(reason))
        : [];

    const addStats = (stats: GroupStats) => {
      stats.total += 1;
      if (item.optionQC === "Good") {
        stats.normal += 1;
      } else {
        if (activeReasons.length > 0) {
          activeReasons.forEach((r) => {
            stats.issues[r] = (stats.issues[r] || 0) + 1;
          });
        } else {
          stats.issues["Kendala lainnya"] = (stats.issues["Kendala lainnya"] || 0) + 1;
        }
      }
    };

    // Jika tidak ada job tercentang
    if (jobs.length === 0) {
      const fallbackType = `Type ${item.typeItem || "AE"}`;
      addStats(ensureGroup(reworkGroups, fallbackType));
      return;
    }

    const hasReworkAE = jobs.includes("REWORK_AE");
    const hasReworkBA = jobs.includes("REWORK_BA");
    const hasRework = hasReworkAE || hasReworkBA;
    const otherJobs = jobs
      .filter((j) => j !== "REWORK_AE" && j !== "REWORK_BA")
      .map((j) => formatJobTitle(j))
      .sort();

    // 1. Jika HANYA Rework saja -> masuk kelompok Type AE / Type BA
    if (hasRework && otherJobs.length === 0) {
      const typeLabel = hasReworkAE ? "Type AE" : "Type BA";
      addStats(ensureGroup(reworkGroups, typeLabel));
      return;
    }

    // 2. Jika Rework + job lain (atau kombinasi multi-job) -> sertakan Rework_AE / Rework_BA
    const comboParts: string[] = [];
    if (hasReworkAE) {
      comboParts.push("Rework_AE");
    } else if (hasReworkBA) {
      comboParts.push("Rework_BA");
    }
    comboParts.push(...otherJobs);

    const comboLabel = comboParts.join(" + ");
    addStats(ensureGroup(comboGroups, comboLabel));
  });

  const formatGroupBlock = (label: string, stats: GroupStats): string[] => {
    const lines = [`${label} *${stats.total} pcs*`];
    if (stats.normal > 0) {
      lines.push(`-Normal ${stats.normal} pcs`);
    }
    Object.entries(stats.issues).forEach(([reason, count]) => {
      lines.push(`-${reason} ${count} pcs`);
    });
    return lines;
  };

  const output: string[] = [
    `Laporan ${proj.title}`,
    `jumlah total: *${proj.totalPcs} pcs*`,
  ];

  const reworkEntries = Object.entries(reworkGroups);
  if (reworkEntries.length > 0) {
    output.push("");
    output.push("Rework:");
    reworkEntries.forEach(([label, stats], idx) => {
      output.push(...formatGroupBlock(label, stats));
      if (idx < reworkEntries.length - 1) {
        output.push("");
      }
    });
  }

  const comboEntries = Object.entries(comboGroups);
  if (comboEntries.length > 0) {
    output.push("");
    comboEntries.forEach(([label, stats], idx) => {
      output.push(...formatGroupBlock(label, stats));
      if (idx < comboEntries.length - 1) {
        output.push("");
      }
    });
  }

  return output.join("\n");
}

interface PricingTierLite {
  id: string;
  label: string;
  rework?: number;
  replace_connector?: number;
  rework_and_replace_connector?: number;
  prices?: Record<string, number>;
}

interface ReportPriceAccessLite {
  email: string;
  tierId: string;
}

function formatRupiah(amount: number): string {
  return "Rp" + amount.toLocaleString("id-ID");
}

function getTierPrice(tier: PricingTierLite, key: string): number {
  if (tier.prices && typeof tier.prices[key] === "number") {
    return tier.prices[key];
  }
  if (key === "REWORK") return tier.rework || 0;
  if (key === "REPLACE_CONNECTOR") return tier.replace_connector || 0;
  if (key === "REWORK_AND_REPLACE_CONNECTOR") return tier.rework_and_replace_connector || 0;
  return 0;
}

function classifyJobForPricing(jobs: string[] = []): { key: string; label: string } {
  const cleaned = jobs
    .filter((j) => j && j !== "RETURN")
    .map((j) => j.trim().toUpperCase());

  if (cleaned.length === 0) return { key: "TANPA_JOB", label: "Tanpa Job" };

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
    return { key: "REWORK_AND_REPLACE_CONNECTOR", label: "Replace connector + Rework" };
  }
  if (hasReplaceConnector && !hasRework && otherJobs.length === 0) {
    return { key: "REPLACE_CONNECTOR", label: "Replace connector" };
  }
  if (hasRework && !hasReplaceConnector && otherJobs.length === 0) {
    return { key: "REWORK", label: "Rework" };
  }
  if (!hasRework && !hasReplaceConnector && otherJobs.length === 1) {
    return { key: otherJobs[0], label: otherJobs[0] };
  }
  const combinedKey = cleaned.sort().join(" + ");
  return { key: combinedKey, label: combinedKey };
}

function calculateComboPrice(tier: PricingTierLite, jobs: string[] = []): number {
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

function generateCalculationBlock(proj: Project, tier: PricingTierLite): string {
  const counts: Record<string, { label: string; qty: number; unitPrice: number }> = {};

  proj.items.forEach((item) => {
    const classified = classifyJobForPricing(item.jobs);
    const unitPrice = calculateComboPrice(tier, item.jobs);

    if (!counts[classified.key]) {
      counts[classified.key] = { label: classified.label, qty: 0, unitPrice };
    }
    counts[classified.key].qty += 1;
  });

  const priority = ["REWORK", "REPLACE_CONNECTOR", "REWORK_AND_REPLACE_CONNECTOR"];
  const rows = Object.entries(counts)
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
  const maxCol1 = Math.max(...["Pekerjaan", ...rows.map((r) => r.label), "Total"].map((t) => t.length));
  const maxCol2 = Math.max(...["Qty", ...rows.map((r) => String(r.qty)), String(totalQty)].map((t) => t.length));
  const maxCol3 = Math.max(...["Harga/pcs", ...rows.map((r) => formatRupiah(r.unitPrice)), "-"].map((t) => t.length));

  const lines: string[] = [
    `Kalkulasi ${proj.title} (${tier.label})`,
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

  return lines.join("\n");
}

export default function MenuProject({
  projects,
  loading,
  jobList,
  ngReasonList,
  userRole,
  userEmail,
  theme,
  onRefreshProjects,
  isCreateModalOpen,
  setIsCreateModalOpen,
}: MenuProjectProps) {
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectTitle, setEditingProjectTitle] = useState<string | null>(null);
  const [projectStatus, setProjectStatus] = useState("Proses Pengiriman Menuju User");
  const [receiptPhoto, setReceiptPhoto] = useState("");
  const [availableComponents, setAvailableComponents] = useState<StockComponentOption[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  const [pricingTiers, setPricingTiers] = useState<PricingTierLite[]>([]);
  const [reportPriceAccess, setReportPriceAccess] = useState<ReportPriceAccessLite[]>([]);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          if (Array.isArray(data.pricingTiers)) setPricingTiers(data.pricingTiers);
          if (Array.isArray(data.reportPriceAccess)) setReportPriceAccess(data.reportPriceAccess);
        }
      })
      .catch(() => {});
  }, []);

  // State modal laporan teks
  const [reportModal, setReportModal] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // State lightbox preview gambar full size & zoom
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    title: string;
  } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  // State modal coretan / anotasi foto
  const [annotatorTarget, setAnnotatorTarget] = useState<{
    type: "item" | "receipt";
    index?: number;
    src: string;
    title: string;
  } | null>(null);

  const [qcItems, setQcItems] = useState<QCItem[]>([
    {
      id: "1",
      photo: "",
      jobs: [],
      typeItem: "AE",
      optionQC: "Good",
      ngReasons: {},
      kurangKomponen: false,
      kurangKomponenDetail: "",
      hasAdditionalComponent: false,
      additionalComponents: [],
      note: "",
    },
  ]);

  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [isLegendOpen, setIsLegendOpen] = useState(false);

  const isSoft = theme === "soft";
  const cardBg = isSoft ? "bg-[#222834] border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-900";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

  useEffect(() => {
    if (isCreateModalOpen) {
      fetch("/api/stocks")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.stocks)) {
            const onlyKomponen = data.stocks.filter(
              (s: StockComponentOption) => s.category === "komponen"
            );
            setAvailableComponents(onlyKomponen);
          }
        })
        .catch((err) => console.error("Gagal memuat stok komponen:", err));
    }
  }, [isCreateModalOpen]);

  const handleOpenReportModal = (proj: Project, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    let generatedText = generateTextReport(proj);

    const matchedAccess = reportPriceAccess.find(
      (a) => a.email.trim().toLowerCase() === (userEmail || "").trim().toLowerCase()
    );

    if (matchedAccess) {
      const targetTier = pricingTiers.find((t) => t.id === matchedAccess.tierId);
      if (targetTier) {
        generatedText += "\n\n\n" + generateCalculationBlock(proj, targetTier);
      }
    }

    setReportModal({
      title: proj.title,
      text: generatedText,
    });
    setIsCopied(false);
  };


  const handleCopyReport = async () => {
    if (!reportModal) return;
    try {
      await navigator.clipboard.writeText(reportModal.text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = reportModal.text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleOpenImagePreview = (src: string, title: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!src) return;
    setPreviewImage({ src, title });
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleCloseImagePreview = () => {
    setPreviewImage(null);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(4, Number((prev + 0.5).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => {
      const next = Math.max(1, Number((prev - 0.5).toFixed(2)));
      if (next === 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleResetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoomScale((prev) => {
      const next = Math.min(4, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleMouseDownPan = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoomScale <= 1) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
  };

  const handleMouseMovePan = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || zoomScale <= 1) return;
    setPanOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUpPan = () => {
    setIsDragging(false);
  };

  const getNextQcTitle = () => {
    let maxNum = projects.length;
    projects.forEach((p) => {
      const match = (p.title || "").match(/^QC-(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
    return `QC-${String(maxNum + 1).padStart(2, "0")}`;
  };

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, width, height);

          resolve(canvas.toDataURL("image/jpeg", 0.6));
        };
      };
      reader.readAsDataURL(file);
    });
  };

  const handleCloseCreateModal = () => {
    if (isSaving) return;
    setIsCreateModalOpen(false);
    setEditingProjectId(null);
    setEditingProjectTitle(null);
    setProjectStatus("Proses Pengiriman Menuju User");
    setReceiptPhoto("");
    setQcItems([
      {
        id: "1",
        photo: "",
        jobs: [],
        typeItem: "AE",
        optionQC: "Good",
        ngReasons: {},
        kurangKomponen: false,
        kurangKomponenDetail: "",
        hasAdditionalComponent: false,
        additionalComponents: [],
        note: "",
      },
    ]);
  };

  const handleOpenEditProject = (proj: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingProjectId(proj.projectId);
    setEditingProjectTitle(proj.title);
    setProjectStatus(proj.status);
    setReceiptPhoto(proj.receiptPhoto);
    const clonedItems: QCItem[] = JSON.parse(JSON.stringify(proj.items)).map((it: QCItem) => ({
      ...it,
      typeItem: deriveTypeFromJobs(it.jobs, it.typeItem || "AE"),
      hasAdditionalComponent: Boolean(it.hasAdditionalComponent && it.additionalComponents && it.additionalComponents.length > 0),
      additionalComponents: Array.isArray(it.additionalComponents) ? it.additionalComponents : [],
    }));
    setQcItems(clonedItems);
    setIsCreateModalOpen(true);
  };

  const handleDeleteProject = async (proj: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deletingProjectId) return;

    const confirmed = window.confirm(
      `Hapus project "${proj.title}"?\n\nProject yang dihapus akan membatalkan pemakaian komponen/module terkait dan mengembalikannya ke stok secara otomatis.`
    );
    if (!confirmed) return;

    setDeletingProjectId(proj.projectId);
    try {
      const res = await fetch(`/api/projects?projectId=${encodeURIComponent(proj.projectId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        if (selectedProject?.projectId === proj.projectId) {
          setSelectedProject(null);
        }
        await onRefreshProjects();
      } else {
        alert("Gagal menghapus project: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan saat menghapus project.");
    } finally {
      setDeletingProjectId(null);
    }
  };

  const handleAddItem = () => {
    setQcItems((prev) => [
      ...prev,
      {
        id: (prev.length + 1).toString(),
        photo: "",
        jobs: [],
        typeItem: "AE",
        optionQC: "Good",
        ngReasons: {},
        kurangKomponen: false,
        kurangKomponenDetail: "",
        hasAdditionalComponent: false,
        additionalComponents: [],
        note: "",
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    setQcItems((prev) => {
      const updated = prev.filter((_, idx) => idx !== index);
      return updated.map((item, idx) => ({ ...item, id: (idx + 1).toString() }));
    });
  };

  const handleItemChange = (index: number, field: keyof QCItem, value: any) => {
    setQcItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleToggleAdditionalComponent = (itemIndex: number, checked: boolean) => {
    setQcItems((prev) => {
      const updated = [...prev];
      const currentList = updated[itemIndex].additionalComponents || [];
      updated[itemIndex] = {
        ...updated[itemIndex],
        hasAdditionalComponent: checked,
        additionalComponents: checked
          ? currentList.length > 0
            ? currentList
            : [{ stockId: "", name: "", qty: 1 }]
          : [],
      };
      return updated;
    });
  };

  const handleAddAdditionalRow = (itemIndex: number) => {
    setQcItems((prev) => {
      const updated = [...prev];
      const currentList = updated[itemIndex].additionalComponents || [];
      updated[itemIndex] = {
        ...updated[itemIndex],
        additionalComponents: [...currentList, { stockId: "", name: "", qty: 1 }],
      };
      return updated;
    });
  };

  const handleRemoveAdditionalRow = (itemIndex: number, addIdx: number) => {
    setQcItems((prev) => {
      const updated = [...prev];
      const filtered = (updated[itemIndex].additionalComponents || []).filter((_, i) => i !== addIdx);
      updated[itemIndex] = {
        ...updated[itemIndex],
        additionalComponents: filtered,
        hasAdditionalComponent: filtered.length > 0,
      };
      return updated;
    });
  };

  const handleSelectAdditionalStock = (itemIndex: number, addIdx: number, stockId: string) => {
    const selected = availableComponents.find((c) => c.id === stockId);
    setQcItems((prev) => {
      const updated = [...prev];
      const list = [...(updated[itemIndex].additionalComponents || [])];
      list[addIdx] = {
        ...list[addIdx],
        stockId: selected ? selected.id : "",
        name: selected ? selected.name : "",
      };
      updated[itemIndex] = { ...updated[itemIndex], additionalComponents: list };
      return updated;
    });
  };

  const handleChangeAdditionalQty = (itemIndex: number, addIdx: number, qtyVal: number) => {
    setQcItems((prev) => {
      const updated = [...prev];
      const list = [...(updated[itemIndex].additionalComponents || [])];
      list[addIdx] = {
        ...list[addIdx],
        qty: Math.max(1, qtyVal || 1),
      };
      updated[itemIndex] = { ...updated[itemIndex], additionalComponents: list };
      return updated;
    });
  };

  const handleJobToggle = (index: number, job: string) => {
    setQcItems((prev) => {
      const updated = [...prev];
      const itemToUpdate = { ...updated[index] };
      let currentJobs = Array.isArray(itemToUpdate.jobs) ? [...itemToUpdate.jobs] : [];

      if (currentJobs.includes(job)) {
        currentJobs = currentJobs.filter((j) => j !== job);
      } else {
        if (job === "REWORK_AE") {
          currentJobs = currentJobs.filter((j) => j !== "REWORK_BA");
        } else if (job === "REWORK_BA") {
          currentJobs = currentJobs.filter((j) => j !== "REWORK_AE");
        }
        currentJobs.push(job);
      }

      itemToUpdate.jobs = currentJobs;
      itemToUpdate.typeItem = deriveTypeFromJobs(currentJobs, itemToUpdate.typeItem);

      updated[index] = itemToUpdate;
      return updated;
    });
  };

  const handlePhotoUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const compressedStr = await compressImage(file);
      setQcItems((prev) => {
        const updated = [...prev];
        updated[index] = { ...updated[index], photo: compressedStr };
        return updated;
      });
    }
    e.target.value = "";
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const compressedStr = await compressImage(file);
      setReceiptPhoto(compressedStr);
    }
    e.target.value = "";
  };

  const handleSaveAnnotatedPhoto = (annotatedDataUrl: string) => {
    if (!annotatorTarget) return;
    if (annotatorTarget.type === "receipt") {
      setReceiptPhoto(annotatedDataUrl);
    } else if (annotatorTarget.type === "item" && typeof annotatorTarget.index === "number") {
      setQcItems((prev) => {
        const updated = [...prev];
        updated[annotatorTarget.index!] = {
          ...updated[annotatorTarget.index!],
          photo: annotatedDataUrl,
        };
        return updated;
      });
    }
    setAnnotatorTarget(null);
  };

  const handleSaveProject = async () => {
    if (isSaving) return;

    if (qcItems.length === 0) {
      alert("Minimal tambahkan 1 item QC!");
      return;
    }

    setIsSaving(true);

    const cleanedItems = qcItems.map((item) => {
      const validAdds = (item.additionalComponents || []).filter(
        (ac) => ac.name && ac.qty > 0
      );
      return {
        ...item,
        typeItem: deriveTypeFromJobs(item.jobs, item.typeItem || "AE"),
        hasAdditionalComponent: Boolean(item.hasAdditionalComponent && validAdds.length > 0),
        additionalComponents: item.hasAdditionalComponent ? validAdds : [],
      };
    });

    let goodCount = 0;
    let ngCount = 0;
    cleanedItems.forEach((item) => {
      if (item.optionQC === "Good") goodCount++;
      else ngCount++;
    });

    const now = new Date();
    const title = editingProjectId && editingProjectTitle ? editingProjectTitle : getNextQcTitle();
    const projectId = editingProjectId || `PROJ-${Date.now()}`;

    const projectPayload = {
      projectId,
      title,
      date: now.toISOString(),
      status: projectStatus,
      receiptPhoto,
      summaryGood: goodCount,
      summaryNG: ngCount,
      totalPcs: cleanedItems.length,
      createdBy: userEmail || "admin",
      items: cleanedItems,
    };

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(projectPayload),
      });
      const data = await res.json();
      if (data.success) {
        setIsSaving(false);
        setIsCreateModalOpen(false);
        setEditingProjectId(null);
        setEditingProjectTitle(null);
        setProjectStatus("Proses Pengiriman Menuju User");
        setReceiptPhoto("");
        setQcItems([
          {
            id: "1",
            photo: "",
            jobs: [],
            typeItem: "AE",
            optionQC: "Good",
            ngReasons: {},
            kurangKomponen: false,
            kurangKomponenDetail: "",
            hasAdditionalComponent: false,
            additionalComponents: [],
            note: "",
          },
        ]);
        await onRefreshProjects();
      } else {
        alert("Gagal menyimpan project: " + data.error);
      }
    } catch (err) {
      console.error(err);
      alert("Terjadi kesalahan jaringan.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Card Panduan / Legenda */}
      <div className={`border rounded-2xl p-4 shadow-xs space-y-4 transition-colors duration-200 ${cardBg}`}>
        <div
          onClick={() => setIsLegendOpen(!isLegendOpen)}
          className="flex items-center justify-between cursor-pointer select-none"
        >
          <div className={`flex items-center gap-2 font-bold text-sm ${isSoft ? "text-slate-100" : "text-slate-800"}`}>
            <Info className="text-indigo-500" size={18} />
            <span>Keterangan Status, Alasan QC & Model Type</span>
          </div>
          <button
            type="button"
            className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition flex items-center gap-1.5 ${
              isSoft ? "bg-[#2a3245] text-slate-300 hover:bg-[#323b52]" : "bg-slate-100 text-slate-500 hover:bg-slate-200/70"
            }`}
          >
            <span>{isLegendOpen ? "Sembunyikan" : "Tampilkan"}</span>
            <span className={`transform transition-transform duration-200 inline-block ${isLegendOpen ? "rotate-180" : ""}`}>▼</span>
          </button>
        </div>

        {isLegendOpen && (
          <div className={`space-y-4 pt-3 border-t text-xs animate-fadeIn ${isSoft ? "border-slate-700" : "border-slate-100"}`}>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
              <div className={`md:col-span-3 font-extrabold uppercase tracking-wider text-[11px] ${isSoft ? "text-slate-300" : "text-slate-700"}`}>
                Status QC
              </div>
              <div className="md:col-span-9 flex flex-wrap gap-2.5">
                <div className={`border px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-2xs ${isSoft ? "bg-emerald-950/40 border-emerald-800" : "bg-emerald-50 border-emerald-200"}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                  <span className={`font-bold ${isSoft ? "text-emerald-300" : "text-emerald-900"}`}>GOOD:</span>
                  <span className={isSoft ? "text-emerald-200" : "text-emerald-700"}>Produk normal / lulus QC</span>
                </div>
                <div className={`border px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-2xs ${isSoft ? "bg-rose-950/40 border-rose-800" : "bg-rose-50 border-rose-200"}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
                  <span className={`font-bold ${isSoft ? "text-rose-300" : "text-rose-900"}`}>NOT GOOD:</span>
                  <span className={isSoft ? "text-rose-200" : "text-rose-700"}>Produk memiliki kendala</span>
                </div>
              </div>
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-12 gap-2 items-start pt-2 border-t ${isSoft ? "border-slate-700/70" : "border-slate-100/80"}`}>
              <div className={`md:col-span-3 font-extrabold uppercase tracking-wider text-[11px] pt-1 ${isSoft ? "text-slate-300" : "text-slate-700"}`}>
                Alasan Kendala (NG)
              </div>
              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div className={`border p-2.5 rounded-xl shadow-2xs ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <strong className={`block font-bold ${textColor}`}>SPEED MATI</strong>
                  <span className={mutedText}>Angka speed tidak bertambah</span>
                </div>
                <div className={`border p-2.5 rounded-xl shadow-2xs ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                  <strong className={`block font-bold ${textColor}`}>BLANK</strong>
                  <span className={mutedText}>LCD tidak ada tampilan & lampu navigasi mati</span>
                </div>
                {ngReasonList
                  .filter((r) => r !== "SPEED MATI" && r !== "BLANK")
                  .map((reason) => (
                    <div key={reason} className={`border p-2.5 rounded-xl shadow-2xs ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                      <strong className={`block font-bold ${textColor}`}>{reason}</strong>
                      <span className={mutedText}>Kendala terdeteksi pada item</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-12 gap-2 items-center pt-2 border-t ${isSoft ? "border-slate-700/70" : "border-slate-100/80"}`}>
              <div className={`md:col-span-3 font-extrabold uppercase tracking-wider text-[11px] ${isSoft ? "text-slate-300" : "text-slate-700"}`}>
                Model Type
              </div>
              <div className="md:col-span-9 flex flex-wrap gap-2.5">
                <div className={`border px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-2xs ${isSoft ? "bg-indigo-950/50 border-indigo-800" : "bg-indigo-50/70 border-indigo-200"}`}>
                  <span className={`font-bold px-2 py-0.5 rounded text-[10px] border ${isSoft ? "bg-indigo-900 text-indigo-200 border-indigo-700" : "bg-indigo-100 text-indigo-900 border-indigo-200"}`}>
                    Type AE
                  </span>
                  <span className={`font-semibold ${isSoft ? "text-slate-200" : "text-slate-700"}`}>| Vario 150 (REWORK_AE)</span>
                </div>
                <div className={`border px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-2xs ${isSoft ? "bg-amber-950/50 border-amber-800" : "bg-amber-50/70 border-amber-200"}`}>
                  <span className={`font-bold px-2 py-0.5 rounded text-[10px] border ${isSoft ? "bg-amber-900 text-amber-200 border-amber-700" : "bg-amber-100 text-amber-900 border-amber-200"}`}>
                    Type BA
                  </span>
                  <span className={`font-semibold ${isSoft ? "text-slate-200" : "text-slate-700"}`}>| Vario 160 (REWORK_BA)</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Header Daftar Project */}
      <div className="flex items-center justify-between">
        <h2 className={`text-lg font-extrabold flex items-center gap-2 ${textColor}`}>
          <Package className="text-indigo-500" size={20} />
          <span>Daftar Project QC ({projects.length})</span>
        </h2>
        <span className={`text-xs px-3 py-1 rounded-full font-medium ${isSoft ? "bg-[#222834] text-slate-300 border border-slate-700" : "bg-slate-200 text-slate-600"}`}>
          Klik card untuk melihat detail
        </span>
      </div>

      {/* Grid Card Project */}
      {loading ? (
        <div className="text-center py-20 text-slate-400 font-medium">Memuat data project...</div>
      ) : projects.length === 0 ? (
        <div className={`rounded-2xl border border-dashed p-12 text-center ${isSoft ? "bg-[#222834] border-slate-700 text-slate-400" : "bg-white border-slate-300 text-slate-400"}`}>
          <Package size={48} className="mx-auto mb-3 opacity-40" />
          <p className={`font-semibold ${textColor}`}>Belum ada Project QC</p>
          <p className={`text-xs mt-1 ${mutedText}`}>Admin dapat membuat project baru melalui tombol di atas.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((proj) => {
            const jobCounts: { [key: string]: number } = {};
            proj.items.forEach((item) => {
              if (item.jobs && Array.isArray(item.jobs)) {
                item.jobs.forEach((job) => {
                  jobCounts[job] = (jobCounts[job] || 0) + 1;
                });
              }
            });

            const isDeletingThis = deletingProjectId === proj.projectId;

            return (
              <div
                key={proj.projectId}
                onClick={() => !isDeletingThis && setSelectedProject(proj)}
                className={`rounded-2xl border hover:border-indigo-400 hover:shadow-lg transition cursor-pointer overflow-hidden flex flex-col group relative ${cardBg} ${
                  isDeletingThis ? "opacity-50 pointer-events-none" : ""
                }`}
              >
                <div className={`p-5 border-b flex items-start justify-between ${isSoft ? "border-slate-700/60" : "border-slate-100"}`}>
                  <div>
                    <h3 className={`font-extrabold text-lg group-hover:text-indigo-400 transition ${textColor}`}>
                      {proj.title}
                    </h3>
                    <div className={`flex items-center gap-1.5 text-xs mt-1 ${mutedText}`}>
                      <Calendar size={14} />
                      {new Date(proj.date).toLocaleDateString("id-ID", { dateStyle: "medium" })}
                    </div>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                      proj.status === "Done Payment"
                        ? isSoft
                          ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                          : "bg-emerald-100 text-emerald-800"
                        : isSoft
                        ? "bg-amber-950 text-amber-300 border border-amber-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {proj.status}
                  </span>
                </div>

                <div className={`p-4 grid grid-cols-4 gap-2 ${isSoft ? "bg-[#1a1f2c]/60" : "bg-slate-50/50"}`}>
                  {proj.items.slice(0, 4).map((item, idx) => (
                    <div key={idx} className={`aspect-square rounded-lg overflow-hidden relative border ${isSoft ? "bg-slate-800 border-slate-700" : "bg-slate-200 border-slate-200"}`}>
                      {item.photo ? (
                        <img src={item.photo} alt={`QC ${item.id}`} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <ImageIcon size={16} />
                        </div>
                      )}
                      <span className="absolute bottom-0.5 right-0.5 bg-black/70 text-white text-[9px] px-1 rounded">
                        #{item.id}
                      </span>
                    </div>
                  ))}
                  {proj.items.length > 4 && (
                    <div className={`aspect-square rounded-lg flex items-center justify-center text-xs font-bold ${isSoft ? "bg-slate-800 text-slate-300 border border-slate-700" : "bg-slate-200 text-slate-600"}`}>
                      +{proj.items.length - 4}
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-3 mb-4">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className={`p-2 rounded-xl border ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
                        <div className={`text-[10px] uppercase font-bold ${mutedText}`}>Total</div>
                        <div className={`text-base font-black ${textColor}`}>{proj.totalPcs} Pcs</div>
                      </div>
                      <div className={`p-2 rounded-xl border ${isSoft ? "bg-emerald-950/40 border-emerald-900/50" : "bg-emerald-50 border-emerald-100"}`}>
                        <div className="text-[10px] uppercase font-bold text-emerald-500">Good</div>
                        <div className="text-base font-black text-emerald-500">{proj.summaryGood}</div>
                      </div>
                      <div className={`p-2 rounded-xl border ${isSoft ? "bg-rose-950/40 border-rose-900/50" : "bg-rose-50 border-rose-100"}`}>
                        <div className="text-[10px] uppercase font-bold text-rose-500">Not Good</div>
                        <div className="text-base font-black text-rose-500">{proj.summaryNG}</div>
                      </div>
                    </div>

                    <div className={`border p-2.5 rounded-xl ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-indigo-50/50 border-indigo-100"}`}>
                      <div className={`text-[10px] uppercase font-bold mb-1.5 ${isSoft ? "text-indigo-400" : "text-indigo-600"}`}>Rekap Job:</div>
                      {Object.keys(jobCounts).length === 0 ? (
                        <div className="text-xs text-slate-400">-</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(jobCounts).map(([jobName, count]) => (
                            <span key={jobName} className={`text-[10px] border font-semibold px-2 py-0.5 rounded-md shadow-2xs ${isSoft ? "bg-[#222834] border-slate-700 text-slate-200" : "bg-white border-indigo-200 text-indigo-900"}`}>
                              {jobName} : <strong className={isSoft ? "text-indigo-400" : "text-indigo-600"}>{count}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={`flex items-center justify-between pt-2 border-t ${isSoft ? "border-slate-700/60" : "border-slate-100"}`}>
                    <span className={`text-xs font-bold group-hover:underline flex items-center gap-1 ${isSoft ? "text-indigo-400" : "text-indigo-600"}`}>
                      Lihat Detail QC <ArrowRight size={14} />
                    </span>
                    {(userRole === "admin" || userRole === "super_admin") && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => handleOpenReportModal(proj, e)}
                          className={`p-1.5 rounded-lg transition ${isSoft ? "text-slate-400 hover:text-emerald-400 hover:bg-slate-800" : "text-slate-500 hover:text-emerald-600 hover:bg-slate-100"}`}
                          title="Buat Laporan Teks"
                        >
                          <FileText size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleOpenEditProject(proj, e)}
                          className={`p-1.5 rounded-lg transition ${isSoft ? "text-slate-400 hover:text-indigo-400 hover:bg-slate-800" : "text-slate-500 hover:text-indigo-600 hover:bg-slate-100"}`}
                          title="Edit Project"
                        >
                          <Edit size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={(e) => handleDeleteProject(proj, e)}
                          className={`p-1.5 rounded-lg transition ${isSoft ? "text-slate-400 hover:text-rose-400 hover:bg-rose-950/50" : "text-slate-500 hover:text-rose-600 hover:bg-rose-50"}`}
                          title="Hapus Project & Kembalikan Stok"
                        >
                          {isDeletingThis ? <Loader2 size={16} className="animate-spin text-rose-500" /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL CREATE / EDIT PROJECT */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className={`rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto border ${cardBg}`}>
            <div className={`px-6 py-4 flex items-center justify-between shrink-0 ${isSoft ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100" : "bg-slate-900 text-white"}`}>
              <h3 className="font-extrabold text-lg flex items-center gap-2">
                <Package size={20} className="text-indigo-400" />
                {editingProjectId ? "Edit Project QC" : "New Project QC"}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCloseCreateModal}
                className="text-slate-400 hover:text-white disabled:opacity-40 p-1 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              <div className={`p-4 rounded-2xl border space-y-4 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                <h4 className={`font-bold text-sm ${textColor}`}>Status & Pengiriman Project</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Status Project</label>
                    <select
                      value={projectStatus}
                      onChange={(e) => setProjectStatus(e.target.value)}
                      disabled={isSaving}
                      className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isSoft ? "bg-[#222834] border-slate-600 text-slate-100" : "bg-white border-slate-300 text-slate-800"
                      }`}
                    >
                      <option value="Proses Pengiriman Menuju User">Proses Pengiriman Menuju User</option>
                      <option value="Done Payment">Done Payment</option>
                    </select>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>
                      Upload Resi Paket {projectStatus.includes("Pengiriman") && <span className="text-indigo-500 font-bold">(Opsional)</span>}
                    </label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className={`cursor-pointer border hover:border-indigo-500 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-2xs ${
                        isSoft ? "bg-[#222834] border-slate-600 text-slate-200" : "bg-white border-slate-300 text-slate-700"
                      }`}>
                        <Upload size={14} /> Pilih Foto Resi
                        <input type="file" accept="image/*" disabled={isSaving} onChange={handleReceiptUpload} className="hidden" />
                      </label>
                      {receiptPhoto && (
                        <span className="text-xs text-emerald-500 font-bold flex items-center gap-1">
                          <CheckCircle size={14} /> Resi Terlampir
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {receiptPhoto && (
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <div className="relative w-32 h-20 rounded-xl overflow-hidden border border-slate-400">
                      <img src={receiptPhoto} alt="Resi" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setReceiptPhoto("")}
                        className="absolute top-1 right-1 bg-red-600 text-white p-1 rounded-full text-xs shadow"
                        title="Hapus foto resi"
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() =>
                        setAnnotatorTarget({
                          type: "receipt",
                          src: receiptPhoto,
                          title: "Tandai / Coret Foto Resi",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-xs transition"
                    >
                      <PenTool size={13} />
                      <span>Tandai / Coret</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className={`font-bold text-sm ${textColor}`}>Dokumentasi Hasil QC ({qcItems.length} Pcs)</h4>
                </div>

                {qcItems.map((item, index) => (
                  <div key={index} className={`border-2 rounded-2xl p-4 sm:p-5 relative space-y-4 shadow-sm ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-white border-slate-200"}`}>
                    <div className={`flex items-center justify-between border-b pb-3 ${isSoft ? "border-slate-700" : "border-slate-100"}`}>
                      <span className="bg-indigo-600 text-white font-black text-xs px-3 py-1 rounded-full">
                        #{item.id}
                      </span>
                      {qcItems.length > 1 && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleRemoveItem(index)}
                          className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg transition"
                          title="Hapus Item"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Kolom 1: Foto Dokumentasi */}
                      <div className="flex flex-col gap-2">
                        <label className={`text-xs font-bold ${textColor}`}>Foto Dokumentasi *</label>
                        <div className={`aspect-video md:aspect-square rounded-xl border-2 border-dashed flex flex-col items-center justify-center overflow-hidden relative group ${
                          isSoft ? "bg-[#222834] border-slate-600" : "bg-slate-100 border-slate-300"
                        }`}>
                          {item.photo ? (
                            <img src={item.photo} alt={`Preview ${index}`} className="w-full h-full object-cover" />
                          ) : (
                            <label className="cursor-pointer flex flex-col items-center justify-center p-4 text-center w-full h-full hover:opacity-80 transition">
                              <Camera size={28} className="text-slate-400 mb-1" />
                              <span className={`text-xs font-bold ${textColor}`}>Ambil / Upload Foto</span>
                              <span className={`text-[10px] ${mutedText}`}>Galeri atau Kamera</span>
                              <input type="file" accept="image/*" disabled={isSaving} onChange={(e) => handlePhotoUpload(index, e)} className="hidden" />
                            </label>
                          )}
                        </div>

                        {item.photo && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                setAnnotatorTarget({
                                  type: "item",
                                  index,
                                  src: item.photo,
                                  title: `Tandai / Coret Foto #${item.id}`,
                                })
                              }
                              className="py-1.5 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition shadow-2xs"
                            >
                              <PenTool size={12} /> Coret
                            </button>
                            <label className={`cursor-pointer py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border transition ${
                              isSoft
                                ? "bg-[#222834] border-slate-600 text-slate-200 hover:bg-slate-700"
                                : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                            }`}>
                              <Camera size={12} /> Ganti
                              <input type="file" accept="image/*" disabled={isSaving} onChange={(e) => handlePhotoUpload(index, e)} className="hidden" />
                            </label>
                          </div>
                        )}
                      </div>

                      {/* Kolom 2: Check Job */}
                      <div className="flex flex-col gap-2">
                        <label className={`text-xs font-bold ${textColor}`}>Check Job (Pilih min. 1) *</label>
                        <div className={`border rounded-xl p-3 space-y-2 max-h-48 overflow-y-auto ${isSoft ? "bg-[#222834] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                          {jobList.map((job) => (
                            <label key={job} className={`flex items-center gap-2 text-xs font-medium cursor-pointer ${textColor}`}>
                              <input
                                type="checkbox"
                                disabled={isSaving}
                                checked={Boolean(item.jobs && item.jobs.includes(job))}
                                onChange={() => handleJobToggle(index, job)}
                                className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                              />
                              {job}
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Kolom 3: Option QC, Alasan Not Good, Komponen Kurang, dan Additional Component */}
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-1.5">
                          <label className={`text-xs font-bold ${textColor}`}>Option QC *</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleItemChange(index, "optionQC", "Good")}
                              className={`py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                                item.optionQC === "Good"
                                  ? "bg-emerald-600 text-white shadow-sm"
                                  : isSoft
                                  ? "bg-[#222834] text-slate-300 hover:bg-slate-700"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              <CheckCircle size={14} /> Good
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleItemChange(index, "optionQC", "Not Good")}
                              className={`py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                                item.optionQC === "Not Good"
                                  ? "bg-rose-600 text-white shadow-sm"
                                  : isSoft
                                  ? "bg-[#222834] text-slate-300 hover:bg-slate-700"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              <XCircle size={14} /> Not Good
                            </button>
                          </div>
                        </div>

                        {item.optionQC === "Not Good" && (
                          <div className={`border rounded-xl p-3 space-y-2 ${isSoft ? "bg-rose-950/40 border-rose-800" : "bg-rose-50 border-rose-200"}`}>
                            <span className={`text-[11px] font-bold block ${isSoft ? "text-rose-300" : "text-rose-800"}`}>Alasan Not Good:</span>
                            {ngReasonList.map((reason) => {
                              const isChecked = Boolean(item.ngReasons?.[reason]);
                              return (
                                <div key={reason} className="space-y-1">
                                  <label className={`flex items-center gap-2 text-xs font-medium cursor-pointer ${isSoft ? "text-rose-200" : "text-rose-900"}`}>
                                    <input
                                      type="checkbox"
                                      disabled={isSaving}
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        handleItemChange(index, "ngReasons", {
                                          ...(item.ngReasons || {}),
                                          [reason]: checked,
                                        });
                                      }}
                                      className="rounded text-rose-600 focus:ring-rose-500 w-4 h-4"
                                    />
                                    {reason}
                                  </label>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className={`border rounded-xl p-3 space-y-2 ${isSoft ? "bg-amber-950/40 border-amber-800" : "bg-amber-50 border-amber-200"}`}>
                          <label className={`flex items-center gap-2 text-xs font-semibold cursor-pointer ${isSoft ? "text-amber-300" : "text-amber-900"}`}>
                            <input
                              type="checkbox"
                              disabled={isSaving}
                              checked={Boolean(item.kurangKomponen)}
                              onChange={(e) => handleItemChange(index, "kurangKomponen", e.target.checked)}
                              className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                            />
                            Komponen Kurang (Universal)
                          </label>
                          {item.kurangKomponen && (
                            <input
                              type="text"
                              disabled={isSaving}
                              placeholder="Detail komponen yang kurang..."
                              value={item.kurangKomponenDetail || ""}
                              onChange={(e) => handleItemChange(index, "kurangKomponenDetail", e.target.value)}
                              className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                                isSoft ? "bg-[#222834] border-amber-700 text-slate-100" : "bg-white border-amber-300 text-slate-800"
                              }`}
                            />
                          )}
                        </div>

                        <div className={`border rounded-xl p-3 space-y-2.5 ${isSoft ? "bg-indigo-950/40 border-indigo-800" : "bg-indigo-50/70 border-indigo-200"}`}>
                          <label className={`flex items-center gap-2 text-xs font-semibold cursor-pointer ${isSoft ? "text-indigo-300" : "text-indigo-900"}`}>
                            <input
                              type="checkbox"
                              disabled={isSaving}
                              checked={Boolean(item.hasAdditionalComponent)}
                              onChange={(e) => handleToggleAdditionalComponent(index, e.target.checked)}
                              className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                            />
                            Additional Component
                          </label>

                          {item.hasAdditionalComponent && (
                            <div className="space-y-2 pt-1">
                              {(item.additionalComponents || []).map((addComp, addIdx) => (
                                <div key={addIdx} className="flex items-center gap-1.5">
                                  <select
                                    disabled={isSaving}
                                    value={addComp.stockId}
                                    onChange={(e) => handleSelectAdditionalStock(index, addIdx, e.target.value)}
                                    className={`flex-1 min-w-0 border rounded-lg px-2 py-1.5 text-[11px] font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                                      isSoft
                                        ? "bg-[#222834] border-indigo-700 text-slate-100"
                                        : "bg-white border-indigo-300 text-slate-800"
                                    }`}
                                  >
                                    <option value="">-- Pilih Komponen --</option>
                                    {availableComponents.map((comp) => (
                                      <option key={comp.id} value={comp.id}>
                                        {comp.name} (Stok: {comp.quantity})
                                      </option>
                                    ))}
                                  </select>

                                  <input
                                    type="number"
                                    min={1}
                                    disabled={isSaving}
                                    value={addComp.qty}
                                    onChange={(e) =>
                                      handleChangeAdditionalQty(index, addIdx, parseInt(e.target.value, 10))
                                    }
                                    className={`w-14 border rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-center focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                                      isSoft
                                        ? "bg-[#222834] border-indigo-700 text-slate-100"
                                        : "bg-white border-indigo-300 text-slate-800"
                                    }`}
                                    title="Jumlah terpakai (Pcs)"
                                  />

                                  {(item.additionalComponents || []).length > 1 && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleRemoveAdditionalRow(index, addIdx)}
                                      className="p-1 text-slate-400 hover:text-rose-500 rounded transition shrink-0"
                                      title="Hapus komponen ini"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              ))}

                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleAddAdditionalRow(index)}
                                className={`w-full py-1.5 border border-dashed rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                                  isSoft
                                    ? "border-indigo-700 text-indigo-300 hover:bg-indigo-900/40"
                                    : "border-indigo-300 text-indigo-700 bg-white/80 hover:bg-indigo-100/60"
                                }`}
                              >
                                <Plus size={12} /> Tambah Komponen
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Note (Opsional)</label>
                      <input
                        type="text"
                        disabled={isSaving}
                        placeholder="Catatan tambahan untuk item ini..."
                        value={item.note}
                        onChange={(e) => handleItemChange(index, "note", e.target.value)}
                        className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          isSoft ? "bg-[#222834] border-slate-600 text-slate-100" : "bg-slate-50 border-slate-300 text-slate-800"
                        }`}
                      />
                    </div>
                  </div>
                ))}

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleAddItem}
                    className={`w-full py-3 border-2 border-dashed rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition shadow-2xs disabled:opacity-50 ${
                      isSoft
                        ? "bg-[#222834] hover:bg-[#2a3245] text-indigo-300 border-slate-600"
                        : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-300"
                    }`}
                  >
                    <Plus size={16} /> Tambah Item QC (+)
                  </button>
                </div>
              </div>
            </div>

            <div className={`px-6 py-4 border-t flex items-center justify-end gap-3 shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCloseCreateModal}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition disabled:opacity-40 ${isSoft ? "text-slate-300 hover:bg-slate-800" : "text-slate-600 hover:bg-slate-200"}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveProject}
                className={`px-6 py-2.5 rounded-xl text-xs font-extrabold transition shadow-md flex items-center gap-2 ${
                  isSaving
                    ? "bg-indigo-500/80 text-white cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white"
                }`}
              >
                {isSaving ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Menyimpan Project...</span>
                  </>
                ) : (
                  <span>Save Project</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DETAIL PROJECT */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className={`rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto border ${cardBg}`}>
            {/* Header Modal Detail */}
            <div className={`px-6 py-4 flex items-center justify-between gap-4 shrink-0 ${isSoft ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100" : "bg-slate-900 text-white"}`}>
              <div className="min-w-0">
                <h3 className="font-extrabold text-lg truncate">{selectedProject.title}</h3>
                <span className={`text-xs ${isSoft ? "text-slate-400" : "text-slate-300"}`}>
                  {userRole === "super_admin" && (
                    <>Dibuat oleh: {selectedProject.createdBy} &bull; </>
                  )}
                  {new Date(selectedProject.date).toLocaleDateString("id-ID", { dateStyle: "long" })}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(userRole === "admin" || userRole === "super_admin") && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => handleOpenReportModal(selectedProject, e)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-indigo-500 hover:bg-indigo-600 text-white shadow-sm transition"
                      title="Buat Laporan Teks dari Project ini"
                    >
                      <FileText size={14} />
                      <span>Laporan</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        const projToEdit = selectedProject;
                        setSelectedProject(null);
                        handleOpenEditProject(projToEdit, e);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow-sm transition"
                      title="Edit Project ini"
                    >
                      <Edit size={14} />
                      <span>Edit</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  className={`p-1.5 rounded-lg transition ${isSoft ? "text-slate-400 hover:text-white hover:bg-slate-800" : "text-slate-400 hover:text-white hover:bg-white/10"}`}
                  title="Tutup"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Body Modal Detail */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl border ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                <div>
                  <span className={`text-xs block mb-1 font-semibold ${mutedText}`}>Status Project:</span>
                  <span
                    className={`text-sm font-extrabold px-3 py-1 rounded-full inline-block ${
                      selectedProject.status === "Done Payment"
                        ? isSoft
                          ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                          : "bg-emerald-100 text-emerald-800"
                        : isSoft
                        ? "bg-amber-950 text-amber-300 border border-amber-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {selectedProject.status}
                  </span>
                </div>

                {selectedProject.receiptPhoto && (
                  <div>
                    <span className={`text-xs block mb-1 font-semibold ${mutedText}`}>Foto Resi:</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenImagePreview(
                          selectedProject.receiptPhoto,
                          `${selectedProject.title} — Foto Resi`
                        )
                      }
                      className={`block w-24 h-16 rounded-lg overflow-hidden border hover:opacity-90 transition cursor-zoom-in ${isSoft ? "border-slate-700" : "border-slate-300"}`}
                      title="Klik untuk perbesar foto resi"
                    >
                      <img src={selectedProject.receiptPhoto} alt="Resi" className="w-full h-full object-cover" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <h4 className={`font-bold text-sm ${textColor}`}>Daftar Item QC ({selectedProject.items.length} Pcs)</h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {selectedProject.items.map((item, idx) => {
                    const resolvedType = deriveTypeFromJobs(item.jobs, item.typeItem || "AE");
                    return (
                      <div key={idx} className={`border rounded-2xl p-4 flex flex-col sm:flex-row gap-4 items-start shadow-2xs ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200"}`}>
                        <div
                          onClick={() =>
                            item.photo &&
                            handleOpenImagePreview(
                              item.photo,
                              `${selectedProject.title} — Item #${item.id}`
                            )
                          }
                          className={`w-full sm:w-28 h-28 rounded-xl overflow-hidden relative shrink-0 border group ${
                            item.photo ? "cursor-zoom-in" : ""
                          } ${isSoft ? "bg-slate-800 border-slate-700" : "bg-slate-200 border-slate-300"}`}
                          title={item.photo ? "Klik untuk perbesar gambar" : undefined}
                        >
                          {item.photo ? (
                            <>
                              <img src={item.photo} alt={`Item ${item.id}`} className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition flex items-center justify-center opacity-0 group-hover:opacity-100">
                                <ZoomIn size={20} className="text-white drop-shadow" />
                              </div>
                            </>
                          ) : (
                            <div className={`w-full h-full flex items-center justify-center text-xs ${mutedText}`}>No Photo</div>
                          )}
                          <span className="absolute bottom-1 left-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded font-bold">
                            #{item.id}
                          </span>
                        </div>

                        <div className="flex-1 space-y-2 w-full">
                          <div className="flex items-center justify-between">
                            <h4 className={`font-bold text-sm ${textColor}`}>Item #{item.id}</h4>

                            <div className="flex flex-col items-end gap-1.5">
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${
                                  item.optionQC === "Good"
                                    ? isSoft
                                      ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                                      : "bg-emerald-100 text-emerald-800"
                                    : isSoft
                                    ? "bg-rose-950 text-rose-300 border border-rose-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {item.optionQC === "Good" ? <CheckCircle size={12} /> : <XCircle size={12} />}
                                {item.optionQC}
                              </span>

                              {item.jobs && item.jobs.includes("RETURN") && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    isSoft ? "bg-purple-950 text-purple-300 border border-purple-800" : "bg-purple-100 text-purple-800 border border-purple-200"
                                  }`}
                                >
                                  RETURN
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                resolvedType === "BA"
                                  ? isSoft
                                    ? "bg-amber-950/60 text-amber-300 border-amber-800"
                                    : "bg-amber-50 text-amber-800 border-amber-200"
                                  : isSoft
                                  ? "bg-indigo-950/60 text-indigo-300 border-indigo-800"
                                  : "bg-indigo-50 text-indigo-700 border-indigo-100"
                              }`}
                            >
                              Type: {resolvedType}
                            </span>
                          </div>

                          <div className={`text-xs ${isSoft ? "text-slate-300" : "text-slate-700"}`}>
                            <strong className={textColor}>Job:</strong>{" "}
                            {item.jobs && item.jobs.filter((j) => j !== "RETURN").length > 0
                              ? item.jobs.filter((j) => j !== "RETURN").join(", ")
                              : "-"}
                          </div>

                          {item.optionQC === "Not Good" && item.ngReasons && Object.keys(item.ngReasons).length > 0 && (
                            <div className={`text-xs p-2 rounded-xl border ${isSoft ? "text-rose-300 bg-rose-950/50 border-rose-900/60" : "text-rose-700 bg-rose-50 border-rose-200"}`}>
                              <strong className="font-bold">Alasan Not Good:</strong>{" "}
                              {Object.entries(item.ngReasons)
                                .filter(([_, val]) => val)
                                .map(([reason]) => reason)
                                .join(", ") || "-"}
                            </div>
                          )}

                          {item.kurangKomponen && (
                            <div className={`text-xs p-2 rounded-xl border ${isSoft ? "text-amber-300 bg-amber-950/50 border-amber-900/60" : "text-amber-800 bg-amber-50 border-amber-200"}`}>
                              <strong className="font-bold">Komponen Kurang:</strong> {item.kurangKomponenDetail || "Ya"}
                            </div>
                          )}

                          {item.hasAdditionalComponent && item.additionalComponents && item.additionalComponents.length > 0 && (
                            <div className={`text-xs p-2 rounded-xl border ${isSoft ? "text-indigo-300 bg-indigo-950/50 border-indigo-800/70" : "text-indigo-900 bg-indigo-50 border-indigo-200"}`}>
                              <strong className="font-bold">Additional Component:</strong>{" "}
                              {item.additionalComponents
                                .map((ac) => `${ac.name} (${ac.qty} Pcs)`)
                                .join(", ")}
                            </div>
                          )}

                          {item.note && (
                            <div className={`text-xs italic ${mutedText}`}>
                              <strong>Note:</strong> {item.note}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer Modal Detail: Ringkasan Total, Good, Not Good + Tombol Tutup */}
            <div className={`px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`px-3 py-1.5 rounded-xl font-bold border flex items-center gap-1.5 ${
                  isSoft
                    ? "bg-[#222834] border-slate-700 text-slate-200"
                    : "bg-white border-slate-200 text-slate-700 shadow-2xs"
                }`}>
                  <Package size={13} className="text-indigo-500" />
                  <span>Total:</span>
                  <strong className={`font-black ${textColor}`}>{selectedProject.totalPcs}</strong>
                </span>

                <span className={`px-3 py-1.5 rounded-xl font-bold border flex items-center gap-1.5 ${
                  isSoft
                    ? "bg-emerald-950/50 border-emerald-800/80 text-emerald-300"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}>
                  <CheckCircle size={13} className="text-emerald-500" />
                  <span>Good:</span>
                  <strong className="font-black text-emerald-500">{selectedProject.summaryGood}</strong>
                </span>

                <span className={`px-3 py-1.5 rounded-xl font-bold border flex items-center gap-1.5 ${
                  isSoft
                    ? "bg-rose-950/50 border-rose-800/80 text-rose-300"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}>
                  <XCircle size={13} className="text-rose-500" />
                  <span>Not Good:</span>
                  <strong className="font-black text-rose-500">{selectedProject.summaryNG}</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition ml-auto ${isSoft ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700" : "bg-slate-800 hover:bg-slate-900 text-white"}`}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LAPORAN TEKS */}
      {reportModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReportModal(null)}
        >
          <div
            className={`rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border ${cardBg}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-5 py-4 flex items-center justify-between border-b ${isSoft ? "bg-[#1a1f2c] border-slate-700 text-slate-100" : "bg-slate-900 text-white border-slate-800"}`}>
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <FileText size={16} className="text-indigo-400" />
                <span>Laporan Teks — {reportModal.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setReportModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition"
                title="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <textarea
                readOnly
                value={reportModal.text}
                rows={12}
                className={`w-full rounded-2xl border p-4 text-xs font-mono leading-relaxed focus:outline-none resize-none ${
                  isSoft
                    ? "bg-[#1a1f2c] border-slate-700 text-slate-100"
                    : "bg-slate-50 border-slate-200 text-slate-800"
                }`}
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    isSoft
                      ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className={`px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition shadow-sm ${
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
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW GAMBAR FULL SIZE & ZOOM */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-xs flex flex-col"
          onClick={handleCloseImagePreview}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between px-4 sm:px-6 py-3 bg-black/60 border-b border-white/10 text-white shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-bold truncate pr-4">
              {previewImage.title}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomScale <= 1}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 transition"
                title="Perkecil"
              >
                <ZoomOut size={16} />
              </button>
              <span className="text-xs font-mono font-bold w-12 text-center select-none">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomScale >= 4}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 transition"
                title="Perbesar"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition"
                title="Reset Zoom"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={handleCloseImagePreview}
                className="p-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 transition ml-1"
                title="Tutup"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Area Gambar */}
          <div
            className={`flex-1 overflow-hidden flex items-center justify-center p-4 select-none ${
              zoomScale > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
            }`}
            onWheel={handleWheelZoom}
            onMouseDown={handleMouseDownPan}
            onMouseMove={handleMouseMovePan}
            onMouseUp={handleMouseUpPan}
            onMouseLeave={handleMouseUpPan}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (zoomScale > 1) handleResetZoom();
              else setZoomScale(2);
            }}
          >
            <img
              src={previewImage.src}
              alt={previewImage.title}
              draggable={false}
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomScale})`,
                transition: isDragging ? "none" : "transform 0.15s ease-out",
              }}
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
            />
          </div>

          <div className="text-center text-[11px] text-white/60 pb-3 select-none pointer-events-none">
            Scroll atau klik tombol +/- untuk zoom &bull; Klik ganda untuk zoom cepat &bull; Geser saat di-zoom
          </div>
        </div>
      )}

      {/* MODAL ANOTASI / CORET FOTO */}
      <PhotoAnnotatorModal
        isOpen={Boolean(annotatorTarget)}
        imageSrc={annotatorTarget?.src || ""}
        title={annotatorTarget?.title}
        theme={theme}
        onClose={() => setAnnotatorTarget(null)}
        onSave={handleSaveAnnotatedPhoto}
      />
    </div>
  );
}
