"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import { useState, useEffect } from "react";
import {
  ShieldCheck, LogOut, UserCheck, Plus, Trash2,
  Package, Settings, X, Moon, Sun, Layers, Cpu, Wrench, Calculator, DollarSign, Wallet,
  HelpCircle, Info
} from "lucide-react";
import MenuProject, { Project } from "./menu_project";
import MenuStock from "./menu_stock";
import MenuEstimasi from "./menu_estimasi";
import MenuKalkulasi from "./menu_kalkulasi";
import MenuPembayaran from "./menu_pembayaran";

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

export default function Home() {
  const { data: session, status } = useSession();
  const userRole = (session?.user as any)?.role || "observer";

  const [activeTab, setActiveTab] = useState<"projects" | "stock" | "estimasi" | "kalkulasi" | "pembayaran">("projects");
  const [theme, setTheme] = useState<"light" | "soft">("light");

  // State Data Project & Settings
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [jobList, setJobList] = useState<string[]>([
    "REWORK_160_150",
    "REPLACE_CONNECTOR",
    "ASSY_UART",
    "ASSY_TES_BOX",
    "RETURN",
  ]);
  const [ngReasonList, setNgReasonList] = useState<string[]>([
    "SPEED MATI",
    "BLANK",
    "LECET DIKIT GA NGARUH",
  ]);
  const [jobBom, setJobBom] = useState<JobBomMap>({});
  const [availableStocks, setAvailableStocks] = useState<StockOption[]>([]);

  // Modal Create Project & Modal Keterangan (?)
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [isLegendOpen, setIsLegendOpen] = useState(false);

  // Modal Setting Job, Alasan NG & Kuota Komponen per Job
  const [isSettingOpen, setIsSettingOpen] = useState(false);
  const [settingSubTab, setSettingSubTab] = useState<"bom" | "lists">("bom");
  const [newJobInput, setNewJobInput] = useState("");
  const [newNgReasonInput, setNewNgReasonInput] = useState("");

  // State Form Setting Kuota Komponen (BOM)
  const [selectedBomJob, setSelectedBomJob] = useState<string>("REWORK_160_150");
  const [selectedBomStockId, setSelectedBomStockId] = useState<string>("");
  const [bomQtyInput, setBomQtyInput] = useState<string>("1");

  const isSoft = theme === "soft";
  const cardBg = isSoft
    ? "bg-[#222834] border-slate-700 text-slate-100"
    : "bg-[#f4f0e8] border-[#232323]/25 text-[#000e13]";
  const subBg = isSoft
    ? "bg-[#1a1f2c] border-slate-700"
    : "bg-[#e6dece]/60 border-[#232323]/20";
  const textColor = isSoft ? "text-slate-100" : "text-[#000e13]";
  const mutedText = isSoft ? "text-slate-400" : "text-[#666666]";

  useEffect(() => {
    fetchProjects();
    fetchSettings();
    fetchStockOptions();
  }, []);

  const fetchProjects = async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (data.success) {
        setProjects(data.projects);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingProjects(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      const data = await res.json();
      if (data.success) {
        if (data.jobs) {
          setJobList(data.jobs);
          if (data.jobs.length > 0 && !data.jobs.includes(selectedBomJob)) {
            setSelectedBomJob(data.jobs[0]);
          }
        }
        if (data.ngReasons) setNgReasonList(data.ngReasons);
        if (data.jobBom) setJobBom(data.jobBom);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchStockOptions = async () => {
    try {
      const res = await fetch("/api/stocks");
      const data = await res.json();
      if (data.success && Array.isArray(data.stocks)) {
        setAvailableStocks(data.stocks);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenSettingsModal = () => {
    fetchStockOptions();
    setIsSettingOpen(true);
  };

  const saveAllSettings = async (jobs: string[], ngReasons: string[], updatedBom: JobBomMap) => {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobs, ngReasons, jobBom: updatedBom }),
    });
  };

  const handleAddJobSetting = async () => {
    if (!newJobInput.trim()) return;
    const formattedJob = newJobInput.trim().toUpperCase().replace(/\s+/g, "_");
    if (jobList.includes(formattedJob)) {
      alert("Nama job sudah ada!");
      return;
    }
    const updatedJobs = [...jobList, formattedJob];
    setJobList(updatedJobs);
    setSelectedBomJob(formattedJob);
    setNewJobInput("");
    await saveAllSettings(updatedJobs, ngReasonList, jobBom);
  };

  const handleDeleteJobSetting = async (jobToRemove: string) => {
    const updatedJobs = jobList.filter((j) => j !== jobToRemove);
    const updatedBom = { ...jobBom };
    delete updatedBom[jobToRemove];
    setJobList(updatedJobs);
    setJobBom(updatedBom);
    if (selectedBomJob === jobToRemove && updatedJobs.length > 0) {
      setSelectedBomJob(updatedJobs[0]);
    }
    await saveAllSettings(updatedJobs, ngReasonList, updatedBom);
  };

  const handleAddNgReasonSetting = async () => {
    if (!newNgReasonInput.trim()) return;
    const updatedReasons = [...ngReasonList, newNgReasonInput.trim().toUpperCase()];
    setNgReasonList(updatedReasons);
    setNewNgReasonInput("");
    await saveAllSettings(jobList, updatedReasons, jobBom);
  };

  const handleDeleteNgReasonSetting = async (reasonToRemove: string) => {
    const updatedReasons = ngReasonList.filter((r) => r !== reasonToRemove);
    setNgReasonList(updatedReasons);
    await saveAllSettings(jobList, updatedReasons, jobBom);
  };

  const handleAddBomItem = async () => {
    if (!selectedBomJob) {
      alert("Pilih nama job terlebih dahulu.");
      return;
    }
    if (!selectedBomStockId) {
      alert("Pilih komponen atau module dari daftar stok.");
      return;
    }
    const qtyNum = parseInt(bomQtyInput);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      alert("Jumlah pemakaian per job harus minimal 1.");
      return;
    }

    const stockObj = availableStocks.find((s) => s.id === selectedBomStockId);
    if (!stockObj) return;

    const currentItems = jobBom[selectedBomJob] ? [...jobBom[selectedBomJob]] : [];
    const existingIdx = currentItems.findIndex(
      (item) => item.stockId === stockObj.id || item.name.toLowerCase() === stockObj.name.toLowerCase()
    );

    if (existingIdx >= 0) {
      currentItems[existingIdx] = {
        ...currentItems[existingIdx],
        qtyPerJob: qtyNum,
      };
    } else {
      currentItems.push({
        stockId: stockObj.id,
        name: stockObj.name,
        category: stockObj.category,
        qtyPerJob: qtyNum,
      });
    }

    const updatedBom: JobBomMap = {
      ...jobBom,
      [selectedBomJob]: currentItems,
    };

    setJobBom(updatedBom);
    setSelectedBomStockId("");
    setBomQtyInput("1");
    await saveAllSettings(jobList, ngReasonList, updatedBom);
  };

  const handleRemoveBomItem = async (jobName: string, stockIdToRemove: string) => {
    const currentItems = jobBom[jobName] || [];
    const filtered = currentItems.filter((item) => item.stockId !== stockIdToRemove);
    const updatedBom: JobBomMap = {
      ...jobBom,
      [jobName]: filtered,
    };
    setJobBom(updatedBom);
    await saveAllSettings(jobList, ngReasonList, updatedBom);
  };

  const navItems: {
    id: "projects" | "stock" | "estimasi" | "kalkulasi" | "pembayaran";
    label: string;
    desktopLabel: string;
    icon: any;
  }[] = [
    { id: "projects", label: "Project", desktopLabel: `Project (${projects.length})`, icon: Package },
    { id: "stock", label: "Stock", desktopLabel: "Stock", icon: Layers },
    { id: "estimasi", label: "Estimate", desktopLabel: "Estimate", icon: Calculator },
    ...(userRole === "super_admin"
      ? [
          { id: "kalkulasi" as const, label: "Calculate", desktopLabel: "Calculate", icon: DollarSign },
          { id: "pembayaran" as const, label: "Payment", desktopLabel: "Payment", icon: Wallet },
        ]
      : []),
  ];

  const handleSwitchTab = (tabId: typeof activeTab) => {
    setActiveTab(tabId);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <main
      className={`flex flex-col transition-colors duration-300 ${
        activeTab === "projects"
          ? "h-dvh overflow-hidden sm:h-auto sm:min-h-screen sm:overflow-visible"
          : "min-h-screen"
      } ${
        isSoft
          ? "bg-[#181c24] text-slate-100"
          : "bg-[#e6dece] text-[#000e13]"
      }`}
    >

      {/* HEADER */}
      <header
        className={`sticky top-0 z-40 transition-colors duration-200 backdrop-blur-md ${
          isSoft
            ? "bg-[#222834]/90 border-b border-slate-700/80 text-slate-100"
            : "bg-[#e6dece]/90 border-b border-[#232323]/15 text-[#000e13]"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              className={`p-2 rounded-full flex items-center justify-center shadow-sm border shrink-0 ${
                isSoft
                  ? "bg-indigo-600 text-white border-indigo-500"
                  : "bg-[#000e13] text-[#ffdead] border-[#ffdead]"
              }`}
            >
              <ShieldCheck size={20} className="stroke-[2.5]" />
            </div>
            <div className="truncate">
              <span className={`font-extrabold text-base sm:text-lg tracking-tight ${textColor}`}>
                GR-QC Report
              </span>
              <span
                className={`hidden sm:inline-block ml-2 text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                  isSoft
                    ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                    : "bg-[#ffdead] text-[#000e13] border border-[#232323]/25"
                }`}
              >
                QC Hub
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Tombol Keterangan Status, Alasan QC & Model Type (?) */}
            <button
              type="button"
              onClick={() => setIsLegendOpen(true)}
              className={`p-2 rounded-full border transition flex items-center justify-center shadow-2xs active:scale-95 ${
                isSoft
                  ? "bg-[#2a3245] border-slate-600 text-indigo-300 hover:bg-[#323b52]"
                  : "bg-[#f4f0e8] border-[#232323]/25 text-[#232323] hover:bg-white"
              }`}
              title="Keterangan Status, Alasan QC & Model Type"
              aria-label="Keterangan Status, Alasan QC & Model Type"
            >
              <HelpCircle size={17} />
            </button>

            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "soft" : "light")}
              className={`p-2 rounded-full border transition flex items-center justify-center gap-1.5 text-xs font-bold shadow-2xs active:scale-95 ${
                isSoft
                  ? "bg-[#2a3245] border-slate-600 text-amber-400 hover:bg-[#323b52]"
                  : "bg-[#f4f0e8] border-[#232323]/25 text-[#232323] hover:bg-white"
              }`}
              title="Ubah Tema Tampilan"
            >
              {isSoft ? <Moon size={16} /> : <Sun size={16} />}
              <span className="hidden sm:inline">{isSoft ? "Dark Mode" : "Linen Mode"}</span>
            </button>

            {(userRole === "admin" || userRole === "super_admin") && (
              <button
                onClick={handleOpenSettingsModal}
                className={`flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 rounded-full border transition text-xs font-bold active:scale-95 ${
                  isSoft
                    ? "bg-[#2a3245] border-slate-600 text-slate-200 hover:border-indigo-400 hover:text-indigo-300"
                    : "bg-[#f4f0e8] border-[#232323]/25 text-[#232323] hover:bg-white"
                }`}
                title="Setting Job & Kuota Komponen"
              >
                <Settings size={17} />
                <span className="hidden md:inline">Setting Job</span>
              </button>
            )}

            {status === "loading" ? (
              <div className="text-xs text-[#666666]">...</div>
            ) : !session ? (
              <button
                onClick={() => signIn("google")}
                className={`flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full font-bold transition text-xs sm:text-sm shadow-sm active:scale-95 ${
                  isSoft
                    ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                    : "bg-[#000e13] hover:bg-[#232323] text-[#ffdead]"
                }`}
              >
                <UserCheck size={16} />
                <span>Login</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <div className="text-right hidden sm:block">
                  <div className={`text-xs font-bold ${textColor}`}>
                    {session.user?.name}
                  </div>
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${isSoft ? "text-indigo-400" : "text-[#666666]"}`}>
                    {userRole}
                  </div>
                </div>
                <button
                  onClick={() => signOut()}
                  className={`flex items-center gap-1 p-2 sm:px-3 sm:py-2 rounded-full border transition text-xs font-bold active:scale-95 ${
                    isSoft
                      ? "bg-[#2a3245] border-slate-600 text-slate-200 hover:border-red-400 hover:text-red-400"
                      : "bg-[#f4f0e8] border-[#232323]/25 text-[#232323] hover:text-[#993c36]"
                  }`}
                  title="Keluar"
                >
                  <LogOut size={16} />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <div
        className={`flex-1 max-w-7xl w-full mx-auto px-4 pt-4 sm:py-6 ${
          activeTab === "projects" ? "pb-20 sm:pb-6" : "pb-32 sm:pb-6"
        }`}
      >

        {/* NAVIGATION BAR SWITCHER — DESKTOP / TABLET */}
        <div
          className={`hidden sm:flex flex-wrap items-center gap-1.5 p-1.5 rounded-full border mb-6 w-fit shadow-xs ${
            isSoft
              ? "bg-[#222834] border-slate-700"
              : "bg-[#f4f0e8] border-[#232323]/25"
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-bold transition-all duration-200 active:scale-95 ${
                  isActive
                    ? isSoft
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "bg-[#ffdead] text-[#000e13] border border-[#232323]/30 shadow-xs"
                    : isSoft
                    ? "text-slate-300 hover:bg-[#2a3245]"
                    : "text-[#232323] hover:bg-[#e6dece]/70"
                }`}
              >
                <Icon size={16} />
                <span>{item.desktopLabel}</span>
              </button>
            );
          })}
        </div>

        {/* RENDER MENU TERPISAH */}
        <div key={activeTab} className="animate-fadeIn">
          {activeTab === "projects" ? (
            <MenuProject
              projects={projects}
              loading={loadingProjects}
              jobList={jobList}
              ngReasonList={ngReasonList}
              userRole={userRole}
              userEmail={session?.user?.email || "admin"}
              theme={theme}
              onRefreshProjects={fetchProjects}
              isCreateModalOpen={isCreateProjectOpen}
              setIsCreateModalOpen={setIsCreateProjectOpen}
            />
          ) : activeTab === "stock" ? (
            <MenuStock userRole={userRole} theme={theme} />
          ) : activeTab === "estimasi" ? (
            <MenuEstimasi jobList={jobList} jobBom={jobBom} theme={theme} />
          ) : activeTab === "kalkulasi" && userRole === "super_admin" ? (
            <MenuKalkulasi projects={projects} jobList={jobList} theme={theme} />
          ) : activeTab === "pembayaran" && userRole === "super_admin" ? (
            <MenuPembayaran
              projects={projects}
              userEmail={session?.user?.email || "super_admin"}
              theme={theme}
            />
          ) : (
            <MenuProject
              projects={projects}
              loading={loadingProjects}
              jobList={jobList}
              ngReasonList={ngReasonList}
              userRole={userRole}
              userEmail={session?.user?.email || "admin"}
              theme={theme}
              onRefreshProjects={fetchProjects}
              isCreateModalOpen={isCreateProjectOpen}
              setIsCreateModalOpen={setIsCreateProjectOpen}
            />
          )}
        </div>
      </div>

      {/* FOOTER (Desktop) */}
      <footer
        className={`hidden sm:block border-t py-4 text-center text-xs ${
          isSoft
            ? "bg-[#222834] border-slate-700 text-slate-400"
            : "bg-[#f4f0e8]/80 border-[#232323]/15 text-[#666666]"
        }`}
      >
        GR-QC Report &bull; Platform Dokumentasi Quality Control
      </footer>

      {/* FLOATING ACTION BUTTON (+) UNTUK NEW PROJECT */}
      {activeTab === "projects" && (userRole === "admin" || userRole === "super_admin") && (
        <button
          type="button"
          onClick={() => setIsCreateProjectOpen(true)}
          title="Buat Project Baru"
          aria-label="Buat Project Baru"
          className={`fixed right-4 bottom-24 sm:right-8 sm:bottom-8 z-40 w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 hover:scale-105 active:scale-95 ${
            isSoft
              ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-950/60"
              : "bg-[#ffdead] hover:bg-[#f7cf95] text-[#000e13] border border-[#232323]/20 shadow-black/15"
          }`}
        >
          <Plus size={26} className="stroke-[2.5]" />
        </button>
      )}

      {/* FLOATING BOTTOM NAVIGATION PILL — KHUSUS MOBILE */}
      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 px-3 pt-2 safe-bottom-nav pointer-events-none"
      >
        <div
          className={`pointer-events-auto mx-auto max-w-md flex items-center justify-between gap-1 p-1.5 rounded-full border shadow-xl backdrop-blur-xl transition-all duration-300 ${
            isSoft
              ? "bg-[#1a1f2c]/92 border-slate-700/80 shadow-black/50"
              : "bg-[#f4f0e8]/95 border-[#232323]/25 shadow-black/10"
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`flex items-center justify-center gap-1.5 rounded-full transition-all duration-300 ease-out active:scale-95 ${
                  isActive
                    ? isSoft
                      ? "bg-indigo-600 text-white px-4 py-2.5 shadow-md"
                      : "bg-[#ffdead] text-[#000e13] border border-[#232323]/30 px-4 py-2.5 shadow-xs"
                    : isSoft
                    ? "text-slate-400 hover:text-slate-100 p-2.5 flex-1"
                    : "text-[#232323] hover:text-[#000e13] p-2.5 flex-1"
                }`}
                title={item.label}
              >
                <Icon size={18} className="shrink-0" />
                {isActive && (
                  <span className="text-xs font-extrabold whitespace-nowrap animate-fadeIn">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

            {/* MODAL / BOTTOM SHEET KETERANGAN STATUS, ALASAN QC & MODEL TYPE (?) */}
      {isLegendOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setIsLegendOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`animate-fadeIn rounded-3xl max-w-xl w-full flex flex-col shadow-2xl overflow-hidden max-h-[85dvh] border ${cardBg}`}
          >
            {/* Header */}
            <div
              className={`px-4 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 shrink-0 ${
                isSoft
                  ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100"
                  : "bg-[#000e13] text-[#f4f0e8]"
              }`}
            >
              <div className="flex items-center gap-2 font-extrabold text-xs sm:text-base leading-snug min-w-0">
                <Info
                  size={17}
                  className={`shrink-0 ${isSoft ? "text-indigo-400" : "text-[#ffdead]"}`}
                />
                <span className="truncate">Keterangan Status, Alasan QC & Model Type</span>
              </div>
              <button
                type="button"
                onClick={() => setIsLegendOpen(false)}
                className="text-slate-300 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition shrink-0"
                title="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1 text-xs">
              {/* Status QC */}
              <div className="space-y-2">
                <div className={`font-extrabold uppercase tracking-wider text-[10.5px] sm:text-[11px] ${mutedText}`}>
                  Status QC
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
                  <div
                    className={`border px-3 py-2 sm:py-1.5 rounded-2xl sm:rounded-full flex items-center gap-2 ${
                      isSoft
                        ? "bg-emerald-950/40 border-emerald-800"
                        : "bg-[#e1e9dc] border-[#b9ccb0]"
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isSoft ? "bg-emerald-500" : "bg-[#3d6342]"
                      }`}
                    ></span>
                    <span className={`font-bold shrink-0 ${isSoft ? "text-emerald-300" : "text-[#3d6342]"}`}>
                      GOOD:
                    </span>
                    <span className={isSoft ? "text-emerald-200" : "text-[#3d6342]"}>
                      Produk normal / lulus QC
                    </span>
                  </div>
                  <div
                    className={`border px-3 py-2 sm:py-1.5 rounded-2xl sm:rounded-full flex items-center gap-2 ${
                      isSoft
                        ? "bg-rose-950/40 border-rose-800"
                        : "bg-[#f3dcd8] border-[#dfbbb5]"
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isSoft ? "bg-rose-500" : "bg-[#993c36]"
                      }`}
                    ></span>
                    <span className={`font-bold shrink-0 ${isSoft ? "text-rose-300" : "text-[#993c36]"}`}>
                      NOT GOOD:
                    </span>
                    <span className={isSoft ? "text-rose-200" : "text-[#993c36]"}>
                      Produk memiliki kendala
                    </span>
                  </div>
                </div>
              </div>

              {/* Alasan Kendala (NG) */}
              <div
                className={`space-y-2 pt-3 border-t ${
                  isSoft ? "border-slate-700/70" : "border-[#232323]/15"
                }`}
              >
                <div className={`font-extrabold uppercase tracking-wider text-[10.5px] sm:text-[11px] ${mutedText}`}>
                  Alasan Kendala (NG)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className={`border p-3 rounded-2xl ${subBg}`}>
                    <strong className={`block font-bold ${textColor}`}>SPEED MATI</strong>
                    <span className={mutedText}>Angka speed tidak bertambah</span>
                  </div>
                  <div className={`border p-3 rounded-2xl ${subBg}`}>
                    <strong className={`block font-bold ${textColor}`}>BLANK</strong>
                    <span className={mutedText}>LCD tidak ada tampilan & lampu navigasi mati</span>
                  </div>
                  {ngReasonList
                    .filter((r) => r !== "SPEED MATI" && r !== "BLANK")
                    .map((reason) => (
                      <div key={reason} className={`border p-3 rounded-2xl ${subBg}`}>
                        <strong className={`block font-bold ${textColor}`}>{reason}</strong>
                        <span className={mutedText}>Kendala terdeteksi pada item</span>
                      </div>
                    ))}
                </div>
              </div>

              {/* Model Type */}
              <div
                className={`space-y-2 pt-3 border-t ${
                  isSoft ? "border-slate-700/70" : "border-[#232323]/15"
                }`}
              >
                <div className={`font-extrabold uppercase tracking-wider text-[10.5px] sm:text-[11px] ${mutedText}`}>
                  Model Type
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
                  {/* Type AE — Ungu */}
                  <div
                    className={`border px-3 py-2 sm:py-1.5 rounded-2xl sm:rounded-full flex items-center gap-2 ${
                      isSoft
                        ? "bg-purple-950/45 border-purple-800/80"
                        : "bg-purple-50 border-purple-300"
                    }`}
                  >
                    <span
                      className={`font-bold px-2.5 py-0.5 rounded-full text-[10px] shrink-0 ${
                        isSoft
                          ? "bg-purple-700 text-purple-100"
                          : "bg-purple-600 text-white"
                      }`}
                    >
                      Type AE
                    </span>
                    <span
                      className={`font-semibold ${
                        isSoft ? "text-purple-200" : "text-purple-900"
                      }`}
                    >
                      | Vario 150 (REWORK_AE)
                    </span>
                  </div>

                  {/* Type BA — Kuning Oren */}
                  <div
                    className={`border px-3 py-2 sm:py-1.5 rounded-2xl sm:rounded-full flex items-center gap-2 ${
                      isSoft
                        ? "bg-amber-950/45 border-amber-700/80"
                        : "bg-amber-50 border-amber-300"
                    }`}
                  >
                    <span
                      className={`font-bold px-2.5 py-0.5 rounded-full text-[10px] shrink-0 ${
                        isSoft
                          ? "bg-amber-600 text-amber-50"
                          : "bg-amber-500 text-[#000e13]"
                      }`}
                    >
                      Type BA
                    </span>
                    <span
                      className={`font-semibold ${
                        isSoft ? "text-amber-200" : "text-amber-900"
                      }`}
                    >
                      | Vario 160 (REWORK_BA)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div
              className={`px-4 py-3 sm:px-6 sm:py-4 border-t flex items-center justify-end shrink-0 ${
                isSoft
                  ? "bg-[#1a1f2c] border-slate-700"
                  : "bg-[#e6dece]/50 border-[#232323]/15"
              }`}
            >
              <button
                type="button"
                onClick={() => setIsLegendOpen(false)}
                className={`w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-extrabold transition ${
                  isSoft
                    ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                    : "bg-[#000e13] hover:bg-[#232323] text-[#ffdead]"
                }`}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}


      {/* MODAL / BOTTOM SHEET PENGATURAN SISTEM QC */}
      {isSettingOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={() => setIsSettingOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`animate-sheetUp sm:animate-fadeIn rounded-t-3xl sm:rounded-3xl max-w-2xl w-full flex flex-col shadow-2xl overflow-hidden max-h-[90vh] sm:max-h-[88vh] border ${cardBg}`}
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <div className={`w-10 h-1.5 rounded-full ${isSoft ? "bg-slate-600" : "bg-[#232323]/25"}`} />
            </div>

            <div className={`px-6 py-3.5 sm:py-4 flex items-center justify-between shrink-0 ${isSoft ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100" : "bg-[#000e13] text-[#f4f0e8]"}`}>
              <h3 className="font-extrabold text-base sm:text-lg flex items-center gap-2">
                <Settings size={20} className={isSoft ? "text-indigo-400" : "text-[#ffdead]"} />
                <span>Pengaturan Job & Kuota Stok</span>
              </h3>
              <button
                onClick={() => setIsSettingOpen(false)}
                className="text-slate-300 hover:text-white p-1 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className={`px-4 sm:px-6 pt-3 pb-3 border-b flex gap-2 shrink-0 overflow-x-auto no-scrollbar ${isSoft ? "border-slate-700 bg-[#1a1f2c]/50" : "border-[#232323]/15 bg-[#e6dece]/50"}`}>
              <button
                type="button"
                onClick={() => setSettingSubTab("bom")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition ${
                  settingSubTab === "bom"
                    ? isSoft
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-[#ffdead] text-[#000e13] border border-[#232323]/30 shadow-xs"
                    : isSoft
                    ? "bg-[#222834] text-slate-300 border border-slate-700"
                    : "bg-[#f4f0e8] text-[#232323] border border-[#232323]/20"
                }`}
              >
                <Cpu size={14} /> Kuota Komponen / Job (Auto)
              </button>
              <button
                type="button"
                onClick={() => setSettingSubTab("lists")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition ${
                  settingSubTab === "lists"
                    ? isSoft
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-[#ffdead] text-[#000e13] border border-[#232323]/30 shadow-xs"
                    : isSoft
                    ? "bg-[#222834] text-slate-300 border border-slate-700"
                    : "bg-[#f4f0e8] text-[#232323] border border-[#232323]/20"
                }`}
              >
                <Wrench size={14} /> Daftar Job & Alasan NG
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1">
              {settingSubTab === "bom" ? (
                <div className="space-y-5">
                  <div className={`p-3.5 rounded-2xl border text-xs leading-relaxed ${
                    isSoft ? "bg-indigo-950/30 border-indigo-800/70 text-indigo-200" : "bg-[#ffdead]/35 border-[#232323]/20 text-[#000e13]"
                  }`}>
                    Atur komponen atau module apa saja yang otomatis terpakai setiap kali suatu <strong>Job</strong> dikerjakan pada card QC. Saat tombol <strong>Save Project</strong> diklik, stok akan otomatis berkurang sesuai total job.
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1.5 ${textColor}`}>
                      1. Pilih Jenis Job:
                    </label>
                    <select
                      value={selectedBomJob}
                      onChange={(e) => setSelectedBomJob(e.target.value)}
                      className={`w-full border rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 ${
                        isSoft
                          ? "bg-[#1a1f2c] border-slate-600 text-slate-100 focus:ring-indigo-500"
                          : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
                      }`}
                    >
                      {jobList.map((j) => (
                        <option key={j} value={j}>
                          {j} ({(jobBom[j] || []).length} item diatur)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={`p-4 rounded-2xl border space-y-3 ${subBg}`}>
                    <label className={`block text-xs font-bold ${textColor}`}>
                      2. Tambah Komponen / Module untuk <span className={isSoft ? "text-indigo-400" : "text-[#000e13] underline"}>{selectedBomJob}</span>:
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-7">
                        <select
                          value={selectedBomStockId}
                          onChange={(e) => setSelectedBomStockId(e.target.value)}
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 ${
                            isSoft
                              ? "bg-[#222834] border-slate-600 text-slate-100 focus:ring-indigo-500"
                              : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
                          }`}
                        >
                          <option value="">-- Pilih Komponen / Module --</option>
                          {availableStocks.map((st) => (
                            <option key={st.id} value={st.id}>
                              [{st.category.toUpperCase()}] {st.name} (Stok: {st.quantity})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          value={bomQtyInput}
                          onChange={(e) => setBomQtyInput(e.target.value)}
                          placeholder="Qty"
                          title="Jumlah pemakaian per 1 job"
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-bold text-center focus:outline-none focus:ring-2 ${
                            isSoft
                              ? "bg-[#222834] border-slate-600 text-slate-100 focus:ring-indigo-500"
                              : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
                          }`}
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={handleAddBomItem}
                          className={`w-full h-full font-extrabold px-3 py-2 rounded-xl text-xs transition flex items-center justify-center gap-1 ${
                            isSoft
                              ? "bg-emerald-500 hover:bg-emerald-600 text-slate-950"
                              : "bg-[#ffdead] hover:bg-[#f7cf95] text-[#000e13] border border-[#232323]/30"
                          }`}
                        >
                          <Plus size={14} /> Tambah
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className={`text-xs font-bold ${textColor}`}>
                      Rincian Pemakaian per 1x {selectedBomJob}:
                    </div>
                    {(jobBom[selectedBomJob] || []).length === 0 ? (
                      <div className={`p-6 rounded-xl border border-dashed text-center text-xs ${
                        isSoft ? "border-slate-700 text-slate-400" : "border-[#232323]/25 text-[#666666]"
                      }`}>
                        Belum ada komponen yang diatur untuk job <strong>{selectedBomJob}</strong>.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(jobBom[selectedBomJob] || []).map((bomItem) => (
                          <div
                            key={bomItem.stockId}
                            className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs ${subBg}`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  bomItem.category === "module"
                                    ? isSoft
                                      ? "bg-amber-950 text-amber-300 border border-amber-800"
                                      : "bg-[#ffdead] text-[#000e13] border border-[#232323]/20"
                                    : isSoft
                                    ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                                    : "bg-white text-[#232323] border border-[#232323]/20"
                                }`}
                              >
                                {bomItem.category}
                              </span>
                              <span className={`font-bold ${textColor}`}>{bomItem.name}</span>
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="font-extrabold text-[#3d6342]">
                                = {bomItem.qtyPerJob} pcs / job
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveBomItem(selectedBomJob, bomItem.stockId)}
                                className="text-[#666666] hover:text-[#993c36] p-1 rounded transition"
                                title="Hapus dari resep job"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <h4 className={`font-bold text-sm border-b pb-1 ${textColor} ${isSoft ? "border-slate-700" : "border-[#232323]/15"}`}>
                      Daftar List Job QC
                    </h4>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Nama Job Baru (misal: ASSY_LCD)"
                        value={newJobInput}
                        onChange={(e) => setNewJobInput(e.target.value)}
                        className={`flex-1 border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 ${
                          isSoft
                            ? "bg-[#1a1f2c] border-slate-600 text-slate-100 focus:ring-indigo-500"
                            : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#232323]"
                        }`}
                      />
                      <button
                        onClick={handleAddJobSetting}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                          isSoft ? "bg-indigo-600 hover:bg-indigo-700 text-white" : "bg-[#000e13] hover:bg-[#232323] text-[#ffdead]"
                        }`}
                      >
                        Tambah Job
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {jobList.map((job) => (
                        <div
                          key={job}
                          className={`flex items-center justify-between border px-3 py-1.5 rounded-xl text-xs font-medium ${subBg}`}
                        >
                          <span>{job}</span>
                          {jobList.length > 1 && (
                            <button onClick={() => handleDeleteJobSetting(job)} className="text-[#666666] hover:text-[#993c36] p-1 rounded transition">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className={`font-bold text-sm border-b pb-1 ${textColor} ${isSoft ? "border-slate-700" : "border-[#232323]/15"}`}>
                      Daftar Alasan Not Good
                    </h4>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Alasan Baru (misal: LECET_BODY)"
                        value={newNgReasonInput}
                        onChange={(e) => setNewNgReasonInput(e.target.value)}
                        className={`flex-1 border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 ${
                          isSoft
                            ? "bg-[#1a1f2c] border-slate-600 text-slate-100 focus:ring-rose-500"
                            : "bg-white border-[#232323]/25 text-[#000e13] focus:ring-[#993c36]"
                        }`}
                      />
                      <button
                        onClick={handleAddNgReasonSetting}
                        className="bg-[#993c36] hover:bg-[#82322d] text-white px-4 py-2 rounded-xl text-xs font-bold transition"
                      >
                        Tambah Alasan
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {ngReasonList.map((reason) => (
                        <div
                          key={reason}
                          className={`flex items-center justify-between border px-3 py-1.5 rounded-xl text-xs font-medium ${subBg}`}
                        >
                          <span>{reason}</span>
                          {ngReasonList.length > 1 && (
                            <button onClick={() => handleDeleteNgReasonSetting(reason)} className="text-[#666666] hover:text-[#993c36] p-1 rounded transition">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className={`px-6 py-4 border-t flex items-center justify-end shrink-0 safe-bottom-nav ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-[#e6dece]/50 border-[#232323]/15"}`}>
              <button
                onClick={() => setIsSettingOpen(false)}
                className={`px-5 py-2.5 rounded-full text-xs font-bold transition ${
                  isSoft ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700" : "bg-[#000e13] hover:bg-[#232323] text-[#ffdead]"
                }`}
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
