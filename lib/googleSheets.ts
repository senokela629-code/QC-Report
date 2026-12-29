import { uploadBase64ToR2 } from "./r2";

async function getSheetsClient() {
  const { google } = await import("googleapis");
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    },
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets"
    ],
  });
  return google.sheets({ version: "v4", auth });
}

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID;

const USERS_RANGE = "Users!A:D";
const PROJECTS_RANGE = "Projects!A:J";
const SETTINGS_RANGE = "Settings!A:B";

export interface JobBomItem {
  stockId: string;
  name: string;
  category: "module" | "komponen";
  qtyPerJob: number;
}

export type JobBomMap = {
  [jobName: string]: JobBomItem[];
};

export interface PricingTier {
  id: string;
  label: string;
  rework?: number;
  replace_connector?: number;
  rework_and_replace_connector?: number;
  prices?: Record<string, number>;
}

export interface ReportPriceAccess {
  email: string;
  tierId: string;
}

export interface SystemAutoDetailPayload {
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

function formatQcCode(numberIndex: number): string {
  return `QC-${String(numberIndex).padStart(2, "0")}`;
}

export async function checkAndRegisterUser(email: string, name: string) {
  if (!SPREADSHEET_ID) return "observer";
  const sheets = await getSheetsClient();

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: USERS_RANGE,
    });

    const rows = response.data.values || [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row[0] && row[0].toLowerCase() === email.toLowerCase()) {
        return row[2] || "observer";
      }
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: USERS_RANGE,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[email, name, "observer", new Date().toISOString()]],
      },
    });

    return "observer";
  } catch (error) {
    console.error("Error checkAndRegisterUser:", error);
    return "observer";
  }
}

export async function getProjects() {
  if (!SPREADSHEET_ID) return [];
  const sheets = await getSheetsClient();

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: PROJECTS_RANGE,
    });
    const rows = res.data.values || [];
    const projects = [];
    let sequenceCounter = 0;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (r[0]) {
        sequenceCounter += 1;
        const qcLabel = formatQcCode(sequenceCounter);
        const rawTitle = (r[1] || "").trim();
        const displayTitle =
          !rawTitle || /^QC\s*-\s*\d{1,2}\/\d{1,2}\/\d{2,4}$/i.test(rawTitle)
            ? qcLabel
            : rawTitle;

        const dokumentasiVal = r[9] || r[4] || "";
        let items = [];

        if (dokumentasiVal.trim().startsWith("[")) {
          try {
            items = JSON.parse(dokumentasiVal);
          } catch (e) {
            console.error("Error parsing items JSON from sheet:", e);
            items = [];
          }
        } else if (dokumentasiVal.trim().startsWith("{")) {
          try {
            const parsed = JSON.parse(dokumentasiVal);
            items = Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            items = [];
          }
        } else if (dokumentasiVal.length > 0) {
          const urls = dokumentasiVal.split(",").map((u: string) => u.trim()).filter(Boolean);
          items = urls.map((url: string, idx: number) => ({
            id: (idx + 1).toString(),
            photo: url,
            jobs: [],
            optionQC: "Good",
            ngReasons: { speedMati: false, blank: false, komponenKurang: false, komponenDetail: "" },
            note: ""
          }));
        }

        projects.push({
          projectId: r[0],
          title: displayTitle,
          date: r[2],
          status: r[3] || "Proses Pengiriman Menuju User",
          receiptPhoto: r[4] && !r[4].startsWith("[") ? r[4] : "",
          summaryGood: parseInt(r[5]) || 0,
          summaryNG: parseInt(r[6]) || 0,
          totalPcs: parseInt(r[7]) || parseInt(items.length) || 0,
          createdBy: r[8] || "admin",
          items: items,
        });
      }
    }
    return projects.reverse();
  } catch (error) {
    console.error("Error getProjects:", error);
    return [];
  }
}

function countJobsFromItems(items: any[]): { [jobName: string]: number } {
  const counts: { [jobName: string]: number } = {};
  if (!Array.isArray(items)) return counts;

  for (const item of items) {
    if (!item.jobs || !Array.isArray(item.jobs)) continue;
    for (const jobName of item.jobs) {
      counts[jobName] = (counts[jobName] || 0) + 1;
    }
  }
  return counts;
}

function extractAdditionalComponentsFromItems(items: any[]) {
  const list: {
    itemLabel: string;
    stockId: string;
    name: string;
    qty: number;
  }[] = [];

  if (!Array.isArray(items)) return list;

  items.forEach((item, idx) => {
    if (item.hasAdditionalComponent && Array.isArray(item.additionalComponents)) {
      const itemLabel = `Item #${item.id || idx + 1}`;
      for (const addComp of item.additionalComponents) {
        const qtyNum = parseInt(addComp.qty) || 0;
        if (addComp.name && qtyNum > 0) {
          list.push({
            itemLabel,
            stockId: addComp.stockId || "",
            name: addComp.name.trim(),
            qty: qtyNum,
          });
        }
      }
    }
  });

  return list;
}

function calculateRequiredStockFromItems(items: any[], jobBom: JobBomMap) {
  const usageMap: {
    [key: string]: {
      stockId: string;
      name: string;
      category: "module" | "komponen";
      totalQty: number;
    };
  } = {};

  if (!Array.isArray(items)) return usageMap;

  if (jobBom) {
    for (const item of items) {
      if (!item.jobs || !Array.isArray(item.jobs)) continue;
      for (const jobName of item.jobs) {
        const recipeList = jobBom[jobName];
        if (!recipeList || !Array.isArray(recipeList)) continue;

        for (const comp of recipeList) {
          if (!comp.name || !comp.qtyPerJob || comp.qtyPerJob <= 0) continue;
          const uniqueKey = `${comp.category}::${comp.stockId || comp.name.toLowerCase()}`;
          if (!usageMap[uniqueKey]) {
            usageMap[uniqueKey] = {
              stockId: comp.stockId,
              name: comp.name,
              category: comp.category || "komponen",
              totalQty: 0,
            };
          }
          usageMap[uniqueKey].totalQty += comp.qtyPerJob;
        }
      }
    }
  }

  const additionalList = extractAdditionalComponentsFromItems(items);
  for (const addComp of additionalList) {
    const uniqueKey = `komponen::${addComp.stockId || addComp.name.toLowerCase()}`;
    if (!usageMap[uniqueKey]) {
      usageMap[uniqueKey] = {
        stockId: addComp.stockId,
        name: addComp.name,
        category: "komponen",
        totalQty: 0,
      };
    }
    usageMap[uniqueKey].totalQty += addComp.qty;
  }

  return usageMap;
}

