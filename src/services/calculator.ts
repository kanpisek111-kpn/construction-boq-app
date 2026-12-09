import { RoofCalculationParams, RoofCalculationResult, BOQItem, StructureCalcParams, StructureCalcResult, MasonryCalcParams, MasonryCalcResult, SiteMaterialItem, ElectricalCircuitConfig, ElectricalCalculationResult, WireCrossSection, WireType, FootingItem, BeamItem, PaymentMilestone, ConstructionCategory, SanitaryCalcParams, SanitaryCalcResult, StairCalcParams, StairCalcResult, FenceCalcParams, FenceCalcResult, DrainageCalcParams, DrainageCalcResult } from '../types';
import { WIRE_PRICE_STANDARDS } from '../constants';

/**
 * 🧱 ฟังก์ชันคำนวณงานรั้ว คสล. (Fence Quantity Takeoff)
 * คำนวณ เสาเข็ม ฐานราก คานคอดิน เสารั้ว ทับหลัง คอนกรีตบล็อก ฉาบปูนและทาสี
 */
export function calculateFenceMaterials(params: FenceCalcParams): FenceCalcResult {
  const {
    fenceLengthM,
    fenceHeightM = 1.80,
    baySpacingM = 2.50,
    pileType = 'hexagon_6m',
    fenceWallType = 'solid_block',
    includePlasterAndPaint = true
  } = params;

  const baysCount = Math.max(1, Math.ceil(fenceLengthM / baySpacingM));
  const postsCount = baysCount + 1; // เสาหัวท้าย
  const pilesCount = pileType === 'spread_footing' ? 0 : postsCount;

  // ฐานรากรั้ว 0.60 x 0.60 x 0.25 ม.
  const footingVol = postsCount * (0.60 * 0.60 * 0.25);
  // เสารั้ว 0.15 x 0.15 x ความสูงรั้ว
  const postVol = postsCount * (0.15 * 0.15 * (fenceHeightM + 0.50));
  const footingConcreteCuM = Math.round((footingVol + postVol) * 1.05 * 100) / 100;

  // คานคอดินรั้ว 0.15 x 0.30 ม. + ทับหลังรั้ว 0.10 x 0.10 ม.
  const beamVol = fenceLengthM * (0.15 * 0.30);
  const capVol = fenceLengthM * (0.10 * 0.10);
  const beamConcreteCuM = Math.round((beamVol + capVol) * 1.05 * 100) / 100;

  // เหล็กเสริมรั้ว (DB12 เสา+คาน + ปลอก RB6) เฉลี่ย 8-10 กก./เมตร
  const rebarKg = Math.round(fenceLengthM * 9.5);

  // คอนกรีตบล็อก (บล็อกมาตรฐาน 12.5 ก้อน/ตร.ม.)
  const netWallHeight = fenceWallType === 'half_wood_louver' ? 0.80 : Math.max(0.6, fenceHeightM - 0.40);
  const wallAreaSqm = fenceLengthM * netWallHeight;
  const concreteBlocksCount = Math.ceil(wallAreaSqm * 13.0); // เผื่อแตก 4%
  const plasterAreaSqm = includePlasterAndPaint ? Math.round(wallAreaSqm * 2 * 10) / 10 : 0;

  // ประมาณการต้นทุน
  const pilePrice = pileType === 'i_pile_12m' ? 3200 : pileType === 'hexagon_6m' ? 850 : 0;
  const concPrice = (footingConcreteCuM + beamConcreteCuM) * 2150;
  const steelPrice = rebarKg * 28.5;
  const blockPrice = concreteBlocksCount * 7.5;
  const plasterMatPrice = includePlasterAndPaint ? plasterAreaSqm * 45 : 0;
  const louverMatPrice = fenceWallType === 'half_wood_louver' ? fenceLengthM * 1.0 * 550 : 0;

  const totalMaterialCost = Math.round((pilesCount * pilePrice) + concPrice + steelPrice + blockPrice + plasterMatPrice + louverMatPrice);
  const totalLaborCost = Math.round(
    (postsCount * 450) + 
    (fenceLengthM * 450) + 
    (includePlasterAndPaint ? plasterAreaSqm * 90 : 0)
  );

  return {
    postsCount,
    pilesCount,
    footingConcreteCuM,
    beamConcreteCuM,
    rebarKg,
    concreteBlocksCount,
    plasterAreaSqm,
    totalMaterialCost,
    totalLaborCost
  };
}

/**
 * 🌊 ฟังก์ชันคำนวณงานทางระบายน้ำ คสล. & บ่อพัก (Drainage System Takeoff)
 */
export function calculateDrainageMaterials(params: DrainageCalcParams): DrainageCalcResult {
  const {
    pipeLengthM,
    pipeDiameterM = 0.30,
    manholeSpacingM = 7.0,
    includeGratingDitch = true,
    gratingDitchLengthM = 5.0
  } = params;

  // ท่อ คสล. ยาวท่อนละ 1.00 ม.
  const pipesCount = Math.ceil(pipeLengthM * 1.02);
  // บ่อพักวางทุกระยะ 6-8 เมตร และจุดหักมุม
  const manholesCount = Math.max(2, Math.ceil(pipeLengthM / manholeSpacingM) + 1);
  // ทรายหยาบรองก้นร่องหนา 0.10 ม. กว้าง 0.50 ม.
  const excavationSandCuM = Math.round(pipeLengthM * 0.50 * 0.10 * 10) / 10;
  const gratingDitchPieces = includeGratingDitch ? Math.ceil(gratingDitchLengthM / 1.00) : 0;

  const pipeUnitPrice = pipeDiameterM === 0.40 ? 320 : 220;
  const manholeUnitPrice = pipeDiameterM === 0.40 ? 780 : 580;
  const gratingDitchPrice = 1250; // รางยูพร้อมตะแกรงเหล็ก

  const totalMaterialCost = Math.round(
    (pipesCount * pipeUnitPrice) + 
    (manholesCount * manholeUnitPrice) + 
    (excavationSandCuM * 450) + 
    (gratingDitchPieces * gratingDitchPrice)
  );

  const totalLaborCost = Math.round(
    (pipeLengthM * 280) + 
    (manholesCount * 300) + 
    (gratingDitchPieces * 350)
  );

  return {
    pipesCount,
    manholesCount,
    excavationSandCuM,
    gratingDitchPieces,
    totalMaterialCost,
    totalLaborCost
  };
}

/**
 * 🪜 ฟังก์ชันคำนวณบันได คสล. (RC Stair Takeoff)
 */
export function calculateStairMaterials(params: StairCalcParams): StairCalcResult {
  const {
    stairCount = 1,
    stairType = 'dog_leg',
    totalHeightM = 3.20,
    widthM = 1.00,
    riserHeightCm = 17.5,
    treadWidthCm = 26.0,
    landingCount = 1,
    landingLengthM = 1.00,
    waistThicknessCm = 12.0,
    includeHandrail = true,
    handrailType = 'steel_wood',
    finishType = 'wood_solid'
  } = params;

  // 1. คำนวณจำนวนขั้น (ลูกตั้ง)
  const totalHeightCm = totalHeightM * 100;
  const stepCount = Math.max(2, Math.round(totalHeightCm / riserHeightCm));
  const actualRiserCm = Math.round((totalHeightCm / stepCount) * 10) / 10;
  const treadCount = stepCount - 1; 

  // 2. ความยาวทางราบและความลาดชัน
  const treadWidthM = treadWidthCm / 100;
  const flightRunM = (treadCount * treadWidthM);
  const totalRunLengthM = Math.round((flightRunM + (landingCount * landingLengthM)) * 100) / 100;
  // ความยาวแนวเอียงของท้องบันได
  const slopeHypotM = Math.sqrt(Math.pow(flightRunM, 2) + Math.pow(totalHeightM, 2));

  // 3. ปริมาตรคอนกรีต
  const riserM = actualRiserCm / 100;
  const waistThickM = waistThicknessCm / 100;
  const stepsVolCuM = 0.5 * riserM * treadWidthM * widthM * treadCount;
  const waistVolCuM = slopeHypotM * widthM * waistThickM;
  const landingVolCuM = landingCount * landingLengthM * widthM * Math.max(waistThickM, 0.12);
  const singleStairConcreteCuM = (stepsVolCuM + waistVolCuM + landingVolCuM) * 1.05; 
  const concreteVolCuM = Math.round(singleStairConcreteCuM * stairCount * 100) / 100;

  // 4. พื้นที่ไม้แบบ
  const formworkSoffit = (slopeHypotM + (landingCount * landingLengthM)) * widthM;
  const formworkSides = 2 * (slopeHypotM * waistThickM + (0.5 * riserM * treadWidthM * treadCount));
  const formworkRisers = treadCount * riserM * widthM;
  const singleStairFormSqm = (formworkSoffit + formworkSides + formworkRisers);
  const formworkSqm = Math.round(singleStairFormSqm * stairCount * 10) / 10;

  // 5. ปริมาณเหล็กเสริม
  const mainBarsCount = Math.ceil(widthM / 0.15) + 1;
  const mainBarLen = (slopeHypotM + (landingCount * landingLengthM) + 1.20) * 1.15; 
  const totalDb12M = mainBarsCount * mainBarLen * 2 * stairCount; 
  const mainSteelDb12Kg = Math.round(totalDb12M * 0.888);
  const mainSteelDb12Bars = Math.ceil(totalDb12M / 10);

  const tempBarsPerFlight = Math.ceil((slopeHypotM + landingLengthM) / 0.20) + 1;
  const tempBarLen = widthM + 0.20;
  const stepExtraRebarM = treadCount * widthM * 2; 
  const totalRb9M = ((tempBarsPerFlight * tempBarLen) + stepExtraRebarM) * 1.15 * stairCount;
  const tempSteelRb9Kg = Math.round(totalRb9M * 0.499);
  const tempSteelRb9Bars = Math.ceil(totalRb9M / 10);

  // 6. ราวบันได
  const singleHandrailM = Math.round((slopeHypotM + (landingCount * landingLengthM)) * 10) / 10;
  const handrailLengthM = includeHandrail ? Math.round(singleHandrailM * stairCount * 10) / 10 : 0;
  let handrailPricePerM = 1450;
  if (handrailType === 'stainless_glass') handrailPricePerM = 3200;
  else if (handrailType === 'steel_wood') handrailPricePerM = 1850;
  else if (handrailType === 'wrought_iron') handrailPricePerM = 2400;
  else handrailPricePerM = 1100;
  const estHandrailCost = includeHandrail ? Math.round(handrailLengthM * handrailPricePerM) : 0;

  // 7. ปิดผิวขั้นนอน
  const treadStepPieces = treadCount * stairCount;
  let finishPricePerStep = 650;
  if (finishType === 'spc_vinyl') finishPricePerStep = 380;
  else if (finishType === 'granito_tile') finishPricePerStep = 450;
  else if (finishType === 'polished_concrete') finishPricePerStep = 180;
  const estFinishCost = Math.round(treadStepPieces * finishPricePerStep);

  // 8. ค่าวัสดุและค่าแรง
  const estConcreteCost = Math.round(concreteVolCuM * 2150);
  const estSteelCost = Math.round((mainSteelDb12Kg * 28) + (tempSteelRb9Kg * 29) + (Math.ceil((mainSteelDb12Kg + tempSteelRb9Kg) * 0.02) * 55));
  const estFormworkCost = Math.round(formworkSqm * 240);
  const matTotal = estConcreteCost + estSteelCost + estFormworkCost + estFinishCost + (includeHandrail ? Math.round(estHandrailCost * 0.75) : 0);
  const labTotal = Math.round(
    (concreteVolCuM * 450) +
    ((mainSteelDb12Kg + tempSteelRb9Kg) * 7.5) +
    (formworkSqm * 130) +
    (treadStepPieces * 200) +
    (includeHandrail ? Math.round(estHandrailCost * 0.25) : 0)
  );

  return {
    stepCount,
    actualRiserCm,
    totalRunLengthM,
    concreteVolCuM,
    formworkSqm,
    mainSteelDb12Kg,
    mainSteelDb12Bars,
    tempSteelRb9Kg,
    tempSteelRb9Bars,
    handrailLengthM,
    treadStepPieces,
    estConcreteCost,
    estSteelCost,
    estFormworkCost,
    estFinishCost,
    estHandrailCost,
    estTotalMaterialCost: matTotal,
    estTotalLaborCost: labTotal
  };
}

export function getMilestoneForCategory(category: ConstructionCategory, milestones: PaymentMilestone[]): {
  milestoneNumber: number;
  milestoneTitle: string;
} {
  if (milestones && milestones.length > 0) {
    const explicitlyMatched = milestones.find(m => m.matchedCategories && m.matchedCategories.includes(category));
    if (explicitlyMatched) {
      return {
        milestoneNumber: explicitlyMatched.milestoneNumber,
        milestoneTitle: explicitlyMatched.title
      };
    }
  }

  const count = milestones?.length || 4;
  let assignedNumber = 1;

  if (count === 3) {
    if (['preparation', 'structure'].includes(category)) {
      assignedNumber = 1;
    } else if (['roof', 'masonry_wall', 'doors_windows', 'finishes', 'decorations', 'sanitary'].includes(category)) {
      assignedNumber = 2;
    } else {
      assignedNumber = 3;
    }
  } else if (count === 4) {
    if (category === 'preparation') {
      assignedNumber = 1;
    } else if (['structure', 'roof'].includes(category)) {
      assignedNumber = 2;
    } else if (['masonry_wall', 'finishes', 'decorations', 'sanitary'].includes(category)) {
      assignedNumber = 3;
    } else {
      assignedNumber = 4;
    }
  } else if (count === 5) {
    if (category === 'preparation') {
      assignedNumber = 1;
    } else if (category === 'structure') {
      assignedNumber = 2;
    } else if (['roof', 'masonry_wall'].includes(category)) {
      assignedNumber = 3;
    } else if (['doors_windows', 'finishes', 'decorations'].includes(category)) {
      assignedNumber = 4;
    } else {
      assignedNumber = 5;
    }
  } else if (count >= 6) {
    if (category === 'preparation') assignedNumber = 1;
    else if (category === 'structure') assignedNumber = 2;
    else if (category === 'roof') assignedNumber = 3;
    else if (category === 'masonry_wall') assignedNumber = 4;
    else if (['doors_windows', 'finishes', 'decorations'].includes(category)) assignedNumber = 5;
    else assignedNumber = 6;
  }

  const matchedMilestone = milestones.find(m => m.milestoneNumber === assignedNumber) || milestones[Math.min(assignedNumber - 1, milestones.length - 1)];

  return {
    milestoneNumber: matchedMilestone?.milestoneNumber || assignedNumber,
    milestoneTitle: matchedMilestone?.title || `งวดที่ ${assignedNumber}`
  };
}

export function calculateSanitarySystem(params: SanitaryCalcParams): SanitaryCalcResult {
  const {
    bathroomCount,
    kitchenCount,
    washingYardCount,
    pipeTypeWater,
    septicTankLiters,
    greaseTrapLiters,
    includeWaterPumpAndTank,
    waterTankLiters,
    waterPumpWatt
  } = params;

  const totalWaterPoints = (bathroomCount * 4) + (kitchenCount * 2) + (washingYardCount * 2);
  const totalDrainPoints = (bathroomCount * 2) + (kitchenCount * 1) + (washingYardCount * 1);

  const coldWaterPipePipes4m = Math.ceil((totalWaterPoints * 4.5) / 4);
  const wasteWaterPipes4m = Math.ceil((totalDrainPoints * 5.5) / 4);
  const soilPipes4m = Math.ceil((bathroomCount * 7.5) / 4);
  const ventPipes4m = Math.ceil((bathroomCount * 4) / 4);

  const fittingsEstimatePcs = Math.ceil(totalWaterPoints * 5 + totalDrainPoints * 4);
  const floorDrainPcs = bathroomCount + washingYardCount;

  const pipeUnitPrice = pipeTypeWater === 'ppr_green' ? 240 : pipeTypeWater === 'pvc_blue_13.5' ? 140 : 105;
  const pipeMaterialTotal = 
    (coldWaterPipePipes4m * pipeUnitPrice) +
    (wasteWaterPipes4m * 185) +
    (soilPipes4m * 340) +
    (ventPipes4m * 135) +
    (fittingsEstimatePcs * 35) +
    (floorDrainPcs * 180);

  const septicPrice = septicTankLiters === 2000 ? 8900 : septicTankLiters === 1600 ? 7400 : 5800;
  const greasePrice = greaseTrapLiters >= 100 ? 3900 : greaseTrapLiters >= 50 ? 2800 : 1650;

  let pumpTankCost = 0;
  if (includeWaterPumpAndTank) {
    const tankPrice = waterTankLiters === 2000 ? 7200 : waterTankLiters === 1500 ? 5900 : 4800;
    const pumpPrice = waterPumpWatt >= 250 ? 6900 : 5400;
    pumpTankCost = tankPrice + pumpPrice + 1200;
  }

  const totalMaterialCost = Math.round(pipeMaterialTotal + septicPrice + greasePrice + pumpTankCost);
  const totalLaborCost = Math.round(
    (bathroomCount * 3500) + 
    (kitchenCount * 1800) + 
    (washingYardCount * 1200) + 
    2500 + 
    (includeWaterPumpAndTank ? 2000 : 0)
  );

  return {
    coldWaterPipePipes4m,
    wasteWaterPipes4m,
    soilPipes4m,
    ventPipes4m,
    fittingsEstimatePcs,
    septicTankQty: 1,
    greaseTrapQty: Math.max(1, kitchenCount),
    waterTankQty: includeWaterPumpAndTank ? 1 : 0,
    waterPumpQty: includeWaterPumpAndTank ? 1 : 0,
    floorDrainPcs,
    totalMaterialCost,
    totalLaborCost
  };
}

