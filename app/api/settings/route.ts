import { NextResponse } from "next/server";
import { getAppSettings, saveAppSettings } from "@/lib/googleSheets";

export async function GET() {
  try {
    const { jobs, ngReasons, jobBom, pricingTiers } = await getAppSettings();
    return NextResponse.json({ success: true, jobs, ngReasons, jobBom, pricingTiers });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { jobs, ngReasons, jobBom, pricingTiers } = await request.json();
    const current = await getAppSettings();

    await saveAppSettings(
      jobs ?? current.jobs,
      ngReasons ?? current.ngReasons,
      jobBom ?? current.jobBom,
      pricingTiers ?? current.pricingTiers
    );
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