export async function saveProject(
  project: {
    projectId: string;
    title: string;
    date: string;
    status: string;
    receiptPhoto: string;
    summaryGood: number;
    summaryNG: number;
    totalPcs: number;
    createdBy: string;
    items: any[];
  }
) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();

  try {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: "Projects!J1",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Dokumentasi"]] },
    });
  } catch (err) {
    console.warn("Could not update header J1:", err);
  }

  if (project.receiptPhoto && project.receiptPhoto.startsWith("data:")) {
    const receiptFileName = `receipt_${project.projectId}_${Date.now()}.jpg`;
    try {
      const uploadedReceipt = await uploadBase64ToR2(project.receiptPhoto, receiptFileName);
      if (uploadedReceipt) project.receiptPhoto = uploadedReceipt;
    } catch (e) {
      console.warn("Gagal upload resi ke R2:", e);
    }
  }

  for (let i = 0; i < project.items.length; i++) {
    const item = project.items[i];
    if (item.photo && item.photo.startsWith("data:")) {
      const itemFileName = `qc_${project.projectId}_item_${item.id}_${Date.now()}.jpg`;
      try {
        const uploadedUrl = await uploadBase64ToR2(item.photo, itemFileName);
        if (uploadedUrl && !uploadedUrl.startsWith("data:")) {
          item.photo = uploadedUrl;
        }
      } catch (e) {
        console.warn(`Gagal upload item ${item.id} ke R2:`, e);
      }
    }
  }

  const dokumentasiValue = JSON.stringify(project.items);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: PROJECTS_RANGE,
  });
  const rows = res.data.values || [];

  let rowIndex = -1;
  let previousItems: any[] = [];
  let validProjectCount = 0;
  let existingSequenceNum = 0;

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0]) {
      validProjectCount += 1;
      if (rows[i][0] === project.projectId) {
        rowIndex = i + 1;
        existingSequenceNum = validProjectCount;
        const oldDok = rows[i][9] || "";
        if (oldDok.trim().startsWith("[")) {
          try {
            previousItems = JSON.parse(oldDok);
          } catch {
            previousItems = [];
          }
        }
      }
    }
  }

  const targetSequence = rowIndex > 0 ? existingSequenceNum : validProjectCount + 1;
  const resolvedQcTitle = formatQcCode(targetSequence);
  project.title = resolvedQcTitle;

  const rowValues = [
    project.projectId,
    resolvedQcTitle,
    project.date,
    project.status,
    project.receiptPhoto,
    project.summaryGood.toString(),
    project.summaryNG.toString(),
    project.totalPcs.toString(),
    project.createdBy,
    dokumentasiValue,
  ];

  if (rowIndex > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `Projects!A${rowIndex}:J${rowIndex}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowValues] },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: PROJECTS_RANGE,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowValues] },
    });
  }

  // === KALKULASI OTOMATIS PENGURANGAN STOK (JOB BOM + ADDITIONAL COMPONENT) ===
  try {
    const { jobBom } = await getAppSettings();
    const newUsage = calculateRequiredStockFromItems(project.items, jobBom || {});
    const oldUsage = rowIndex > 0 ? calculateRequiredStockFromItems(previousItems, jobBom || {}) : {};

    const newJobCounts = countJobsFromItems(project.items);
    const oldJobCounts = rowIndex > 0 ? countJobsFromItems(previousItems) : {};

    const allJobNames = new Set([...Object.keys(newJobCounts), ...Object.keys(oldJobCounts)]);
    const jobBreakdown: SystemAutoDetailPayload["jobBreakdown"] = [];

    allJobNames.forEach((jName) => {
      const diffCount = (newJobCounts[jName] || 0) - (oldJobCounts[jName] || 0);
      const recipe = (jobBom && jobBom[jName]) || [];
      if (diffCount !== 0 && recipe.length > 0) {
        jobBreakdown.push({
          jobName: jName,
          multiplier: diffCount,
          items: recipe.map((r) => ({
            name: r.name,
            category: r.category,
            qtyPerJob: r.qtyPerJob,
            subtotal: r.qtyPerJob * diffCount,
          })),
        });
      }
    });

    const currentAdditionalList = extractAdditionalComponentsFromItems(project.items);
    const additionalNotes: SystemAutoDetailPayload["additionalComponents"] = currentAdditionalList.map(
      (ac) => ({
        itemLabel: ac.itemLabel,
        name: ac.name,
        qty: ac.qty,
      })
    );

    const allKeys = new Set([...Object.keys(newUsage), ...Object.keys(oldUsage)]);
    const autoEntries: {
      category: "module" | "komponen";
      isNew: boolean;
      stockId?: string;
      name: string;
      mode: "ADD" | "SUBTRACT" | "SET";
      amount: number;
    }[] = [];

    allKeys.forEach((key) => {
      const afterQty = newUsage[key]?.totalQty || 0;
      const beforeQty = oldUsage[key]?.totalQty || 0;
      const diff = afterQty - beforeQty;
      const meta = newUsage[key] || oldUsage[key];

      if (diff > 0 && meta) {
        autoEntries.push({
          category: meta.category,
          isNew: false,
          stockId: meta.stockId,
          name: meta.name,
          mode: "SUBTRACT",
          amount: diff,
        });
      } else if (diff < 0 && meta) {
        autoEntries.push({
          category: meta.category,
          isNew: false,
          stockId: meta.stockId,
          name: meta.name,
          mode: "ADD",
          amount: Math.abs(diff),
        });
      }
    });

    if (autoEntries.length > 0) {
      const updatedResults = await batchUpdateStocks(
        autoEntries,
        resolvedQcTitle,
        "System Auto",
        true
      );

      const detailPayload: SystemAutoDetailPayload = {
        projectId: project.projectId,
        projectTitle: resolvedQcTitle,
        jobBreakdown,
        additionalComponents: additionalNotes,
        componentTotals: updatedResults.map((resItem) => ({
          stockId: resItem.stockId,
          name: resItem.name,
          category: resItem.category,
          usedQty: -resItem.delta,
          stockAfterTransaction: resItem.finalQty,
        })),
      };

      const totalNetDelta = updatedResults.reduce((acc, r) => acc + r.delta, 0);
      const categoriesInvolved = Array.from(new Set(updatedResults.map((r) => r.category)));
      const summaryCategory =
        categoriesInvolved.length === 1 ? categoriesInvolved[0] : "project";

      const historyId = `HIS-AUTO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const nowIso = new Date().toISOString();

      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: `${STOCK_HISTORY_TAB}!A:I`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [
            [
              historyId,
              nowIso,
              summaryCategory,
              `${resolvedQcTitle} (${updatedResults.length} Item Terpakai)`,
              totalNetDelta <= 0 ? "KELUAR" : "MASUK",
              totalNetDelta.toString(),
              "DETAIL",
              `System Auto (${resolvedQcTitle})`,
              JSON.stringify(detailPayload),
            ],
          ],
        },
      });
    }
  } catch (autoErr) {
    console.error("Gagal menjalankan auto-deduct stok:", autoErr);
  }
}

