import { NextResponse } from "next/server";
import { getAppSettings, saveAppSettings } from "@/lib/googleSheets";

export async function GET() {
  try {
    const { jobs, ngReasons, jobBom } = await getAppSettings();
    return NextResponse.json({ success: true, jobs, ngReasons, jobBom });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { jobs, ngReasons, jobBom } = await request.json();
    await saveAppSettings(jobs || [], ngReasons || [], jobBom);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}