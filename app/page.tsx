"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import { useState, useEffect } from "react";
import {
  ShieldCheck, LogOut, UserCheck, Plus, Trash2,
  Package, Settings, X, Moon, Sun, Layers, Cpu, Wrench, Calculator, DollarSign, Wallet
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

  // Modal Create Project (dipicu dari tombol Hero Banner)
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);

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
  const cardBg = isSoft ? "bg-[#222834] border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-900";
  const subBg = isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-50 border-slate-200";
  const textColor = isSoft ? "text-slate-100" : "text-slate-900";
  const mutedText = isSoft ? "text-slate-400" : "text-slate-500";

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

  return (
    <main className={`min-h-screen flex flex-col transition-colors duration-200 ${isSoft ? "bg-[#181c24] text-slate-100" : "bg-slate-50 text-slate-900"}`}>
      {/* HEADER */}
      <header className={`sticky top-0 z-40 transition-colors duration-200 ${
        isSoft
          ? "bg-[#222834] border-b border-slate-700 text-slate-100"
          : "bg-white border-b border-slate-200 text-slate-900 shadow-xs"
      }`}>
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 text-white p-2 rounded-xl flex items-center justify-center shadow-sm">
              <ShieldCheck size={22} className="stroke-[2.5]" />
            </div>
            <div>
              <span className={`font-extrabold text-lg tracking-tight ${textColor}`}>
                GR-QC Report
              </span>
              <span className={`hidden sm:inline-block ml-2 text-xs px-2 py-0.5 rounded font-medium ${
                isSoft ? "bg-indigo-950 text-indigo-300 border border-indigo-800" : "bg-indigo-50 text-indigo-600"
              }`}>
                QC Documentation
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "soft" : "light")}
              className={`p-2 rounded-xl border transition flex items-center justify-center gap-1.5 text-xs font-bold shadow-2xs ${
                isSoft
                  ? "bg-[#2a3245] border-slate-600 text-amber-400 hover:bg-[#323b52]"
                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
              title="Ubah Tema Tampilan"
            >
              {isSoft ? <Moon size={16} /> : <Sun size={16} />}
              <span className="hidden sm:inline">{isSoft ? "Soft Mode" : "Light Mode"}</span>
            </button>

            {(userRole === "admin" || userRole === "super_admin") && (
              <button
                onClick={handleOpenSettingsModal}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border transition text-sm font-medium ${
                  isSoft
                    ? "bg-[#2a3245] border-slate-600 text-slate-200 hover:border-indigo-400 hover:text-indigo-300"
                    : "bg-white border-slate-200 text-slate-600 hover:border-indigo-200 hover:text-indigo-600"
                }`}
                title="Setting Job & Kuota Komponen"
              >
                <Settings size={18} />
                <span className="hidden md:inline">Setting Job</span>
              </button>
            )}

            {status === "loading" ? (
              <div className="text-sm text-slate-400">Memuat...</div>
            ) : !session ? (
              <button
                onClick={() => signIn("google")}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl font-semibold transition text-sm shadow-sm"
              >
                <UserCheck size={18} />
                LOGIN
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <div className="text-right hidden sm:block">
                  <div className={`text-sm font-bold ${isSoft ? "text-slate-200" : "text-slate-800"}`}>
                    {session.user?.name}
                  </div>
                  <div className="text-xs text-indigo-400 font-semibold uppercase tracking-wider">
                    Role: {userRole}
                  </div>
                </div>
                <button
                  onClick={() => signOut()}
                  className={`flex items-center gap-1 px-3 py-2 rounded-xl border transition text-sm font-medium ${
                    isSoft
                      ? "bg-[#2a3245] border-slate-600 text-slate-200 hover:border-red-400 hover:text-red-400"
                      : "bg-white border-slate-200 text-slate-600 hover:border-red-200 hover:text-red-600"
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
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 py-8">
        {/* HERO BANNER */}
        <div className="bg-gradient-to-r from-indigo-900 to-slate-900 text-white rounded-2xl p-6 mb-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h1 className="text-2xl md:text-3xl font-black mb-2 tracking-tight">
              {activeTab === "projects"
                ? "Dashboard QC Project"
                : activeTab === "stock"
                ? "Monitoring Stock Module & Komponen"
                : activeTab === "estimasi"
                ? "Estimasi Kebutuhan Komponen"
                : "Kalkulasi Harga Project"}
            </h1>
            <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
              {activeTab === "projects"
                ? userRole === "observer"
                  ? "Selamat datang! Anda dapat memantau kategori QC per tanggal beserta detail hasil pemeriksaan produk secara transparan."
                  : "Halo Admin! Buat project baru, upload foto dokumentasi QC, dan kelola status pengiriman barang dengan mudah."
                : activeTab === "stock"
                ? userRole === "observer"
                  ? "Pantau ketersediaan stok module dan komponen secara real-time beserta riwayat keluar-masuk barang."
                  : "Kelola stok masuk module & komponen (satuan maupun batch) dengan pencatatan riwayat perubahan otomatis."
                : activeTab === "estimasi"
                ? "Simulasi kebutuhan komponen & module berdasarkan jenis job dan jumlah order, lalu bandingkan langsung dengan sisa stok terkini."
                : "Hitung total biaya pekerjaan dari setiap project QC berdasarkan tingkatan harga Akum atau Pa Bimo."}
            </p>
          </div>

          {activeTab === "projects" && (userRole === "admin" || userRole === "super_admin") && (
            <button
              onClick={() => setIsCreateProjectOpen(true)}
              className="flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-6 py-3 rounded-xl transition shadow-lg shrink-0"
            >
              <Plus size={20} className="stroke-[3]" />
              New Project
            </button>
          )}
        </div>

        {/* NAVIGATION BAR SWITCHER */}
        <div className={`flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border mb-6 w-fit ${
          isSoft ? "bg-[#222834] border-slate-700" : "bg-white border-slate-200 shadow-2xs"
        }`}>
          <button
            type="button"
            onClick={() => setActiveTab("projects")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "projects"
                ? "bg-indigo-600 text-white shadow-sm"
                : isSoft
                ? "text-slate-300 hover:bg-[#2a3245]"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Package size={16} />
            <span>Daftar Project QC ({projects.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("stock")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "stock"
                ? "bg-indigo-600 text-white shadow-sm"
                : isSoft
                ? "text-slate-300 hover:bg-[#2a3245]"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Layers size={16} />
            <span>Cek Stock (Module & Komponen)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("estimasi")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "estimasi"
                ? "bg-indigo-600 text-white shadow-sm"
                : isSoft
                ? "text-slate-300 hover:bg-[#2a3245]"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Calculator size={16} />
            <span>Estimasi</span>
          </button>

          {userRole === "super_admin" && (
            <button
              type="button"
              onClick={() => setActiveTab("kalkulasi")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === "kalkulasi"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : isSoft
                  ? "text-slate-300 hover:bg-[#2a3245]"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <DollarSign size={16} />
              <span>Kalkulasi</span>
            </button>
          )}

          {userRole === "super_admin" && (
            <button
              type="button"
              onClick={() => setActiveTab("pembayaran")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                activeTab === "pembayaran"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : isSoft
                  ? "text-slate-300 hover:bg-[#2a3245]"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Wallet size={16} />
              <span>Pembayaran</span>
            </button>
          )}
        </div>

        {/* RENDER MENU TERPISAH */}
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

      {/* FOOTER */}
      <footer className={`border-t py-4 text-center text-xs ${isSoft ? "bg-[#222834] border-slate-700 text-slate-400" : "bg-white border-slate-200 text-slate-500"}`}>
        GR-QC Report &bull; Platform Dokumentasi Quality Control
      </footer>

      {/* MODAL PENGATURAN SISTEM QC (JOB, ALASAN NG & KUOTA KOMPONEN PER JOB) */}
      {isSettingOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className={`rounded-3xl max-w-2xl w-full flex flex-col shadow-2xl overflow-hidden my-auto max-h-[88vh] border ${cardBg}`}>
            <div className={`px-6 py-4 flex items-center justify-between shrink-0 ${isSoft ? "bg-[#1a1f2c] border-b border-slate-700 text-slate-100" : "bg-slate-900 text-white"}`}>
              <h3 className="font-extrabold text-lg flex items-center gap-2">
                <Settings size={20} className="text-indigo-400" />
                Pengaturan Job & Kuota Stok
              </h3>
              <button
                onClick={() => setIsSettingOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>

            <div className={`px-6 pt-4 pb-3 border-b flex gap-2 shrink-0 ${isSoft ? "border-slate-700 bg-[#1a1f2c]/50" : "border-slate-200 bg-slate-50"}`}>
              <button
                type="button"
                onClick={() => setSettingSubTab("bom")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                  settingSubTab === "bom"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : isSoft
                    ? "bg-[#222834] text-slate-300 border border-slate-700"
                    : "bg-white text-slate-600 border border-slate-200"
                }`}
              >
                <Cpu size={14} /> Kuota Komponen / Job (Auto)
              </button>
              <button
                type="button"
                onClick={() => setSettingSubTab("lists")}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                  settingSubTab === "lists"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : isSoft
                    ? "bg-[#222834] text-slate-300 border border-slate-700"
                    : "bg-white text-slate-600 border border-slate-200"
                }`}
              >
                <Wrench size={14} /> Daftar Job & Alasan NG
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto flex-1">
              {settingSubTab === "bom" ? (
                <div className="space-y-5">
                  <div className={`p-3.5 rounded-2xl border text-xs leading-relaxed ${
                    isSoft ? "bg-indigo-950/30 border-indigo-800/70 text-indigo-200" : "bg-indigo-50 border-indigo-200 text-indigo-900"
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
                      className={`w-full border rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        isSoft ? "bg-[#1a1f2c] border-slate-600 text-slate-100" : "bg-white border-slate-300 text-slate-800"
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
                      2. Tambah Komponen / Module untuk <span className="text-indigo-400">{selectedBomJob}</span>:
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-7">
                        <select
                          value={selectedBomStockId}
                          onChange={(e) => setSelectedBomStockId(e.target.value)}
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            isSoft ? "bg-[#222834] border-slate-600 text-slate-100" : "bg-white border-slate-300 text-slate-800"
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
                          className={`w-full border rounded-xl px-3 py-2 text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            isSoft ? "bg-[#222834] border-slate-600 text-slate-100" : "bg-white border-slate-300 text-slate-800"
                          }`}
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={handleAddBomItem}
                          className="w-full h-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold px-3 py-2 rounded-xl text-xs transition flex items-center justify-center gap-1"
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
                        isSoft ? "border-slate-700 text-slate-400" : "border-slate-300 text-slate-400"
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
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  bomItem.category === "module"
                                    ? isSoft
                                      ? "bg-amber-950 text-amber-300 border border-amber-800"
                                      : "bg-amber-50 text-amber-800 border border-amber-200"
                                    : isSoft
                                    ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                                    : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                }`}
                              >
                                {bomItem.category}
                              </span>
                              <span className={`font-bold ${textColor}`}>{bomItem.name}</span>
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="font-extrabold text-emerald-500">
                                = {bomItem.qtyPerJob} pcs / job
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveBomItem(selectedBomJob, bomItem.stockId)}
                                className="text-slate-400 hover:text-rose-500 p-1 rounded transition"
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
                    <h4 className={`font-bold text-sm border-b pb-1 ${textColor} ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
                      Daftar List Job QC
                    </h4>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Nama Job Baru (misal: ASSY_LCD)"
                        value={newJobInput}
                        onChange={(e) => setNewJobInput(e.target.value)}
                        className={`flex-1 border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          isSoft ? "bg-[#1a1f2c] border-slate-600 text-slate-100" : "bg-slate-50 border-slate-300 text-slate-800"
                        }`}
                      />
                      <button
                        onClick={handleAddJobSetting}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition"
                      >
                        Tambah Job
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {jobList.map((job) => (
                        <div
                          key={job}
                          className={`flex items-center justify-between border px-3 py-1.5 rounded-xl text-xs font-medium ${
                            isSoft ? "bg-[#1a1f2c] border-slate-700 text-slate-200" : "bg-slate-50 border-slate-200 text-slate-800"
                          }`}
                        >
                          <span>{job}</span>
                          {jobList.length > 1 && (
                            <button onClick={() => handleDeleteJobSetting(job)} className="text-slate-400 hover:text-red-500 p-1 rounded transition">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className={`font-bold text-sm border-b pb-1 ${textColor} ${isSoft ? "border-slate-700" : "border-slate-200"}`}>
                      Daftar Alasan Not Good
                    </h4>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Alasan Baru (misal: LECET_BODY)"
                        value={newNgReasonInput}
                        onChange={(e) => setNewNgReasonInput(e.target.value)}
                        className={`flex-1 border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                          isSoft ? "bg-[#1a1f2c] border-slate-600 text-slate-100" : "bg-slate-50 border-slate-300 text-slate-800"
                        }`}
                      />
                      <button
                        onClick={handleAddNgReasonSetting}
                        className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition"
                      >
                        Tambah Alasan
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {ngReasonList.map((reason) => (
                        <div
                          key={reason}
                          className={`flex items-center justify-between border px-3 py-1.5 rounded-xl text-xs font-medium ${
                            isSoft ? "bg-[#1a1f2c] border-slate-700 text-slate-200" : "bg-slate-50 border-slate-200 text-slate-800"
                          }`}
                        >
                          <span>{reason}</span>
                          {ngReasonList.length > 1 && (
                            <button onClick={() => handleDeleteNgReasonSetting(reason)} className="text-slate-400 hover:text-red-500 p-1 rounded transition">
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

            <div className={`px-6 py-4 border-t flex items-center justify-end shrink-0 ${isSoft ? "bg-[#1a1f2c] border-slate-700" : "bg-slate-100 border-slate-200"}`}>
              <button
                onClick={() => setIsSettingOpen(false)}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition ${isSoft ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700" : "bg-slate-800 hover:bg-slate-900 text-white"}`}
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