export async function deleteProjectAndRestoreStock(projectId: string) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: PROJECTS_RANGE,
  });
  const rows = res.data.values || [];

  let targetRowIndexZeroBased = -1;
  let validSequence = 0;
  let targetTitle = "";
  let targetItems: any[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r[0]) {
      validSequence += 1;
      if (r[0] === projectId) {
        targetRowIndexZeroBased = i;
        const rawTitle = (r[1] || "").trim();
        targetTitle =
          !rawTitle || /^QC\s*-\s*\d{1,2}\/\d{1,2}\/\d{2,4}$/i.test(rawTitle)
            ? formatQcCode(validSequence)
            : rawTitle;

        const dokVal = r[9] || r[4] || "";
        if (dokVal.trim().startsWith("[")) {
          try {
            targetItems = JSON.parse(dokVal);
          } catch {
            targetItems = [];
          }
        }
        break;
      }
    }
  }

  if (targetRowIndexZeroBased === -1) {
    throw new Error("Project tidak ditemukan di database.");
  }

  const spreadsheetMeta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
  });
  const projectsSheet = (spreadsheetMeta.data.sheets || []).find(
    (s) => s.properties?.title === "Projects"
  );
  const projectsSheetId = projectsSheet?.properties?.sheetId ?? 0;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: projectsSheetId,
              dimension: "ROWS",
              startIndex: targetRowIndexZeroBased,
              endIndex: targetRowIndexZeroBased + 1,
            },
          },
        },
      ],
    },
  });

  try {
    const { jobBom } = await getAppSettings();
    const usedStockMap = calculateRequiredStockFromItems(targetItems, jobBom || {});
    const jobCounts = countJobsFromItems(targetItems);
    const additionalList = extractAdditionalComponentsFromItems(targetItems);

    const jobBreakdown: SystemAutoDetailPayload["jobBreakdown"] = [];
    Object.entries(jobCounts).forEach(([jName, count]) => {
      const recipe = (jobBom && jobBom[jName]) || [];
      if (count > 0 && recipe.length > 0) {
        jobBreakdown.push({
          jobName: jName,
          multiplier: count,
          items: recipe.map((r) => ({
            name: r.name,
            category: r.category,
            qtyPerJob: r.qtyPerJob,
            subtotal: r.qtyPerJob * count,
          })),
        });
      }
    });

    const restoreEntries = Object.values(usedStockMap)
      .filter((u) => u.totalQty > 0)
      .map((u) => ({
        category: u.category,
        isNew: false,
        stockId: u.stockId,
        name: u.name,
        mode: "ADD" as const,
        amount: u.totalQty,
      }));

    if (restoreEntries.length > 0) {
      const restoredResults = await batchUpdateStocks(
        restoreEntries,
        `${targetTitle} - Dihapus`,
        "System Auto",
        true
      );

      const detailPayload: SystemAutoDetailPayload = {
        projectId,
        projectTitle: targetTitle,
        isRestore: true,
        restoreReason: `Project card ${targetTitle} dihapus (Dibatalkan)`,
        jobBreakdown,
        additionalComponents: additionalList.map((ac) => ({
          itemLabel: ac.itemLabel,
          name: ac.name,
          qty: ac.qty,
        })),
        componentTotals: restoredResults.map((resItem) => ({
          stockId: resItem.stockId,
          name: resItem.name,
          category: resItem.category,
          usedQty: -resItem.delta,
          stockAfterTransaction: resItem.finalQty,
        })),
      };

      const totalRestoredQty = restoredResults.reduce((acc, r) => acc + r.delta, 0);
      const categoriesInvolved = Array.from(new Set(restoredResults.map((r) => r.category)));
      const summaryCategory =
        categoriesInvolved.length === 1 ? categoriesInvolved[0] : "project";

      const historyId = `HIS-RESTORE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const nowIso = new Date().toISOString();

      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: `${STOCK_HISTORY_TAB}!A:I`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [
            [
              historyId,
              nowIso,
              summaryCategory,
              `${targetTitle} — Pengembalian Stok (${restoredResults.length} Item)`,
              "MASUK",
              `+${totalRestoredQty}`,
              "DETAIL",
              `System Auto (${targetTitle} - Dihapus)`,
              JSON.stringify(detailPayload),
            ],
          ],
        },
      });
    }
  } catch (restoreErr) {
    console.error("Gagal mengembalikan stok saat menghapus project:", restoreErr);
  }
}

export async function getAppSettings() {
  const defaultJobs = ["REWORK_160_150", "REPLACE_CONNECTOR", "ASSY_UART", "ASSY_TES_BOX", "RETURN"];
  const defaultNgReasons = ["SPEED MATI", "BLANK", "KOMPONEN KURANG"];
  const defaultJobBom: JobBomMap = {};
  const defaultPricingTiers: PricingTier[] = [
    {
      id: "akum",
      label: "Akum",
      rework: 15000,
      replace_connector: 7500,
      rework_and_replace_connector: 22500,
      prices: {
        REWORK: 15000,
        REPLACE_CONNECTOR: 7500,
        REWORK_AND_REPLACE_CONNECTOR: 22500,
      },
    },
    {
      id: "pa_bimo",
      label: "Pa Bimo",
      rework: 20000,
      replace_connector: 15000,
      rework_and_replace_connector: 35000,
      prices: {
        REWORK: 20000,
        REPLACE_CONNECTOR: 15000,
        REWORK_AND_REPLACE_CONNECTOR: 35000,
      },
    },
  ];
  const defaultReportPriceAccess: ReportPriceAccess[] = [];

  if (!SPREADSHEET_ID) {
    return {
      jobs: defaultJobs,
      ngReasons: defaultNgReasons,
      jobBom: defaultJobBom,
      pricingTiers: defaultPricingTiers,
      reportPriceAccess: defaultReportPriceAccess,
    };
  }
  const sheets = await getSheetsClient();

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: SETTINGS_RANGE,
    });
    const rows = res.data.values || [];
    let jobs = defaultJobs;
    let ngReasons = defaultNgReasons;
    let jobBom = defaultJobBom;
    let pricingTiers = defaultPricingTiers;
    let reportPriceAccess = defaultReportPriceAccess;

    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === "JOB_LIST") {
        try { jobs = JSON.parse(rows[i][1]); } catch {}
      }
      if (rows[i][0] === "NG_REASON_LIST") {
        try { ngReasons = JSON.parse(rows[i][1]); } catch {}
      }
      if (rows[i][0] === "JOB_BOM_MAP") {
        try { jobBom = JSON.parse(rows[i][1]); } catch {}
      }
      if (rows[i][0] === "PRICING_TIERS") {
        try {
          const parsed = JSON.parse(rows[i][1]);
          if (Array.isArray(parsed) && parsed.length > 0) {
            pricingTiers = parsed;
          }
        } catch {}
      }
      if (rows[i][0] === "REPORT_PRICE_ACCESS") {
        try {
          const parsed = JSON.parse(rows[i][1]);
          if (Array.isArray(parsed)) {
            reportPriceAccess = parsed;
          }
        } catch {}
      }
    }
    return { jobs, ngReasons, jobBom, pricingTiers, reportPriceAccess };
  } catch {
    return {
      jobs: defaultJobs,
      ngReasons: defaultNgReasons,
      jobBom: defaultJobBom,
      pricingTiers: defaultPricingTiers,
      reportPriceAccess: defaultReportPriceAccess,
    };
  }
}

export async function saveAppSettings(
  jobs: string[],
  ngReasons: string[],
  jobBom?: JobBomMap,
  pricingTiers?: PricingTier[],
  reportPriceAccess?: ReportPriceAccess[]
) {
  if (!SPREADSHEET_ID) return;
  const sheets = await getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: SETTINGS_RANGE,
  });
  const rows = res.data.values || [];

  async function saveKey(key: string, value: string) {
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === key) {
        rowIndex = i + 1;
        break;
      }
    }
    if (rowIndex > 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Settings!A${rowIndex}:B${rowIndex}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [[key, value]] },
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: SETTINGS_RANGE,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [[key, value]] },
      });
    }
  }

  await saveKey("JOB_LIST", JSON.stringify(jobs));
  await saveKey("NG_REASON_LIST", JSON.stringify(ngReasons));
  if (jobBom !== undefined) {
    await saveKey("JOB_BOM_MAP", JSON.stringify(jobBom));
  }
  if (pricingTiers !== undefined) {
    await saveKey("PRICING_TIERS", JSON.stringify(pricingTiers));
  }
  if (reportPriceAccess !== undefined) {
    await saveKey("REPORT_PRICE_ACCESS", JSON.stringify(reportPriceAccess));
  }
}

export async function getJobSettings() {
  const settings = await getAppSettings();
  return settings.jobs;
}

export async function saveJobSettings(jobs: string[]) {
  const settings = await getAppSettings();
  await saveAppSettings(jobs, settings.ngReasons, settings.jobBom, settings.pricingTiers, settings.reportPriceAccess);
}

// ============================================================================
// FITUR CEK STOCK (MODULE & KOMPONEN) + HISTORY LOG
// ============================================================================

const STOCKS_TAB = "Stocks";
const STOCK_HISTORY_TAB = "StockHistory";

export interface StockItem {
  id: string;
  category: "module" | "komponen";
  name: string;
  quantity: number;
  updatedAt: string;
}

export interface StockHistoryItem {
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

async function ensureStockSheetsExist(sheets: any) {
  if (!SPREADSHEET_ID) return;
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const existingTitles = (meta.data.sheets || []).map((s: any) => s.properties?.title);
    const requests: any[] = [];

    if (!existingTitles.includes(STOCKS_TAB)) {
      requests.push({ addSheet: { properties: { title: STOCKS_TAB } } });
    }
    if (!existingTitles.includes(STOCK_HISTORY_TAB)) {
      requests.push({ addSheet: { properties: { title: STOCK_HISTORY_TAB } } });
    }

    if (requests.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: { requests },
      });

      if (!existingTitles.includes(STOCKS_TAB)) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ID,
          range: `${STOCKS_TAB}!A1:E1`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [["ID", "Kategori", "Nama Item", "Jumlah", "Last Updated"]] },
        });
      }

      if (!existingTitles.includes(STOCK_HISTORY_TAB)) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: SPREADSHEET_ID,
          range: `${STOCK_HISTORY_TAB}!A1:I1`,
          valueInputOption: "USER_ENTERED",
          requestBody: {
            values: [["ID", "Waktu", "Kategori", "Nama Item", "Tipe", "Perubahan", "Stok Akhir", "Status Perubahan", "DetailJSON"]],
          },
        });
      }
    }
  } catch (err) {
    console.error("Error ensureStockSheetsExist:", err);
  }
}

export async function getStocksAndHistory(): Promise<{
  stocks: StockItem[];
  history: StockHistoryItem[];
}> {
  if (!SPREADSHEET_ID) return { stocks: [], history: [] };
  const sheets = await getSheetsClient();
  await ensureStockSheetsExist(sheets);

  try {
    const [stockRes, historyRes] = await Promise.all([
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: `${STOCKS_TAB}!A:E`,
      }),
      sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: `${STOCK_HISTORY_TAB}!A:I`,
      }),
    ]);

    const stockRows = stockRes.data.values || [];
    const stocks: StockItem[] = [];
    for (let i = 1; i < stockRows.length; i++) {
      const r = stockRows[i];
      if (r[0] && r[2]) {
        stocks.push({
          id: r[0],
          category: r[1] === "module" ? "module" : "komponen",
          name: r[2],
          quantity: parseInt(r[3]) || 0,
          updatedAt: r[4] || new Date().toISOString(),
        });
      }
    }

    const historyRows = historyRes.data.values || [];
    const rawHistory: StockHistoryItem[] = [];
    for (let i = 1; i < historyRows.length; i++) {
      const r = historyRows[i];
      if (r[0]) {
        let parsedDetail: SystemAutoDetailPayload | null = null;
        if (r[8] && r[8].trim().startsWith("{")) {
          try {
            parsedDetail = JSON.parse(r[8]);
          } catch {
            parsedDetail = null;
          }
        }

        rawHistory.push({
          id: r[0],
          timestamp: r[1] || "",
          category: (r[2] === "module" ? "module" : r[2] === "project" ? "project" : "komponen"),
          itemName: r[3] || "",
          actionType: (r[4] as any) || "MASUK",
          delta: parseInt(r[5]) || 0,
          finalStock: parseInt(r[6]) || 0,
          statusSource: r[7] || "Manual Edit",
          autoDetail: parsedDetail,
        });
      }
    }

    const groupedHistory: StockHistoryItem[] = [];
    const legacyAutoGroups: { [groupKey: string]: StockHistoryItem } = {};

    for (const item of rawHistory) {
      const isSystem = item.statusSource.toLowerCase().includes("system");
      if (isSystem && !item.autoDetail) {
        const minuteKey = `${item.timestamp.slice(0, 16)}::${item.statusSource}`;
        if (!legacyAutoGroups[minuteKey]) {
          const projectTitle = item.statusSource.replace(/^System Auto\s*\(?|\)?$/gi, "") || "Project QC";
          legacyAutoGroups[minuteKey] = {
            ...item,
            category: "project",
            itemName: `${projectTitle}`,
            autoDetail: {
              projectId: "",
              projectTitle,
              jobBreakdown: [],
              additionalComponents: [],
              componentTotals: [],
            },
          };
          groupedHistory.push(legacyAutoGroups[minuteKey]);
        }

        const grp = legacyAutoGroups[minuteKey];
        grp.autoDetail!.componentTotals.push({
          stockId: "",
          name: item.itemName,
          category: item.category === "module" ? "module" : "komponen",
          usedQty: Math.abs(item.delta),
          stockAfterTransaction: item.finalStock,
        });
        grp.itemName = `${grp.autoDetail!.projectTitle} (${grp.autoDetail!.componentTotals.length} Item Terpakai)`;
      } else {
        groupedHistory.push(item);
      }
    }

    return { stocks, history: groupedHistory.reverse() };
  } catch (error) {
    console.error("Error getStocksAndHistory:", error);
    return { stocks: [], history: [] };
  }
}

export async function batchUpdateStocks(
  entries: {
    category: "module" | "komponen";
    isNew: boolean;
    stockId?: string;
    name: string;
    mode: "ADD" | "SUBTRACT" | "SET";
    amount: number;
  }[],
  actor: string,
  sourceType: "Manual Edit" | "System Auto" = "Manual Edit",
  skipIndividualHistory = false
) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();
  await ensureStockSheetsExist(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCKS_TAB}!A:E`,
  });
  const rows = res.data.values || [];

  const nowIso = new Date().toISOString();
  const newStockRows: any[][] = [];
  const historyRowsToAppend: any[][] = [];
  const updatedResults: {
    stockId: string;
    name: string;
    category: "module" | "komponen";
    delta: number;
    finalQty: number;
  }[] = [];

  for (const entry of entries) {
    const cleanName = entry.name.trim();
    if (!cleanName) continue;

    let foundRowIndex = -1;
    let existingId = "";
    let currentQty = 0;

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const sameCategory = r[1] === entry.category;
      const sameId = entry.stockId && r[0] === entry.stockId;
      const sameName = r[2] && r[2].trim().toLowerCase() === cleanName.toLowerCase();

      if (sameCategory && (sameId || sameName)) {
        foundRowIndex = i + 1;
        existingId = r[0];
        currentQty = parseInt(r[3]) || 0;
        break;
      }
    }

    if (foundRowIndex === -1 && sourceType === "System Auto") continue;

    let finalQty = currentQty;
    if (entry.mode === "ADD") {
      finalQty = currentQty + Math.max(0, entry.amount);
    } else if (entry.mode === "SUBTRACT") {
      finalQty = Math.max(0, currentQty - Math.max(0, entry.amount));
    } else if (entry.mode === "SET") {
      finalQty = Math.max(0, entry.amount);
    }

    const delta = finalQty - currentQty;

    if (foundRowIndex > 0 && delta === 0) continue;

    const actionType: "MASUK" | "KELUAR" | "KOREKSI" =
      entry.mode === "SET" ? "KOREKSI" : delta >= 0 ? "MASUK" : "KELUAR";

    const itemId = existingId || `STK-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    if (foundRowIndex > 0) {
      rows[foundRowIndex - 1] = [itemId, entry.category, cleanName, finalQty.toString(), nowIso];
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `${STOCKS_TAB}!A${foundRowIndex}:E${foundRowIndex}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [[itemId, entry.category, cleanName, finalQty.toString(), nowIso]],
        },
      });
    } else {
      const newRow = [itemId, entry.category, cleanName, finalQty.toString(), nowIso];
      rows.push(newRow);
      newStockRows.push(newRow);
    }

    updatedResults.push({
      stockId: itemId,
      name: cleanName,
      category: entry.category,
      delta,
      finalQty,
    });

    if (!skipIndividualHistory) {
      const historyId = `HIS-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const statusLabel = `${sourceType} (${actor})`;

      historyRowsToAppend.push([
        historyId,
        nowIso,
        entry.category,
        cleanName,
        actionType,
        delta > 0 ? `+${delta}` : `${delta}`,
        finalQty.toString(),
        statusLabel,
        "",
      ]);
    }
  }

  if (newStockRows.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCKS_TAB}!A:E`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: newStockRows },
    });
  }

  if (historyRowsToAppend.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCK_HISTORY_TAB}!A:I`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: historyRowsToAppend },
    });
  }

  return updatedResults;
}

export async function renameOrUpdateStockItem(
  stockId: string,
  newName: string,
  newQty: number,
  actor: string
) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const cleanName = newName.trim();
  if (!cleanName) throw new Error("Nama item tidak boleh kosong.");
  const finalQty = Math.max(0, Math.floor(newQty));

  const sheets = await getSheetsClient();
  await ensureStockSheetsExist(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCKS_TAB}!A:E`,
  });
  const rows = res.data.values || [];

  let targetRowIndex = -1;
  let oldName = "";
  let oldQty = 0;
  let category: "module" | "komponen" = "komponen";

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r[0] === stockId) {
      targetRowIndex = i + 1;
      category = r[1] === "module" ? "module" : "komponen";
      oldName = (r[2] || "").trim();
      oldQty = parseInt(r[3]) || 0;
      break;
    }
  }

  if (targetRowIndex === -1) {
    throw new Error("Item stok tidak ditemukan.");
  }

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (
      r[0] !== stockId &&
      r[1] === category &&
      (r[2] || "").trim().toLowerCase() === cleanName.toLowerCase()
    ) {
      throw new Error(`Nama "${cleanName}" sudah digunakan pada kategori ${category}.`);
    }
  }

  const nameChanged = oldName !== cleanName;
  const qtyChanged = oldQty !== finalQty;
  if (!nameChanged && !qtyChanged) return;

  const nowIso = new Date().toISOString();

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCKS_TAB}!A${targetRowIndex}:E${targetRowIndex}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[stockId, category, cleanName, finalQty.toString(), nowIso]],
    },
  });

  const delta = finalQty - oldQty;
  const historyId = `HIS-EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const historyLabel = nameChanged ? `${oldName} → ${cleanName}` : cleanName;
  const statusLabel = nameChanged
    ? `Manual Edit Nama (${actor})`
    : `Manual Edit (${actor})`;

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCK_HISTORY_TAB}!A:I`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [
        [
          historyId,
          nowIso,
          category,
          historyLabel,
          "KOREKSI",
          delta > 0 ? `+${delta}` : `${delta}`,
          finalQty.toString(),
          statusLabel,
          "",
        ],
      ],
    },
  });
}