export function calculateElectricalSystem(circuits: ElectricalCircuitConfig[]): ElectricalCalculationResult {
  const wireAccumulator: Record<string, {
    wireSize: WireCrossSection;
    wireType: WireType;
    netLengthM: number;
    points: number;
  }> = {};

  let totalConduitLengthM = 0;
  let totalJunctionBoxes = 0;
  let rcboCount = 0;
  let totalBreakerBranches = 0;
  const breakerMap: Record<number, number> = {};

  circuits.forEach(circuit => {
    const { pointsCount, avgDistanceM, wireType, phaseWiresSize, groundWireSize, breakerRatingA, conduitType } = circuit;
    const runDistanceM = pointsCount * avgDistanceM;
    const phaseCores = 2;
    const phaseTotalM = runDistanceM * phaseCores;

    const phaseKey = `${wireType}_${phaseWiresSize}`;
    if (!wireAccumulator[phaseKey]) {
      wireAccumulator[phaseKey] = {
        wireSize: phaseWiresSize,
        wireType,
        netLengthM: 0,
        points: 0
      };
    }
    wireAccumulator[phaseKey].netLengthM += phaseTotalM;
    wireAccumulator[phaseKey].points += pointsCount;

    if (groundWireSize) {
      const groundKey = `${wireType}_${groundWireSize}_G`;
      if (!wireAccumulator[groundKey]) {
        wireAccumulator[groundKey] = {
          wireSize: groundWireSize,
          wireType,
          netLengthM: 0,
          points: 0
        };
      }
      wireAccumulator[groundKey].netLengthM += runDistanceM;
      wireAccumulator[groundKey].points += pointsCount;
    }

    if (conduitType !== 'none' && conduitType !== 'clip_nail') {
      totalConduitLengthM += runDistanceM;
      totalJunctionBoxes += Math.ceil(pointsCount * 1.2);
    }

    if (circuit.circuitType.includes('water_heater') || circuit.name.includes('น้ำอุ่น') || circuit.name.includes('ปั๊มน้ำ')) {
      rcboCount += pointsCount;
    }

    breakerMap[breakerRatingA] = (breakerMap[breakerRatingA] || 0) + Math.ceil(pointsCount / (circuit.circuitType === 'lighting' ? 12 : circuit.circuitType === 'receptacle' ? 8 : 1));
    totalBreakerBranches += 1;
  });

  const wireSummary = Object.values(wireAccumulator).map(item => {
    const spec = WIRE_PRICE_STANDARDS[item.wireSize];
    const wastePercent = 10;
    const totalOrderM = Math.ceil(item.netLengthM * (1 + wastePercent / 100));
    const coils100m = Math.ceil(totalOrderM / 100);
    const estPricePerM = item.wireType === 'THW' ? spec.thwPricePerM : item.wireType === 'NYY' ? spec.nyyPricePerM : spec.vafPricePerM;
    const totalCost = totalOrderM * estPricePerM;

    return {
      wireSize: item.wireSize,
      wireType: item.wireType,
      totalLengthM: Math.round(item.netLengthM),
      wastePercent,
      totalOrderM,
      coils100m,
      estPricePerM,
      totalCost,
      standardPurpose: spec.purposeTh
    };
  });

  const conduitPipes3m = Math.ceil(totalConduitLengthM / 2.92);
  const conduitCost = (conduitPipes3m * 48) + (totalJunctionBoxes * 35);

  const neededSlots = Object.values(breakerMap).reduce((a, b) => a + b, 0) + 2;
  let recommendedSlots = 6;
  if (neededSlots > 14) recommendedSlots = 16;
  else if (neededSlots > 12) recommendedSlots = 14;
  else if (neededSlots > 10) recommendedSlots = 12;
  else if (neededSlots > 8) recommendedSlots = 10;
  else if (neededSlots > 6) recommendedSlots = 8;

  const mainFeeder = circuits.find(c => c.circuitType === 'main_feeder');
  const mainBreakerAmp = mainFeeder?.breakerRatingA || 50;

  const branchBreakers = Object.entries(breakerMap).map(([amp, count]) => ({
    amp: parseInt(amp),
    count
  }));

  const totalWireMatCost = wireSummary.reduce((acc, cur) => acc + cur.totalCost, 0);
  const panelCost = 3500 + (recommendedSlots * 180) + (rcboCount * 650);
  const totalMaterialCost = Math.round(totalWireMatCost + conduitCost + panelCost);

  const totalWiresMeters = wireSummary.reduce((a, b) => a + b.totalOrderM, 0);
  const totalLaborCost = Math.round((totalWiresMeters * 7.5) + (circuits.reduce((a, b) => a + b.pointsCount, 0) * 120));

  return {
    wireSummary,
    conduitSummary: {
      conduitType: 'ท่อร้อยสาย uPVC สีขาว Ø 16-20 มม. (มอก.)',
      totalLengthM: Math.round(totalConduitLengthM),
      conduitPipes3m,
      fittingJunctionBoxes: totalJunctionBoxes,
      estCost: conduitCost
    },
    panelSummary: {
      recommendedSlots,
      mainBreakerAmp,
      rcboCount,
      branchBreakers,
      groundRodRequired: true
    },
    totalMaterialCost,
    totalLaborCost
  };
}

