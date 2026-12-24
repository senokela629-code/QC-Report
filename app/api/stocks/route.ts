import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import {
  getStocksAndHistory,
  batchUpdateStocks,
  renameOrUpdateStockItem,
  deleteStockItem,
  syncStockFromProjects,
} from "@/lib/googleSheets";

export async function GET() {
  try {
    const data = await getStocksAndHistory();
    return NextResponse.json({ success: true, ...data });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession();
    const body = await request.json();
    const { entries, sourceType } = body;

    if (!Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json(
        { success: false, error: "Data stok tidak boleh kosong." },
        { status: 400 }
      );
    }

    const actor = session?.user?.email || session?.user?.name || "admin";
    await batchUpdateStocks(entries, actor, sourceType || "Manual Edit");

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT() {
  try {
    const session = await getServerSession();
    const actor = session?.user?.email || session?.user?.name || "admin";
    const result = await syncStockFromProjects(actor);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getServerSession();
    const body = await request.json();
    const { stockId, name, quantity } = body;

    if (!stockId || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { success: false, error: "stockId dan nama baru wajib diisi." },
        { status: 400 }
      );
    }

    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty < 0) {
      return NextResponse.json(
        { success: false, error: "Jumlah stok tidak valid." },
        { status: 400 }
      );
    }

    const actor = session?.user?.email || session?.user?.name || "admin";
    await renameOrUpdateStockItem(stockId, name, parsedQty, actor);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getServerSession();
    const { searchParams } = new URL(request.url);
    const stockId = searchParams.get("stockId");

    if (!stockId) {
      return NextResponse.json(
        { success: false, error: "Parameter stockId wajib diisi." },
        { status: 400 }
      );
    }

    const actor = session?.user?.email || session?.user?.name || "admin";
    await deleteStockItem(stockId, actor);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