export async function deleteStockItem(stockId: string, actor: string) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();
  await ensureStockSheetsExist(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCKS_TAB}!A:E`,
  });
  const rows = res.data.values || [];

  let targetRowIndexZeroBased = -1;
  let itemName = "";
  let currentQty = 0;
  let category: "module" | "komponen" = "komponen";

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r[0] === stockId) {
      targetRowIndexZeroBased = i;
      category = r[1] === "module" ? "module" : "komponen";
      itemName = (r[2] || "").trim();
      currentQty = parseInt(r[3]) || 0;
      break;
    }
  }

  if (targetRowIndexZeroBased === -1) {
    throw new Error("Item stok tidak ditemukan.");
  }

  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
  });
  const stocksSheet = (meta.data.sheets || []).find(
    (s) => s.properties?.title === STOCKS_TAB
  );
  const stocksSheetId = stocksSheet?.properties?.sheetId;
  if (stocksSheetId === undefined) {
    throw new Error("Sheet Stocks tidak ditemukan.");
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: stocksSheetId,
              dimension: "ROWS",
              startIndex: targetRowIndexZeroBased,
              endIndex: targetRowIndexZeroBased + 1,
            },
          },
        },
      ],
    },
  });

  const historyId = `HIS-DEL-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const nowIso = new Date().toISOString();

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCK_HISTORY_TAB}!A:I`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [
        [
          historyId,
          nowIso,
          category,
          `${itemName} (Dihapus)`,
          "KELUAR",
          currentQty > 0 ? `-${currentQty}` : "0",
          "0",
          `Manual Delete (${actor})`,
          "",
        ],
      ],
    },
  });
}

export async function syncStockFromProjects(actor: string) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();
  await ensureStockSheetsExist(sheets);

  const [projects, settings, historyRes] = await Promise.all([
    getProjects(),
    getAppSettings(),
    sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCK_HISTORY_TAB}!A:I`,
    }),
  ]);

  const jobBom = settings.jobBom || {};
  const historyRows = historyRes.data.values || [];

  const expectedUsageMap: {
    [key: string]: {
      stockId: string;
      name: string;
      category: "module" | "komponen";
      totalQty: number;
    };
  } = {};

  const projectJobTotals: { [jobName: string]: number } = {};
  const allAdditionalList: { itemLabel: string; name: string; qty: number }[] = [];

  for (const proj of projects) {
    const req = calculateRequiredStockFromItems(proj.items || [], jobBom);
    Object.entries(req).forEach(([key, val]) => {
      if (!expectedUsageMap[key]) {
        expectedUsageMap[key] = { ...val, totalQty: 0 };
      }
      expectedUsageMap[key].totalQty += val.totalQty;
    });

    const jCounts = countJobsFromItems(proj.items || []);
    Object.entries(jCounts).forEach(([jName, count]) => {
      projectJobTotals[jName] = (projectJobTotals[jName] || 0) + count;
    });

    const adds = extractAdditionalComponentsFromItems(proj.items || []);
    adds.forEach((ac) => {
      allAdditionalList.push({
        itemLabel: `${proj.title} - ${ac.itemLabel}`,
        name: ac.name,
        qty: ac.qty,
      });
    });
  }

  const alreadyDeductedMap: {
    [key: string]: {
      stockId: string;
      name: string;
      category: "module" | "komponen";
      totalQty: number;
    };
  } = {};

  for (let i = 1; i < historyRows.length; i++) {
    const r = historyRows[i];
    if (!r[0]) continue;
    const statusSource = (r[7] || "").toLowerCase();
    if (!statusSource.includes("system auto")) continue;

    const detailRaw = r[8] || "";
    if (detailRaw.trim().startsWith("{")) {
      try {
        const detail: SystemAutoDetailPayload = JSON.parse(detailRaw);
        if (Array.isArray(detail.componentTotals)) {
          for (const ct of detail.componentTotals) {
            const cat: "module" | "komponen" = ct.category === "module" ? "module" : "komponen";
            const key = `${cat}::${ct.stockId || ct.name.toLowerCase()}`;
            if (!alreadyDeductedMap[key]) {
              alreadyDeductedMap[key] = {
                stockId: ct.stockId || "",
                name: ct.name,
                category: cat,
                totalQty: 0,
              };
            }
            alreadyDeductedMap[key].totalQty += Number(ct.usedQty) || 0;
          }
        }
      } catch {
        // Lewati jika JSON tidak valid
      }
    } else {
      const cat: "module" | "komponen" = r[2] === "module" ? "module" : "komponen";
      const name = (r[3] || "").trim();
      const delta = parseInt(r[5]) || 0;
      if (!name || delta === 0) continue;
      const key = `${cat}::${name.toLowerCase()}`;
      if (!alreadyDeductedMap[key]) {
        alreadyDeductedMap[key] = {
          stockId: "",
          name,
          category: cat,
          totalQty: 0,
        };
      }
      alreadyDeductedMap[key].totalQty += -delta;
    }
  }

  const allKeys = new Set([
    ...Object.keys(expectedUsageMap),
    ...Object.keys(alreadyDeductedMap),
  ]);

  const syncEntries: {
    category: "module" | "komponen";
    isNew: boolean;
    stockId?: string;
    name: string;
    mode: "ADD" | "SUBTRACT" | "SET";
    amount: number;
  }[] = [];

  allKeys.forEach((key) => {
    const expectedQty = expectedUsageMap[key]?.totalQty || 0;
    const deductedQty = alreadyDeductedMap[key]?.totalQty || 0;
    const diff = expectedQty - deductedQty;
    const meta = expectedUsageMap[key] || alreadyDeductedMap[key];

    if (diff > 0 && meta) {
      syncEntries.push({
        category: meta.category,
        isNew: false,
        stockId: meta.stockId,
        name: meta.name,
        mode: "SUBTRACT",
        amount: diff,
      });
    } else if (diff < 0 && meta) {
      syncEntries.push({
        category: meta.category,
        isNew: false,
        stockId: meta.stockId,
        name: meta.name,
        mode: "ADD",
        amount: Math.abs(diff),
      });
    }
  });

  if (syncEntries.length === 0) {
    return {
      updatedCount: 0,
      message: "Semua stok module & komponen sudah sinkron dengan kuota dan laporan QC terbaru.",
    };
  }

  const updatedResults = await batchUpdateStocks(
    syncEntries,
    actor,
    "System Auto",
    true
  );

  if (updatedResults.length === 0) {
    return {
      updatedCount: 0,
      message: "Tidak ada item stok yang berubah (pastikan nama/ID item di kuota cocok dengan daftar Stok).",
    };
  }

  const jobBreakdown: SystemAutoDetailPayload["jobBreakdown"] = [];
  Object.entries(projectJobTotals).forEach(([jName, count]) => {
    const recipe = jobBom[jName] || [];
    if (count > 0 && recipe.length > 0) {
      jobBreakdown.push({
        jobName: jName,
        multiplier: count,
        items: recipe.map((r) => ({
          name: r.name,
          category: r.category,
          qtyPerJob: r.qtyPerJob,
          subtotal: r.qtyPerJob * count,
        })),
      });
    }
  });

  const detailPayload: SystemAutoDetailPayload = {
    projectId: "SYNC",
    projectTitle: "Sinkronisasi Stok & Kuota",
    jobBreakdown,
    additionalComponents: allAdditionalList,
    componentTotals: updatedResults.map((resItem) => ({
      stockId: resItem.stockId,
      name: resItem.name,
      category: resItem.category,
      usedQty: -resItem.delta,
      stockAfterTransaction: resItem.finalQty,
    })),
  };

  const totalNetDelta = updatedResults.reduce((acc, r) => acc + r.delta, 0);
  const categoriesInvolved = Array.from(new Set(updatedResults.map((r) => r.category)));
  const summaryCategory =
    categoriesInvolved.length === 1 ? categoriesInvolved[0] : "project";

  const historyId = `HIS-SYNC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const nowIso = new Date().toISOString();

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${STOCK_HISTORY_TAB}!A:I`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [
        [
          historyId,
          nowIso,
          summaryCategory,
          `Sinkronisasi Stok (${updatedResults.length} Item Disesuaikan)`,
          totalNetDelta <= 0 ? "KELUAR" : "MASUK",
          totalNetDelta > 0 ? `+${totalNetDelta}` : `${totalNetDelta}`,
          "DETAIL",
          `System Auto (Sinkronisasi oleh ${actor})`,
          JSON.stringify(detailPayload),
        ],
      ],
    },
  });

  return {
    updatedCount: updatedResults.length,
    message: `Berhasil menyinkronkan ${updatedResults.length} item stok (module & komponen) sesuai kuota terbaru.`,
  };
}

