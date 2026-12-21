"use client";

import { useEffect, useRef, useState } from "react";
import { X, Undo2, RotateCcw, Check, PenTool } from "lucide-react";

interface PhotoAnnotatorModalProps {
  isOpen: boolean;
  imageSrc: string;
  title?: string;
  theme?: "light" | "soft";
  onClose: () => void;
  onSave: (annotatedDataUrl: string) => void;
}

const COLOR_PRESETS = [
  "#ef4444", // Merah
  "#facc15", // Kuning
  "#22c55e", // Hijau
  "#3b82f6", // Biru
  "#ffffff", // Putih
  "#111827", // Hitam
];

const BRUSH_SIZES = [
  { label: "Tipis", value: 3 },
  { label: "Sedang", value: 6 },
  { label: "Tebal", value: 12 },
];

export default function PhotoAnnotatorModal({
  isOpen,
  imageSrc,
  title = "Tandai / Coret Foto",
  theme = "light",
  onClose,
  onSave,
}: PhotoAnnotatorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);

  const [color, setColor] = useState("#ef4444");
  const [brushSize, setBrushSize] = useState(6);
  const [isDrawing, setIsDrawing] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [loadingImg, setLoadingImg] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSoft = theme === "soft";

  useEffect(() => {
    if (!isOpen || !imageSrc) return;

    setLoadingImg(true);
    setErrorMsg(null);
    setHistory([]);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      baseImageRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;

      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      setHistory([canvas.toDataURL("image/jpeg", 0.9)]);
      setLoadingImg(false);
    };
    img.onerror = () => {
      setErrorMsg("Gagal memuat gambar untuk dicoret. Coba upload ulang foto dari perangkat.");
      setLoadingImg(false);
    };
    img.src = imageSrc;
  }, [isOpen, imageSrc]);

  if (!isOpen) return null;

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (loadingImg || errorMsg) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getPointerPos(e);

    ctx.strokeStyle = color;
    ctx.lineWidth = brushSize * Math.max(1, canvas.width / 600);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);

    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);

    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const snapshot = canvas.toDataURL("image/jpeg", 0.9);
      setHistory((prev) => [...prev, snapshot]);
    } catch {
      // Abaikan jika canvas tainted
    }
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const nextHistory = history.slice(0, -1);
    const prevSnapshot = nextHistory[nextHistory.length - 1];

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setHistory(nextHistory);
    };
    img.src = prevSnapshot;
  };

  const handleReset = () => {
    const canvas = canvasRef.current;
    const img = baseImageRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    setHistory([canvas.toDataURL("image/jpeg", 0.9)]);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || loadingImg || errorMsg) return;
    try {
      const result = canvas.toDataURL("image/jpeg", 0.75);
      onSave(result);
    } catch {
      alert("Gambar eksternal ini tidak mengizinkan penyimpanan coretan. Silakan upload ulang foto dari perangkat.");
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div
        className={`w-full max-w-3xl max-h-[94vh] rounded-3xl overflow-hidden flex flex-col border shadow-2xl ${
          isSoft
            ? "bg-[#222834] border-slate-700 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 flex items-center justify-between border-b shrink-0 ${
            isSoft
              ? "bg-[#1a1f2c] border-slate-700 text-slate-100"
              : "bg-slate-900 border-slate-800 text-white"
          }`}
        >
          <div className="flex items-center gap-2 font-extrabold text-sm sm:text-base">
            <PenTool size={18} className="text-indigo-400" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Toolbar Warna & Kuas */}
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
            isSoft
              ? "bg-[#1a1f2c]/70 border-slate-700"
              : "bg-slate-50 border-slate-200"
          }`}
        >
          {/* Warna */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
              Warna:
            </span>
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setColor(preset)}
                className={`w-6 h-6 rounded-full border-2 transition ${
                  color.toLowerCase() === preset.toLowerCase()
                    ? "scale-110 border-indigo-500 ring-2 ring-indigo-400/50"
                    : "border-slate-400/60"
                }`}
                style={{ backgroundColor: preset }}
                title={`Pilih warna ${preset}`}
              />
            ))}
            <label
              className={`flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer ${
                isSoft
                  ? "bg-[#222834] border-slate-600 text-slate-200"
                  : "bg-white border-slate-300 text-slate-700"
              }`}
              title="Pilih warna bebas"
            >
              <span>Bebas</span>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-5 h-5 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>

          {/* Ukuran Kuas + Undo/Reset */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1">
              {BRUSH_SIZES.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setBrushSize(b.value)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    brushSize === b.value
                      ? "bg-indigo-600 text-white"
                      : isSoft
                      ? "bg-[#222834] text-slate-300 border border-slate-600"
                      : "bg-white text-slate-600 border border-slate-300"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 pl-1 border-l border-slate-500/30">
              <button
                type="button"
                disabled={history.length <= 1}
                onClick={handleUndo}
                className={`p-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 transition ${
                  isSoft
                    ? "bg-[#222834] border-slate-600 text-slate-200 hover:bg-slate-700"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
                title="Undo coretan terakhir"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                disabled={history.length <= 1}
                onClick={handleReset}
                className={`p-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 transition ${
                  isSoft
                    ? "bg-[#222834] border-slate-600 text-slate-200 hover:bg-slate-700"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
                title="Reset semua coretan"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Area Canvas */}
        <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-4 bg-slate-950/60">
          {loadingImg && (
            <div className="text-xs text-slate-300 font-semibold py-10">
              Memuat gambar...
            </div>
          )}
          {errorMsg && (
            <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800 px-4 py-3 rounded-xl text-center">
              {errorMsg}
            </div>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className={`max-w-full max-h-[58vh] rounded-xl shadow-lg border border-slate-700 touch-none cursor-crosshair ${
              loadingImg || errorMsg ? "hidden" : "block"
            }`}
          />
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${
            isSoft
              ? "bg-[#1a1f2c] border-slate-700"
              : "bg-slate-100 border-slate-200"
          }`}
        >
          <span className="text-[11px] opacity-70 hidden sm:inline">
            Geser jari atau mouse di atas foto untuk melingkari / mencoret.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                isSoft
                  ? "text-slate-300 hover:bg-slate-800"
                  : "text-slate-600 hover:bg-slate-200"
              }`}
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loadingImg || Boolean(errorMsg)}
              onClick={handleSave}
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white flex items-center gap-1.5 shadow-sm transition"
            >
              <Check size={15} />
              <span>Simpan Coretan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