export function generateSiteMaterialsProcurementList(
  boqItems: BOQItem[],
  houseAreaSqm: number,
  milestones: PaymentMilestone[] = []
): SiteMaterialItem[] {
  const materials: SiteMaterialItem[] = [];

  boqItems.forEach((item, index) => {
    if (item.materialUnitPrice <= 0) return;

    const wastePercent = typeof item.wastePercent === 'number' ? item.wastePercent : 0;
    const wasteMult = 1 + (wastePercent / 100);
    const exactOrderQty = item.quantity * wasteMult;
    if (exactOrderQty <= 0) return;
    const calculatedOrderQty = Math.round(exactOrderQty * 10) / 10;
    const lineTotal = Math.round(exactOrderQty * item.materialUnitPrice);

    const nameLower = item.name.toLowerCase();
    const specLower = item.spec.toLowerCase();

    const milestoneInfo = getMilestoneForCategory(item.category, milestones);
    const milestoneNumber = item.milestoneNumber || milestoneInfo.milestoneNumber;
    const milestoneTitle = milestoneInfo.milestoneTitle;
    const priorityPhase = `phase_${milestoneNumber}`;

    // 🌟 หมวดหลังคา: หากเป็นเหล็กรูปพรรณที่มีหน่วยเป็น ท่อน หรือ เส้น ให้คงจำนวนจริงตาม BOQ 100%
    if (item.category === 'roof') {
      if (item.unit === 'ท่อน' || item.unit === 'เส้น') {
        const barsCount = Math.ceil(exactOrderQty);
        materials.push({
          id: `mat-proc-${item.id}`,
          materialGroup: 'steel_rebar',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: barsCount,
          unit: 'ท่อน (ยาว 6.00 ม.)',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งเหล็ก มอก. ยาว 6.00 ม. เข้าหน้างานพร้อมทาสีกันสนิม 2 เที่ยว'
        });
        return;
      }

      // หากเป็นเหล็กเหมาเป็น กิโลกรัม (กก.) จาก Wizard / BOQ มาตรฐาน (ต้องเช็กก่อน 'หลังคา')
      if (item.unit === 'กก.' || item.unit === 'กิโลกรัม') {
        const totalKg = exactOrderQty;
        const cBars = Math.ceil((totalKg * 0.60) / 24.3);
        const boxBars = Math.ceil((totalKg * 0.25) / 30.5);
        const purlinBars = Math.ceil((totalKg * 0.15) / 9.5);
        const totalBars = cBars + boxBars + purlinBars;

        materials.push({
          id: `mat-proc-${item.id}`,
          materialGroup: 'steel_rebar',
          name: 'เหล็กโครงหลังคาแปรรูป (เหล็กซี C100, เหล็กกล่อง 100x50, แปโอเมก้า)',
          spec: `สั่งเป็นเส้นยาว 6.0 ม. รวม ${totalBars} เส้น: เหล็กซี C100=${cBars} เส้น | เหล็กกล่อง=${boxBars} เส้น | แป=${purlinBars} เส้น (รวม ${Math.round(totalKg).toLocaleString()} กก.)`,
          netQuantity: Math.round(item.quantity),
          wastePercent,
          orderQuantity: totalBars,
          unit: 'เส้น (ท่อนละ 6ม.)',
          unitPriceEstimate: Math.round(lineTotal / Math.max(1, totalBars)),
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งเหล็ก มอก. ยาว 6.00 ม. เข้าหน้างานพร้อมสีกันสนิม 2 ถัง'
        });
        return;
      }

      // หากเป็นวัสดุมุงหลังคา (แผ่นกระเบื้อง หรือ เมทัลชีท)
      if (nameLower.includes('กระเบื้อง') || nameLower.includes('เมทัลชีท') || nameLower.includes('หลังคา') || item.unit === 'แผ่น') {
        const orderPieces = Math.ceil(exactOrderQty);
        materials.push({
          id: `mat-proc-${item.id}`,
          materialGroup: 'roof_finishes',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: orderPieces,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ตรวจสอบเฉดสีและ LOT เดียวกัน พร้อมอุปกรณ์ยึดและครอบ'
        });
        return;
      }
    }

    // 🌟 หมวดงานผนังก่อฉาบ & เสาเอ็น-คานทับหลัง: แยกสั่งปูนเป็นกระสอบ (ก่อ / เททับหลัง / ฉาบ), ทรายหยาบ (ก่อ + ทับหลัง) เป็นคิว, และทรายละเอียด (ฉาบ) เป็นคิว
    if (item.category === 'masonry_wall') {
      if (exactOrderQty <= 0) return;
      const priceRatio = (item.baseMaterialUnitPrice && item.baseMaterialUnitPrice > 0 && item.materialUnitPrice > 0)
        ? (item.materialUnitPrice / item.baseMaterialUnitPrice)
        : 1.0;

      // 1) งานเสาเอ็น & คานทับหลัง คสล.
      if (nameLower.includes('เสาเอ็น') || nameLower.includes('ทับหลัง')) {
        const lintelOrderM = exactOrderQty;
        const concreteCuM = Math.max(0.05, lintelOrderM * 0.01);
        const lintelCementBags = Math.max(1, Math.ceil(concreteCuM * 7));
        const lintelSandCuM = Math.max(0.05, Math.round(concreteCuM * 0.5 * 100) / 100);
        const lintelRockCuM = Math.max(0.05, Math.round(concreteCuM * 0.85 * 100) / 100);
        const rebarBars = Math.max(1, Math.ceil((lintelOrderM * 2) / 10));

        const estBagPrice = Math.round(155 * priceRatio);
        const estSandPrice = Math.round(450 * priceRatio);
        const estRockPrice = Math.round(520 * priceRatio);
        const estRebarPrice = Math.round(145 * priceRatio);

        materials.push({
          id: `mat-proc-lintel-cement-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ปูนซีเมนต์สำหรับเทเสาเอ็น-คานทับหลัง คสล. (กระสอบ 50 กก.)',
          spec: `จาก${item.name} ยาว ${item.quantity} ม. (คอนกรีต ~${(Math.round(concreteCuM * 100) / 100)} คิว ใช้ปูน ~7 กระสอบ/คิว)`,
          netQuantity: Math.max(1, Math.round(item.quantity * 0.01 * 7)),
          wastePercent,
          orderQuantity: lintelCementBags,
          unit: 'กระสอบ',
          unitPriceEstimate: estBagPrice,
          totalEstimatedCost: Math.round(lintelCementBags * estBagPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ปูนซีเมนต์ปอร์ตแลนด์ผสมคอนกรีต (เช่น ตราเสือปอร์ตแลนด์/อินทรีแดง) สำหรับเทเสาเอ็น-ทับหลัง'
        });

        materials.push({
          id: `mat-proc-lintel-sand-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ทรายหยาบสำหรับงานก่ออิฐและเทเสาเอ็น-ทับหลัง',
          spec: `ส่วนเทเสาเอ็น-ทับหลัง (${item.name} ยาว ${item.quantity} ม. ใช้ทรายหยาบ ~0.5 คิว/คิวคอนกรีต)`,
          netQuantity: Math.round(item.quantity * 0.01 * 0.5 * 100) / 100,
          wastePercent,
          orderQuantity: lintelSandCuM,
          unit: 'ลบ.ม. (คิว)',
          unitPriceEstimate: estSandPrice,
          totalEstimatedCost: Math.round(lintelSandCuM * estSandPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งเป็นทรายหยาบเม็ดคมสะอาด สำหรับงานเทเสาเอ็น-ทับหลัง และผสมปูนก่ออิฐ'
        });

        materials.push({
          id: `mat-proc-lintel-rock-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'หินก่อสร้าง (หิน 3/4") สำหรับเทเสาเอ็น-ทับหลัง',
          spec: `จาก${item.name} ยาว ${item.quantity} ม. (คอนกรีต ~${(Math.round(concreteCuM * 100) / 100)} คิว ใช้หิน ~0.85 คิว/คิวคอนกรีต)`,
          netQuantity: Math.round(item.quantity * 0.01 * 0.85 * 100) / 100,
          wastePercent,
          orderQuantity: lintelRockCuM,
          unit: 'ลบ.ม. (คิว)',
          unitPriceEstimate: estRockPrice,
          totalEstimatedCost: Math.round(lintelRockCuM * estRockPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'หินย่อยเบอร์ 3/4 นิ้ว (หินเกล็ดเล็กเหมาะสำหรับหล่อเสาเอ็น-คานทับหลังขนาด 10x10 ซม.)'
        });

        materials.push({
          id: `mat-proc-lintel-rebar-${item.id}-${index}`,
          materialGroup: 'steel_rebar',
          name: 'เหล็กแกนเสาเอ็น-ทับหลัง (RB9 / DB12 ยาว 10 ม.)',
          spec: `จาก${item.name} ยาว ${item.quantity} ม. เสริมเหล็กแกน 2 เส้นตลอดแนว (~${rebarBars} เส้น)`,
          netQuantity: Math.ceil((item.quantity * 2) / 10),
          wastePercent,
          orderQuantity: rebarBars,
          unit: 'เส้น (ยาว 10ม.)',
          unitPriceEstimate: estRebarPrice,
          totalEstimatedCost: Math.round(rebarBars * estRebarPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งพร้อมเหล็กปลอก RB6 และลวดผูกเหล็กสำหรับดัดผูกเสาเอ็น-ทับหลัง'
        });
        return;
      }

      // 2) งานฉาบปูนผนัง (รองรับทั้งปูนฉาบผสมทรายละเอียดเป็นคิว และปูนฉาบสำเร็จรูปมอร์ตาร์)
      if (nameLower.includes('ฉาบ')) {
        const plasterOrderSqm = exactOrderQty;
        if (plasterOrderSqm <= 0) return;

        const isPremixedPlaster =
          nameLower.includes('สำเร็จรูป') ||
          nameLower.includes('มอร์ตาร์') ||
          specLower.includes('ไม่ต้องใช้ทราย');

        if (isPremixedPlaster) {
          const premixedBags = Math.max(1, Math.ceil(plasterOrderSqm / 2.6));
          const estPremixedPrice = Math.round(125 * priceRatio);

          materials.push({
            id: `mat-proc-plaster-premixed-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: 'ปูนฉาบสำเร็จรูป (มอร์ตาร์ กระสอบ 50 กก.)',
            spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (เผื่อ ${wastePercent}% = ${Math.round(plasterOrderSqm)} ตร.ม. ~2.6 ตร.ม./กระสอบ ไม่ต้องผสมทราย)`,
            netQuantity: Math.max(1, Math.ceil(item.quantity / 2.6)),
            wastePercent,
            orderQuantity: premixedBags,
            unit: 'กระสอบ',
            unitPriceEstimate: estPremixedPrice,
            totalEstimatedCost: Math.round(premixedBags * estPremixedPrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'ปูนฉาบสำเร็จรูป (เช่น เสือมอร์ตาร์ฉาบทั่วไป/ฉาบมวลเบา) ผสมน้ำฉาบได้ทันที ไม่ต้องสั่งทรายละเอียด'
          });
          return;
        }

        const plasterBags = Math.max(1, Math.ceil(plasterOrderSqm / 5.5));
        const fineSandCuM = Math.max(0.1, Math.round(plasterOrderSqm * 0.018 * 100) / 100);
        const estPlasterBagPrice = Math.round(138 * priceRatio);
        const estFineSandPrice = Math.round(480 * priceRatio);

        materials.push({
          id: `mat-proc-plaster-cement-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ปูนซีเมนต์สำหรับงานฉาบผนัง (กระสอบ 50 กก.)',
          spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (เผื่อ ${wastePercent}% = ${Math.round(plasterOrderSqm)} ตร.ม. ~5.5 ตร.ม./กระสอบ)`,
          netQuantity: Math.max(1, Math.ceil(item.quantity / 5.5)),
          wastePercent,
          orderQuantity: plasterBags,
          unit: 'กระสอบ',
          unitPriceEstimate: estPlasterBagPrice,
          totalEstimatedCost: Math.round(plasterBags * estPlasterBagPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ปูนซีเมนต์ผสมสำหรับงานฉาบ (เช่น ตราเสือซีเมนต์ผสม/อินทรีเขียว) ใช้ผสมทรายละเอียดฉาบเรียบ หนา 1.5 ซม.'
        });

        materials.push({
          id: `mat-proc-plaster-finesand-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ทรายละเอียดสำหรับงานฉาบผนัง',
          spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (หนา 1.5 ซม. + เผื่อร่อนตะแกรง ~0.018 คิว/ตร.ม.)`,
          netQuantity: Math.round(item.quantity * 0.018 * 100) / 100,
          wastePercent,
          orderQuantity: fineSandCuM,
          unit: 'ลบ.ม. (คิว)',
          unitPriceEstimate: estFineSandPrice,
          totalEstimatedCost: Math.round(fineSandCuM * estFineSandPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งเป็นทรายละเอียดสำหรับงานฉาบ (ร่อนตะแกรงละเอียดก่อนฉาบ) แยกกองจากทรายหยาบ'
        });
        return;
      }

      // 3) งานก่อผนังอิฐ (ก้อนอิฐ + ปูนก่อเป็นกระสอบ + ทรายหยาบสำหรับงานก่อเป็นคิว)
      if (nameLower.includes('ก่อ') || nameLower.includes('อิฐ') || nameLower.includes('บล็อก')) {
        const wallOrderSqm = exactOrderQty;
        if (wallOrderSqm <= 0) return;

        const isAac = nameLower.includes('มวลเบา') || nameLower.includes('aac');
        const isRed = !isAac && (nameLower.includes('อิฐแดง') || nameLower.includes('อิฐมอญ'));

        if (isAac) {
          const isThick10cm = nameLower.includes('10') || specLower.includes('10');
          const bricksCount = Math.ceil(wallOrderSqm * 8.8);
          const glueBags = Math.max(1, Math.ceil(wallOrderSqm * (isThick10cm ? 0.055 : 0.045)));
          const estBrickPrice = Math.round((isThick10cm ? 32 : 24) * priceRatio);
          const estGluePrice = Math.round(145 * priceRatio);

          materials.push({
            id: `mat-proc-aac-brick-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: isThick10cm ? 'อิฐมวลเบา AAC 20x60x10 ซม. (G4)' : 'อิฐมวลเบา AAC 20x60x7.5 ซม. (G4)',
            spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (8.8 ก้อน/ตร.ม. รวมเผื่อ ${wastePercent}% = ${bricksCount.toLocaleString()} ก้อน)`,
            netQuantity: Math.ceil(item.quantity * 8.8),
            wastePercent,
            orderQuantity: bricksCount,
            unit: 'ก้อน',
            unitPriceEstimate: estBrickPrice,
            totalEstimatedCost: Math.round(bricksCount * estBrickPrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'จัดส่งเป็นพาเลท พร้อมคานวางยกไม่ให้ชื้นและเหล็กหนวดกุ้งยึดเสาทุก 2 ชั้น'
          });

          materials.push({
            id: `mat-proc-aac-mortar-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: 'ปูนกาวสำหรับก่ออิฐมวลเบา (กระสอบ 50 กก.)',
            spec: `สำหรับก่อ${item.name} (${item.quantity} ตร.ม.) ปูก่อบาง 2-3 มม.`,
            netQuantity: Math.max(1, Math.ceil(item.quantity * (isThick10cm ? 0.055 : 0.045))),
            wastePercent,
            orderQuantity: glueBags,
            unit: 'กระสอบ',
            unitPriceEstimate: estGluePrice,
            totalEstimatedCost: Math.round(glueBags * estGluePrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'ปูนกาวมวลเบาสำเร็จรูป ผสมน้ำก่อได้ทันที (ไม่ต้องผสมทรายหยาบ)'
          });
          return;
        }

        if (isRed) {
          const isDoubleWall = nameLower.includes('2 ชั้น') || nameLower.includes('เต็มแผ่น') || nameLower.includes('15');
          const brickRate = isDoubleWall ? 265 : 135;
          const mortarRate = isDoubleWall ? 0.62 : 0.32;
          const sandRate = isDoubleWall ? 0.085 : 0.045;

          const bricksCount = Math.ceil(wallOrderSqm * brickRate);
          const mortarBags = Math.max(1, Math.ceil(wallOrderSqm * mortarRate));
          const coarseSandCuM = Math.max(0.1, Math.round(wallOrderSqm * sandRate * 100) / 100);

          const estBrickPrice = Math.round(1.35 * priceRatio);
          const estMortarPrice = Math.round(145 * priceRatio);
          const estSandPrice = Math.round(450 * priceRatio);

          materials.push({
            id: `mat-proc-red-brick-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: isDoubleWall ? 'อิฐมอญ/อิฐแดง 2 รู (สำหรับก่อ 2 ชั้นเต็มแผ่น)' : 'อิฐมอญ/อิฐแดง 2 รู มาตรฐาน',
            spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (${brickRate} ก้อน/ตร.ม. รวมเผื่อ ${wastePercent}% = ${bricksCount.toLocaleString()} ก้อน)`,
            netQuantity: Math.ceil(item.quantity * brickRate),
            wastePercent,
            orderQuantity: bricksCount,
            unit: 'ก้อน',
            unitPriceEstimate: estBrickPrice,
            totalEstimatedCost: Math.round(bricksCount * estBrickPrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'รดน้ำอิฐมอญให้ชุ่มก่อนก่อทุกครั้งเพื่อไม่ให้ดูดน้ำปูนก่อ'
          });

          materials.push({
            id: `mat-proc-masonry-cement-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: 'ปูนซีเมนต์สำหรับงานก่ออิฐ (กระสอบ 50 กก.)',
            spec: `สำหรับก่อ${item.name} (${item.quantity} ตร.ม. อัตรา ${mortarRate} กระสอบ/ตร.ม.)`,
            netQuantity: Math.max(1, Math.ceil(item.quantity * mortarRate)),
            wastePercent,
            orderQuantity: mortarBags,
            unit: 'กระสอบ',
            unitPriceEstimate: estMortarPrice,
            totalEstimatedCost: Math.round(mortarBags * estMortarPrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'ปูนซีเมนต์ผสมสำหรับงานก่ออิฐมอญ/อิฐบล็อก (ผสมทรายหยาบอัตราส่วน 1:3)'
          });

          materials.push({
            id: `mat-proc-masonry-coarsesand-${item.id}-${index}`,
            materialGroup: 'masonry_brick',
            name: 'ทรายหยาบสำหรับงานก่ออิฐและเทเสาเอ็น-ทับหลัง',
            spec: `ส่วนก่ออิฐ (${item.name} ${item.quantity} ตร.ม. อัตรา ${sandRate} คิว/ตร.ม.)`,
            netQuantity: Math.round(item.quantity * sandRate * 100) / 100,
            wastePercent,
            orderQuantity: coarseSandCuM,
            unit: 'ลบ.ม. (คิว)',
            unitPriceEstimate: estSandPrice,
            totalEstimatedCost: Math.round(coarseSandCuM * estSandPrice),
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'สั่งเป็นทรายหยาบเม็ดคมสะอาด สำหรับผสมปูนก่ออิฐและเทเสาเอ็น-ทับหลัง'
          });
          return;
        }

        const isThick9cm = nameLower.includes('9') || specLower.includes('9');
        const mortarRate = isThick9cm ? 0.22 : 0.18;
        const sandRate = isThick9cm ? 0.038 : 0.032;

        const blocksCount = Math.ceil(wallOrderSqm * 13.2);
        const mortarBags = Math.max(1, Math.ceil(wallOrderSqm * mortarRate));
        const coarseSandCuM = Math.max(0.1, Math.round(wallOrderSqm * sandRate * 100) / 100);

        const estBlockPrice = Math.round((isThick9cm ? 9.5 : 7.5) * priceRatio);
        const estMortarPrice = Math.round(145 * priceRatio);
        const estSandPrice = Math.round(450 * priceRatio);

        materials.push({
          id: `mat-proc-cblock-brick-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: isThick9cm ? 'คอนกรีตบล็อก 9x19x39 ซม. (มอก.)' : 'คอนกรีตบล็อก 7x19x39 ซม. (มอก.)',
          spec: `${item.name} พื้นที่ ${item.quantity} ตร.ม. (13.2 ก้อน/ตร.ม. รวมเผื่อ ${wastePercent}% = ${blocksCount.toLocaleString()} ก้อน)`,
          netQuantity: Math.ceil(item.quantity * 13.2),
          wastePercent,
          orderQuantity: blocksCount,
          unit: 'ก้อน',
          unitPriceEstimate: estBlockPrice,
          totalEstimatedCost: Math.round(blocksCount * estBlockPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'เลือกคอนกรีตบล็อกเนื้อแน่น มอก. ไม่บิ่นแตกมุม'
        });

        materials.push({
          id: `mat-proc-masonry-cement-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ปูนซีเมนต์สำหรับงานก่ออิฐ (กระสอบ 50 กก.)',
          spec: `สำหรับก่อ${item.name} (${item.quantity} ตร.ม. อัตรา ${mortarRate} กระสอบ/ตร.ม.)`,
          netQuantity: Math.max(1, Math.ceil(item.quantity * mortarRate)),
          wastePercent,
          orderQuantity: mortarBags,
          unit: 'กระสอบ',
          unitPriceEstimate: estMortarPrice,
          totalEstimatedCost: Math.round(mortarBags * estMortarPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ปูนซีเมนต์ผสมสำหรับงานก่ออิฐมอญ/อิฐบล็อก (ผสมทรายหยาบอัตราส่วน 1:3)'
        });

        materials.push({
          id: `mat-proc-masonry-coarsesand-${item.id}-${index}`,
          materialGroup: 'masonry_brick',
          name: 'ทรายหยาบสำหรับงานก่ออิฐและเทเสาเอ็น-ทับหลัง',
          spec: `ส่วนก่ออิฐ (${item.name} ${item.quantity} ตร.ม. อัตรา ${sandRate} คิว/ตร.ม.)`,
          netQuantity: Math.round(item.quantity * sandRate * 100) / 100,
          wastePercent,
          orderQuantity: coarseSandCuM,
          unit: 'ลบ.ม. (คิว)',
          unitPriceEstimate: estSandPrice,
          totalEstimatedCost: Math.round(coarseSandCuM * estSandPrice),
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งเป็นทรายหยาบเม็ดคมสะอาด สำหรับผสมปูนก่ออิฐและเทเสาเอ็น-ทับหลัง'
        });
        return;
      }
    }

    if (((nameLower.includes('กระเบื้อง') && item.category !== 'roof' && item.unit !== 'ขั้น' && !nameLower.includes('ขั้นบันได')) || nameLower.includes('แกรนิตโต้') || nameLower.includes('พอร์ซเลน') || (item.category === 'finishes' && nameLower.includes('tile')))) {
      let sqmPerBox = 1.0;
      let piecesPerBox = 11;
      let tileDimStr = 'ทั่วไป';

      if (nameLower.includes('60x60') || specLower.includes('60x60') || nameLower.includes('แกรนิตโต้') || nameLower.includes('พอร์ซเลน')) {
        sqmPerBox = 1.44;
        piecesPerBox = 4;
        tileDimStr = '60x60 ซม. (4 แผ่น/กล่อง = 1.44 ตร.ม.)';
      } else if (nameLower.includes('30x60') || specLower.includes('30x60')) {
        sqmPerBox = 1.44;
        piecesPerBox = 8;
        tileDimStr = '30x60 ซม. (8 แผ่น/กล่อง = 1.44 ตร.ม.)';
      } else if (nameLower.includes('30x30') || specLower.includes('30x30') || nameLower.includes('12"x12"')) {
        sqmPerBox = 1.00;
        piecesPerBox = 11;
        tileDimStr = '30x30 ซม. (11 แผ่น/กล่อง = 1.00 ตร.ม.)';
      } else if (nameLower.includes('40x40') || specLower.includes('40x40') || nameLower.includes('16"x16"')) {
        sqmPerBox = 1.00;
        piecesPerBox = 6;
        tileDimStr = '40x40 ซม. (6 แผ่น/กล่อง = 0.96 ตร.ม.)';
      } else if (nameLower.includes('ซับเวย์') || specLower.includes('ซับเวย์') || nameLower.includes('10x20') || nameLower.includes('10x30')) {
        sqmPerBox = 1.00;
        piecesPerBox = 50;
        tileDimStr = 'Subway Tile (1.00 ตร.ม./กล่อง)';
      } else if (nameLower.includes('ลายไม้') || specLower.includes('15x60') || specLower.includes('20x100')) {
        sqmPerBox = 1.20;
        piecesPerBox = 8;
        tileDimStr = 'ลายไม้ (1.20 ตร.ม./กล่อง)';
      } else {
        sqmPerBox = 1.00;
        tileDimStr = '1.00 ตร.ม./กล่อง';
      }

      const totalBoxes = Math.ceil(exactOrderQty / sqmPerBox);
      const approxTotalPieces = totalBoxes * piecesPerBox;
      const adhesiveBags20kg = Math.ceil(exactOrderQty / 4.5);
      const groutBags1kg = Math.ceil(exactOrderQty / 4.0);

      materials.push({
        id: `mat-proc-tile-${item.id}-${index}`,
        materialGroup: 'tiles_finishes',
        name: item.name,
        spec: `${item.spec} [ขนาด ${tileDimStr}] ต้องปูสุทธิ ${item.quantity} ตร.ม. + เผื่อตัดเศษ ${wastePercent}% = ${Math.round(exactOrderQty * 10) / 10} ตร.ม. (ต้องสั่งจริง ${totalBoxes} กล่อง ~${approxTotalPieces} แผ่น)`,
        netQuantity: Math.round(item.quantity * 10) / 10,
        wastePercent,
        orderQuantity: totalBoxes,
        unit: `กล่อง (~${Math.round(totalBoxes * sqmPerBox * 10) / 10} ตร.ม.)`,
        unitPriceEstimate: Math.round(item.materialUnitPrice * sqmPerBox),
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: `สั่ง ${totalBoxes} กล่อง (เช็คเฉดสี/LOT เดียวกันกันสีเพี้ยน) + ต้องใช้ปูนกาว ~${adhesiveBags20kg} ถุง(20กก.) + กาวยาแนวกันรา ~${groutBags1kg} ถุง(1กก.)`
      });
      return;
    }

    if (item.category === 'electrical') {
      // 1) ท่อร้อยสายไฟ (ต้องเช็กก่อน 'สายไฟ' เพราะคำว่า 'ท่อร้อยสายไฟ' มีคำว่า 'สายไฟ' อยู่ด้วย)
      if ((nameLower.includes('ท่อร้อยสาย') || nameLower.includes('conduit') || (nameLower.includes('upvc') && nameLower.includes('ท่อ'))) && item.unit !== 'จุด') {
        const isMeterUnit = item.unit === 'ม.' || item.unit === 'เมตร';
        const isPipeUnit = item.unit === 'ท่อน' || item.unit === 'เส้น';
        const pipes = isMeterUnit ? Math.ceil(exactOrderQty / 2.92) : Math.ceil(exactOrderQty);
        const unitLabel = (isMeterUnit || isPipeUnit) ? 'ท่อน (ยาว 2.92 ม.)' : item.unit;
        const unitPriceEst = isMeterUnit ? Math.round(item.materialUnitPrice * 2.92) : item.materialUnitPrice;
        const pipeSpec = isMeterUnit
          ? `${item.spec} (ความยาว ${Math.round(item.quantity)} ม. + เผื่อ ${wastePercent}% = ${Math.round(exactOrderQty)} ม. ~ สั่ง ${pipes} ท่อน @ 2.92 ม.)`
          : item.spec;

        materials.push({
          id: `mat-proc-conduit-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: pipeSpec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: pipes,
          unit: unitLabel,
          unitPriceEstimate: unitPriceEst,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ท่อ uPVC ขาวดัดเย็น พร้อมกาวประสานท่อ คอนเน็กเตอร์ และบ็อกซ์พักสาย'
        });
        return;
      }

      // 2) สายไฟ (แปลงเป็นขด 100 ม. เฉพาะเมื่อหน่วย BOQ เป็นเมตร)
      if (nameLower.includes('สายไฟ') || nameLower.includes('thw') || nameLower.includes('vaf') || nameLower.includes('nyy')) {
        const isMeterUnit = item.unit === 'ม.' || item.unit === 'เมตร';
        const isCoilUnit = item.unit === 'ขด' || item.unit === 'ม้วน';

        if (isMeterUnit) {
          const coils100m = Math.ceil(exactOrderQty / 100);
          materials.push({
            id: `mat-proc-wire-${item.id}-${index}`,
            materialGroup: 'mep_fixtures',
            name: item.name,
            spec: `${item.spec} (ความยาว ${Math.round(item.quantity)} ม. + เผื่อเลี้ยว ${wastePercent}% = ${Math.round(exactOrderQty)} ม. ~ สั่ง ${coils100m} ขด)`,
            netQuantity: Math.round(item.quantity),
            wastePercent,
            orderQuantity: coils100m,
            unit: 'ขด (ม้วนละ 100 ม.)',
            unitPriceEstimate: Math.round(item.materialUnitPrice * 100),
            totalEstimatedCost: lineTotal,
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'สั่งเป็นขด 100 ม. แบรนด์มาตรฐาน มอก. 11-2553 ร้อยท่อก่อนฉาบปูน'
          });
          return;
        }

        const orderQty = Math.ceil(exactOrderQty);
        materials.push({
          id: `mat-proc-wire-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: orderQty,
          unit: isCoilUnit ? 'ขด (ม้วนละ 100 ม.)' : item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: isCoilUnit
            ? 'สั่งเป็นขด 100 ม. แบรนด์มาตรฐาน มอก. 11-2553 ร้อยท่อก่อนฉาบปูน'
            : 'เดินสายไฟมาตรฐาน มอก. 11-2553 ร้อยท่อก่อนฉาบปูนและทดสอบฉนวนก่อนจ่ายไฟ'
        });
        return;
      }

      if (nameLower.includes('ตู้คอนซูเมอร์') || nameLower.includes('ตู้ควบคุม') || nameLower.includes('เบรกเกอร์') || nameLower.includes('consumer')) {
        materials.push({
          id: `mat-proc-panel-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent: 0,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit || 'ชุด',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'พร้อมเมนเบรกเกอร์ RCBO กันดูด และแท่งกราวด์ทองแดง 5/8" x 2.40 ม.'
        });
        return;
      }

      if (nameLower.includes('สวิตช์') || nameLower.includes('ปลั๊ก') || nameLower.includes('โคมไฟ') || nameLower.includes('เต้ารับ') || nameLower.includes('ดาวน์ไลท์') || nameLower.includes('หลักดิน') || nameLower.includes('กราวด์')) {
        materials.push({
          id: `mat-proc-elec-fixture-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ติดตั้งหน้ากากและดวงโคมหลังงานทาสีเสร็จสิ้น'
        });
        return;
      }
    }

    if (item.category === 'sanitary') {
      // 1) ถังบำบัด / ถังดักไขมัน / ถังเก็บน้ำ / ปั๊มน้ำ (เช็กก่อนท่อ)
      if (nameLower.includes('ถังบำบัด') || nameLower.includes('ถังดักไขมัน') || nameLower.includes('ถังเก็บน้ำ') || nameLower.includes('ปั๊มน้ำ')) {
        materials.push({
          id: `mat-proc-san-septic-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent: 0,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit || 'ชุด',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: nameLower.includes('ถังบำบัด')
            ? 'ขุดฝังดินพร้อมเทคอนกรีตรองก้นหลุมหนา 15 ซม. เติมน้ำเต็มถังทันทีก่อนกลบดิน'
            : 'ติดตั้งบนฐานรองที่มั่นคงพร้อมวาล์วกันน้ำย้อนและทดสอบรั่วซึม'
        });
        return;
      }

      // 2) สุขภัณฑ์และอุปกรณ์ห้องน้ำ (เช็กก่อนท่อ เพื่อไม่ให้ 'อ่างล้างหน้า...พร้อมท่อน้ำทิ้ง' โดนจับเป็นชุดท่อ)
      if (
        nameLower.includes('สุขภัณฑ์') ||
        nameLower.includes('ชักโครก') ||
        nameLower.includes('โถ') ||
        nameLower.includes('อ่างล้างหน้า') ||
        nameLower.includes('สายฉีด') ||
        nameLower.includes('ฝักบัว') ||
        nameLower.includes('เรนชาวเวอร์') ||
        nameLower.includes('ฉากกั้น') ||
        nameLower.includes('อุปกรณ์ห้องน้ำ') ||
        nameLower.includes('ตะแกรง') ||
        nameLower.includes('floor drain') ||
        nameLower.includes('ก๊อก')
      ) {
        materials.push({
          id: `mat-proc-san-fixtures-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent: 0,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit || 'ชุด',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ติดตั้งโถสุขภัณฑ์ อ่างล้างหน้า ฝักบัว และอุปกรณ์หลังปูกระเบื้องเสร็จสิ้น 100%'
        });
        return;
      }

      // 3) งานท่อประปา / ท่อน้ำทิ้ง / ท่อโสโครก / ข้อต่อ (คงหน่วยท่อน/ชิ้น/ห้องจริงตาม BOQ)
      if (nameLower.includes('ท่อประปา') || nameLower.includes('ท่อน้ำ') || nameLower.includes('ท่อโสโครก') || nameLower.includes('ข้อต่อ') || specLower.includes('ppr') || specLower.includes('pvc')) {
        const isPipeUnit = item.unit === 'ท่อน' || item.unit === 'เส้น';
        const isMeterUnit = item.unit === 'ม.' || item.unit === 'เมตร';
        const isLumpSum = item.unit === 'งานเหมา' || item.unit === 'งาน';

        if (isPipeUnit || isMeterUnit) {
          const pipes = isMeterUnit ? Math.ceil(exactOrderQty / 4) : Math.ceil(exactOrderQty);
          const unitPriceEst = isMeterUnit ? Math.round(item.materialUnitPrice * 4) : item.materialUnitPrice;
          materials.push({
            id: `mat-proc-san-pipe-${item.id}-${index}`,
            materialGroup: 'mep_fixtures',
            name: item.name,
            spec: isMeterUnit
              ? `${item.spec} (ความยาว ${item.quantity} ม. ~ สั่ง ${pipes} ท่อน @ 4.00 ม.)`
              : item.spec,
            netQuantity: item.quantity,
            wastePercent,
            orderQuantity: pipes,
            unit: 'ท่อน (ยาว 4.00 ม.)',
            unitPriceEstimate: unitPriceEst,
            totalEstimatedCost: lineTotal,
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: 'เดินท่อฝังผนังและใต้คานก่อนเทพื้นและฉาบปูน พร้อมทดสอบแรงดันน้ำก่อนปิดผิว'
          });
          return;
        }

        const orderQty = isLumpSum ? Math.max(1, Math.ceil(item.quantity)) : Math.ceil(exactOrderQty);
        materials.push({
          id: `mat-proc-san-pipe-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: isLumpSum ? 'ชุดท่อประปา PPR & ท่อน้ำทิ้ง-สิ่งปฏิกูล PVC ตราช้าง มอก.' : item.name,
          spec: isLumpSum ? `${item.spec} พร้อมข้อต่อ บอลวาล์ว น้ำยาประสานท่อ และกิ๊บรัดก้ามปู` : item.spec,
          netQuantity: item.quantity,
          wastePercent: isLumpSum ? 0 : wastePercent,
          orderQuantity: orderQty,
          unit: isLumpSum ? 'ชุดงานระบบ' : item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'เดินท่อฝังผนังและใต้คานก่อนเทพื้นและฉาบปูน พร้อมทดสอบแรงดันน้ำก่อนปิดผิว'
        });
        return;
      }
    }

    if (item.category === 'decorations') {
      if (nameLower.includes('บัวพื้น') || nameLower.includes('บัวเชิงผนัง') || nameLower.includes('กันเปื้อน')) {
        const isMeterUnit = item.unit === 'ม.' || item.unit === 'เมตร';
        const pieceLengthM = 2.4;
        const piecesCount = isMeterUnit ? Math.ceil(exactOrderQty / pieceLengthM) : Math.ceil(exactOrderQty);
        materials.push({
          id: `mat-proc-skirting-${item.id}-${index}`,
          materialGroup: 'decorations',
          name: item.name,
          spec: isMeterUnit
            ? `${item.spec} (ความยาว ${item.quantity} ม. + เผื่อตัดมุม ${wastePercent}% ~ สั่งบัวแผ่นยาว 2.4ม. รวม ${piecesCount} ท่อน)`
            : item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: piecesCount,
          unit: isMeterUnit ? 'ท่อน (ยาว 2.4ม.)' : item.unit,
          unitPriceEstimate: isMeterUnit ? Math.round(item.materialUnitPrice * pieceLengthM) : item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ยึดด้วยกาวตะปู ยิงแด๊ปอะคริลิกขอบบนและตัดเข้ามุม 45 องศา'
        });
        return;
      }

      if (nameLower.includes('บัวปูน') || nameLower.includes('บัวหน้าต่าง') || nameLower.includes('บัวโฟม')) {
        const piecesCount = Math.ceil(exactOrderQty / 2.0);
        materials.push({
          id: `mat-proc-molding-${item.id}-${index}`,
          materialGroup: 'decorations',
          name: item.name,
          spec: `${item.spec} (ความยาวรวม ${item.quantity} ม. ~ ใช้บัวปูนสำเร็จรูปประมาณ ${piecesCount} ท่อน @ 2ม.)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: calculatedOrderQty,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ต้องกรีดทำร่องหยดน้ำ (Drip Line) ใต้บัวล่างเพื่อตัดทางน้ำฝน'
        });
        return;
      }

      if (nameLower.includes('หินกาบ') || nameLower.includes('หินธรรมชาติ') || nameLower.includes('หินเทียม')) {
        const adhesiveBags = Math.ceil(exactOrderQty / 3.5);
        materials.push({
          id: `mat-proc-stone-${item.id}-${index}`,
          materialGroup: 'decorations',
          name: item.name,
          spec: `${item.spec} (ใช้ปูนกาวปูหินแรงยึดสูง ~ ${adhesiveBags} ถุง 20กก. เคลือบน้ำยากันตะไคร่ 2 เที่ยว)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: calculatedOrderQty,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สกัดผิวปูนฉาบให้หยาบ (Chipping) ก่อนปูหินเพื่อป้องกันการหลุดร่อน'
        });
        return;
      }

      if (nameLower.includes('กรุ') || nameLower.includes('ระแนง') || nameLower.includes('ไม้ฝา') || nameLower.includes('แผ่นพีวีซี')) {
        materials.push({
          id: `mat-proc-cladding-${item.id}-${index}`,
          materialGroup: 'decorations',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: calculatedOrderQty,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ติดตั้งคลิปล็อคซ่อนหัวสกรูและฉีดแด๊ปปิดขอบมุม'
        });
        return;
      }
    }

    if (item.category === 'doors_windows') {
      const isAlu = nameLower.includes('อลูมิเนียม') || specLower.includes('อลูมิเนียม');
      materials.push({
        id: `mat-proc-doorwin-${item.id}-${index}`,
        materialGroup: 'doors_windows',
        name: item.name,
        spec: `${item.spec} (สั่งผลิตสำเร็จรูปตรงตามขนาดช่องเปิด)`,
        netQuantity: item.quantity,
        wastePercent: 0,
        orderQuantity: Math.ceil(item.quantity),
        unit: 'ชุด',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: isAlu 
          ? 'วัดระยะช่องปูนจริงหลังจับเซี้ยมฉาบปูนเสร็จ ก่อนสั่งตัดประกอบกรอบอลูมิเนียม' 
          : 'ติดตั้งวงกบและติดตั้งบานพร้อมบานพับและชุดล็อค'
      });
      return;
    }

    if (item.category === 'finishes') {
      // ตรวจสอบว่าเป็นงานทาสีฝ้าเพดานหรือไม่ ถ้าใช่ ให้ส่งไปเข้าหมวดคำนวณถังสีด้านล่าง ไม่ให้ถูกดักจับเป็นแผ่นยิปซัมและโครง C-Line ซ้ำ
      const isPaintItem = nameLower.includes('ทาสี') || nameLower.includes('สีทา') || nameLower.includes('สีรองพื้น') || nameLower.includes('สีจริง');
      if (!isPaintItem && item.unit === 'ตร.ม.' && (nameLower.includes('ฝ้า') || specLower.includes('ยิปซัม') || nameLower.includes('ยิปซัม'))) {
        const areaVal = exactOrderQty;
        const gypsumSheets = Math.ceil(areaVal / 2.88 * 1.05);
        const cLineBars = Math.ceil(areaVal * 1.05);
        const wallAngleBars = Math.ceil(areaVal * 0.45);
        const jointBags = Math.max(1, Math.ceil((areaVal * 0.38) / 25));
        const tapeRolls = Math.max(1, Math.ceil((areaVal * 1.6) / 90));
        const screwBoxes = Math.max(1, Math.ceil((areaVal * 20) / 1000));
        const hangerSets = Math.ceil(areaVal * 1.3);

        // คำนวณอัตราส่วนราคาตามตัวคูณโซนภูมิภาคของรายการ BOQ นี้ (ถ้ามี)
        const priceRatio = (item.baseMaterialUnitPrice && item.baseMaterialUnitPrice > 0 && item.materialUnitPrice > 0)
          ? (item.materialUnitPrice / item.baseMaterialUnitPrice)
          : 1.0;

        // 1. แผ่นยิปซัมบอร์ด / สมาร์ทบอร์ด ตามสเปกจริง
        let boardName = 'แผ่นยิปซัมบอร์ด 9 มม. (ขอบลาด) 1.20x2.40 ม.';
        let baseBoardPrice = 165;
        let boardNote = 'แผ่นยิปซัมขอบลาดหนา 9 มม. มอก. สำหรับฝ้าฉาบเรียบทั่วไป';

        if (nameLower.includes('ทนชื้น') || specLower.includes('ทนชื้น')) {
          boardName = 'แผ่นยิปซัมทนชื้น (Moisture Resistant) 9 มม. 1.20x2.40 ม.';
          baseBoardPrice = 245;
          boardNote = 'แผ่นยิปซัมทนชื้น สำหรับห้องน้ำ ห้องครัว และระเบียง';
        } else if (nameLower.includes('สมาร์ทบอร์ด') || specLower.includes('สมาร์ทบอร์ด') || nameLower.includes('ไฟเบอร์ซีเมนต์')) {
          boardName = 'แผ่นสมาร์ทบอร์ดไฟเบอร์ซีเมนต์ 6 มม. 1.20x2.40 ม.';
          baseBoardPrice = 195;
          boardNote = 'แผ่นสมาร์ทบอร์ด ทนน้ำ ปลวกไม่กิน สำหรับภายนอกและชายคา';
        }

        const estBoardPrice = Math.round(baseBoardPrice * priceRatio);
        materials.push({
          id: `mat-proc-ceiling-sheet-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: boardName,
          spec: `${item.name} สำหรับพื้นที่ ${item.quantity} ตร.ม. (คำนวณเผื่อตัด 5% รวม ${gypsumSheets} แผ่น)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: gypsumSheets,
          unit: 'แผ่น',
          unitPriceEstimate: estBoardPrice,
          totalEstimatedCost: gypsumSheets * estBoardPrice,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: boardNote
        });

        // 2. โครงคร่าว C-Line
        const estClinePrice = Math.round(58 * priceRatio);
        materials.push({
          id: `mat-proc-ceiling-cline-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: `โครงคร่าว C-Line เบอร์ 24 (หนา 0.52 มม. ยาว 4.00 ม.)`,
          spec: `โครงหลัก @1.00 ม. + โครงซอย @0.40 ม. สำหรับพื้นที่ฝ้า ${item.quantity} ตร.ม. รวม ${cLineBars} ท่อน`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: cLineBars,
          unit: 'ท่อน (ยาว 4.00 ม.)',
          unitPriceEstimate: estClinePrice,
          totalEstimatedCost: cLineBars * estClinePrice,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'โครง C-Line ชุบสังกะสี มอก. ผิวลายสลับกันแอ่น'
        });

        // 3. ฉากริมผนัง Wall Angle
        const estAnglePrice = Math.round(35 * priceRatio);
        materials.push({
          id: `mat-proc-ceiling-angle-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: `โครงฉากริมผนัง Wall Angle (ยาว 2.40 ม.)`,
          spec: `ฉากริมยึดขอบผนังรอบห้อง สำหรับพื้นที่ ${item.quantity} ตร.ม. (~ ${wallAngleBars} ท่อน)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: wallAngleBars,
          unit: 'ท่อน (ยาว 2.40 ม.)',
          unitPriceEstimate: estAnglePrice,
          totalEstimatedCost: wallAngleBars * estAnglePrice,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ฉากริมสังกะสีหนา 0.40 มม. ติดรอบแนวผนัง'
        });

        // 4. ปูนฉาบรอยต่อยิปซัม
        const estJointPrice = Math.round(280 * priceRatio);
        materials.push({
          id: `mat-proc-ceiling-joint-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: `ปูนฉาบรอยต่อยิปซัม (Gypsum Joint Compound ถุงละ 25 กก.)`,
          spec: `สำหรับฉาบแนวต่อแผ่น 3 เที่ยวและหัวสกรู (${item.quantity} ตร.ม. ใช้ ~ ${Math.round(areaVal * 0.38)} กก. = ${jointBags} ถุง)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: jointBags,
          unit: 'ถุง (25 กก.)',
          unitPriceEstimate: estJointPrice,
          totalEstimatedCost: jointBags * estJointPrice,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ปูนฉาบยิปซัมสูตรผสมน้ำ ฉาบลื่น ขัดง่าย ไม่แตกร้าว'
        });

        // 5. ผ้าเทปรอยต่อ & สกรู & ชุดแขวนลวดปรับระดับ
        const baseAccPrice = Math.round((tapeRolls * 95) + (screwBoxes * 160) + (hangerSets * 14));
        const estAccPrice = Math.round(baseAccPrice * priceRatio);
        materials.push({
          id: `mat-proc-ceiling-acc-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: `ชุดอุปกรณ์ติดตั้งฝ้าครบเซ็ต (ผ้าเทป ${tapeRolls} ม้วน + สกรู ${screwBoxes} กล่อง + ลวดแขวน ${hangerSets} ชุด)`,
          spec: `ผ้าเทปรอยต่อ 90ม. (${tapeRolls} ม้วน), สกรูยิปซัม 1 นิ้ว (${screwBoxes} กล่อง), ชุดลวดแขวน+สปริง (${hangerSets} ชุด)`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: 1,
          unit: 'ชุดรวม',
          unitPriceEstimate: estAccPrice,
          totalEstimatedCost: estAccPrice,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'รวมผ้าเทปไฟเบอร์/กระดาษ + สกรูดำเกลียวปล่อย + พุกดร็อปอินและลวดสปริง'
        });

        return;
      }

      if (nameLower.includes('สี') || nameLower.includes('ทาสี') || specLower.includes('รองพื้น')) {
        const isAreaUnit = item.unit === 'ตร.ม.';
        if (isAreaUnit) {
          const isSteelPaint = nameLower.includes('เหล็ก') || nameLower.includes('กันสนิม');
          const sqmPerUnit = isSteelPaint ? 30 : 75;
          const buckets = Math.max(1, Math.ceil(exactOrderQty / sqmPerUnit));
          materials.push({
            id: `mat-proc-paint-${item.id}-${index}`,
            materialGroup: 'tiles_finishes',
            name: item.name,
            spec: isSteelPaint
              ? `${item.spec} (พื้นที่ทาสีเหล็ก ${Math.round(item.quantity)} ตร.ม. ~ สั่งสีขนาด 1 แกลลอน รวม ${buckets} แกลลอน)`
              : `${item.spec} (พื้นที่ผิวทาสี ${Math.round(item.quantity)} ตร.ม. ~ สั่งสีขนาด 5 แกลลอน รวม ${buckets} ถัง)`,
            netQuantity: Math.round(item.quantity),
            wastePercent,
            orderQuantity: buckets,
            unit: isSteelPaint ? 'แกลลอน (3.785 ลิตร)' : 'ถังใหญ่ (5 แกลลอน)',
            unitPriceEstimate: Math.round(item.materialUnitPrice * sqmPerUnit),
            totalEstimatedCost: lineTotal,
            priorityPhase,
            milestoneNumber,
            milestoneTitle,
            boqCategory: item.category,
            packageNote: isSteelPaint
              ? 'ทาสีรองพื้นกันสนิม 2 เที่ยว พร้อมทินเนอร์ผสมสีและแปรงทาสี'
              : 'สีรองพื้นปูนใหม่กันด่าง 1 เที่ยว + สีจริงอะคริลิกกึ่งเงา 2 เที่ยว'
          });
          return;
        }

        materials.push({
          id: `mat-proc-paint-${item.id}-${index}`,
          materialGroup: 'tiles_finishes',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: Math.ceil(exactOrderQty),
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ตรวจสอบรหัสเฉดสีและเบอร์ผลิตเดียวกันทั้งงานก่อนเปิดใช้งาน'
        });
        return;
      }
    }

    if (item.category === 'external_works') {
      if (nameLower.includes('รั้ว') && !nameLower.includes('ประตู')) {
        const isBlockFence = nameLower.includes('บล็อก') || nameLower.includes('อิฐ') || nameLower.includes('คสล');
        const blocksNeeded = Math.ceil(item.quantity * 1.8 * 13.5);
        materials.push({
          id: `mat-proc-fence-${item.id}-${index}`,
          materialGroup: 'external_civil',
          name: isBlockFence ? 'คอนกรีตบล็อกสำหรับงานรั้ว + เสาเข็มหกเหลี่ยม/เสาไอรั้ว' : item.name,
          spec: isBlockFence
            ? `ความยาวรั้ว ${item.quantity} ม. (บล็อกประมาณ ${blocksNeeded.toLocaleString()} ก้อน)`
            : item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: Math.ceil(item.quantity * wasteMult),
          unit: item.unit || 'ม.',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'ทำแนวเขตที่ดินร่วมกับที่ดินข้างเคียงก่อนขุดฐานรากรั้ว'
        });
        return;
      }

      if (nameLower.includes('ประตูรั้ว') || nameLower.includes('มอเตอร์')) {
        materials.push({
          id: `mat-proc-gate-${item.id}-${index}`,
          materialGroup: 'external_civil',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent: 0,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit || 'ชุด',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'เทคานธรณีประตูและฝังรางเพลาให้ได้ระดับแนวระนาบ'
        });
        return;
      }

      if (nameLower.includes('โรงจอดรถ') || nameLower.includes('โรงรถ')) {
        const isRoof = nameLower.includes('หลังคา');
        materials.push({
          id: `mat-proc-carport-${item.id}-${index}`,
          materialGroup: isRoof ? 'steel_rebar' : 'cement_concrete',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: calculatedOrderQty,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: isRoof ? 'แนะนำใช้เหล็กกัลวาไนซ์กันสนิม' : 'เทแยก Joint จากคานตัวบ้าน'
        });
        return;
      }

      if (nameLower.includes('ท่อระบายน้ำ') || nameLower.includes('บ่อพัก') || nameLower.includes('รางระบายน้ำ')) {
        const manholeCount = Math.max(3, Math.ceil(item.quantity / 7));
        materials.push({
          id: `mat-proc-drain-${item.id}-${index}`,
          materialGroup: 'external_civil',
          name: 'ท่อระบายน้ำ คสล. Ø 0.30 ม. + บ่อพักคอนกรีตสำเร็จรูปพร้อมฝาปิด',
          spec: `ท่อระบายน้ำความยาว ${item.quantity} ม. พร้อมบ่อพักประมาณ ${manholeCount} จุด`,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: Math.ceil(item.quantity * wasteMult),
          unit: 'ม. (พร้อมบ่อพัก)',
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'จับระดับ Slope ท่ออย่างน้อย 1:100 - 1:200'
        });
        return;
      }

      if (nameLower.includes('ทางเดิน') || nameLower.includes('ลานซักล้าง') || nameLower.includes('พิมพ์ลาย') || nameLower.includes('บล็อกหญ้า') || nameLower.includes('ปูบล็อก')) {
        materials.push({
          id: `mat-proc-pave-${item.id}-${index}`,
          materialGroup: 'external_civil',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent,
          orderQuantity: calculatedOrderQty,
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: nameLower.includes('บล็อก') ? 'บดอัดทรายหยาบรองพื้นให้ได้ระดับก่อนปูบล็อก' : 'ปูพลาสติกรองพื้นก่อนเทคอนกรีต'
        });
        return;
      }

      if (nameLower.includes('ถังน้ำ') || nameLower.includes('ปั๊มน้ำ') || nameLower.includes('ฐานราก คสล. วางถัง')) {
        materials.push({
          id: `mat-proc-tank-${item.id}-${index}`,
          materialGroup: 'mep_fixtures',
          name: item.name,
          spec: item.spec,
          netQuantity: item.quantity,
          wastePercent: 0,
          orderQuantity: Math.ceil(item.quantity),
          unit: item.unit,
          unitPriceEstimate: item.materialUnitPrice,
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'แท่นวางถังน้ำต้องลงเสาเข็มสั้น 4-6 ต้น'
        });
        return;
      }
    }

    // เช็กไม้แบบก่อนคอนกรีต เพื่อไม่ให้ 'ไม้แบบหล่อคอนกรีต (ตร.ม.)' ถูกจับเป็นคอนกรีตผสมเสร็จ (คิว)
    if (nameLower.includes('ไม้แบบ')) {
      materials.push({
        id: `mat-proc-form-${item.id}-${index}`,
        materialGroup: 'steel_rebar',
        name: item.name,
        spec: item.spec,
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: calculatedOrderQty,
        unit: item.unit,
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'ทาด้วยน้ำยาทาแบบก่อนเทคอนกรีตทุกครั้ง'
      });
      return;
    }

    const isCubicUnit = item.unit === 'ลบ.ม.' || item.unit === 'คิว';
    if (isCubicUnit && (nameLower.includes('คอนกรีต') || nameLower.includes('concrete') || nameLower.includes('ปูน') || item.category === 'structure')) {
      const orderQty = Math.round(exactOrderQty * 10) / 10;
      materials.push({
        id: `mat-proc-conc-${item.id}-${index}`,
        materialGroup: 'cement_concrete',
        name: item.name.includes('คอนกรีต') ? item.name : `คอนกรีตผสมเสร็จ (${item.name})`,
        spec: item.spec || 'กำลังอัด 240 ksc ทรงลูกบาศก์',
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: orderQty,
        unit: 'ลบ.ม. (คิว)',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: Math.round(orderQty * item.materialUnitPrice),
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: `สั่งรถโม่ปูน Ready-Mix เข้าหน้างานตรงตามยอด BOQ (${item.quantity} คิว + เผื่อ ${wastePercent}% = ${orderQty} คิว)`
      });
      return;
    }

    if (nameLower.includes('เสาเข็ม')) {
      const isBored = nameLower.includes('เจาะ') || specLower.includes('เจาะ');
      materials.push({
        id: `mat-proc-pile-${item.id}-${index}`,
        materialGroup: 'cement_concrete',
        name: item.name,
        spec: item.spec,
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: Math.ceil(item.quantity * wasteMult),
        unit: item.unit || 'ต้น',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: isBored 
          ? 'นัดหมายทีมงานเข็มเจาะเข้าหน้างานล่วงหน้า 5-7 วัน พร้อมเช็คแนวสายไฟและระดับอ้างอิง' 
          : 'สั่งจองล่วงหน้า 3-5 วัน พร้อมประสานงานปั้นจั่นตอกเสาเข็มเข้าพื้นที่'
      });
      return;
    }

    // ลวดผูกเหล็ก เบอร์ 18
    if (nameLower.includes('ลวดผูกเหล็ก') || nameLower.includes('ลวดผูก')) {
      materials.push({
        id: `mat-proc-tie-wire-${item.id}-${index}`,
        materialGroup: 'steel_rebar',
        name: item.name,
        spec: item.spec,
        netQuantity: item.quantity,
        wastePercent: 0,
        orderQuantity: Math.ceil(item.quantity),
        unit: 'กก.',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'สั่งลวดดำเบอร์ 18 มัดละ 3-5 กก. จัดเตรียมพร้อมคีมผูกเหล็ก'
      });
      return;
    }

    // เหล็กปลอกเสา และ เหล็กปลอกคาน
    if (nameLower.includes('ปลอกเสา') || nameLower.includes('ปลอกคาน') || nameLower.includes('เหล็กปลอก')) {
      const totalKg = exactOrderQty;
      const isBeam = nameLower.includes('คาน');
      materials.push({
        id: `mat-proc-stirrup-${item.id}-${index}`,
        materialGroup: 'steel_rebar',
        name: item.name,
        spec: `${item.spec} (น้ำหนักรวม ${Math.round(totalKg).toLocaleString()} กก.)`,
        netQuantity: Math.round(item.quantity),
        wastePercent,
        orderQuantity: Math.round(totalKg),
        unit: 'กก. (หรือสั่งปลอกสำเร็จรูป)',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: isBeam 
          ? 'แนะนำสั่งปลอกคานสำเร็จรูปดัดจากโรงงานตามขนาดคาน หรือสั่งเหล็กเส้นกลม RB6/9 ยาว 10ม. มาดัดหน้างาน'
          : 'แนะนำสั่งปลอกเสาสำเร็จรูปตามขนาดเสา หรือสั่งเหล็กเส้นกลม RB6/9 ยาว 10ม. มาดัดหน้างาน'
      });
      return;
    }

    // สาธารณูปโภคและงานเตรียมการไซต์
    if (nameLower.includes('มิเตอร์ไฟฟ้า') || nameLower.includes('ไฟฟ้าชั่วคราว')) {
      materials.push({
        id: `mat-proc-temp-elec-${item.id}-${index}`,
        materialGroup: 'mep_fixtures',
        name: item.name,
        spec: item.spec,
        netQuantity: 1,
        wastePercent: 0,
        orderQuantity: 1,
        unit: 'ชุด',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'ยื่นเรื่องขอติดตั้งมิเตอร์ชั่วคราวกับการไฟฟ้า (กฟน./กฟภ.) ก่อนเริ่มงานก่อสร้าง 7-10 วัน'
      });
      return;
    }

    if (nameLower.includes('มิเตอร์น้ำ') || nameLower.includes('ประปาชั่วคราว')) {
      materials.push({
        id: `mat-proc-temp-water-${item.id}-${index}`,
        materialGroup: 'mep_fixtures',
        name: item.name,
        spec: item.spec,
        netQuantity: 1,
        wastePercent: 0,
        orderQuantity: 1,
        unit: 'ชุด',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'ยื่นเรื่องขอติดตั้งมาตรวัดน้ำชั่วคราวกับการประปา (กปน./กปภ.) ให้พร้อมก่อนวันลงเสาเข็ม'
      });
      return;
    }

    if (nameLower.includes('รั้วชั่วคราว') || nameLower.includes('สุขาคนงาน') || nameLower.includes('ป้ายแสดงรายละเอียด')) {
      materials.push({
        id: `mat-proc-prelim-${item.id}-${index}`,
        materialGroup: 'external_civil',
        name: item.name,
        spec: item.spec,
        netQuantity: item.quantity,
        wastePercent: 0,
        orderQuantity: Math.ceil(item.quantity),
        unit: item.unit,
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'จัดเตรียมก่อนช่างเข้าไซต์งานเพื่อความปลอดภัยและถูกสุขลักษณะตามกฎหมาย'
      });
      return;
    }

    if (isCubicUnit && (nameLower.includes('ทราย') || nameLower.includes('หิน'))) {
      const orderQty = Math.round(exactOrderQty * 10) / 10;
      materials.push({
        id: `mat-proc-sandrock-${item.id}-${index}`,
        materialGroup: 'cement_concrete',
        name: item.name,
        spec: item.spec || 'ทรายหยาบก่อสร้าง / หินเบอร์ 1-2',
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: orderQty,
        unit: 'ลบ.ม. (คิว)',
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: Math.round(orderQty * item.materialUnitPrice),
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'สั่งเป็นรถสิบล้อ หรือหกล้อ เทกองใกล้จุดผสมปูน'
      });
      return;
    }

    if (nameLower.includes('เหล็กเส้น') || nameLower.includes('เหล็กข้ออ้อย') || nameLower.includes('db12') || nameLower.includes('db16') || nameLower.includes('db20') || nameLower.includes('db25') || nameLower.includes('rb9') || nameLower.includes('rb6')) {
      const isKgUnit = item.unit === 'กก.' || item.unit === 'กิโลกรัม';
      if (isKgUnit) {
        const totalKg = exactOrderQty;
        const isDb25 = nameLower.includes('db25') || specLower.includes('db25');
        const isDb20 = nameLower.includes('db20') || specLower.includes('db20');
        const isDb16 = nameLower.includes('db16') || specLower.includes('db16');
        const isDb12 = nameLower.includes('db12') || specLower.includes('db12');
        const isRb6 = nameLower.includes('rb6') || specLower.includes('rb6');
        const weightPerBar = isDb25 ? 38.5 : isDb20 ? 24.7 : isDb16 ? 15.8 : isDb12 ? 8.88 : isRb6 ? 2.22 : 4.99;
        const barCount = Math.ceil(totalKg / weightPerBar);
        materials.push({
          id: `mat-proc-steel-${item.id}-${index}`,
          materialGroup: 'steel_rebar',
          name: item.name,
          spec: `${item.spec} (แปลงจาก ${Math.round(totalKg).toLocaleString()} กก. @ ${weightPerBar} กก./เส้น)`,
          netQuantity: Math.round(item.quantity),
          wastePercent,
          orderQuantity: barCount,
          unit: 'เส้น (ยาว 10ม.)',
          unitPriceEstimate: Math.round(item.materialUnitPrice * weightPerBar),
          totalEstimatedCost: lineTotal,
          priorityPhase,
          milestoneNumber,
          milestoneTitle,
          boqCategory: item.category,
          packageNote: 'สั่งมัดรวมยกด้วยเครน จัดที่หนุนหมอนไม้และผ้าใบคลุมกันสนิม'
        });
        return;
      }

      const barCount = Math.ceil(exactOrderQty);
      materials.push({
        id: `mat-proc-steel-${item.id}-${index}`,
        materialGroup: 'steel_rebar',
        name: item.name,
        spec: item.spec,
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: barCount,
        unit: item.unit === 'เส้น' || item.unit === 'ท่อน' ? 'เส้น (ยาว 10ม.)' : item.unit,
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'สั่งมัดรวมยกด้วยเครน จัดที่หนุนหมอนไม้และผ้าใบคลุมกันสนิม'
      });
      return;
    }

    if (nameLower.includes('แผ่นพื้น') || nameLower.includes('พื้นสำเร็จรูป')) {
      const plankCount = Math.ceil(exactOrderQty / (0.35 * 3.8));
      materials.push({
        id: `mat-proc-plank-${item.id}-${index}`,
        materialGroup: 'cement_concrete',
        name: item.name,
        spec: `${item.spec} (สั่งเฉลี่ย ${plankCount} แผ่น)`,
        netQuantity: item.quantity,
        wastePercent,
        orderQuantity: calculatedOrderQty,
        unit: item.unit,
        unitPriceEstimate: item.materialUnitPrice,
        totalEstimatedCost: lineTotal,
        priorityPhase,
        milestoneNumber,
        milestoneTitle,
        boqCategory: item.category,
        packageNote: 'เช็คช่วงคานหน้างานจริงก่อนส่งตัด'
      });
      return;
    }

    materials.push({
      id: `mat-proc-gen-${item.id}-${index}`,
      materialGroup: 'tiles_finishes',
      name: item.name,
      spec: item.spec,
      netQuantity: item.quantity,
      wastePercent,
      orderQuantity: calculatedOrderQty,
      unit: item.unit,
      unitPriceEstimate: item.materialUnitPrice,
      totalEstimatedCost: lineTotal,
      priorityPhase,
      milestoneNumber,
      milestoneTitle,
      boqCategory: item.category,
      packageNote: 'สั่งซื้อตามระยะเวลาก่อสร้างจริง'
    });
  });

  return materials;
}

export function calculateMasonryMaterials(params: MasonryCalcParams): MasonryCalcResult {
  const {
    brickType,
    wallAreaSqm,
    openingsCount,
    avgOpeningWidthM,
    wallThicknessCm,
    plasterSides
  } = params;

  let brickRate = 8.5;
  let brickUnitPrice = 25;
  let mortarBagsPerSqm = 0.04;
  let sandPerSqm = 0.005;
  let brickLaborPerSqm = 95;
  let plasterLaborPerSqm = 90;

  if (brickType === 'aac_block') {
    const isThick10cm = wallThicknessCm >= 10;
    brickRate = 8.8;
    brickUnitPrice = isThick10cm ? 32 : 24;
    mortarBagsPerSqm = isThick10cm ? 0.055 : 0.045;
    sandPerSqm = 0;
    brickLaborPerSqm = isThick10cm ? 105 : 95;
    plasterLaborPerSqm = 90;
  } else if (brickType === 'red_brick') {
    const isDoubleWall = wallThicknessCm >= 14;
    brickRate = isDoubleWall ? 265 : 135;
    brickUnitPrice = 1.35;
    mortarBagsPerSqm = isDoubleWall ? 0.62 : 0.32;
    sandPerSqm = isDoubleWall ? 0.085 : 0.045;
    brickLaborPerSqm = isDoubleWall ? 210 : 120;
    plasterLaborPerSqm = 95;
  } else if (brickType === 'concrete_block') {
    const isThick9cm = wallThicknessCm >= 9;
    brickRate = 13.2;
    brickUnitPrice = isThick9cm ? 9.5 : 7.5;
    mortarBagsPerSqm = isThick9cm ? 0.22 : 0.18;
    sandPerSqm = isThick9cm ? 0.038 : 0.032;
    brickLaborPerSqm = isThick9cm ? 95 : 85;
    plasterLaborPerSqm = 90;
  }

  const brickCount = Math.ceil(wallAreaSqm * brickRate);
  const mortarBags50kg = Math.ceil(wallAreaSqm * mortarBagsPerSqm);
  const totalPlasterAreaSqm = wallAreaSqm * Math.max(0, plasterSides);
  const isPremixedPlaster = params.plasterType === 'premixed';
  // งานฉาบผสมทรายละเอียดหนา 1.5 ซม. (~5.5 ตร.ม./กระสอบ + ทรายละเอียด ~0.018 คิว/ตร.ม.) vs ปูนฉาบสำเร็จรูป (~2.6 ตร.ม./กระสอบ ไม่ใช้ทราย)
  const plasterBags50kg = totalPlasterAreaSqm > 0
    ? Math.ceil(totalPlasterAreaSqm / (isPremixedPlaster ? 2.6 : 5.5))
    : 0;
  const plasterFineSandCuM = (totalPlasterAreaSqm > 0 && !isPremixedPlaster)
    ? Math.round(totalPlasterAreaSqm * 0.018 * 100) / 100
    : 0;
  const masonrySandCuM = Math.round(wallAreaSqm * sandPerSqm * 100) / 100;

  const openingLintelM = openingsCount * (4.0 + (2 * (avgOpeningWidthM + 0.40)));
  const solidWallStiffenerM = (wallAreaSqm / 15) * 3.0;
  const lintelLengthM = Math.round((openingLintelM + solidWallStiffenerM) * 10) / 10;

  const lintelWidthM = 0.10;
  const lintelThickM = Math.max(0.075, wallThicknessCm / 100);
  const lintelConcreteCuM = Math.round(lintelLengthM * lintelWidthM * lintelThickM * 1.15 * 100) / 100;
  const lintelCementBags50kg = lintelConcreteCuM > 0 ? Math.ceil(lintelConcreteCuM * 7) : 0;
  const lintelCoarseSandCuM = lintelConcreteCuM > 0 ? Math.round(lintelConcreteCuM * 0.5 * 100) / 100 : 0;
  const lintelRockCuM = lintelConcreteCuM > 0 ? Math.round(lintelConcreteCuM * 0.85 * 100) / 100 : 0;
  const lintelMainSteelM = lintelLengthM * 2 * 1.15;
  const lintelRebarKg = Math.round(lintelMainSteelM * 0.499);
  const lintelRebarBars = Math.ceil(lintelMainSteelM / 10);
  const wireMeshOrDowelQty = Math.ceil(wallAreaSqm * 0.8 + (openingsCount * 8));

  const estBrickCost = brickCount * brickUnitPrice;
  const estMortarCost = mortarBags50kg * 145;
  const estPlasterCost = isPremixedPlaster
    ? (plasterBags50kg * 125) + (totalPlasterAreaSqm * 18)
    : (plasterBags50kg * 138) + (plasterFineSandCuM * 480) + (totalPlasterAreaSqm * 18);
  const estSandCost = masonrySandCuM * 450;
  const estLintelConcCost = (lintelCementBags50kg * 155) + (lintelCoarseSandCuM * 450) + (lintelRockCuM * 520);
  const estLintelSteelCost = (lintelRebarKg * 29) + (wireMeshOrDowelQty * 12);

  const estMaterialCost = Math.round(estBrickCost + estMortarCost + estPlasterCost + estSandCost + estLintelConcCost + estLintelSteelCost);

  const estBrickLabor = wallAreaSqm * brickLaborPerSqm;
  const estPlasterLabor = totalPlasterAreaSqm * (plasterLaborPerSqm / 2);
  const estLintelLabor = lintelLengthM * 90;
  const estLaborCost = Math.round(estBrickLabor + estPlasterLabor + estLintelLabor);

  return {
    brickType,
    brickCount,
    brickUnit: 'ก้อน',
    mortarBags50kg,
    plasterBags50kg,
    plasterFineSandCuM,
    masonrySandCuM,
    lintelLengthM,
    lintelConcreteCuM,
    lintelCementBags50kg,
    lintelCoarseSandCuM,
    lintelRockCuM,
    lintelRebarKg,
    lintelRebarBars,
    wireMeshOrDowelQty,
    estMaterialCost,
    estLaborCost
  };
}

export function scaleBOQByArea(
  currentItems: BOQItem[],
  newAreaSqm: number,
  referenceAreaSqm: number = 120
): BOQItem[] {
  if (newAreaSqm <= 0) return currentItems;
  const ratio = newAreaSqm / referenceAreaSqm;

  return currentItems.map(item => {
    if ((Number(item.quantity) || 0) <= 0 && (!item.basePerSqm || item.basePerSqm <= 0)) {
      return {
        ...item,
        quantity: 0,
        basePerSqm: 0
      };
    }

    let newQty: number;
    if (typeof item.basePerSqm === 'number' && item.basePerSqm > 0) {
      newQty = item.basePerSqm * newAreaSqm;
    } else {
      newQty = item.quantity * ratio;
    }

    if (['ต้น', 'ชุด', 'ห้อง', 'จุด'].includes(item.unit)) {
      newQty = Math.max(1, Math.round(newQty));
    } else if (item.unit === 'งานเหมา') {
      newQty = 1;
    } else if (['ลบ.ม.', 'ตัน'].includes(item.unit)) {
      newQty = Math.round(newQty * 10) / 10;
    } else if (item.unit === 'กก.') {
      newQty = Math.round(newQty);
    } else {
      newQty = Math.round(newQty * 10) / 10;
    }

    return {
      ...item,
      quantity: Math.max(0.1, newQty)
    };
  });
}

export function calculateRoofMaterials(params: RoofCalculationParams): RoofCalculationResult {
  const {
    style,
    baseWidthM,
    baseLengthM,
    overhangM,
    pitchDeg,
    materialType,
    purlinSpacingM,
    includeFascia,
    fasciaType,
    includeBirdStop,
    birdStopType,
    insulationType = 'none',
    rafterSpacingM = 1.0,
    hasValleyGutter = false // 🌟 ค่าตั้งต้น: ไม่มีตะเฆ่รางน้ำ (เฉพาะเมื่อหักมุม L/T)
  } = params;

  // 1. ขนาดตัวอาคารและระยะยื่นชายคา
  const effectiveWidth = Math.max(1, baseWidthM + (overhangM * 2));
  const effectiveLength = Math.max(1, baseLengthM + (overhangM * 2));
  const rad = (pitchDeg * Math.PI) / 180;
  const slopeFactor = 1 / Math.cos(rad);

  let surfaceArea = 0;
  let ridgeLength = 0;
  let eavesPerimeterM = 0;
  let birdStopLengthM = 0;

  // ระยะลาดเอียงตามแนวสแปน
  const slopeLengthHalfWidth = (effectiveWidth / 2) * slopeFactor;
  // จันทันเพิงหมาแหงนพาดเต็มช่วงกว้างรวมระยะยื่นชายคา 2 ด้าน (Point 1)
  const leanToSlopeLength = effectiveWidth * slopeFactor;

  let wallPlateM = 0;
  let ridgeBeamM = 0;
  let hipRafterLen = 0;
  let valleyGutterM = 0;

  // 🌟 Point 6: แยกเกรดเหล็กและน้ำหนักบรรทุกตามชนิดกระเบื้องมุงจริง
  let steelWeightPerBar = 24.3; // กก./ท่อน 6ม. (C-100x50x20x2.3 มม.)
  let bracingRatio = 0.25;      // สัดส่วนค้ำยัน/ขื่อยึดหัวเสา
  let steelSpecDesc = 'C-100x50x20x2.3 มม. (24.3 กก./ท่อน)';
  let bracingPercent = 25;

  if (materialType === 'metal_sheet') {
    steelWeightPerBar = 24.3;
    bracingRatio = 0.25;
    bracingPercent = 25;
    steelSpecDesc = 'C-100x50x20x2.3 มม. (24.3 กก./ท่อน)';
  } else if (materialType === 'concrete_tile' || materialType === 'shingle') {
    steelWeightPerBar = 29.5;
    bracingRatio = 0.28;
    bracingPercent = 28;
    steelSpecDesc = 'C-100/125 หนา 3.2 มม. (29.5 กก./ท่อน)';
  } else if (materialType === 'cpac') {
    steelWeightPerBar = 33.5;
    bracingRatio = 0.35;
    bracingPercent = 35;
    steelSpecDesc = 'C-125/C-150 หนา 3.2 มม. / เหล็กคู่ (33.5 กก./ท่อน) + ขื่อยึดหัวเสา';
  }

  // ตัวแปรสำหรับชิ้นส่วนเหล็ก
  let rafterCount = 0;
  let rafterSlopeLength = 0;
  let raftersTotalM = 0;
  let intermediateBeamRows = 0;
  let intermediateBeamBars = 0;
  let intermediateBeamM = 0;
  let intermediatePostBars = 0;
  let slopeRiseHeightM = 0;
  let purlinRowsCount = 0;
  let purlinBars = 0;

  switch (style) {
    case 'lean_to':
      surfaceArea = effectiveLength * leanToSlopeLength;
      ridgeLength = effectiveLength;
      eavesPerimeterM = (2 * effectiveLength) + (2 * leanToSlopeLength);
      birdStopLengthM = effectiveLength;
      wallPlateM = 2 * effectiveLength;
      ridgeBeamM = effectiveLength;

      rafterSlopeLength = leanToSlopeLength;
      rafterCount = Math.ceil(effectiveLength / rafterSpacingM) + 1;
      raftersTotalM = rafterCount * rafterSlopeLength;

      if (baseWidthM > 4.5) {
        intermediateBeamRows = Math.max(1, Math.floor((baseWidthM - 1.0) / 4.0));
        intermediateBeamM = intermediateBeamRows * effectiveLength;
        intermediateBeamBars = Math.ceil((intermediateBeamM * 1.08) / 6.0);
        const postsPerBeam = Math.max(2, Math.ceil(baseLengthM / 3.5) + 1);
        const totalIntPosts = postsPerBeam * intermediateBeamRows;
        const avgIntPostHeight = (baseWidthM / (intermediateBeamRows + 1)) * Math.tan(rad);
        intermediatePostBars = Math.ceil((totalIntPosts * (avgIntPostHeight + 1.2) * 1.15) / 6.0);
      }

      slopeRiseHeightM = Math.round((baseWidthM * Math.tan(rad)) * 100) / 100;

      purlinRowsCount = Math.ceil(rafterSlopeLength / purlinSpacingM) + 1;
      {
        const splicesPerRow = Math.max(0, Math.ceil(effectiveLength / 6.0) - 1);
        const lapSpliceM = 0.25;
        const totalRowLength = effectiveLength + (splicesPerRow * lapSpliceM);
        const totalPurlinMeters = purlinRowsCount * totalRowLength * 1.05;
        purlinBars = Math.ceil(totalPurlinMeters / 6.0);
      }
      break;

    case 'gable':
      surfaceArea = 2 * effectiveLength * slopeLengthHalfWidth;
      ridgeLength = effectiveLength;
      eavesPerimeterM = (2 * effectiveLength) + (4 * slopeLengthHalfWidth);
      birdStopLengthM = 2 * effectiveLength;
      wallPlateM = 2 * effectiveLength;
      ridgeBeamM = effectiveLength;

      rafterSlopeLength = slopeLengthHalfWidth;
      rafterCount = (Math.ceil(effectiveLength / rafterSpacingM) + 1) * 2;
      raftersTotalM = rafterCount * rafterSlopeLength;

      slopeRiseHeightM = Math.round(((effectiveWidth / 2) * Math.tan(rad)) * 100) / 100;

      {
        const purlinRowsPerSide = Math.ceil(slopeLengthHalfWidth / purlinSpacingM) + 1;
        purlinRowsCount = purlinRowsPerSide * 2;
        const splicesPerRow = Math.max(0, Math.ceil(effectiveLength / 6.0) - 1);
        const lapSpliceM = 0.25;
        const totalRowLength = effectiveLength + (splicesPerRow * lapSpliceM);
        const totalPurlinMeters = purlinRowsCount * totalRowLength * 1.05;
        purlinBars = Math.ceil(totalPurlinMeters / 6.0);
      }
      break;

    case 'hip':
      surfaceArea = effectiveWidth * effectiveLength * slopeFactor * 1.08;
      hipRafterLen = Math.sqrt(Math.pow(slopeLengthHalfWidth, 2) + Math.pow(effectiveWidth / 2, 2));
      ridgeLength = Math.max(1, effectiveLength - effectiveWidth) + (4 * hipRafterLen);
      eavesPerimeterM = 2 * (effectiveWidth + effectiveLength);
      birdStopLengthM = eavesPerimeterM;
      wallPlateM = 2 * (effectiveWidth + effectiveLength);
      ridgeBeamM = Math.max(1, effectiveLength - effectiveWidth);

      // 🌟 Point 4: ตะเฆ่รางน้ำฝน คิดเฉพาะเมื่อมีหลังคาหักมุม L/T (hasValleyGutter)
      valleyGutterM = hasValleyGutter ? Math.round(hipRafterLen * 1.5 * 10) / 10 : 0;

      rafterSlopeLength = slopeLengthHalfWidth;
      rafterCount = (Math.ceil(effectiveLength / rafterSpacingM) + 1) * 2;
      raftersTotalM = (rafterCount * slopeLengthHalfWidth) + (4 * hipRafterLen);

      slopeRiseHeightM = Math.round(((effectiveWidth / 2) * Math.tan(rad)) * 100) / 100;

      purlinRowsCount = (Math.ceil(slopeLengthHalfWidth / purlinSpacingM) + 1) * 2;
      purlinBars = Math.ceil((surfaceArea / (purlinSpacingM * 6.0)) * 1.20);
      break;

    case 'flat_slab':
      surfaceArea = effectiveWidth * effectiveLength;
      ridgeLength = 0;
      eavesPerimeterM = 0;
      birdStopLengthM = 0;
      wallPlateM = 0;
      ridgeBeamM = 0;
      rafterCount = 0;
      rafterSlopeLength = 0;
      raftersTotalM = 0;
      purlinBars = 0;
      break;
  }

  eavesPerimeterM = Math.round(eavesPerimeterM * 10) / 10;
  birdStopLengthM = Math.round(birdStopLengthM * 10) / 10;

  // คำนวณจำนวนท่อนเหล็กรูปพรรณ (ท่อนละ 6 ม.)
  const wallPlateBars = wallPlateM > 0 ? Math.ceil((wallPlateM * 1.08) / 6.0) : 0;
  const rafterBars = raftersTotalM > 0 ? Math.ceil((raftersTotalM * 1.10) / 6.0) : 0;
  const ridgeBeamBars = ridgeBeamM > 0 ? Math.ceil((ridgeBeamM * 1.10) / 6.0) * 2 : 0;

  let kingPostBars = 0;
  if (style === 'lean_to') {
    const kingPostCount = Math.max(2, Math.ceil(effectiveLength / 3.5) + 1);
    const kingPostTotalM = kingPostCount * (slopeRiseHeightM + 1.5);
    kingPostBars = Math.ceil((kingPostTotalM * 1.15) / 6.0) + intermediatePostBars;
  } else if (ridgeBeamM > 0) {
    const kingPostCount = Math.max(2, Math.ceil(ridgeBeamM / 3.5) + 1);
    kingPostBars = Math.ceil((kingPostCount * (slopeRiseHeightM + 1.2) * 1.15) / 6.0);
  }

  const cChannelBars = wallPlateBars + rafterBars + ridgeBeamBars + kingPostBars + intermediateBeamBars;
  const cChannelKg = Math.round(cChannelBars * steelWeightPerBar);

  const boxSteelBars = Math.ceil(cChannelBars * bracingRatio);
  const boxSteelKg = Math.round(boxSteelBars * 28.5);

  // 🌟 Point 2: คำนวณจำนวนแผ่นหลังคาตามชนิดจริง
  let sheetsCount = surfaceArea;
  if (materialType === 'concrete_tile') {
    // กระเบื้องลอนคู่มาตรฐาน 0.50x1.20 หรือ 0.54x1.20 ม. หักซ้อนทับแล้วได้พื้นที่ใช้งาน 0.45 ตร.ม./แผ่น = 2.22 แผ่น/ตร.ม.
    sheetsCount = Math.ceil(surfaceArea * 2.22);
  } else if (materialType === 'cpac') {
    // กระเบื้องซีแพคโมเนีย / เพรสทีจ = 11 แผ่น/ตร.ม.
    sheetsCount = Math.ceil(surfaceArea * 11);
  } else {
    // เมทัลชีท / ชิงเกิ้ลบอร์ด = ตามพื้นที่ ตร.ม.
    sheetsCount = Math.round(surfaceArea);
  }

  // 🌟 Point 3: แฟลชชิ่งครอบข้างและครอบบน (Side & Top Flashing)
  let sideFlashingM = 0;
  if (style === 'lean_to') {
    // เพิงหมาแหงน: ครอบข้าง 2 ฝั่ง + ครอบบนปิดหัวเพิง
    sideFlashingM = Math.round(((2 * leanToSlopeLength) + effectiveLength) * 10) / 10;
  } else if (style === 'gable') {
    // ทรงจั่ว: ครอบปั้นลม / บัวครอบข้างจั่ว 4 แนว
    sideFlashingM = Math.round((4 * slopeLengthHalfWidth) * 10) / 10;
  }
  const sideFlashingCost = Math.round(sideFlashingM * 130);

  // 🌟 Point 4: อุปกรณ์ครอบพิเศษของปั้นหยา
  const threeWayCapPcs = style === 'hip' ? 2 : 0;
  const hipStarterCapPcs = style === 'hip' ? 4 : 0;

  // เชิงชาย
  let fasciaLength = 0;
  let fasciaPieces = 0;
  let fasciaMatPricePerM = 0;
  let fasciaLabPricePerM = 0;

  if (includeFascia && style !== 'flat_slab') {
    fasciaLength = eavesPerimeterM;
    fasciaPieces = Math.ceil(fasciaLength / 3.0);
    switch (fasciaType) {
      case 'fiber_cement_double':
        fasciaMatPricePerM = 165;
        fasciaLabPricePerM = 85;
        break;
      case 'fiber_cement_single':
        fasciaMatPricePerM = 110;
        fasciaLabPricePerM = 65;
        break;
      case 'flashing_metal':
        fasciaMatPricePerM = 95;
        fasciaLabPricePerM = 50;
        break;
      case 'natural_wood':
        fasciaMatPricePerM = 320;
        fasciaLabPricePerM = 130;
        break;
    }
  }

  const fasciaMaterialCost = Math.round(fasciaLength * fasciaMatPricePerM);
  const fasciaLaborCost = Math.round(fasciaLength * fasciaLabPricePerM);

  // แผ่นปิดกันนก
  let birdStopLength = 0;
  let birdStopPieces = 0;
  let birdStopMatPricePerM = 0;
  let birdStopLabPricePerM = 0;

  if (includeBirdStop && birdStopType !== 'none' && style !== 'flat_slab') {
    birdStopLength = birdStopLengthM;
    switch (birdStopType) {
      case 'roman_tile':
        birdStopMatPricePerM = 65;
        birdStopLabPricePerM = 35;
        birdStopPieces = Math.ceil(birdStopLength / 0.50);
        break;
      case 'cpac_wave':
        birdStopMatPricePerM = 85;
        birdStopLabPricePerM = 40;
        birdStopPieces = Math.ceil(birdStopLength / 0.60);
        break;
      case 'metal_sheet_eaves':
        birdStopMatPricePerM = 55;
        birdStopLabPricePerM = 30;
        birdStopPieces = Math.ceil(birdStopLength / 1.00);
        break;
      case 'custom_mesh':
        birdStopMatPricePerM = 120;
        birdStopLabPricePerM = 50;
        birdStopPieces = Math.ceil(birdStopLength / 1.00);
        break;
    }
  }

  const birdStopMaterialCost = Math.round(birdStopLength * birdStopMatPricePerM);
  const birdStopLaborCost = Math.round(birdStopLength * birdStopLabPricePerM);

  // ครอบแห้งและตะเฆ่ราง
  const dryRidgeRolls = ridgeLength > 0 ? Math.ceil(ridgeLength / 3.0) : 0;
  const dryRidgeCost = dryRidgeRolls * 750;
  const valleyGutterCost = Math.round(valleyGutterM * 450);

  // สกรูยึดหลังคา
  const roofScrewsPcs = Math.ceil(surfaceArea * 5.5);
  const roofScrewsCost = Math.ceil(roofScrewsPcs * 1.5);

  // ฉนวนกันความร้อน
  let insulationSqm = 0;
  let insulationMaterialCost = 0;
  let insulationLaborCost = 0;
  if (insulationType !== 'none' && surfaceArea > 0) {
    insulationSqm = Math.round(surfaceArea);
    let matRate = 0;
    let labRate = 0;
    if (insulationType === 'pu_foam_1in') {
      matRate = 180;
      labRate = 45;
    } else if (insulationType === 'pe_foam_5mm') {
      matRate = 65;
      labRate = 25;
    } else if (insulationType === 'stay_cool_75mm') {
      matRate = 145;
      labRate = 35;
    } else if (insulationType === 'stay_cool_150mm') {
      matRate = 260;
      labRate = 45;
    }
    insulationMaterialCost = Math.round(insulationSqm * matRate);
    insulationLaborCost = Math.round(insulationSqm * labRate);
  }

  const isHeavyRoof = materialType === 'concrete_tile' || materialType === 'cpac';
  const baseMaterialPricePerSqm = isHeavyRoof ? 550 : 380;
  const baseLaborPricePerSqm = isHeavyRoof ? 180 : 120;
  const roofMatTotal = Math.round((surfaceArea * baseMaterialPricePerSqm) + (cChannelKg * 35) + (boxSteelKg * 36) + (purlinBars * 195));
  const roofLabTotal = Math.round((surfaceArea * baseLaborPricePerSqm) + ((cChannelKg + boxSteelKg) * 14));

  return {
    effectiveRoofAreaSqm: Math.round(surfaceArea * 10) / 10,
    c_channel_kg: cChannelKg,
    c_channel_bars: cChannelBars,
    box_steel_kg: boxSteelKg,
    box_steel_bars: boxSteelBars,
    purlin_bars: purlinBars,
    roofSheetsCount: sheetsCount,
    ridgeTilesM: Math.round(ridgeLength * 10) / 10,
    eavesPerimeterM,
    fasciaLengthM: fasciaLength,
    fasciaPieces3m: fasciaPieces,
    birdStopLengthM: birdStopLength,
    birdStopPieces,
    fasciaMaterialCost,
    fasciaLaborCost,
    birdStopMaterialCost,
    birdStopLaborCost,
    wallPlateBars,
    rafterBars,
    ridgeBeamBars,
    kingPostBars,
    intermediateBeamBars,
    intermediateBeamM: Math.round(intermediateBeamM * 10) / 10,
    intermediatePostBars,
    rafterLengthM: Math.round(rafterSlopeLength * 100) / 100,
    rafterCount,
    slopeRiseHeightM,
    purlinRowsCount,
    steelSpecDesc,
    steelWeightPerBar,
    bracingPercent,
    valleyGutterM,
    valleyGutterCost,
    sideFlashingM,
    sideFlashingCost,
    threeWayCapPcs,
    hipStarterCapPcs,
    dryRidgeRolls,
    dryRidgeCost,
    roofScrewsPcs,
    roofScrewsCost,
    insulationSqm,
    insulationMaterialCost,
    insulationLaborCost,
    materialEstimateThb: roofMatTotal + fasciaMaterialCost + birdStopMaterialCost + dryRidgeCost + valleyGutterCost + sideFlashingCost + roofScrewsCost + insulationMaterialCost,
    laborEstimateThb: roofLabTotal + fasciaLaborCost + birdStopLaborCost + insulationLaborCost
  };
}

export function calculateStructureMaterials(params: StructureCalcParams): StructureCalcResult {
  const {
    columnCount,
    columnWidthM,
    columnDepthM,
    columnHeightM,
    columnMainBars,
    columnMainBarType,
    columnStirrupSpacingM,
    footings,
    beams,
    footingWidthM = 1.00,
    footingLengthM = 1.00,
    footingThicknessM = 0.30,
    footingBarType = 'DB12',
    footingBarSpacingM = 0.15,
    beamTotalLengthM = 75,
    beamWidthM = 0.20,
    beamDepthM = 0.40,
    beamMainBars = 4,
    beamMainBarType = 'DB12',
    beamStirrupSpacingM = 0.20,
    slabType,
    totalFloorAreaSqm,
    precastAreaSqm,
    castInPlaceAreaSqm,
    toppingThicknessCm,
    castInPlaceThicknessCm,
    wireMeshDiameterMm,
    castInPlaceRebarType,
    castInPlaceRebarSpacingM,
    pileType = 'bored_pile_35',
    pileLengthM = 20,
    pilesPerFooting = 1,
    excavationDepthM = 1.50,
    sandBeddingThicknessM = 0.05,
    leanConcreteThicknessM = 0.05
  } = params;

  let concreteFootingCuM = 0;
  let formworkFootingSqm = 0;
  let totalFootingDB12M = 0;
  let totalFootingDB16M = 0;
  const footingSummaryList: { code: string; count: number; concreteCuM: number; formworkSqm: number; steelKg: number }[] = [];

  const effectiveFootings: FootingItem[] = footings && footings.length > 0 
    ? footings 
    : [{
        id: 'f-default',
        code: 'F1',
        name: 'ฐานรากมาตรฐาน F1',
        count: columnCount,
        widthM: footingWidthM,
        lengthM: footingLengthM,
        thicknessM: footingThicknessM,
        barType: footingBarType,
        barSpacingM: footingBarSpacingM
      }];

  effectiveFootings.forEach(f => {
    const vol = f.widthM * f.lengthM * f.thicknessM * f.count;
    concreteFootingCuM += vol;
    const form = 2 * (f.widthM + f.lengthM) * f.thicknessM * f.count;
    formworkFootingSqm += form;

    const barsX = Math.floor(f.widthM / f.barSpacingM) + 1;
    const barsY = Math.floor(f.lengthM / f.barSpacingM) + 1;
    const lenX = f.lengthM + 0.30;
    const lenY = f.widthM + 0.30;

    const rebarM = f.count * ((barsX * lenX) + (barsY * lenY)) * 1.10;
    const weightPerM = f.barType === 'DB16' ? 1.58 : 0.888;
    const steelKg = Math.round(rebarM * weightPerM);

    if (f.barType === 'DB12') {
      totalFootingDB12M += rebarM;
    } else {
      totalFootingDB16M += rebarM;
    }

    footingSummaryList.push({
      code: f.code || 'F',
      count: f.count,
      concreteCuM: Math.round(vol * 100) / 100,
      formworkSqm: Math.round(form * 10) / 10,
      steelKg
    });
  });

  const singleColumnVol = columnWidthM * columnDepthM * columnHeightM;
  const concreteColumnCuM = singleColumnVol * columnCount;
  const colPerimeter = 2 * (columnWidthM + columnDepthM);
  const formworkColumnSqm = colPerimeter * columnHeightM * columnCount;

  const columnBarLength = columnHeightM + 1.00;
  const totalColumnMainM = columnCount * columnMainBars * columnBarLength * 1.08;
  let totalColDB12M = 0;
  let totalColDB16M = 0;
  if (columnMainBarType === 'DB12') totalColDB12M += totalColumnMainM;
  else totalColDB16M += totalColumnMainM;

  const colStirrupsPerCol = Math.floor(columnHeightM / columnStirrupSpacingM) + 1;
  const colStirrupPerimeter = (2 * (columnWidthM - 0.05) + 2 * (columnDepthM - 0.05)) + 0.15;
  const totalColStirrupM = columnCount * colStirrupsPerCol * colStirrupPerimeter;

  let concreteBeamCuM = 0;
  let formworkBeamSqm = 0;
  let totalBeamDB12M = 0;
  let totalBeamDB16M = 0;
  let totalBeamDB20M = 0;
  let totalBeamStirrupM = 0;
  const beamSummaryList: { 
    code: string; 
    lengthM: number; 
    concreteCuM: number; 
    formworkSqm: number; 
    steelKg: number;
    mainBarsStr?: string;
    extraBarsStr?: string;
  }[] = [];

  const effectiveBeams: BeamItem[] = beams && beams.length > 0 
    ? beams 
    : [{
        id: 'b-default',
        code: 'B1',
        name: 'คานมาตรฐาน B1',
        totalLengthM: beamTotalLengthM,
        widthM: beamWidthM,
        depthM: beamDepthM,
        mainBarsCount: beamMainBars,
        mainBarType: beamMainBarType,
        stirrupSpacingM: beamStirrupSpacingM
      }];

  effectiveBeams.forEach(b => {
    const vol = b.widthM * b.depthM * b.totalLengthM;
    concreteBeamCuM += vol;
    const form = ((2 * b.depthM) + b.widthM) * b.totalLengthM;
    formworkBeamSqm += form;

    // 1. เหล็กแกนหลักตลอดแนวคาน (เผื่อทาบและงอขอ 15%)
    const mainM = b.totalLengthM * b.mainBarsCount * 1.15;
    const weightPerM = b.mainBarType === 'DB20' ? 2.47 : b.mainBarType === 'DB16' ? 1.58 : 0.888;

    if (b.mainBarType === 'DB12') {
      totalBeamDB12M += mainM;
    } else if (b.mainBarType === 'DB20') {
      totalBeamDB20M += mainM;
    } else {
      totalBeamDB16M += mainM;
    }

    // 2. เหล็กเสริมพิเศษตามแบบ (หัวคาน 0.25L, กลางคาน 0.60L, ท้ายคาน 0.25L เผื่องอขอ 15%)
    const extraNearBars = Number(b.extraTopNearBars) || 0;
    const extraMidBars = Number(b.extraBottomMidBars) || 0;
    const extraFarBars = Number(b.extraTopFarBars) || 0;
    const extraType = b.extraBarType || b.mainBarType || 'DB12';

    const extraNearM = b.totalLengthM * 0.25 * extraNearBars * 1.15;
    const extraMidM = b.totalLengthM * 0.60 * extraMidBars * 1.15;
    const extraFarM = b.totalLengthM * 0.25 * extraFarBars * 1.15;
    const totalExtraM = extraNearM + extraMidM + extraFarM;

    const extraWeightPerM = extraType === 'DB20' ? 2.47 : extraType === 'DB16' ? 1.58 : 0.888;
    if (extraType === 'DB12') {
      totalBeamDB12M += totalExtraM;
    } else if (extraType === 'DB20') {
      totalBeamDB20M += totalExtraM;
    } else {
      totalBeamDB16M += totalExtraM;
    }

    const steelKg = Math.round((mainM * weightPerM) + (totalExtraM * extraWeightPerM));

    const stirrupCount = Math.floor(b.totalLengthM / b.stirrupSpacingM) + 1;
    const stirrupPerimeter = (2 * (b.widthM - 0.05) + 2 * (b.depthM - 0.05)) + 0.15;
    totalBeamStirrupM += (stirrupCount * stirrupPerimeter);

    const extraParts: string[] = [];
    if (extraNearBars > 0) extraParts.push(`หัว ${extraNearBars}-${extraType}`);
    if (extraMidBars > 0) extraParts.push(`กลาง ${extraMidBars}-${extraType}`);
    if (extraFarBars > 0) extraParts.push(`ท้าย ${extraFarBars}-${extraType}`);
    const extraBarsStr = extraParts.length > 0 ? extraParts.join(' | ') : undefined;

    beamSummaryList.push({
      code: b.code || 'B',
      lengthM: b.totalLengthM,
      concreteCuM: Math.round(vol * 100) / 100,
      formworkSqm: Math.round(form * 10) / 10,
      steelKg,
      mainBarsStr: `แกน ${b.mainBarsCount}-${b.mainBarType}`,
      extraBarsStr
    });
  });

  let effectivePrecastSqm = 0;
  let effectiveCastInPlaceSqm = 0;

  if (slabType === 'precast_plank') {
    effectivePrecastSqm = totalFloorAreaSqm;
    effectiveCastInPlaceSqm = 0;
  } else if (slabType === 'cast_in_place') {
    effectivePrecastSqm = 0;
    effectiveCastInPlaceSqm = totalFloorAreaSqm;
  } else {
    effectivePrecastSqm = precastAreaSqm;
    effectiveCastInPlaceSqm = castInPlaceAreaSqm;
  }

  const toppingThickM = toppingThicknessCm / 100;
  const concreteSlabToppingCuM = Math.round(effectivePrecastSqm * toppingThickM * 1.05 * 100) / 100;

  const castThickM = castInPlaceThicknessCm / 100;
  const concreteSlabCastInPlaceCuM = Math.round(effectiveCastInPlaceSqm * castThickM * 1.05 * 100) / 100;

  const concreteSlabTotalCuM = Math.round((concreteSlabToppingCuM + concreteSlabCastInPlaceCuM) * 100) / 100;
  const formworkSlabCastInPlaceSqm = effectiveCastInPlaceSqm;

  const totalConcreteCuM = Math.round((concreteFootingCuM + concreteColumnCuM + concreteBeamCuM + concreteSlabTotalCuM) * 1.05 * 100) / 100;
  const totalFormworkSqm = Math.round((formworkFootingSqm + formworkColumnSqm + formworkBeamSqm + formworkSlabCastInPlaceSqm) * 10) / 10;

  const cementBags50kg = Math.ceil(totalConcreteCuM * 7);
  const sandCuM = Math.round(totalConcreteCuM * 0.55 * 10) / 10;
  const rockCuM = Math.round(totalConcreteCuM * 1.02 * 10) / 10;

  const precastPlanksCount = effectivePrecastSqm > 0 ? Math.ceil((effectivePrecastSqm / 0.35) / 3.8) : 0;
  const wireMeshAreaSqm = Math.round(effectivePrecastSqm * 1.08 * 10) / 10;

  let slabCastRebarM = 0;
  if (effectiveCastInPlaceSqm > 0) {
    const barsPerMeter = Math.ceil(1 / castInPlaceRebarSpacingM);
    slabCastRebarM = effectiveCastInPlaceSqm * (barsPerMeter * 2 * 2) * 1.15;
  }
  const weightPerMeterSlabRebar = castInPlaceRebarType === 'DB12' ? 0.888 : 0.499;
  const slabCastRebarKg = Math.round(slabCastRebarM * weightPerMeterSlabRebar);
  const slabCastRebarBars = Math.ceil(slabCastRebarM / 10);

  let totalDB12M = totalFootingDB12M + totalColDB12M + totalBeamDB12M;
  let totalDB16M = totalFootingDB16M + totalColDB16M + totalBeamDB16M;
  let totalBeamDB20TotalM = totalBeamDB20M;

  const db12Kg = Math.round(totalDB12M * 0.888);
  const db16Kg = Math.round(totalDB16M * 1.580);
  const db20Kg = Math.round(totalBeamDB20TotalM * 2.470);
  const db12Bars = Math.ceil(totalDB12M / 10);
  const db16Bars = Math.ceil(totalDB16M / 10);
  const db20Bars = Math.ceil(totalBeamDB20TotalM / 10);

  // 1. แยกคำนวณเหล็กปลอกเสา คสล. (Column Ties)
  const colStirrupsTotalPcs = columnCount * colStirrupsPerCol;
  const colStirrupTotalM = Math.round(totalColStirrupM * 1.08 * 10) / 10;
  const colStirrupKg = Math.round(colStirrupTotalM * 0.388); // RB6/RB9 เฉลี่ย ~0.388 กก./ม.
  const colStirrupBars = Math.ceil(colStirrupTotalM / 10);

  // 2. แยกคำนวณเหล็กปลอกคาน คสล. (Beam Stirrups)
  let beamStirrupsTotalPcs = 0;
  effectiveBeams.forEach(b => {
    beamStirrupsTotalPcs += (Math.floor(b.totalLengthM / b.stirrupSpacingM) + 1);
  });
  const beamStirrupTotalM = Math.round(totalBeamStirrupM * 1.08 * 10) / 10;
  const beamStirrupKg = Math.round(beamStirrupTotalM * 0.388);
  const beamStirrupBars = Math.ceil(beamStirrupTotalM / 10);

  // รวมเหล็กปลอกทั้งหมด
  const stirrupKg = colStirrupKg + beamStirrupKg;
  const stirrupBars = colStirrupBars + beamStirrupBars;
  const totalStirrupM = colStirrupTotalM + beamStirrupTotalM;

  const totalSteelKg = db12Kg + db16Kg + db20Kg + stirrupKg + slabCastRebarKg;
  const tieWireKg = Math.max(5, Math.ceil(totalSteelKg * 0.02));

  const wireMeshPricePerSqm = wireMeshDiameterMm === 6 ? 65 : 45;
  // --- คำนวณงานเสาเข็มและงานดินขุด (Earthwork & Piling) ---
  const totalFootingsCount = effectiveFootings.reduce((sum, f) => sum + (Number(f.count) || 0), 0) || columnCount;
  const totalFootingAreaSqm = effectiveFootings.reduce((sum, f) => sum + ((f.widthM || 1) * (f.lengthM || 1) * (Number(f.count) || 1)), 0);

  const isPiled = pileType !== 'spread_footing';
  const totalPilesCount = isPiled ? totalFootingsCount * (pilesPerFooting || 1) : 0;
  const effPileLen = isPiled ? (pileType === 'hex_pile_6m' ? 6 : (pileLengthM || 20)) : 0;
  const totalPileMeters = totalPilesCount * effPileLen;

  let pileUnitMat = 0;
  let pileUnitLab = 0;
  if (pileType === 'bored_pile_35') {
    pileUnitMat = 650;
    pileUnitLab = 280;
  } else if (pileType === 'driven_pile_i22') {
    pileUnitMat = 280;
    pileUnitLab = 95;
  } else if (pileType === 'driven_pile_i18') {
    pileUnitMat = 230;
    pileUnitLab = 85;
  } else if (pileType === 'micro_pile_i20') {
    pileUnitMat = 1100;
    pileUnitLab = 350;
  } else if (pileType === 'hex_pile_6m') {
    pileUnitMat = 380 / 6;
    pileUnitLab = 120 / 6;
  }

  const pileMaterialCost = Math.round(totalPileMeters * pileUnitMat);
  const pileLaborCost = Math.round(totalPileMeters * pileUnitLab);
  const pileCutOffCost = isPiled ? totalPilesCount * 220 : 0;

  // ดินขุดฐานราก + คานคอดิน (เผื่อขอบหลุมเข้าแบบ +0.30 ม. แต่ละด้าน)
  const footingExcavationCuM = effectiveFootings.reduce((sum, f) => {
    const pitW = (f.widthM || 1) + 0.60;
    const pitL = (f.lengthM || 1) + 0.60;
    return sum + (pitW * pitL * (excavationDepthM || 1.50) * (Number(f.count) || 1));
  }, 0);

  const beamExcavationCuM = effectiveBeams.reduce((sum, b) => {
    return sum + ((b.totalLengthM || 0) * ((b.widthM || 0.20) + 0.20) * ((b.depthM || 0.40) + 0.10));
  }, 0);

  const excavationCuM = Math.round((footingExcavationCuM + beamExcavationCuM) * 10) / 10;
  const backfillCuM = Math.max(0, Math.round((excavationCuM - concreteFootingCuM - (concreteBeamCuM * 0.7)) * 10) / 10);

  const sandBeddingCuM = Math.round(totalFootingAreaSqm * (sandBeddingThicknessM || 0.05) * 100) / 100;
  const leanConcreteCuM = Math.round(totalFootingAreaSqm * (leanConcreteThicknessM || 0.05) * 100) / 100;

  const estFormworkSum = Math.round((formworkFootingSqm + formworkColumnSqm + formworkBeamSqm) * 10) / 10;
  const estFormMat = Math.round(estFormworkSum * 240);
  const estFormLab = Math.round(estFormworkSum * 130);

  const estConcreteMat = totalConcreteCuM * 2150;
  const estConcreteLab = (concreteFootingCuM + concreteColumnCuM + concreteBeamCuM) * 450 + (concreteSlabTotalCuM * 400);

  const estCastRebarMat = slabCastRebarKg * (castInPlaceRebarType === 'DB12' ? 28 : 29);
  const estCastRebarLab = slabCastRebarKg * 7.5;
  const estCastFormMat = effectiveCastInPlaceSqm * 220;
  const estCastFormLab = effectiveCastInPlaceSqm * 140;

  const estSteelMat = (db12Kg * 28) + (db16Kg * 28.5) + (db20Kg * 29) + (stirrupKg * 29) + (tieWireKg * 55) + estCastRebarMat;
  const estSteelLab = (db12Kg * 6.5) + (db16Kg * 6.5) + (db20Kg * 7.0) + (stirrupKg * 7.5) + estCastRebarLab;

  const estPrecastPlanksMat = effectivePrecastSqm * 240;
  const estPrecastPlanksLab = effectivePrecastSqm * 65;
  const estWireMeshMat = wireMeshAreaSqm * wireMeshPricePerSqm;
  const estWireMeshLab = wireMeshAreaSqm * 15;
  const slabExtraMat = estPrecastPlanksMat + estWireMeshMat + estCastFormMat;
  const slabExtraLab = estPrecastPlanksLab + estWireMeshLab + estCastFormLab;

  const prepMat = pileMaterialCost + (sandBeddingCuM * 480) + (leanConcreteCuM * 1750);
  const prepLab = pileLaborCost + pileCutOffCost + (excavationCuM * 110) + (backfillCuM * 75) + (sandBeddingCuM * 120) + (leanConcreteCuM * 350);

  const rebarLapAllowanceKg = Math.round((db12Kg + db16Kg + db20Kg) * 0.12);
  const concreteSpacersPcs = Math.ceil(totalFormworkSqm * 4.5);

  return {
    concreteFootingCuM: Math.round(concreteFootingCuM * 100) / 100,
    concreteColumnCuM: Math.round(concreteColumnCuM * 100) / 100,
    concreteBeamCuM: Math.round(concreteBeamCuM * 100) / 100,
    concreteSlabToppingCuM,
    concreteSlabCastInPlaceCuM,
    concreteSlabTotalCuM,
    totalConcreteCuM,
    cementBags50kg,
    sandCuM,
    rockCuM,
    concreteSpacersPcs,
    rebarLapAllowanceKg,
    colStirrupPcs: colStirrupsTotalPcs,
    colStirrupM: colStirrupTotalM,
    colStirrupKg,
    colStirrupBars,
    beamStirrupPcs: beamStirrupsTotalPcs,
    beamStirrupM: beamStirrupTotalM,
    beamStirrupKg,
    beamStirrupBars,
    formworkFootingSqm: Math.round(formworkFootingSqm * 10) / 10,
    formworkColumnSqm: Math.round(formworkColumnSqm * 10) / 10,
    formworkBeamSqm: Math.round(formworkBeamSqm * 10) / 10,
    formworkSlabCastInPlaceSqm: Math.round(formworkSlabCastInPlaceSqm * 10) / 10,
    totalFormworkSqm,
    db12Kg,
    db12Bars,
    db16Kg,
    db16Bars,
    db20Kg,
    db20Bars,
    stirrupKg,
    stirrupBars,
    precastPlanksCount,
    wireMeshAreaSqm,
    slabCastRebarKg,
    slabCastRebarBars,
    tieWireKg,
    estMaterialCost: Math.round(estConcreteMat + estSteelMat + estFormMat + slabExtraMat + prepMat),
    estLaborCost: Math.round(estConcreteLab + estSteelLab + estFormLab + slabExtraLab + prepLab),
    footingSummaryList,
    beamSummaryList,
    totalFootingsCount,
    totalPilesCount,
    totalPileMeters,
    pileMaterialCost,
    pileLaborCost,
    pileCutOffCost,
    excavationCuM,
    backfillCuM,
    sandBeddingCuM,
    leanConcreteCuM
  };
}

export function computeBOQSummary(items: BOQItem[], overheadPercent: number = 7, vatPercent: number = 7) {
  let totalMaterial = 0;
  let totalLabor = 0;

  items.forEach(item => {
    const wasteMultiplier = 1 + (item.wastePercent / 100);
    const itemMat = item.quantity * item.materialUnitPrice * wasteMultiplier;
    const itemLab = item.quantity * item.laborUnitPrice;
    totalMaterial += itemMat;
    totalLabor += itemLab;
  });

  const directCost = totalMaterial + totalLabor;
  const overheadCost = directCost * (overheadPercent / 100);
  const subtotalWithOverhead = directCost + overheadCost;
  const vatAmount = subtotalWithOverhead * (vatPercent / 100);
  const grandTotal = subtotalWithOverhead + vatAmount;

  return {
    totalMaterial: Math.round(totalMaterial),
    totalLabor: Math.round(totalLabor),
    directCost: Math.round(directCost),
    overheadCost: Math.round(overheadCost),
    vatAmount: Math.round(vatAmount),
    grandTotal: Math.round(grandTotal),
  };
}


/**
 * 🌟 คำนวณปริมาณงานฝ้าเพดานยิปซัมฉาบเรียบ โครงคร่าว C-Line & อุปกรณ์ประกอบครบชุด 🌟
 * อิงตามมาตรฐาน SCG / Gyproc:
 * - แผ่นยิปซัม 1.20x2.40ม. (2.88 ตร.ม./แผ่น) เผื่อตัด 5-8%
 * - โครง C-Line หลัก @ 1.00ม. (~0.32 ท่อน/ตร.ม.)
 * - โครง C-Line ซอย @ 0.40ม. (~0.73 ท่อน/ตร.ม.)
 * - ฉากริมผนัง Wall Angle 2.4ม. (~0.45 ท่อน/ตร.ม. หรือตามเส้นรอบรูป)
 * - ปูนฉาบรอยต่อยิปซัม 0.38 กก./ตร.ม. (ถุง 25 กก.)
 * - ผ้าเทปรอยต่อ 1.6 ม./ตร.ม. (ม้วน 90 ม.)
 * - สกรูยิปซัม 1 นิ้ว 20 ตัว/ตร.ม. (กล่อง 1,000 ตัว)
 * - ชุดแขวนลวด+สปริง 1.3 ชุด/ตร.ม.
 * - ขอล็อค C-Line 2.8 ตัว/ตร.ม.
 * - ข้อต่อ C-Line 0.25 ตัว/ตร.ม.
 */
export function calculateCeilingMaterials(
  ceilingAreaSqm: number,
  boardType: 'gypsum_standard_9mm' | 'gypsum_moisture_9mm' | 'smartboard_6mm' = 'gypsum_standard_9mm',
  designType: 'flat_flush' | 'cove_stepped' | 'tbar_grid' = 'flat_flush',
  covePerimeterM: number = 0
) {
  const area = Math.max(1, ceilingAreaSqm);
  const isCove = designType === 'cove_stepped';
  const coveBonusArea = isCove ? (covePerimeterM * 0.45) : 0; // เพิ่มพื้นที่ดร็อปซ่อนไฟ
  const effectiveArea = area + coveBonusArea;

  // 1. จำนวนแผ่น (1.20 x 2.40 ม. = 2.88 ตร.ม.)
  const wasteRate = isCove ? 1.08 : 1.05;
  const gypsumSheets = Math.ceil((effectiveArea / 2.88) * wasteRate);

  // 2. โครง C-Line หลักและซอย (ท่อนละ 4.00 ม.)
  const cLineMainBars = Math.ceil(effectiveArea * 0.32);
  const cLineCrossBars = Math.ceil(effectiveArea * (isCove ? 0.85 : 0.73));
  const cLineTotalBars = cLineMainBars + cLineCrossBars;

  // 3. ฉากริมผนัง Wall Angle (ท่อนละ 2.40 ม.)
  // ประมาณเส้นรอบรูปจากห้องสี่เหลี่ยม หรืออัตราส่วน 0.45 ท่อน/ตร.ม.
  const wallAngleBars = Math.ceil(effectiveArea * (isCove ? 0.65 : 0.45));

  // 4. ปูนฉาบรอยต่อยิปซัม (ถุงละ 25 กก.)
  const jointCompoundKg = effectiveArea * 0.38;
  const jointCompoundBags = Math.max(1, Math.ceil(jointCompoundKg / 25));

  // 5. ผ้าเทปผ้ารอยต่อ (ม้วนละ 90 เมตร)
  const jointTapeMeters = effectiveArea * 1.6;
  const jointTapeRolls = Math.max(1, Math.ceil(jointTapeMeters / 90));

  // 6. สกรูยิงยิปซัม 1 นิ้ว (กล่องละ 1,000 ตัว)
  const drywallScrewsPcs = Math.ceil(effectiveArea * 20);
  const drywallScrewsBoxes = Math.max(1, Math.ceil(drywallScrewsPcs / 1000));

  // 7. ชุดแขวนฝ้า (ลวดปรับระดับ + สปริง + พุกดร็อปอิน)
  const hangerSets = Math.ceil(effectiveArea * 1.3);

  // 8. ขอล็อคโครง C-Line (Locking Key)
  const lockingKeys = Math.ceil(effectiveArea * 2.8);

  // 9. ข้อต่อโครง C-Line (Joint Clip)
  const jointClips = Math.ceil(effectiveArea * 0.28);

  // ราคาประเมินวัสดุ
  let boardPricePerSheet = 165; // ยิปซัม 9 มม. SCG/Knauf
  if (boardType === 'gypsum_moisture_9mm') boardPricePerSheet = 245; // ทนชื้นห้องน้ำ
  else if (boardType === 'smartboard_6mm') boardPricePerSheet = 195; // สมาร์ทบอร์ด

  const cLinePrice = 58;         // C-Line มอก. หนา 0.52มม.
  const wallAnglePrice = 35;     // ฉากริม 2.4ม.
  const jointCompoundPrice = 280;// ถุง 25 กก.
  const jointTapePrice = 95;     // ม้วน 90 ม.
  const screwBoxPrice = 160;     // กล่อง 1,000 ตัว
  const hangerPrice = 14;        // ชุดละ 14 บ. (ลวด+สปริง+พุก)
  const lockingKeyPrice = 3.5;   // ตัวละ 3.5 บ.
  const jointClipPrice = 4.5;    // ตัวละ 4.5 บ.

  const materialCost = Math.round(
    (gypsumSheets * boardPricePerSheet) +
    (cLineTotalBars * cLinePrice) +
    (wallAngleBars * wallAnglePrice) +
    (jointCompoundBags * jointCompoundPrice) +
    (jointTapeRolls * jointTapePrice) +
    (drywallScrewsBoxes * screwBoxPrice) +
    (hangerSets * hangerPrice) +
    (lockingKeys * lockingKeyPrice) +
    (jointClips * jointClipPrice)
  );

  // ค่าแรงติดตั้งฝ้าฉาบเรียบพร้อมฉาบรอยต่อ (ตร.ม. ละ 95 - 135 บ.)
  const laborRatePerSqm = isCove ? 140 : 95;
  const laborCost = Math.round(effectiveArea * laborRatePerSqm);

  return {
    ceilingAreaSqm: area,
    covePerimeterM,
    boardType,
    designType,
    gypsumSheets,
    cLineMainBars,
    cLineCrossBars,
    cLineTotalBars,
    wallAngleBars,
    jointCompoundBags,
    jointTapeRolls,
    drywallScrewsBoxes,
    hangerSets,
    lockingKeys,
    jointClips,
    materialCost,
    laborCost,
    totalCost: materialCost + laborCost
  };
}