export interface SheetUser {
  email: string;
  name: string;
  role: string;
}

export async function getUsersList(): Promise<SheetUser[]> {
  if (!SPREADSHEET_ID) return [];
  const sheets = await getSheetsClient();

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: USERS_RANGE,
    });
    const rows = res.data.values || [];
    const users: SheetUser[] = [];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (r[0] && r[0].trim()) {
        users.push({
          email: r[0].trim(),
          name: (r[1] || r[0]).trim(),
          role: (r[2] || "observer").trim(),
        });
      }
    }

    return users;
  } catch (error) {
    console.error("Error getUsersList:", error);
    return [];
  }
}

// ============================================================================
// FITUR PEMBAYARAN (KHUSUS SUPER ADMIN)
// ============================================================================

const PAYMENTS_TAB = "Payments";

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  type: "MASUK" | "DISTRIBUSI";
  title: string; // Sumber uang masuk atau Nama Staff tujuan distribusi
  amount: number;
  note: string;
  proofPhoto: string; // URL R2
  createdAt: string;
  createdBy: string;
}

async function ensurePaymentsSheetExists(sheets: any) {
  if (!SPREADSHEET_ID) return;
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const existingTitles = (meta.data.sheets || []).map((s: any) => s.properties?.title);

    if (!existingTitles.includes(PAYMENTS_TAB)) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
          requests: [{ addSheet: { properties: { title: PAYMENTS_TAB } } }],
        },
      });

      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `${PAYMENTS_TAB}!A1:I1`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [[
            "ID",
            "Tanggal",
            "Tipe",
            "Keterangan / Staff",
            "Nominal",
            "Catatan",
            "Bukti Foto (URL)",
            "CreatedAt",
            "CreatedBy",
          ]],
        },
      });
    }
  } catch (err) {
    console.error("Error ensurePaymentsSheetExists:", err);
  }
}

