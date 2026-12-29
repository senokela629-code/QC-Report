import { NextResponse } from "next/server";
import { getPayments, savePayment, deletePayment } from "@/lib/googleSheets";

export async function GET() {
  try {
    const payments = await getPayments();
    return NextResponse.json({ success: true, payments });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { id, date, type, title, amount, note, proofPhoto, createdBy } = body;

    if (!date || !type || !title || amount === undefined || amount === null) {
      return NextResponse.json(
        { success: false, error: "Tanggal, tipe, keterangan, dan nominal wajib diisi." },
        { status: 400 }
      );
    }

    const result = await savePayment({
      id,
      date,
      type: type === "DISTRIBUSI" ? "DISTRIBUSI" : "MASUK",
      title,
      amount: Number(amount) || 0,
      note: note || "",
      proofPhoto: proofPhoto || "",
      createdBy: createdBy || "super_admin",
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "ID wajib disertakan." }, { status: 400 });
    }
    await deletePayment(id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
