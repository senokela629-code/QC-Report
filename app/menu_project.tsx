"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Upload, Plus, Trash2, Edit, CheckCircle, XCircle, Calendar,
  Package, ArrowRight, ArrowDown, Image as ImageIcon, Camera, X, Loader2, PenTool,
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

    if (hasRework && otherJobs.length === 0) {
      const typeLabel = hasReworkAE ? "Type AE" : "Type BA";
      addStats(ensureGroup(reworkGroups, typeLabel));
      return;
    }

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

  const [reportModal, setReportModal] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const [previewImage, setPreviewImage] = useState<{
    src: string;
    title: string;
  } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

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
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const [showScrollHint, setShowScrollHint] = useState(false);

  const checkDetailScroll = () => {
    const el = detailScrollRef.current;
    if (!el) {
      setShowScrollHint(false);
      return;
    }
    const isAtBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
    setShowScrollHint(!isAtBottom && el.scrollHeight > el.clientHeight + 8);
  };

  useEffect(() => {
    if (!selectedProject) {
      setShowScrollHint(false);
      return;
    }
    const timer = setTimeout(checkDetailScroll, 150);
    window.addEventListener("resize", checkDetailScroll);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", checkDetailScroll);
    };
  }, [selectedProject]);


  // Palet Warna: Warm Apricot & Linen (Light) vs Slate Dark (Soft)
  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-[#f4f0e8] border-[#232323]/20 text-[#000e13]";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-[#e6dece]/65 border-[#232323]/15";
  const textColor = isSoft ? "text-slate-100" : "text-[#000e13]";
  const mutedText = isSoft ? "text-slate-400" : "text-[#666666]";
  const primaryBtn = isSoft
    ? "bg-indigo-600 hover:bg-indigo-700 text-white"
    : "bg-[#000e13] hover:bg-[#232323] text-[#ffdead]";
  const accentBtn = isSoft
    ? "bg-indigo-600 hover:bg-indigo-700 text-white"
    : "bg-[#ffdead] hover:bg-[#f7cf95] text-[#000e13] border border-[#232323]/25";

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
    <div className="space-y-5 sm:space-y-6 animate-fadeIn">
      {/* Header Daftar Project */}
      <div className="flex items-center justify-between">
        <h2 className={`text-base sm:text-lg font-extrabold flex items-center gap-2 ${textColor}`}>
          <Package className={isSoft ? "text-indigo-400" : "text-[#000e13]"} size={20} />
          <span>Daftar Project QC ({projects.length})</span>
        </h2>
        <span
          className={`text-[11px] px-3 py-1 rounded-full font-bold ${
            isSoft
              ? "bg-[#222834] text-slate-300 border border-slate-700"
              : "bg-[#ffdead] text-[#000e13] border border-[#232323]/25"
          }`}
        >
          <span className="sm:hidden">Geser samping &rarr;</span>
          <span className="hidden sm:inline">Klik card untuk melihat detail</span>
        </span>
      </div>

      {/* Carousel Horizontal Scroll Snap (Mobile) / Grid (Desktop) */}
      {loading ? (
        <div className={`text-center py-16 font-medium ${mutedText}`}>Memuat data project...</div>
      ) : projects.length === 0 ? (
        <div
          className={`rounded-3xl border border-dashed p-12 text-center ${
            isSoft
              ? "bg-[#222834] border-slate-700 text-slate-400"
              : "bg-[#f4f0e8] border-[#232323]/25 text-[#666666]"
          }`}
        >
          <Package size={48} className="mx-auto mb-3 opacity-40" />
          <p className={`font-semibold ${textColor}`}>Belum ada Project QC</p>
          <p className={`text-xs mt-1 ${mutedText}`}>
            Tekan tombol + di kanan bawah untuk membuat project baru.
          </p>
        </div>
      ) : (
        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 overflow-x-auto sm:overflow-visible snap-x snap-mandatory scroll-smooth no-scrollbar pb-3 sm:pb-0">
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
                className={`w-[85vw] max-w-[340px] sm:w-auto sm:max-w-none shrink-0 snap-center rounded-3xl border hover:shadow-lg transition-all duration-200 cursor-pointer overflow-hidden flex flex-col group relative shadow-xs ${cardBg} ${
                  isSoft ? "hover:border-indigo-400" : "hover:border-[#232323]/50"
                } ${isDeletingThis ? "opacity-50 pointer-events-none" : ""}`}
              >
                <div className={`p-5 border-b flex items-start justify-between gap-2 ${isSoft ? "border-slate-700/60" : "border-[#232323]/10"}`}>
                  <div className="min-w-0">
                    <h3 className={`font-extrabold text-lg truncate transition ${textColor}`}>
                      {proj.title}
                    </h3>
                    <div className={`flex items-center gap-1.5 text-xs mt-1 ${mutedText}`}>
                      <Calendar size={13} />
                      {new Date(proj.date).toLocaleDateString("id-ID", { dateStyle: "medium" })}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] sm:text-xs px-2.5 py-1 rounded-full font-bold shrink-0 border ${
                      proj.status === "Done Payment"
                        ? isSoft
                          ? "bg-emerald-950 text-emerald-300 border-emerald-800"
                          : "bg-[#e1e9dc] text-[#3d6342] border-[#b9ccb0]"
                        : isSoft
                        ? "bg-amber-950 text-amber-300 border-amber-800"
                        : "bg-[#ffdead] text-[#000e13] border-[#232323]/20"
                    }`}
                  >
                    {proj.status}
                  </span>
                </div>

                {/* Thumbnail Grid 4 kolom */}
                <div className={`p-4 grid grid-cols-4 gap-2 ${isSoft ? "bg-[#1a1f2c]/60" : "bg-[#e6dece]/50"}`}>
                  {proj.items.slice(0, 4).map((item, idx) => (
                    <div
                      key={idx}
                      className={`aspect-square rounded-2xl overflow-hidden relative border ${
                        isSoft ? "bg-slate-800 border-slate-700" : "bg-[#000e13] border-[#232323]/20"
                      }`}
                    >
                      {item.photo ? (
                        <img src={item.photo} alt={`QC ${item.id}`} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#f4f0e8]/50">
                          <ImageIcon size={16} />
                        </div>
                      )}
                      <span className="absolute bottom-1 right-1 bg-[#000000]/80 text-[#ffdead] text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                        #{item.id}
                      </span>
                    </div>
                  ))}
                  {proj.items.length > 4 && (
                    <div
                      className={`aspect-square rounded-2xl flex items-center justify-center text-xs font-extrabold border ${
                        isSoft
                          ? "bg-slate-800 text-slate-300 border-slate-700"
                          : "bg-[#f4f0e8] text-[#000e13] border-[#232323]/20"
                      }`}
                    >
                      +{proj.items.length - 4}
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-3 mb-4">
                    {/* 3 Kotak Statistik: Total, Good, NG */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className={`p-2 rounded-2xl border ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-[#e6dece] border-[#232323]/20"}`}>
                        <div className={`text-[10px] uppercase font-bold ${mutedText}`}>Total</div>
                        <div className={`text-base font-black ${textColor}`}>{proj.totalPcs}</div>
                      </div>
                      <div className={`p-2 rounded-2xl border ${isSoft ? "bg-emerald-950/40 border-emerald-900/50" : "bg-[#e1e9dc] border-[#b9ccb0]"}`}>
                        <div className={`text-[10px] uppercase font-bold ${isSoft ? "text-emerald-400" : "text-[#3d6342]"}`}>Good</div>
                        <div className={`text-base font-black ${isSoft ? "text-emerald-400" : "text-[#3d6342]"}`}>{proj.summaryGood}</div>
                      </div>
                      <div className={`p-2 rounded-2xl border ${isSoft ? "bg-rose-950/40 border-rose-900/50" : "bg-[#f3dcd8] border-[#dfbbb5]"}`}>
                        <div className={`text-[10px] uppercase font-bold ${isSoft ? "text-rose-400" : "text-[#993c36]"}`}>NG</div>
                        <div className={`text-base font-black ${isSoft ? "text-rose-400" : "text-[#993c36]"}`}>{proj.summaryNG}</div>
                      </div>
                    </div>

                    {/* Rekap Job */}
                    <div className={`border p-3 rounded-2xl ${subBg}`}>
                      <div className={`text-[10px] uppercase font-extrabold mb-2 tracking-wide ${textColor}`}>
                        REKAP JOB:
                      </div>
                      {Object.keys(jobCounts).length === 0 ? (
                        <div className={`text-xs ${mutedText}`}>-</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(jobCounts).map(([jobName, count]) => (
                            <span
                              key={jobName}
                              className={`text-[10px] border font-bold px-2.5 py-1 rounded-full ${
                                isSoft
                                  ? "bg-[#222834] border-slate-700 text-slate-200"
                                  : "bg-[#f4f0e8] border-[#232323]/20 text-[#000e13]"
                              }`}
                            >
                              {jobName}: {count}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={`flex items-center justify-between pt-3 border-t ${isSoft ? "border-slate-700/60" : "border-[#232323]/10"}`}>
                    <span className={`text-xs font-extrabold group-hover:underline flex items-center gap-1 ${textColor}`}>
                      Detail QC <ArrowRight size={14} />
                    </span>
                    {(userRole === "admin" || userRole === "super_admin") && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => handleOpenReportModal(proj, e)}
                          className={`p-1.5 rounded-full transition ${
                            isSoft
                              ? "text-slate-400 hover:text-emerald-400 hover:bg-slate-800"
                              : "text-[#232323] hover:text-[#3d6342] hover:bg-[#e1e9dc]"
                          }`}
                          title="Buat Laporan Teks"
                        >
                          <FileText size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleOpenEditProject(proj, e)}
                          className={`p-1.5 rounded-full transition ${
                            isSoft
                              ? "text-slate-400 hover:text-indigo-400 hover:bg-slate-800"
                              : "text-[#232323] hover:text-[#000e13] hover:bg-[#ffdead]"
                          }`}
                          title="Edit Project"
                        >
                          <Edit size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={(e) => handleDeleteProject(proj, e)}
                          className={`p-1.5 rounded-full transition ${
                            isSoft
                              ? "text-slate-400 hover:text-rose-400 hover:bg-rose-950/50"
                              : "text-[#232323] hover:text-[#993c36] hover:bg-[#f3dcd8]"
                          }`}
                          title="Hapus Project & Kembalikan Stok"
                        >
                          {isDeletingThis ? <Loader2 size={16} className="animate-spin text-[#993c36]" /> : <Trash2 size={16} />}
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
      {isCreateModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[105] bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 pt-[72px] pb-3 sm:p-4">
            <div
              className={`animate-fadeIn rounded-3xl max-w-3xl w-full h-full sm:h-auto sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border ${cardBg}`}
            >
              <div
                className={`px-6 py-4 flex items-center justify-between shrink-0 ${
                  isSoft
                    ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100"
                    : "bg-[#000e13] text-[#f4f0e8]"
                }`}
              >
                <h3 className="font-extrabold text-lg flex items-center gap-2">
                  <Package size={20} className={isSoft ? "text-indigo-400" : "text-[#ffdead]"} />
                  {editingProjectId ? "Edit Project QC" : "New Project QC"}
                </h3>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleCloseCreateModal}
                  className="text-slate-300 hover:text-white disabled:opacity-40 p-1 rounded-lg transition"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1">
                <div className={`p-4 rounded-2xl border space-y-4 ${subBg}`}>
                  <h4 className={`font-bold text-sm ${textColor}`}>Status & Pengiriman Project</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Status Project</label>
                      <select
                        value={projectStatus}
                        onChange={(e) => setProjectStatus(e.target.value)}
                        disabled={isSaving}
                        className={`w-full border rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 ${
                          isSoft
                            ? "bg-[#222834] border-slate-600 text-slate-100 focus:ring-indigo-500"
                            : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
                        }`}
                      >
                        <option value="Proses Pengiriman Menuju User">Proses Pengiriman Menuju User</option>
                        <option value="Done Payment">Done Payment</option>
                      </select>
                    </div>

                    <div>
                      <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>
                        Upload Resi Paket {projectStatus.includes("Pengiriman") && <span className={`font-bold ${textColor}`}>(Opsional)</span>}
                      </label>
                      <div className="flex items-center gap-3 flex-wrap">
                        <label
                          className={`cursor-pointer border px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-2xs ${
                            isSoft
                              ? "bg-[#222834] border-slate-600 text-slate-200 hover:border-indigo-500"
                              : "bg-[#f4f0e8] border-[#232323]/25 text-[#000e13] hover:bg-white"
                          }`}
                        >
                          <Upload size={14} /> Pilih Foto Resi
                          <input type="file" accept="image/*" disabled={isSaving} onChange={handleReceiptUpload} className="hidden" />
                        </label>
                        {receiptPhoto && (
                          <span className="text-xs text-[#3d6342] font-bold flex items-center gap-1">
                            <CheckCircle size={14} /> Resi Terlampir
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {receiptPhoto && (
                    <div className="mt-2 flex items-center gap-3 flex-wrap">
                      <div className="relative w-32 h-20 rounded-xl overflow-hidden border border-[#232323]/25">
                        <img src={receiptPhoto} alt="Resi" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => setReceiptPhoto("")}
                          className="absolute top-1 right-1 bg-[#993c36] text-white p-1 rounded-full text-xs shadow"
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
                        className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-xs transition ${primaryBtn}`}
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
                    <div
                      key={index}
                      className={`border rounded-2xl p-4 sm:p-5 relative space-y-4 shadow-xs ${
                        isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-white/80 border-[#232323]/20"
                      }`}
                    >
                      <div className={`flex items-center justify-between border-b pb-3 ${isSoft ? "border-slate-700" : "border-[#232323]/15"}`}>
                        <span className={`font-black text-xs px-3 py-1 rounded-full ${primaryBtn}`}>
                          #{item.id}
                        </span>
                        {qcItems.length > 1 && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleRemoveItem(index)}
                            className="text-[#666666] hover:text-[#993c36] p-1.5 rounded-lg transition"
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
                          <div
                            className={`aspect-video md:aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center overflow-hidden relative group ${
                              isSoft ? "bg-[#222834] border-slate-600" : "bg-[#e6dece]/50 border-[#232323]/25"
                            }`}
                          >
                            {item.photo ? (
                              <img src={item.photo} alt={`Preview ${index}`} className="w-full h-full object-cover" />
                            ) : (
                              <label className="cursor-pointer flex flex-col items-center justify-center p-4 text-center w-full h-full hover:opacity-80 transition">
                                <Camera size={28} className="text-[#666666] mb-1" />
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
                                className={`py-1.5 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition shadow-2xs ${primaryBtn}`}
                              >
                                <PenTool size={12} /> Coret
                              </button>
                              <label
                                className={`cursor-pointer py-1.5 px-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 border transition ${
                                  isSoft
                                    ? "bg-[#222834] border-slate-600 text-slate-200 hover:bg-slate-700"
                                    : "bg-[#f4f0e8] border-[#232323]/25 text-[#000e13] hover:bg-white"
                                }`}
                              >
                                <Camera size={12} /> Ganti
                                <input type="file" accept="image/*" disabled={isSaving} onChange={(e) => handlePhotoUpload(index, e)} className="hidden" />
                              </label>
                            </div>
                          )}
                        </div>

                        {/* Kolom 2: Check Job */}
                        <div className="flex flex-col gap-2">
                          <label className={`text-xs font-bold ${textColor}`}>Check Job (Pilih min. 1) *</label>
                          <div className={`border rounded-2xl p-3 space-y-2 max-h-48 overflow-y-auto ${subBg}`}>
                            {jobList.map((job) => (
                              <label key={job} className={`flex items-center gap-2 text-xs font-medium cursor-pointer ${textColor}`}>
                                <input
                                  type="checkbox"
                                  disabled={isSaving}
                                  checked={Boolean(item.jobs && item.jobs.includes(job))}
                                  onChange={() => handleJobToggle(index, job)}
                                  className="rounded text-[#000e13] focus:ring-[#232323] w-4 h-4"
                                />
                                {job}
                              </label>
                            ))}
                          </div>
                        </div>

                        {/* Kolom 3: Option QC, Alasan Not Good, Komponen Kurang, Additional Component */}
                        <div className="flex flex-col gap-3">
                          <div className="flex flex-col gap-1.5">
                            <label className={`text-xs font-bold ${textColor}`}>Option QC *</label>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleItemChange(index, "optionQC", "Good")}
                                className={`py-2 px-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 border transition ${
                                  item.optionQC === "Good"
                                    ? isSoft
                                      ? "bg-emerald-600 text-white border-emerald-500"
                                      : "bg-[#e1e9dc] text-[#3d6342] border-[#b9ccb0] shadow-xs"
                                    : isSoft
                                    ? "bg-[#222834] text-slate-300 border-slate-700"
                                    : "bg-[#f4f0e8] text-[#666666] border-[#232323]/20"
                                }`}
                              >
                                <CheckCircle size={14} /> Good
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleItemChange(index, "optionQC", "Not Good")}
                                className={`py-2 px-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 border transition ${
                                  item.optionQC === "Not Good"
                                    ? isSoft
                                      ? "bg-rose-600 text-white border-rose-500"
                                      : "bg-[#f3dcd8] text-[#993c36] border-[#dfbbb5] shadow-xs"
                                    : isSoft
                                    ? "bg-[#222834] text-slate-300 border-slate-700"
                                    : "bg-[#f4f0e8] text-[#666666] border-[#232323]/20"
                                }`}
                              >
                                <XCircle size={14} /> Not Good
                              </button>
                            </div>
                          </div>

                          {item.optionQC === "Not Good" && (
                            <div className={`border rounded-2xl p-3 space-y-2 ${isSoft ? "bg-rose-950/40 border-rose-800" : "bg-[#f3dcd8] border-[#dfbbb5]"}`}>
                              <span className={`text-[11px] font-bold block ${isSoft ? "text-rose-300" : "text-[#993c36]"}`}>Alasan Not Good:</span>
                              {ngReasonList.map((reason) => {
                                const isChecked = Boolean(item.ngReasons?.[reason]);
                                return (
                                  <div key={reason} className="space-y-1">
                                    <label className={`flex items-center gap-2 text-xs font-medium cursor-pointer ${isSoft ? "text-rose-200" : "text-[#993c36]"}`}>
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
                                        className="rounded text-[#993c36] focus:ring-[#993c36] w-4 h-4"
                                      />
                                      {reason}
                                    </label>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className={`border rounded-2xl p-3 space-y-2 ${isSoft ? "bg-amber-950/40 border-amber-800" : "bg-[#ffdead]/40 border-[#232323]/20"}`}>
                            <label className={`flex items-center gap-2 text-xs font-semibold cursor-pointer ${isSoft ? "text-amber-300" : "text-[#000e13]"}`}>
                              <input
                                type="checkbox"
                                disabled={isSaving}
                                checked={Boolean(item.kurangKomponen)}
                                onChange={(e) => handleItemChange(index, "kurangKomponen", e.target.checked)}
                                className="rounded text-[#232323] focus:ring-[#232323] w-4 h-4"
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
                                className={`w-full border rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 ${
                                  isSoft ? "bg-[#222834] border-amber-700 text-slate-100" : "bg-white border-[#232323]/25 text-[#000e13]"
                                }`}
                              />
                            )}
                          </div>

                          <div className={`border rounded-2xl p-3 space-y-2.5 ${subBg}`}>
                            <label className={`flex items-center gap-2 text-xs font-semibold cursor-pointer ${textColor}`}>
                              <input
                                type="checkbox"
                                disabled={isSaving}
                                checked={Boolean(item.hasAdditionalComponent)}
                                onChange={(e) => handleToggleAdditionalComponent(index, e.target.checked)}
                                className="rounded text-[#232323] focus:ring-[#232323] w-4 h-4"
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
                                      className={`flex-1 min-w-0 border rounded-lg px-2 py-1.5 text-[11px] font-semibold focus:outline-none ${
                                        isSoft
                                          ? "bg-[#222834] border-indigo-700 text-slate-100"
                                          : "bg-white border-[#232323]/25 text-[#000e13]"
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
                                      className={`w-14 border rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-center focus:outline-none ${
                                        isSoft
                                          ? "bg-[#222834] border-indigo-700 text-slate-100"
                                          : "bg-white border-[#232323]/25 text-[#000e13]"
                                      }`}
                                      title="Jumlah terpakai (Pcs)"
                                    />

                                    {(item.additionalComponents || []).length > 1 && (
                                      <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => handleRemoveAdditionalRow(index, addIdx)}
                                        className="p-1 text-[#666666] hover:text-[#993c36] rounded transition shrink-0"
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
                                      : "border-[#232323]/30 text-[#000e13] bg-[#f4f0e8] hover:bg-white"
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
                          className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 ${
                            isSoft
                              ? "bg-[#222834] border-slate-600 text-slate-100 focus:ring-indigo-500"
                              : "bg-[#f4f0e8] border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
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
                          : "bg-[#ffdead]/40 hover:bg-[#ffdead]/70 text-[#000e13] border-[#232323]/30"
                      }`}
                    >
                      <Plus size={16} /> Tambah Item QC (+)
                    </button>
                  </div>
                </div>
              </div>

              <div
                className={`px-6 py-4 border-t flex items-center justify-end gap-3 shrink-0 safe-bottom-nav ${
                  isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-[#e6dece]/50 border-[#232323]/15"
                }`}
              >
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleCloseCreateModal}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition disabled:opacity-40 ${
                    isSoft ? "text-slate-300 hover:bg-slate-800" : "text-[#232323] hover:bg-[#f4f0e8]"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveProject}
                  className={`px-6 py-2.5 rounded-full text-xs font-extrabold transition shadow-sm flex items-center gap-2 ${accentBtn} ${
                    isSaving ? "opacity-75 cursor-not-allowed" : ""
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
          </div>,
          document.body
        )}


      {/* MODAL DETAIL PROJECT */}
      {selectedProject &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 pt-[72px] pb-3 sm:p-4"
            onClick={() => setSelectedProject(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`animate-fadeIn rounded-3xl max-w-4xl w-full h-full sm:h-auto sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border ${cardBg}`}
            >
              {/* Header Modal */}
              <div
                className={`px-4 py-3.5 sm:px-6 sm:py-4 shrink-0 space-y-2 ${
                  isSoft
                    ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100"
                    : "bg-[#000e13] text-[#f4f0e8]"
                }`}
              >
                {/* Baris 1: Judul + Laporan + Edit + X */}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-lg sm:text-xl leading-none truncate">
                    {selectedProject.title}
                  </h3>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    {(userRole === "admin" || userRole === "super_admin") && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => handleOpenReportModal(selectedProject, e)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-extrabold shadow-sm transition ${accentBtn}`}
                          title="Buat Laporan Teks dari Project ini"
                        >
                          <FileText size={13} />
                          <span>Laporan</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            const projToEdit = selectedProject;
                            setSelectedProject(null);
                            handleOpenEditProject(projToEdit, e);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-extrabold shadow-sm transition border ${
                            isSoft
                              ? "bg-emerald-500 hover:bg-emerald-600 text-slate-950 border-emerald-500"
                              : "bg-[#e1e9dc] hover:bg-[#d3e0cb] text-[#3d6342] border-[#b9ccb0]"
                          }`}
                          title="Edit Project ini"
                        >
                          <Edit size={13} />
                          <span>Edit</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedProject(null)}
                      className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
                      title="Tutup"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {/* Baris 2: Metadata lengkap (tidak terpotong) */}
                <p
                  className={`text-[10.5px] sm:text-xs flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug ${
                    isSoft ? "text-slate-400" : "text-[#e6dece]/85"
                  }`}
                >
                  {userRole === "super_admin" && (
                    <>
                      <span>Dibuat oleh: {selectedProject.createdBy}</span>
                      <span>&bull;</span>
                    </>
                  )}
                  <span className="whitespace-nowrap">
                    {new Date(selectedProject.date).toLocaleDateString("id-ID", {
                      dateStyle: "long",
                    })}
                  </span>
                </p>
              </div>

              {/* Body Modal Wrapper (relative untuk indikator scroll) */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={detailScrollRef}
                  onScroll={checkDetailScroll}
                  className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1"
                >
                  <div
                    className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl border ${subBg}`}
                  >
                    <div>
                      <span className={`text-xs block mb-1.5 font-semibold ${mutedText}`}>
                        Status Project:
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-extrabold px-3 py-1 rounded-full inline-block border ${
                          selectedProject.status === "Done Payment"
                            ? isSoft
                              ? "bg-emerald-950 text-emerald-300 border-emerald-800"
                              : "bg-[#e1e9dc] text-[#3d6342] border-[#b9ccb0]"
                            : isSoft
                            ? "bg-amber-950 text-amber-300 border-amber-800"
                            : "bg-[#ffdead] text-[#000e13] border-[#232323]/20"
                        }`}
                      >
                        {selectedProject.status}
                      </span>
                    </div>

                    {selectedProject.receiptPhoto && (
                      <div>
                        <span className={`text-xs block mb-1.5 font-semibold ${mutedText}`}>
                          Foto Resi:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenImagePreview(
                              selectedProject.receiptPhoto,
                              `${selectedProject.title} — Foto Resi`
                            )
                          }
                          className={`block w-28 h-20 rounded-xl overflow-hidden border hover:opacity-90 transition cursor-zoom-in ${
                            isSoft ? "border-slate-700" : "border-[#232323]/25"
                          }`}
                          title="Klik untuk perbesar foto resi"
                        >
                          <img
                            src={selectedProject.receiptPhoto}
                            alt="Resi"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3.5 pb-4">
                    <h4 className={`font-bold text-sm ${textColor}`}>
                      Daftar Item QC ({selectedProject.items.length} Pcs)
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {selectedProject.items.map((item, idx) => {
                        const resolvedType = deriveTypeFromJobs(item.jobs, item.typeItem || "AE");
                        return (
                          <div
                            key={idx}
                            className={`border rounded-2xl p-3.5 flex flex-col sm:flex-row gap-3.5 items-start shadow-2xs ${subBg}`}
                          >
                            <div
                              onClick={() =>
                                item.photo &&
                                handleOpenImagePreview(
                                  item.photo,
                                  `${selectedProject.title} — Item #${item.id}`
                                )
                              }
                              className={`w-full sm:w-28 h-40 sm:h-28 rounded-xl overflow-hidden relative shrink-0 border group ${
                                item.photo ? "cursor-zoom-in" : ""
                              } ${isSoft ? "bg-slate-800 border-slate-700" : "bg-[#000e13] border-[#232323]/20"}`}
                              title={item.photo ? "Klik untuk perbesar gambar" : undefined}
                            >
                              {item.photo ? (
                                <>
                                  <img
                                    src={item.photo}
                                    alt={`Item ${item.id}`}
                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  />
                                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition flex items-center justify-center opacity-0 group-hover:opacity-100">
                                    <ZoomIn size={20} className="text-white drop-shadow" />
                                  </div>
                                </>
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-xs text-[#f4f0e8]/50">
                                  No Photo
                                </div>
                              )}
                              <span className="absolute bottom-1.5 left-1.5 bg-[#000000]/80 text-[#ffdead] text-[10px] px-2 py-0.5 rounded-full font-bold">
                                #{item.id}
                              </span>
                            </div>

                            <div className="flex-1 space-y-2 w-full">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className={`font-bold text-sm ${textColor}`}>Item #{item.id}</h4>

                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 border ${
                                      item.optionQC === "Good"
                                        ? isSoft
                                          ? "bg-emerald-950 text-emerald-300 border-emerald-800"
                                          : "bg-[#e1e9dc] text-[#3d6342] border-[#b9ccb0]"
                                        : isSoft
                                        ? "bg-rose-950 text-rose-300 border-rose-800"
                                        : "bg-[#f3dcd8] text-[#993c36] border-[#dfbbb5]"
                                    }`}
                                  >
                                    {item.optionQC === "Good" ? (
                                      <CheckCircle size={11} />
                                    ) : (
                                      <XCircle size={11} />
                                    )}
                                    {item.optionQC}
                                  </span>

                                  {item.jobs && item.jobs.includes("RETURN") && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        isSoft
                                          ? "bg-purple-950 text-purple-300 border-purple-800"
                                          : "bg-[#f4f0e8] text-[#000e13] border-[#232323]/25"
                                      }`}
                                    >
                                      RETURN
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    resolvedType === "BA"
                                      ? isSoft
                                        ? "bg-amber-950/60 text-amber-300 border-amber-800"
                                        : "bg-[#ffdead] text-[#000e13] border-[#232323]/20"
                                      : isSoft
                                      ? "bg-indigo-950/60 text-indigo-300 border-indigo-800"
                                      : "bg-[#f4f0e8] text-[#000e13] border-[#232323]/20"
                                  }`}
                                >
                                  Type: {resolvedType}
                                </span>
                              </div>

                              <div className={`text-xs ${mutedText}`}>
                                <strong className={textColor}>Job:</strong>{" "}
                                {item.jobs && item.jobs.filter((j) => j !== "RETURN").length > 0
                                  ? item.jobs.filter((j) => j !== "RETURN").join(", ")
                                  : "-"}
                              </div>

                              {item.optionQC === "Not Good" &&
                                item.ngReasons &&
                                Object.keys(item.ngReasons).length > 0 && (
                                  <div
                                    className={`text-xs p-2 rounded-xl border ${
                                      isSoft
                                        ? "text-rose-300 bg-rose-950/50 border-rose-900/60"
                                        : "text-[#993c36] bg-[#f3dcd8] border-[#dfbbb5]"
                                    }`}
                                  >
                                    <strong className="font-bold">Alasan Not Good:</strong>{" "}
                                    {Object.entries(item.ngReasons)
                                      .filter(([_, val]) => val)
                                      .map(([reason]) => reason)
                                      .join(", ") || "-"}
                                  </div>
                                )}

                              {item.kurangKomponen && (
                                <div
                                  className={`text-xs p-2 rounded-xl border ${
                                    isSoft
                                      ? "text-amber-300 bg-amber-950/50 border-amber-900/60"
                                      : "text-[#000e13] bg-[#ffdead]/60 border-[#232323]/20"
                                  }`}
                                >
                                  <strong className="font-bold">Komponen Kurang:</strong>{" "}
                                  {item.kurangKomponenDetail || "Ya"}
                                </div>
                              )}

                              {item.hasAdditionalComponent &&
                                item.additionalComponents &&
                                item.additionalComponents.length > 0 && (
                                  <div
                                    className={`text-xs p-2 rounded-xl border ${
                                      isSoft
                                        ? "text-indigo-300 bg-indigo-950/50 border-indigo-800/70"
                                        : "text-[#000e13] bg-[#f4f0e8] border-[#232323]/20"
                                    }`}
                                  >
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

                {/* Indikator Animasi Scroll ke Bawah (hilang otomatis saat mentok bawah) */}
                {showScrollHint && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center z-10">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-extrabold shadow-md border backdrop-blur-sm animate-bounce ${
                        isSoft
                          ? "bg-[#1a1f2c]/90 text-indigo-300 border-indigo-500/50"
                          : "bg-[#000e13]/85 text-[#ffdead] border-[#ffdead]/40"
                      }`}
                    >
                      <ArrowDown size={13} className="stroke-[2.5]" />
                      <span>Scroll</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Modal: 3 Statistik Sejajar + Tombol Tutup */}
              <div
                className={`px-4 py-3.5 sm:px-6 border-t shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                  isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-[#e6dece]/60 border-[#232323]/15"
                }`}
              >
                <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 text-[11px] sm:text-xs">
                  <span
                    className={`px-2.5 py-1.5 rounded-full font-bold border flex items-center justify-center gap-1 whitespace-nowrap ${
                      isSoft
                        ? "bg-[#222834] border-slate-700 text-slate-200"
                        : "bg-[#f4f0e8] border-[#232323]/20 text-[#000e13]"
                    }`}
                  >
                    <Package size={12} className="shrink-0 hidden sm:inline" />
                    <span>Total:</span>
                    <strong className="font-black">{selectedProject.totalPcs}</strong>
                  </span>

                  <span
                    className={`px-2.5 py-1.5 rounded-full font-bold border flex items-center justify-center gap-1 whitespace-nowrap ${
                      isSoft
                        ? "bg-emerald-950/50 border-emerald-800/80 text-emerald-300"
                        : "bg-[#e1e9dc] border-[#b9ccb0] text-[#3d6342]"
                    }`}
                  >
                    <CheckCircle size={12} className="shrink-0 hidden sm:inline" />
                    <span>Good:</span>
                    <strong className="font-black">{selectedProject.summaryGood}</strong>
                  </span>

                  <span
                    className={`px-2.5 py-1.5 rounded-full font-bold border flex items-center justify-center gap-1 whitespace-nowrap ${
                      isSoft
                        ? "bg-rose-950/50 border-rose-800/80 text-rose-300"
                        : "bg-[#f3dcd8] border-[#dfbbb5] text-[#993c36]"
                    }`}
                  >
                    <XCircle size={12} className="shrink-0 hidden sm:inline" />
                    <span>NG:</span>
                    <strong className="font-black">{selectedProject.summaryNG}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  className={`w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-extrabold transition ${primaryBtn}`}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}




      {/* MODAL LAPORAN TEKS */}
      {reportModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setReportModal(null)}
          >
            <div
              className={`rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border ${cardBg}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={`px-5 py-4 flex items-center justify-between border-b ${
                  isSoft
                    ? "bg-[#1a1f2c] border-slate-700 text-slate-100"
                    : "bg-[#000e13] text-[#f4f0e8] border-[#000e13]"
                }`}
              >
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  <FileText size={16} className={isSoft ? "text-indigo-400" : "text-[#ffdead]"} />
                  <span>Laporan Teks — {reportModal.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="p-1 rounded-lg text-slate-300 hover:text-white transition"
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
                  className={`w-full rounded-2xl border p-4 text-xs font-mono leading-relaxed focus:outline-none resize-none ${subBg} ${textColor}`}
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportModal(null)}
                    className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                      isSoft
                        ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
                        : "bg-[#e6dece] hover:bg-[#dad0bc] text-[#000e13] border-[#232323]/20"
                    }`}
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className={`px-5 py-2 rounded-full text-xs font-extrabold flex items-center gap-1.5 transition shadow-xs border ${
                      isCopied
                        ? isSoft
                          ? "bg-emerald-600 text-white border-emerald-500"
                          : "bg-[#e1e9dc] text-[#3d6342] border-[#b9ccb0]"
                        : accentBtn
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
          </div>,
          document.body
        )}


      {/* MODAL PREVIEW GAMBAR FULL SIZE & ZOOM */}
      {previewImage &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-xs flex flex-col"
            onClick={handleCloseImagePreview}
          >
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
                  className="p-2 rounded-lg bg-[#993c36] hover:bg-[#82322d] transition ml-1"
                  title="Tutup"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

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
          </div>,
          document.body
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