export async function getPayments(): Promise<PaymentRecord[]> {
  if (!SPREADSHEET_ID) return [];
  const sheets = await getSheetsClient();
  await ensurePaymentsSheetExists(sheets);

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${PAYMENTS_TAB}!A:I`,
    });
    const rows = res.data.values || [];
    const records: PaymentRecord[] = [];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0]) continue;
      records.push({
        id: r[0],
        date: r[1] || "",
        type: r[2] === "DISTRIBUSI" ? "DISTRIBUSI" : "MASUK",
        title: r[3] || "",
        amount: parseInt(r[4]) || 0,
        note: r[5] || "",
        proofPhoto: r[6] || "",
        createdAt: r[7] || "",
        createdBy: r[8] || "super_admin",
      });
    }

    // Urutkan kronologis dari terlama ke terbaru berdasarkan tanggal lalu createdAt
    return records.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt.localeCompare(b.createdAt);
    });
  } catch (error) {
    console.error("Error getPayments:", error);
    return [];
  }
}

export async function savePayment(payload: {
  id?: string;
  date: string;
  type: "MASUK" | "DISTRIBUSI";
  title: string;
  amount: number;
  note?: string;
  proofPhoto?: string;
  createdBy: string;
}) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();
  await ensurePaymentsSheetExists(sheets);

  const paymentId = payload.id || `PAY-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let finalPhotoUrl = payload.proofPhoto || "";

  // Upload ke Cloudflare R2 jika berupa base64 data URL
  if (finalPhotoUrl && finalPhotoUrl.startsWith("data:")) {
    const fileName = `payment_${paymentId}_${Date.now()}.jpg`;
    try {
      const uploaded = await uploadBase64ToR2(finalPhotoUrl, fileName);
      if (uploaded) finalPhotoUrl = uploaded;
    } catch (e) {
      console.warn("Gagal upload bukti pembayaran ke R2:", e);
    }
  }

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${PAYMENTS_TAB}!A:I`,
  });
  const rows = res.data.values || [];

  let rowIndex = -1;
  let existingCreatedAt = new Date().toISOString();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === paymentId) {
      rowIndex = i + 1;
      existingCreatedAt = rows[i][7] || existingCreatedAt;
      break;
    }
  }

  const rowValues = [
    paymentId,
    payload.date,
    payload.type,
    payload.title.trim(),
    Math.max(0, Math.round(payload.amount)).toString(),
    (payload.note || "").replace(/\r?\n/g, " ").trim(),
    finalPhotoUrl,
    existingCreatedAt,
    payload.createdBy,
  ];

  if (rowIndex > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${PAYMENTS_TAB}!A${rowIndex}:I${rowIndex}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowValues] },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${PAYMENTS_TAB}!A:I`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowValues] },
    });
  }

  return {
    id: paymentId,
    proofPhoto: finalPhotoUrl,
  };
}

export async function deletePayment(id: string) {
  if (!SPREADSHEET_ID) throw new Error("GOOGLE_SHEET_ID missing");
  const sheets = await getSheetsClient();
  await ensurePaymentsSheetExists(sheets);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${PAYMENTS_TAB}!A:I`,
  });
  const rows = res.data.values || [];

  let targetRowIndexZeroBased = -1;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      targetRowIndexZeroBased = i;
      break;
    }
  }

  if (targetRowIndexZeroBased === -1) {
    throw new Error("Data pembayaran tidak ditemukan.");
  }

  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
  const paymentsSheet = (meta.data.sheets || []).find(
    (s) => s.properties?.title === PAYMENTS_TAB
  );
  const sheetId = paymentsSheet?.properties?.sheetId;
  if (sheetId === undefined) {
    throw new Error("Sheet Payments tidak ditemukan.");
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: targetRowIndexZeroBased,
              endIndex: targetRowIndexZeroBased + 1,
            },
          },
        },
      ],
    },
  });
}
