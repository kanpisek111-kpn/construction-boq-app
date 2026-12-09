import { BOQItem, ConstructionCategory, QuotationMeta, PaymentMilestone, QuotationDisplayOptions } from '../types';
import { CATEGORY_LABELS } from '../constants';
import { computeBOQSummary } from './calculator';

interface ExportBOQExcelParams {
  items: BOQItem[];
  projectName: string;
  houseAreaSqm: number;
  quotationMeta?: QuotationMeta;
  milestones?: PaymentMilestone[];
  overheadPercent?: number; // e.g. 10
  vatPercent?: number;      // e.g. 7
  displayOptions?: QuotationDisplayOptions;
}

const DEFAULT_EXCEL_DISPLAY_OPTIONS: QuotationDisplayOptions = {
  mode: 'detailed_boq',
  showProfitLine: true,
  showMaterialDetails: true,
  showCostPerSqm: true
};

/**
 * ปันส่วนยอดเงินเป้าหมายให้แต่ละรายการตามสัดส่วน (Hare-Niemeyer / Largest-Remainder)
 * รับประกันผลรวมทุกแถวเท่ากับ targetTotal เป๊ะ 100% ไม่มีเศษคลาดเคลื่อน
 */
function allocateRoundedAmounts(rawAmounts: number[], targetTotal: number): number[] {
  if (!rawAmounts || rawAmounts.length === 0) return [];
  if (rawAmounts.length === 1) return [Math.round(targetTotal)];

  const safeTarget = Math.round(targetTotal);
  const safeRaw = rawAmounts.map(v => Math.max(0, isNaN(v) ? 0 : v));
  const totalRaw = safeRaw.reduce((sum, val) => sum + val, 0);

  if (totalRaw <= 0) {
    const count = safeRaw.length;
    const base = Math.floor(safeTarget / count);
    const rem = safeTarget - (base * count);
    return safeRaw.map((_, i) => base + (i < rem ? 1 : 0));
  }

  const entries = safeRaw.map((raw, idx) => {
    const exact = (raw / totalRaw) * safeTarget;
    const floor = Math.floor(exact);
    const remainder = exact - floor;
    return { idx, floor, remainder };
  });

  const floorSum = entries.reduce((sum, entry) => sum + entry.floor, 0);
  const diff = Math.max(0, Math.min(entries.length, safeTarget - floorSum));

  entries.sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < diff; i++) {
    entries[i].floor += 1;
  }

  entries.sort((a, b) => a.idx - b.idx);
  return entries.map(entry => entry.floor);
}

export async function exportBOQToExcel({
  items,
  projectName = 'โครงการก่อสร้าง',
  houseAreaSqm = 120,
  quotationMeta,
  milestones = [],
  overheadPercent = 10,
  vatPercent = 0,
  displayOptions
}: ExportBOQExcelParams) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const resolvedOptions: QuotationDisplayOptions = {
    ...DEFAULT_EXCEL_DISPLAY_OPTIONS,
    ...(displayOptions || {})
  };

  // จัดกลุ่มรายการตามหมวดงาน
  const categoriesOrder: ConstructionCategory[] = [
    'preparation',
    'structure',
    'roof',
    'masonry_wall',
    'doors_windows',
    'finishes',
    'decorations',
    'sanitary',
    'electrical',
    'external_works'
  ];

  const itemsByCategory: Record<ConstructionCategory, BOQItem[]> = {
    preparation: [],
    structure: [],
    roof: [],
    masonry_wall: [],
    doors_windows: [],
    finishes: [],
    decorations: [],
    sanitary: [],
    electrical: [],
    external_works: []
  };

  items.forEach(item => {
    if (itemsByCategory[item.category]) {
      itemsByCategory[item.category].push(item);
    } else {
      itemsByCategory.preparation.push(item);
    }
  });

  const docDate = quotationMeta?.issueDate || new Date().toISOString().split('T')[0];
  const clientName = quotationMeta?.customerName || 'เจ้าของโครงการ';
  const location = quotationMeta?.customerAddress || 'ไม่ระบุสถานที่';
  const contractorName = quotationMeta?.contractorName || 'ผู้รับเหมาก่อสร้าง';

  // Sheet 2 helper: แผนการเบิกจ่ายงวดงาน (Payment Milestones)
  const appendMilestonesSheet = (totalForMilestones: number) => {
    if (milestones && milestones.length > 0) {
      const msData: any[][] = [];
      msData.push(['แผนและเงื่อนไขการเบิกจ่ายค่างวดงานก่อสร้าง (PAYMENT MILESTONES)']);
      msData.push(['ชื่อโครงการ:', projectName, '', 'ยอดรวมทั้งสิ้น:', totalForMilestones, 'บาท']);
      msData.push([]);
      msData.push(['งวดที่', 'ชื่องวดงาน', 'เปอร์เซ็นต์ (%)', 'จำนวนเงิน (บาท)', 'ระยะเวลาดำเนินงาน', 'รายละเอียดและผลงานที่ส่งมอบ']);

      const totalPct = milestones.reduce((acc, m) => acc + (Number(m.percentage) || 0), 0);
      const isFull100 = Math.abs(totalPct - 100) < 0.01;
      const startRow = 5;
      let runningSum = 0;

      milestones.forEach((m, idx) => {
        const isLast = idx === milestones.length - 1;
        const pct = Number(m.percentage) || 0;
        const amount = (isFull100 && isLast && milestones.length > 1)
          ? Math.max(0, Math.round(totalForMilestones) - runningSum)
          : Math.round(totalForMilestones * (pct / 100));
        runningSum += amount;

        const formula = (isFull100 && isLast && milestones.length > 1)
          ? `$E$2-SUM(D${startRow}:D${startRow + idx - 1})`
          : `ROUND($E$2*${pct}/100, 0)`;

        msData.push([
          `งวดที่ ${m.milestoneNumber || idx + 1}`,
          m.title || '',
          `${pct}%`,
          { t: 'n', v: amount, f: formula },
          m.durationDays ? `${m.durationDays} วัน` : '-',
          m.deliverables?.join(', ') || ''
        ]);
      });

      const endRow = startRow + milestones.length - 1;
      const totalDays = milestones.reduce((acc, m) => acc + (Number(m.durationDays) || 0), 0);
      msData.push([
        '',
        'รวมยอดเบิกจ่ายทั้งหมด',
        `${Math.round(totalPct * 10) / 10}%`,
        { t: 'n', v: runningSum, f: `SUM(D${startRow}:D${endRow})` },
        totalDays > 0 ? `${totalDays} วัน` : '-',
        ''
      ]);

      const wsMilestones = XLSX.utils.aoa_to_sheet(msData);
      wsMilestones['!cols'] = [
        { wch: 10 }, { wch: 30 }, { wch: 14 }, { wch: 20 }, { wch: 18 }, { wch: 55 }
      ];
      XLSX.utils.book_append_sheet(wb, wsMilestones, 'งวดงานก่อสร้าง');
    }
  };

  // คำนวณยอดสรุปกลาง (ตรงกับ QuotationPrintModal 100%)
  const summary = computeBOQSummary(items, overheadPercent, vatPercent);
  const subtotalBeforeVat = summary.grandTotal - summary.vatAmount;
  const rowsTargetTotal = resolvedOptions.showProfitLine ? summary.directCost : subtotalBeforeVat;
  const displayedProfit = Math.max(0, subtotalBeforeVat - summary.directCost);

  // เตรียมข้อมูลหมวดที่มีรายการจริง + ปันส่วนราคาที่ตรงยอดเป้าหมายเป๊ะ
  const activeCategories = categoriesOrder
    .map(catKey => {
      const catItems = itemsByCategory[catKey];
      const itemsWithRaw = catItems.map(item => {
        const qty = Number(item.quantity) || 0;
        const wasteFactor = 1 + ((Number(item.wastePercent) || 0) / 100);
        const rawMat = qty * (Number(item.materialUnitPrice) || 0) * wasteFactor;
        const rawLab = qty * (Number(item.laborUnitPrice) || 0);
        return { item, rawMat, rawLab, rawTotal: rawMat + rawLab };
      });
      const rawCatTotal = itemsWithRaw.reduce((sum, i) => sum + i.rawTotal, 0);
      return {
        catKey,
        title: CATEGORY_LABELS[catKey]?.title || catKey,
        itemsWithRaw,
        rawCatTotal
      };
    })
    .filter(cat => cat.itemsWithRaw.length > 0);

  const catAllocatedTotals = allocateRoundedAmounts(
    activeCategories.map(c => c.rawCatTotal),
    rowsTargetTotal
  );

  const processedCategories = activeCategories.map((cat, catIdx) => {
    const catAllocatedTotal = catAllocatedTotals[catIdx] ?? 0;
    const itemAllocatedTotals = allocateRoundedAmounts(
      cat.itemsWithRaw.map(i => i.rawTotal),
      catAllocatedTotal
    );

    const processedItems = cat.itemsWithRaw.map((entry, itemIdx) => {
      const allocatedTotal = itemAllocatedTotals[itemIdx] ?? 0;
      const [allocatedMat, allocatedLab] = allocateRoundedAmounts(
        [entry.rawMat, entry.rawLab],
        allocatedTotal
      );
      return {
        item: entry.item,
        allocatedMat: allocatedMat ?? 0,
        allocatedLab: allocatedLab ?? 0,
        allocatedTotal
      };
    });

    return {
      catKey: cat.catKey,
      catNumber: catIdx + 1,
      title: cat.title,
      items: processedItems,
      allocatedMat: processedItems.reduce((s, i) => s + i.allocatedMat, 0),
      allocatedLab: processedItems.reduce((s, i) => s + i.allocatedLab, 0),
      allocatedTotal: catAllocatedTotal
    };
  });

  // =========================================================================
  // MODE A: client_summary (แบบย่อส่งลูกค้า 3 คอลัมน์ — ตรงกับหน้าพิมพ์ PDF)
  // =========================================================================
  if (resolvedOptions.mode === 'client_summary') {
    const wsData: any[][] = [];
    wsData.push(['ใบเสนอราคาค่าก่อสร้าง — แบบย่อส่งลูกค้า (QUOTATION SUMMARY)']);
    wsData.push(['ชื่อโครงการ:', projectName, `วันที่: ${docDate}`]);
    wsData.push(['เจ้าของโครงการ:', clientName, `พื้นที่ใช้สอย: ${houseAreaSqm} ตร.ม.`]);
    wsData.push(['สถานที่ก่อสร้าง:', location, `ผู้เสนอราคา: ${contractorName}`]);
    wsData.push([]);
    wsData.push(['ลำดับ', 'หมวดหมู่งานก่อสร้าง และรายละเอียดงาน / วัสดุ', 'จำนวนเงิน (บาท)']);

    const categoryAmountRows: number[] = [];

    processedCategories.forEach(cat => {
      if (!resolvedOptions.showMaterialDetails) {
        const rowIdx = wsData.length + 1;
        categoryAmountRows.push(rowIdx);
        wsData.push([
          cat.catNumber,
          `${cat.title} (ประกอบด้วย ${cat.items.length} รายการมาตรฐาน)`,
          cat.allocatedTotal
        ]);
      } else {
        const headerRowIdx = wsData.length + 1;
        const firstItemRow = headerRowIdx + 1;
        const lastItemRow = headerRowIdx + cat.items.length;
        categoryAmountRows.push(headerRowIdx);

        wsData.push([
          cat.catNumber,
          `${cat.title} (${cat.items.length} รายการ)`,
          { t: 'n', v: cat.allocatedTotal, f: `SUM(C${firstItemRow}:C${lastItemRow})` }
        ]);

        cat.items.forEach((entry, itemIdx) => {
          const desc = entry.item.spec
            ? `${entry.item.name} — ${entry.item.spec}`
            : entry.item.name;
          wsData.push([
            `${cat.catNumber}.${itemIdx + 1}`,
            desc,
            entry.allocatedTotal
          ]);
        });
      }
    });

    wsData.push([]);
    const subtotalRow = wsData.length + 1;
    const subtotalFormula = categoryAmountRows.map(r => `C${r}`).join('+') || '0';
    wsData.push([
      '',
      resolvedOptions.showProfitLine
        ? 'รวมค่างานก่อสร้าง (Total Construction Cost)'
        : 'รวมค่างานก่อสร้าง (Total Construction Value)',
      { t: 'n', v: rowsTargetTotal, f: subtotalFormula }
    ]);

    let profitRow = 0;
    if (resolvedOptions.showProfitLine) {
      profitRow = wsData.length + 1;
      wsData.push([
        '',
        `ค่าดำเนินการและกำไร (${overheadPercent}%)`,
        displayedProfit
      ]);
    }

    let vatRow = 0;
    if (vatPercent > 0) {
      vatRow = wsData.length + 1;
      wsData.push([
        '',
        `ภาษีมูลค่าเพิ่ม VAT (${vatPercent}%)`,
        summary.vatAmount
      ]);
    }

    const grandTotalRow = wsData.length + 1;
    const grandFormulaParts = [`C${subtotalRow}`];
    if (profitRow > 0) grandFormulaParts.push(`C${profitRow}`);
    if (vatRow > 0) grandFormulaParts.push(`C${vatRow}`);
    wsData.push([
      '',
      'ยอดรวมค่าก่อสร้างสุทธิทั้งสิ้น (GRAND TOTAL)',
      { t: 'n', v: summary.grandTotal, f: grandFormulaParts.join('+') }
    ]);

    if (resolvedOptions.showCostPerSqm && houseAreaSqm > 0) {
      const costPerSqm = Math.round(summary.grandTotal / houseAreaSqm);
      wsData.push([
        '',
        'ราคาเฉลี่ยต่อตารางเมตร (บาท / ตร.ม.)',
        { t: 'n', v: costPerSqm, f: `ROUND(C${grandTotalRow}/${Math.max(1, houseAreaSqm)}, 0)` }
      ]);
    }

    wsData.push([]);
    wsData.push(['ลงชื่อ........................................ผู้เสนอราคา', '', 'ลงชื่อ........................................ผู้ว่าจ้าง']);
    wsData.push([`(${contractorName})`, '', `(${clientName})`]);

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [
      { wch: 12 },
      { wch: 68 },
      { wch: 24 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'ใบเสนอราคา (แบบย่อ)');

    appendMilestonesSheet(summary.grandTotal);

    const cleanFileName = `Quotation_${projectName.replace(/[\/\\:*?"<>|]/g, '_')}_${docDate}.xlsx`;
    XLSX.writeFile(wb, cleanFileName);
    return;
  }

  // =========================================================================
  // MODE B: detailed_boq (แจกแจงละเอียดเต็มรูปแบบ — ยื่นกู้ธนาคาร / ส่งลูกค้า)
  // =========================================================================
  const wsData: any[][] = [];
  const showMatLabCols = resolvedOptions.showMaterialDetails;
  const showProfit = resolvedOptions.showProfitLine;

  wsData.push(['ใบแสดงรายการปริมาณงานและราคา (BILL OF QUANTITIES - BOQ)']);
  wsData.push(['ชื่อโครงการ:', projectName, '', 'วันที่ทำรายการ:', docDate]);
  wsData.push(['เจ้าของโครงการ:', clientName, '', 'พื้นที่ใช้สอยรวม:', `${houseAreaSqm} ตารางเมตร`]);
  wsData.push(['สถานที่ก่อสร้าง:', location, '', 'ผู้จัดทำ / ผู้รับเหมา:', contractorName]);
  wsData.push([]);

  if (showMatLabCols) {
    wsData.push([
      'ลำดับ',
      'รายการงานก่อสร้าง',
      'รายละเอียด / สเปกวัสดุ',
      'จำนวน',
      'หน่วย',
      'ค่าวัสดุ/หน่วย',
      'รวมค่าวัสดุ (บาท)',
      'ค่าแรง/หน่วย',
      'รวมค่าแรง (บาท)',
      'รวมเป็นเงินทั้งสิ้น (บาท)',
      'หมายเหตุ'
    ]);
  } else {
    wsData.push([
      'ลำดับ',
      'รายการงานก่อสร้าง',
      'รายละเอียด / สเปกวัสดุ',
      'จำนวน',
      'หน่วย',
      'รวมเป็นเงินทั้งสิ้น (บาท)',
      'หมายเหตุ'
    ]);
  }

  const categorySubtotalRows: number[] = [];
  let grandMatSum = 0;
  let grandLabSum = 0;
  let grandDirectSum = 0;

  processedCategories.forEach(cat => {
    if (showMatLabCols) {
      wsData.push([`หมวดที่ ${cat.catNumber}`, cat.title, '', '', '', '', '', '', '', '', '']);
    } else {
      wsData.push([`หมวดที่ ${cat.catNumber}`, cat.title, '', '', '', '', '']);
    }

    const startItemRow = wsData.length + 1;
    let catMatSum = 0;
    let catLabSum = 0;
    let catTotalSum = 0;

    cat.items.forEach((entry, itemIdx) => {
      const item = entry.item;
      const currentRow = wsData.length + 1;
      const qty = Number(item.quantity) || 0;
      const wastePct = Number(item.wastePercent) || 0;
      const wasteFactor = 1 + (wastePct / 100);
      const matUnit = Number(item.materialUnitPrice) || 0;
      const labUnit = Number(item.laborUnitPrice) || 0;

      if (showProfit) {
        const matTotal = Math.round(qty * wasteFactor * matUnit);
        const labTotal = Math.round(qty * labUnit);
        const rowTotal = matTotal + labTotal;
        catMatSum += matTotal;
        catLabSum += labTotal;
        catTotalSum += rowTotal;

        const matFormula = wastePct > 0
          ? `ROUND(D${currentRow}*F${currentRow}*(1+${wastePct}/100), 0)`
          : `ROUND(D${currentRow}*F${currentRow}, 0)`;
        const labFormula = `ROUND(D${currentRow}*H${currentRow}, 0)`;
        const totalFormula = `G${currentRow}+I${currentRow}`;

        if (showMatLabCols) {
          wsData.push([
            `${cat.catNumber}.${itemIdx + 1}`,
            item.name || '',
            item.spec || '',
            Math.round(qty * 100) / 100,
            item.unit || '',
            matUnit,
            { t: 'n', v: matTotal, f: matFormula },
            labUnit,
            { t: 'n', v: labTotal, f: labFormula },
            { t: 'n', v: rowTotal, f: totalFormula },
            wastePct ? `เผื่อเศษ ${wastePct}%` : ''
          ]);
        } else {
          wsData.push([
            `${cat.catNumber}.${itemIdx + 1}`,
            item.name || '',
            item.spec || '',
            Math.round(qty * 100) / 100,
            item.unit || '',
            rowTotal,
            wastePct ? `เผื่อเศษ ${wastePct}%` : ''
          ]);
        }
      } else {
        // ซ่อนบรรทัดกำไร: ใช้ยอดที่ปันส่วนกำไรเข้าแต่ละรายการแล้วให้รวมเป๊ะ 100%
        catMatSum += entry.allocatedMat;
        catLabSum += entry.allocatedLab;
        catTotalSum += entry.allocatedTotal;

        const effMatUnit = qty > 0 ? Math.round((entry.allocatedMat / qty) * 100) / 100 : 0;
        const effLabUnit = qty > 0 ? Math.round((entry.allocatedLab / qty) * 100) / 100 : 0;

        if (showMatLabCols) {
          wsData.push([
            `${cat.catNumber}.${itemIdx + 1}`,
            item.name || '',
            item.spec || '',
            Math.round(qty * 100) / 100,
            item.unit || '',
            effMatUnit,
            entry.allocatedMat,
            effLabUnit,
            entry.allocatedLab,
            { t: 'n', v: entry.allocatedTotal, f: `G${currentRow}+I${currentRow}` },
            wastePct ? `รวมเผื่อเศษ ${wastePct}%` : ''
          ]);
        } else {
          wsData.push([
            `${cat.catNumber}.${itemIdx + 1}`,
            item.name || '',
            item.spec || '',
            Math.round(qty * 100) / 100,
            item.unit || '',
            entry.allocatedTotal,
            wastePct ? `รวมเผื่อเศษ ${wastePct}%` : ''
          ]);
        }
      }
    });

    const endItemRow = wsData.length;
    const subtotalRow = wsData.length + 1;
    categorySubtotalRows.push(subtotalRow);

    if (showMatLabCols) {
      wsData.push([
        '',
        `รวม หมวดที่ ${cat.catNumber}: ${cat.title}`,
        '', '', '', '',
        { t: 'n', v: catMatSum, f: `SUM(G${startItemRow}:G${endItemRow})` },
        '',
        { t: 'n', v: catLabSum, f: `SUM(I${startItemRow}:I${endItemRow})` },
        { t: 'n', v: catTotalSum, f: `SUM(J${startItemRow}:J${endItemRow})` },
        ''
      ]);
    } else {
      wsData.push([
        '',
        `รวม หมวดที่ ${cat.catNumber}: ${cat.title}`,
        '', '', '',
        { t: 'n', v: catTotalSum, f: `SUM(F${startItemRow}:F${endItemRow})` },
        ''
      ]);
    }
    wsData.push([]);

    grandMatSum += catMatSum;
    grandLabSum += catLabSum;
    grandDirectSum += catTotalSum;
  });

  // Summary Block
  let finalNetTotal: number;
  if (showMatLabCols) {
    wsData.push(['สรุปมูลค่างานก่อสร้าง (SUMMARY)', '', '', '', '', '', '', '', '', '', '']);
    const matSubtotalFormula = categorySubtotalRows.map(r => `G${r}`).join('+') || '0';
    const labSubtotalFormula = categorySubtotalRows.map(r => `I${r}`).join('+') || '0';

    const matSumRow = wsData.length + 1;
    wsData.push([
      showProfit ? '1. รวมต้นทุนค่าวัสดุทั้งหมด (Total Material Cost)' : '1. รวมค่าวัสดุก่อสร้าง (Allocated Material)',
      '', '', '', '', '',
      { t: 'n', v: grandMatSum, f: matSubtotalFormula },
      '', '', '', 'บาท'
    ]);

    const labSumRow = wsData.length + 1;
    wsData.push([
      showProfit ? '2. รวมต้นทุนค่าแรงทั้งหมด (Total Labor Cost)' : '2. รวมค่าแรงงานช่าง (Allocated Labor)',
      '', '', '', '', '', '', '',
      { t: 'n', v: grandLabSum, f: labSubtotalFormula },
      '', 'บาท'
    ]);

    const directCostRow = wsData.length + 1;
    wsData.push([
      showProfit
        ? '3. รวมต้นทุนตรงงานก่อสร้าง (Direct Construction Cost)'
        : '3. รวมมูลค่างานก่อสร้าง (Total Construction Value)',
      '', '', '', '', '', '', '', '',
      { t: 'n', v: grandDirectSum, f: `G${matSumRow}+I${labSumRow}` },
      'บาท'
    ]);

    let overheadRow = 0;
    let subTotalForVat = grandDirectSum;
    if (showProfit) {
      const overheadAmount = Math.round(grandDirectSum * (overheadPercent / 100));
      overheadRow = wsData.length + 1;
      wsData.push([
        `4. ค่าดำเนินการ, กำไร และการจัดการ (${overheadPercent}%)`,
        '', '', '', '', '', '', '', '',
        { t: 'n', v: overheadAmount, f: `ROUND(J${directCostRow}*${overheadPercent}/100, 0)` },
        'บาท'
      ]);
      subTotalForVat = grandDirectSum + overheadAmount;
    }

    let vatAmount = 0;
    let vatRow = 0;
    if (vatPercent > 0) {
      vatAmount = showProfit ? Math.round(subTotalForVat * (vatPercent / 100)) : summary.vatAmount;
      vatRow = wsData.length + 1;
      const vatFormula = showProfit
        ? `ROUND((J${directCostRow}+J${overheadRow})*${vatPercent}/100, 0)`
        : `ROUND(J${directCostRow}*${vatPercent}/100, 0)`;
      wsData.push([
        `${showProfit ? '5' : '4'}. ภาษีมูลค่าเพิ่ม VAT (${vatPercent}%)`,
        '', '', '', '', '', '', '', '',
        { t: 'n', v: vatAmount, f: vatFormula },
        'บาท'
      ]);
    }

    finalNetTotal = showProfit ? (subTotalForVat + vatAmount) : summary.grandTotal;
    const grandTotalRow = wsData.length + 1;
    const grandParts = [`J${directCostRow}`];
    if (overheadRow > 0) grandParts.push(`J${overheadRow}`);
    if (vatRow > 0) grandParts.push(`J${vatRow}`);
    wsData.push([
      'ยอดรวมค่าก่อสร้างสุทธิทั้งสิ้น (GRAND TOTAL)',
      '', '', '', '', '', '', '', '',
      { t: 'n', v: finalNetTotal, f: grandParts.join('+') },
      'บาท'
    ]);

    if (resolvedOptions.showCostPerSqm && houseAreaSqm > 0) {
      const costPerSqm = Math.round(finalNetTotal / houseAreaSqm);
      wsData.push([
        'ราคาเฉลี่ยต่อตารางเมตร (AVERAGE COST PER SQ.M.)',
        '', '', '', '', '', '', '', '',
        { t: 'n', v: costPerSqm, f: `ROUND(J${grandTotalRow}/${Math.max(1, houseAreaSqm)}, 0)` },
        'บาท / ตร.ม.'
      ]);
    }

    wsData.push([]);
    wsData.push(['ลงชื่อ......................................................ผู้เสนอราคา / ผู้รับเหมา', '', '', '', '', 'ลงชื่อ......................................................ผู้ว่าจ้าง / เจ้าของบ้าน']);
    wsData.push([`      ( ${contractorName} )`, '', '', '', '', `      ( ${clientName} )`]);
    wsData.push([`วันที่ ...... / ...... / ..........`, '', '', '', '', `วันที่ ...... / ...... / ..........`]);
  } else {
    wsData.push(['สรุปมูลค่างานก่อสร้าง (SUMMARY)', '', '', '', '', '', '']);
    const totalFormula = categorySubtotalRows.map(r => `F${r}`).join('+') || '0';

    const directCostRow = wsData.length + 1;
    wsData.push([
      showProfit
        ? '1. รวมต้นทุนตรงงานก่อสร้าง (Direct Construction Cost)'
        : '1. รวมมูลค่างานก่อสร้าง (Total Construction Value)',
      '', '', '', '',
      { t: 'n', v: grandDirectSum, f: totalFormula },
      'บาท'
    ]);

    let overheadRow = 0;
    let subTotalForVat = grandDirectSum;
    if (showProfit) {
      const overheadAmount = Math.round(grandDirectSum * (overheadPercent / 100));
      overheadRow = wsData.length + 1;
      wsData.push([
        `2. ค่าดำเนินการ, กำไร และการจัดการ (${overheadPercent}%)`,
        '', '', '', '',
        { t: 'n', v: overheadAmount, f: `ROUND(F${directCostRow}*${overheadPercent}/100, 0)` },
        'บาท'
      ]);
      subTotalForVat = grandDirectSum + overheadAmount;
    }

    let vatAmount = 0;
    let vatRow = 0;
    if (vatPercent > 0) {
      vatAmount = showProfit ? Math.round(subTotalForVat * (vatPercent / 100)) : summary.vatAmount;
      vatRow = wsData.length + 1;
      const vatFormula = showProfit
        ? `ROUND((F${directCostRow}+F${overheadRow})*${vatPercent}/100, 0)`
        : `ROUND(F${directCostRow}*${vatPercent}/100, 0)`;
      wsData.push([
        `${showProfit ? '3' : '2'}. ภาษีมูลค่าเพิ่ม VAT (${vatPercent}%)`,
        '', '', '', '',
        { t: 'n', v: vatAmount, f: vatFormula },
        'บาท'
      ]);
    }

    finalNetTotal = showProfit ? (subTotalForVat + vatAmount) : summary.grandTotal;
    const grandTotalRow = wsData.length + 1;
    const grandParts = [`F${directCostRow}`];
    if (overheadRow > 0) grandParts.push(`F${overheadRow}`);
    if (vatRow > 0) grandParts.push(`F${vatRow}`);
    wsData.push([
      'ยอดรวมค่าก่อสร้างสุทธิทั้งสิ้น (GRAND TOTAL)',
      '', '', '', '',
      { t: 'n', v: finalNetTotal, f: grandParts.join('+') },
      'บาท'
    ]);

    if (resolvedOptions.showCostPerSqm && houseAreaSqm > 0) {
      const costPerSqm = Math.round(finalNetTotal / houseAreaSqm);
      wsData.push([
        'ราคาเฉลี่ยต่อตารางเมตร (AVERAGE COST PER SQ.M.)',
        '', '', '', '',
        { t: 'n', v: costPerSqm, f: `ROUND(F${grandTotalRow}/${Math.max(1, houseAreaSqm)}, 0)` },
        'บาท / ตร.ม.'
      ]);
    }

    wsData.push([]);
    wsData.push(['ลงชื่อ......................................................ผู้เสนอราคา / ผู้รับเหมา', '', '', 'ลงชื่อ......................................................ผู้ว่าจ้าง / เจ้าของบ้าน']);
    wsData.push([`      ( ${contractorName} )`, '', '', `      ( ${clientName} )`]);
    wsData.push([`วันที่ ...... / ...... / ..........`, '', '', `วันที่ ...... / ...... / ..........`]);
  }

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = showMatLabCols
    ? [
        { wch: 10 }, // ลำดับ
        { wch: 36 }, // รายการ
        { wch: 42 }, // รายละเอียด/สเปก
        { wch: 10 }, // ปริมาณ
        { wch: 8 },  // หน่วย
        { wch: 14 }, // ค่าวัสดุ/หน่วย
        { wch: 18 }, // รวมค่าวัสดุ
        { wch: 14 }, // ค่าแรง/หน่วย
        { wch: 18 }, // รวมค่าแรง
        { wch: 22 }, // รวมทั้งสิ้น
        { wch: 18 }  // หมายเหตุ
      ]
    : [
        { wch: 10 }, // ลำดับ
        { wch: 38 }, // รายการ
        { wch: 46 }, // รายละเอียด/สเปก
        { wch: 10 }, // ปริมาณ
        { wch: 10 }, // หน่วย
        { wch: 24 }, // รวมทั้งสิ้น
        { wch: 18 }  // หมายเหตุ
      ];

  XLSX.utils.book_append_sheet(wb, ws, 'รายการประมาณราคา BOQ');

  appendMilestonesSheet(finalNetTotal);

  const cleanFileName = `BOQ_${projectName.replace(/[\/\\:*?"<>|]/g, '_')}_${docDate}.xlsx`;
  XLSX.writeFile(wb, cleanFileName);
}
