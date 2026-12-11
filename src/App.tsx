import { exportBOQToExcel } from './services/excelExporter';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { BOQItem, ConstructionCategory, QuotationMeta, ProjectSaveState, PaymentMilestone, ProjectStatus, ActualExpenseItem, GanttTask } from './types';
import { CATEGORY_LABELS, DEFAULT_STANDARD_BOQ, DEFAULT_BASE_AREA_SQM, DEFAULT_QUOTATION_META, DEFAULT_PAYMENT_MILESTONES } from './constants';
import { computeBOQSummary, scaleBOQByArea, generateSiteMaterialsProcurementList } from './services/calculator';
import { ProjectDashboardView } from './components/ProjectDashboardView';
import { BOQTable } from './components/BOQTable';
import { SiteProcurementView } from './components/SiteProcurementView';
import { GanttChartScheduleView } from './components/GanttChartScheduleView';
import { RoofEstimatorModal } from './components/RoofEstimatorModal';
import { StructureEstimatorModal } from './components/StructureEstimatorModal';
import { StairEstimatorModal } from './components/StairEstimatorModal';
import { PlanAnalyzerModal } from './components/PlanAnalyzerModal';
import { AluminumSelectorModal } from './components/AluminumSelectorModal';
import { TileSelectorModal } from './components/TileSelectorModal';
import { MasonryEstimatorModal } from './components/MasonryEstimatorModal';
import { RoomDoorSelectorModal } from './components/RoomDoorSelectorModal';
import { ExternalWorksModal } from './components/ExternalWorksModal';
import { DecorationEstimatorModal } from './components/DecorationEstimatorModal';
import { ElectricalEstimatorModal } from './components/ElectricalEstimatorModal';
import { SanitaryEstimatorModal } from './components/SanitaryEstimatorModal';
import { SanitaryFixtureSelectorModal } from './components/SanitaryFixtureSelectorModal';
import { QuotationPrintModal } from './components/QuotationPrintModal';
import { MilestonesManagerModal } from './components/MilestonesManagerModal';
import { ActualCostTrackerView } from './components/ActualCostTrackerView';
import { QuickBOQWizardModal } from './components/QuickBOQWizardModal';
import { AISanityCheckModal } from './components/AISanityCheckModal';
import { CostAnalyticsModal } from './components/CostAnalyticsModal';
import { PaintEstimatorModal } from './components/PaintEstimatorModal';
import { CeilingEstimatorModal } from './components/CeilingEstimatorModal';
import { PriceBookModal } from './components/PriceBookModal';
import { 
  loadPriceBookConfig, 
  savePriceBookConfig, 
  applyPriceBookToItems, 
  applyPriceBookToSingleItem,
  getDefaultProjectRegionalConfig,
  normalizeProjectRegionalConfig,
  saveGlobalPriceBookLibrary,
  PRICE_BOOK_LIBRARY_VERSION,
  REGIONAL_PRESETS,
  INITIAL_SAVED_CUSTOM_ITEMS
} from './services/priceBookService';
import { PriceBookConfig, ProjectRegionalConfig, RegionalZoneId, SavedPriceBookItem, WorkspaceBackupFile } from './types';
import { Flow } from 'flow-sdk';
import { 
  LicenseTier, 
  getCurrentSession, 
  saveSession, 
  logout as logoutAuth, 
  canAccessFeature,
  syncRemoteBlacklist,
  checkAndEnforceSessionRevocation,
  isKeyRevoked,
  validateAndEnforceDeviceQuota
} from './services/authService';
import { AccessLockModal, OwnerKeyManagerModal } from './components/AccessLockModal';
import { UpgradePromptModal } from './components/UpgradePromptModal';

export const DEFAULT_SAMPLE_EXPENSES: ActualExpenseItem[] = [];
const DRAFT_STORAGE_KEY = 'thai_boq_project_draft_v1';
const PROJECTS_LIST_KEY = 'thai_boq_projects_list_v1';
const ACTIVE_PROJECT_ID_KEY = 'thai_boq_active_project_id_v1';
function generateId(): string {
  return 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}
function makeDefaultProject(
  name = 'บ้านพักอาศัย คสล. 1-2 ชั้น พร้อมรั้วและโรงจอดรถ', 
  area = 120,
  clientName = 'คุณสมศักดิ์ สุขเจริญ (เจ้าของโครงการ)',
  clientPhone = '081-234-5678',
  clientAddress = 'แปลงที่ 14 หมู่บ้านสุขนิเวศน์ ต.บางกรวย อ.บางกรวย จ.นนทบุรี',
  status: ProjectStatus = 'draft',
  regionalConfig?: ProjectRegionalConfig
): ProjectSaveState {
  const normalizedRegional = normalizeProjectRegionalConfig(regionalConfig);
  let scaledItems = scaleBOQByArea(DEFAULT_STANDARD_BOQ, area, DEFAULT_BASE_AREA_SQM);
  if (normalizedRegional.autoApplyToNewItems) {
    scaledItems = applyPriceBookToItems(scaledItems, {
      ...normalizedRegional,
      libraryVersion: PRICE_BOOK_LIBRARY_VERSION,
      savedCustomItems: []
    });
  }
  return {
    id: generateId(),
    version: '1.0',
    savedAt: new Date().toISOString(),
    projectName: name,
    houseAreaSqm: area,
    overheadPercent: 7,
    vatPercent: 7,
    items: scaledItems,
    quotationMeta: {
      ...DEFAULT_QUOTATION_META,
      customerName: clientName,
      customerPhone: clientPhone,
      customerAddress: clientAddress,
    },
    milestones: DEFAULT_PAYMENT_MILESTONES,
    projectStartDate: new Date().toISOString().split('T')[0],
    projectEndDate: (() => {
      const d = new Date();
      d.setDate(d.getDate() + 120);
      return d.toISOString().split('T')[0];
    })(),
    status,
    actualExpenses: [],
    regionalConfig: normalizedRegional
  };
}
function loadProjectsList(): ProjectSaveState[] {
  try {
    const raw = localStorage.getItem(PROJECTS_LIST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p: any) => ({
          ...p,
          actualExpenses: Array.isArray(p.actualExpenses) 
            ? p.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-'))
            : [],
          regionalConfig: normalizeProjectRegionalConfig(p.regionalConfig)
        }));
      }
    }
    // migrate legacy single project
    const legacy = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (legacy) {
      const p = JSON.parse(legacy) as ProjectSaveState;
      const migrated = { 
        ...p, 
        id: generateId(),
        regionalConfig: normalizeProjectRegionalConfig(p.regionalConfig)
      };
      return [migrated as ProjectSaveState];
    }
  } catch {}
  return [];
}
function saveProjectsList(list: ProjectSaveState[], onQuotaError?: (msg: string) => void): boolean {
  try {
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(list));
    return true;
  } catch (err: any) {
    console.error('Failed to save projects to localStorage:', err);
    if (onQuotaError) {
      onQuotaError('⚠️ พื้นที่เก็บข้อมูลในเครื่องเต็ม! กรุณากด "สำรองไฟล์โปรเจกต์ .json" หรือลดขนาดรูปสลิป/โลโก้');
    }
    return false;
  }
}

function getInitialActiveProject(): { projects: ProjectSaveState[]; activeProject: ProjectSaveState } {
  let list = loadProjectsList();
  if (list.length === 0) {
    const defaultProj = makeDefaultProject();
    saveProjectsList([defaultProj]);
    list = [defaultProj];
  }
  const savedId = typeof window !== 'undefined' ? localStorage.getItem(ACTIVE_PROJECT_ID_KEY) : null;
  const active = (savedId && list.find((p) => p.id === savedId)) || list[0] || makeDefaultProject();
  return { projects: list, activeProject: active };
}

export default function App() {
  // ======== MULTI-PROJECT STATE ========
  const initialData = useMemo(() => getInitialActiveProject(), []);
  const [projects, setProjects] = useState<ProjectSaveState[]>(initialData.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialData.activeProject.id);

  // Active project reference
  const activeProject = useMemo(() => {
    return projects.find((p) => p.id === activeProjectId) || projects[0] || makeDefaultProject();
  }, [projects, activeProjectId]);

  const [activeMainTab, setActiveMainTab] = useState<'dashboard' | 'boq_estimate' | 'site_procurement' | 'gantt_schedule' | 'actual_cost_tracker'>('dashboard');
  const [houseAreaSqm, setHouseAreaSqm] = useState<number>(() => initialData.activeProject.houseAreaSqm || 120);
  const [areaInputText, setAreaInputText] = useState<string>(() => String(initialData.activeProject.houseAreaSqm || 120));
  const [items, setItems] = useState<BOQItem[]>(() => initialData.activeProject.items || DEFAULT_STANDARD_BOQ);
  const [selectedCategory, setSelectedCategory] = useState<ConstructionCategory | 'all'>('all');
  const [boqSearchQuery, setBoqSearchQuery] = useState<string>('');
  const [projectName, setProjectName] = useState<string>(() => initialData.activeProject.projectName || 'บ้านพักอาศัย คสล. 1-2 ชั้น พร้อมรั้วและโรงจอดรถ');
  const [overheadPercent, setOverheadPercent] = useState<number>(() => initialData.activeProject.overheadPercent ?? 7);
  const [vatPercent, setVatPercent] = useState<number>(() => initialData.activeProject.vatPercent ?? 7);
  const [procurementCheckedItems, setProcurementCheckedItems] = useState<Record<string, boolean>>(() => {
    return initialData.activeProject.procurementCheckedItems || {};
  });
  const [ganttTasks, setGanttTasks] = useState<GanttTask[]>(() => {
    return initialData.activeProject.customTasks || [];
  });
  const [actualExpenses, setActualExpenses] = useState<ActualExpenseItem[]>(() => {
    if (initialData.activeProject && Array.isArray(initialData.activeProject.actualExpenses)) {
      return initialData.activeProject.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-'));
    }
    return [];
  });
  const [quotationMeta, setQuotationMeta] = useState<QuotationMeta>(() => initialData.activeProject.quotationMeta || DEFAULT_QUOTATION_META);
  const [milestones, setMilestones] = useState<PaymentMilestone[]>(() => initialData.activeProject.milestones || DEFAULT_PAYMENT_MILESTONES);
  const [projectStartDate, setProjectStartDate] = useState<string>(() => {
    return initialData.activeProject.projectStartDate || new Date().toISOString().split('T')[0];
  });
  const [projectEndDate, setProjectEndDate] = useState<string>(() => {
    return initialData.activeProject.projectEndDate || '';
  });
  // Auto-save feedback state
  const [lastAutoSavedTime, setLastAutoSavedTime] = useState<string>('');
  const [saveStatusToast, setSaveStatusToast] = useState<string>('');

  // Undo / Redo history for BOQ table & estimate edits
  interface BOQUndoSnapshot {
    items: BOQItem[];
    houseAreaSqm: number;
    overheadPercent: number;
    vatPercent: number;
    label: string;
  }
  const MAX_UNDO_HISTORY = 30;
  const [undoStack, setUndoStack] = useState<BOQUndoSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<BOQUndoSnapshot[]>([]);
  const lastEditCoalesceRef = useRef<{ key: string; at: number } | null>(null);

  const clearUndoHistory = () => {
    setUndoStack([]);
    setRedoStack([]);
    lastEditCoalesceRef.current = null;
  };

  const pushUndoSnapshot = (label: string, coalesceKey?: string) => {
    const now = Date.now();
    if (
      coalesceKey &&
      lastEditCoalesceRef.current &&
      lastEditCoalesceRef.current.key === coalesceKey &&
      now - lastEditCoalesceRef.current.at < 1200
    ) {
      lastEditCoalesceRef.current.at = now;
      return;
    }
    lastEditCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    const snapshot: BOQUndoSnapshot = {
      items: items.map(i => ({ ...i })),
      houseAreaSqm,
      overheadPercent,
      vatPercent,
      label
    };
    setUndoStack(prev => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), snapshot]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const target = undoStack[undoStack.length - 1];
    const currentSnapshot: BOQUndoSnapshot = {
      items: items.map(i => ({ ...i })),
      houseAreaSqm,
      overheadPercent,
      vatPercent,
      label: target.label
    };
    setUndoStack(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot]);
    lastEditCoalesceRef.current = null;

    setItems(target.items.map(i => ({ ...i })));
    setHouseAreaSqm(target.houseAreaSqm);
    setAreaInputText(String(target.houseAreaSqm || 120));
    setOverheadPercent(target.overheadPercent);
    setVatPercent(target.vatPercent);
    setSaveStatusToast(`↩️ ย้อนกลับ: ${target.label}`);
    setTimeout(() => setSaveStatusToast(''), 2500);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const target = redoStack[redoStack.length - 1];
    const currentSnapshot: BOQUndoSnapshot = {
      items: items.map(i => ({ ...i })),
      houseAreaSqm,
      overheadPercent,
      vatPercent,
      label: target.label
    };
    setRedoStack(prev => prev.slice(0, -1));
    setUndoStack(prev => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot]);
    lastEditCoalesceRef.current = null;

    setItems(target.items.map(i => ({ ...i })));
    setHouseAreaSqm(target.houseAreaSqm);
    setAreaInputText(String(target.houseAreaSqm || 120));
    setOverheadPercent(target.overheadPercent);
    setVatPercent(target.vatPercent);
    setSaveStatusToast(`↪️ ทำซ้ำ: ${target.label}`);
    setTimeout(() => setSaveStatusToast(''), 2500);
  };

  // Keyboard shortcuts: Ctrl+Z (Undo) / Ctrl+Y or Ctrl+Shift+Z (Redo) on BOQ tab
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeMainTab !== 'boq_estimate') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          if (undoStack.length > 0) {
            e.preventDefault();
            handleUndo();
          }
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          if (redoStack.length > 0) {
            e.preventDefault();
            handleRedo();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
  // Confirmation Modal for Resetting Quantities to 0
  const [isResetZeroModalOpen, setIsResetZeroModalOpen] = useState<boolean>(false);
  // Modals for each construction category & Milestones
  const [isRoofModalOpen, setIsRoofModalOpen] = useState<boolean>(false);
  const [isStructureModalOpen, setIsStructureModalOpen] = useState<boolean>(false);
  const [isStairModalOpen, setIsStairModalOpen] = useState<boolean>(false);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState<boolean>(false);
  const [isAluminumModalOpen, setIsAluminumModalOpen] = useState<boolean>(false);
  const [isTileModalOpen, setIsTileModalOpen] = useState<boolean>(false);
  const [isMasonryModalOpen, setIsMasonryModalOpen] = useState<boolean>(false);
  const [isRoomDoorModalOpen, setIsRoomDoorModalOpen] = useState<boolean>(false);
  const [isDecorationModalOpen, setIsDecorationModalOpen] = useState<boolean>(false);
  const [isExternalModalOpen, setIsExternalModalOpen] = useState<boolean>(false);
  const [isElectricalModalOpen, setIsElectricalModalOpen] = useState<boolean>(false);
  const [isSanitaryModalOpen, setIsSanitaryModalOpen] = useState<boolean>(false);
  const [isSanitaryFixtureModalOpen, setIsSanitaryFixtureModalOpen] = useState<boolean>(false);
  const [isPaintModalOpen, setIsPaintModalOpen] = useState<boolean>(false);
  const [isCeilingModalOpen, setIsCeilingModalOpen] = useState<boolean>(false);
  const [isQuotationModalOpen, setIsQuotationModalOpen] = useState<boolean>(false);
  const [isMilestonesModalOpen, setIsMilestonesModalOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isQuickWizardOpen, setIsQuickWizardOpen] = useState<boolean>(false);
  const [isCostAnalyticsOpen, setIsCostAnalyticsOpen] = useState<boolean>(false);
  const [isPriceBookModalOpen, setIsPriceBookModalOpen] = useState<boolean>(false);
  const [activeRegionalConfig, setActiveRegionalConfig] = useState<ProjectRegionalConfig>(() => {
    return normalizeProjectRegionalConfig(initialData.activeProject.regionalConfig);
  });
  const [globalSavedItems, setGlobalSavedItems] = useState<SavedPriceBookItem[]>(() => {
    return loadPriceBookConfig().savedCustomItems;
  });
  const [pendingBackupRestore, setPendingBackupRestore] = useState<WorkspaceBackupFile | null>(null);

  // PriceBookConfig รวมระหว่างการตั้งค่าโซนระดับโครงการ (ProjectRegionalConfig) และคลังรายการกลาง (Global Shared Library)
  const priceBookConfig = useMemo<PriceBookConfig>(() => ({
    ...activeRegionalConfig,
    libraryVersion: PRICE_BOOK_LIBRARY_VERSION,
    savedCustomItems: globalSavedItems,
    lastUpdated: new Date().toISOString()
  }), [activeRegionalConfig, globalSavedItems]);

  const handleSavePriceBookConfig = (newConfig: PriceBookConfig) => {
    // 1. บันทึกคลังรายการกลางลง storage กลาง
    if (newConfig.savedCustomItems) {
      setGlobalSavedItems(newConfig.savedCustomItems);
      saveGlobalPriceBookLibrary(newConfig.savedCustomItems);
    }

    // 2. ดึงค่า regional config แยกรายโครงการและอัปเดต state
    const newRegional: ProjectRegionalConfig = {
      regionId: newConfig.regionId,
      regionName: newConfig.regionName,
      materialMultiplier: newConfig.materialMultiplier,
      laborMultiplier: newConfig.laborMultiplier,
      autoApplyToNewItems: newConfig.autoApplyToNewItems,
      enableMasterRateOverride: newConfig.enableMasterRateOverride,
      masterRates: newConfig.masterRates
    };
    setActiveRegionalConfig(newRegional);

    // 3. ซิงค์ลง projects list ของโครงการปัจจุบันทันที
    setProjects(prev => {
      const updated = prev.map(p => p.id === activeProjectId ? { ...p, regionalConfig: newRegional } : p);
      saveProjectsList(updated);
      return updated;
    });
  };

  const handleInsertPriceBookItem = (item: BOQItem) => {
    pushUndoSnapshot(`ดึงรายการ "${item.name}" จากคลังราคา`);
    setItems(prev => [...prev, item]);
    if (selectedCategory !== 'all' && selectedCategory !== item.category) {
      setSelectedCategory('all');
    }
    setSaveStatusToast(`+ ดึงรายการ "${item.name}" เข้าสู่ตาราง BOQ แล้ว ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };
  const [isDaylightMode, setIsDaylightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('thai_boq_daylight_mode') === 'true';
    } catch {
      return false;
    }
  });

  // Sync Daylight Mode class & storage
  useEffect(() => {
    try {
      localStorage.setItem('thai_boq_daylight_mode', String(isDaylightMode));
    } catch {}
    if (isDaylightMode) {
      document.documentElement.classList.add('daylight-mode');
      document.body.classList.add('daylight-mode');
    } else {
      document.documentElement.classList.remove('daylight-mode');
      document.body.classList.remove('daylight-mode');
    }
  }, [isDaylightMode]);
  const [isSanityCheckOpen, setIsSanityCheckOpen] = useState<boolean>(false);

  // ======== LICENSE & AUTH STATE ========
  const [licenseSession, setLicenseSession] = useState(() => getCurrentSession());
  const [isAccessLockOpen, setIsAccessLockOpen] = useState<boolean>(() => {
    const s = getCurrentSession();
    return s.tier === 'locked';
  });
  const [upgradeModalFeature, setUpgradeModalFeature] = useState<string | null>(null);
  const [isOwnerKeyModalOpen, setIsOwnerKeyModalOpen] = useState<boolean>(false);
  const [accessLockNotice, setAccessLockNotice] = useState<string>('');

  // Check remote blacklist & session revocation and device quota on startup and focus
  useEffect(() => {
    const verifyActiveSession = async () => {
      await syncRemoteBlacklist();
      const session = getCurrentSession();
      // Owner is completely exempt from revocation & device quota checks
      if (session.tier === 'owner') return;

      if (session.tier !== 'locked' && session.tier !== 'demo') {
        // 1. Check revocation / blacklist
        if (session.keyOrPass && isKeyRevoked(session.keyOrPass)) {
          logoutAuth();
          setLicenseSession({
            tier: 'locked',
            keyOrPass: '',
            activatedAt: '',
            userLabel: 'ยังไม่ได้ยืนยันสิทธิ์'
          });
          setAccessLockNotice('❌ สิทธิ์การใช้งานของคุณถูกระงับ เนื่องจากตรวจพบการละเมิดเงื่อนไข กรุณาติดต่อผู้ดูแลระบบผ่าน LINE: @003iwzqt');
          setIsAccessLockOpen(true);
          return;
        }

        // 2. Check Device Quota (1 PC + 1 Mobile)
        if (session.keyOrPass) {
          const quotaCheck = await validateAndEnforceDeviceQuota(session.keyOrPass, session.tier);
          if (!quotaCheck.allowed) {
            logoutAuth();
            setLicenseSession({
              tier: 'locked',
              keyOrPass: '',
              activatedAt: '',
              userLabel: 'ยังไม่ได้ยืนยันสิทธิ์'
            });
            setAccessLockNotice(quotaCheck.errorMessage || '❌ สิทธิ์อุปกรณ์เกินกำหนด (อนุญาต 1 คอมพิวเตอร์ + 1 มือถือ) กรุณาสั่งซื้อแพ็กเกจใหม่ ติดต่อ LINE: @003iwzqt');
            setIsAccessLockOpen(true);
          }
        }
      }
    };

    verifyActiveSession();
    const handleFocus = () => { verifyActiveSession(); };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

  const handleAuthSuccess = (tier: LicenseTier, label: string, keyOrPass = '') => {
    const newSess = {
      tier,
      keyOrPass,
      activatedAt: new Date().toISOString(),
      userLabel: label
    };
    setLicenseSession(newSess);
    setIsAccessLockOpen(false);
    if (tier === 'starter') {
      setActiveMainTab('boq_estimate');
    }
    setSaveStatusToast(`เข้าสู่ระบบสำเร็จ: ${label} ✓`);
    setTimeout(() => setSaveStatusToast(''), 4000);
  };

  // Guard against Starter or Demo opening Multi-Projects Dashboard
  useEffect(() => {
    if (!canAccessFeature('multi_projects', licenseSession.tier) && activeMainTab === 'dashboard') {
      setActiveMainTab('boq_estimate');
    }
  }, [licenseSession.tier, activeMainTab]);

  const handleEnterDemo = () => {
    const demoSess = {
      tier: 'demo' as LicenseTier,
      keyOrPass: 'DEMO',
      activatedAt: new Date().toISOString(),
      userLabel: '🔍 โหมดทดลองใช้งานฟรี (Demo)'
    };
    saveSession(demoSess);
    setLicenseSession(demoSess);
    setIsAccessLockOpen(false);
    setSaveStatusToast('ยินดีต้อนรับสู่โหมดทดลองใช้งานฟรี (Demo)');
    setTimeout(() => setSaveStatusToast(''), 4000);
  };

  const handleLogout = () => {
    logoutAuth();
    setLicenseSession({
      tier: 'locked',
      keyOrPass: '',
      activatedAt: '',
      userLabel: 'ยังไม่ได้ยืนยันสิทธิ์'
    });
    setIsAccessLockOpen(true);
  };

  const openEstimatorIfAllowed = (setter: (val: boolean) => void, featureName: string) => {
    if (licenseSession.tier === 'demo') {
      setUpgradeModalFeature(featureName);
      return;
    }
    setter(true);
  };

  // Hidden File Input for Loading Project File
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Load Google Fonts & CSS securely
  useEffect(() => {
    try {
      const fontId = 'thai-boq-fonts';
      if (!document.getElementById(fontId)) {
        const link = document.createElement('link');
        link.id = fontId;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Sarabun:wght@300;400;500;600;700&display=swap';
        document.head.appendChild(link);
      }
      const styleId = 'thai-boq-styles';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
          html, body, #root {
            margin: 0; padding: 0; min-height: 100%;
            background: #0f172a;
            color: #f8fafc;
            font-family: 'Sarabun', 'Plus Jakarta Sans', sans-serif;
          }
          .material-symbols-outlined {
            font-family: 'Material Symbols Outlined';
            font-weight: normal;
            font-style: normal;
            font-size: 24px;
            line-height: 1;
            letter-spacing: normal;
            text-transform: none;
            display: inline-block;
            white-space: nowrap;
            word-wrap: normal;
            direction: ltr;
            -webkit-font-feature-settings: 'liga';
            -webkit-font-smoothing: antialiased;
          }
          /* ============================================================ */
          /* HIGH-CONTRAST DAYLIGHT SITE MODE (สำหรับตรวจหน้างานตากแดด)   */
          /* ============================================================ */
          html.daylight-mode,
          body.daylight-mode,
          .daylight-mode {
            background-color: #f1f5f9 !important;
            color: #0f172a !important;
          }
          .daylight-mode body {
            background-color: #f8fafc !important;
            color: #0f172a !important;
          }
          .daylight-mode .bg-slate-950,
          .daylight-mode .bg-slate-900 {
            background-color: #ffffff !important;
            color: #0f172a !important;
            box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.08) !important;
          }
          .daylight-mode .bg-slate-950\/50,
          .daylight-mode .bg-slate-950\/60,
          .daylight-mode .bg-slate-950\/70,
          .daylight-mode .bg-slate-950\/80,
          .daylight-mode .bg-slate-950\/85,
          .daylight-mode .bg-slate-950\/90,
          .daylight-mode .bg-slate-900\/60,
          .daylight-mode .bg-slate-900\/70,
          .daylight-mode .bg-slate-900\/80,
          .daylight-mode .bg-slate-900\/90,
          .daylight-mode .bg-slate-900\/95 {
            background-color: #ffffff !important;
            color: #0f172a !important;
          }
          .daylight-mode .from-amber-950\/70,
          .daylight-mode .from-amber-950\/60,
          .daylight-mode .bg-gradient-to-r.from-amber-950\/70 {
            background-image: linear-gradient(to right, #fef3c7, #ffffff, #e0e7ff) !important;
          }
          .daylight-mode .bg-slate-850,
          .daylight-mode .bg-slate-800 {
            background-color: #f8fafc !important;
            color: #0f172a !important;
          }
          .daylight-mode .bg-slate-800\/50,
          .daylight-mode .bg-slate-800\/60,
          .daylight-mode .bg-slate-800\/80 {
            background-color: #e2e8f0 !important;
            color: #0f172a !important;
          }
          .daylight-mode .bg-slate-700 {
            background-color: #cbd5e1 !important;
            color: #0f172a !important;
          }
          .daylight-mode .border-slate-800,
          .daylight-mode .border-slate-800\/90,
          .daylight-mode .border-slate-750,
          .daylight-mode .border-slate-700,
          .daylight-mode .border-slate-700\/80 {
            border-color: #cbd5e1 !important;
          }
          .daylight-mode .text-slate-100,
          .daylight-mode .text-white {
            color: #0f172a !important;
          }
          .daylight-mode .text-slate-200,
          .daylight-mode .text-slate-300 {
            color: #1e293b !important;
            font-weight: 600 !important;
          }
          .daylight-mode .text-slate-400,
          .daylight-mode .text-slate-500 {
            color: #475569 !important;
            font-weight: 500 !important;
          }
          .daylight-mode table {
            background-color: #ffffff !important;
            color: #0f172a !important;
          }
          .daylight-mode table thead tr {
            background-color: #e2e8f0 !important;
            color: #0f172a !important;
            font-weight: 800 !important;
            border-bottom: 2px solid #94a3b8 !important;
          }
          .daylight-mode table td {
            border-color: #e2e8f0 !important;
            color: #0f172a !important;
          }
          .daylight-mode table tr:nth-child(even) td {
            background-color: #f8fafc !important;
          }
          .daylight-mode table tr:hover td {
            background-color: #e0f2fe !important;
          }
          .daylight-mode input,
          .daylight-mode select,
          .daylight-mode textarea {
            background-color: #ffffff !important;
            color: #0f172a !important;
            border-color: #94a3b8 !important;
          }
          .daylight-mode input:focus,
          .daylight-mode select:focus,
          .daylight-mode textarea:focus {
            border-color: #2563eb !important;
            outline: 2px solid #bfdbfe !important;
          }
          .daylight-mode .bg-cyan-950,
          .daylight-mode .bg-cyan-950\/70 {
            background-color: #e0f2fe !important;
            color: #0369a1 !important;
            border-color: #7dd3fc !important;
          }
          .daylight-mode .bg-amber-950,
          .daylight-mode .bg-amber-950\/70 {
            background-color: #fef3c7 !important;
            color: #92400e !important;
            border-color: #fcd34d !important;
          }
          .daylight-mode .bg-emerald-950,
          .daylight-mode .bg-emerald-950\/70,
          .daylight-mode .bg-emerald-950\/80 {
            background-color: #d1fae5 !important;
            color: #065f46 !important;
            border-color: #6ee7b7 !important;
          }
          .daylight-mode .bg-rose-950,
          .daylight-mode .bg-rose-950\/80 {
            background-color: #ffe4e6 !important;
            color: #9f1239 !important;
            border-color: #fca5a5 !important;
          }
          .daylight-mode .bg-orange-950,
          .daylight-mode .bg-orange-950\/70 {
            background-color: #ffedd5 !important;
            color: #9a3412 !important;
            border-color: #fdba74 !important;
          }

        `;
        document.head.appendChild(style);
      }
    } catch (e) {
      console.warn('Font loading non-fatal issue', e);
    }
  }, []);
  // 1. กู้คืน Draft อัตโนมัติเฉพาะของโครงการปัจจุบัน (ถ้ามีงานค้างล่าสุดในเซสชัน)
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const savedDraft = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
        if (savedDraft) {
          const parsed: ProjectSaveState = JSON.parse(savedDraft);
          if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0 && (parsed.id === activeProjectId || !parsed.id)) {
            setProjectName(parsed.projectName || 'บ้านพักอาศัย คสล. 1-2 ชั้น');
            setHouseAreaSqm(parsed.houseAreaSqm || 120);
            setAreaInputText(String(parsed.houseAreaSqm || 120));
            setOverheadPercent(typeof parsed.overheadPercent === 'number' ? parsed.overheadPercent : 7);
            setVatPercent(typeof parsed.vatPercent === 'number' ? parsed.vatPercent : 7);
            setItems(parsed.items);
            if (parsed.quotationMeta) setQuotationMeta(parsed.quotationMeta);
            if (Array.isArray(parsed.actualExpenses)) {
              setActualExpenses(parsed.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-')));
            } else {
              setActualExpenses([]);
            }
            if (parsed.procurementCheckedItems) {
              setProcurementCheckedItems(parsed.procurementCheckedItems);
            } else {
              setProcurementCheckedItems({});
            }
            if (Array.isArray(parsed.customTasks)) {
              setGanttTasks(parsed.customTasks);
            } else {
              setGanttTasks([]);
            }
            if (Array.isArray(parsed.milestones) && parsed.milestones.length > 0) {
              setMilestones(parsed.milestones);
            }
            if (parsed.projectStartDate) setProjectStartDate(parsed.projectStartDate);
            if (parsed.projectEndDate) setProjectEndDate(parsed.projectEndDate);
            if (parsed.regionalConfig) {
              setActiveRegionalConfig(normalizeProjectRegionalConfig(parsed.regionalConfig));
            }
          }
        }
      }
    } catch (e) {
      console.warn('Draft recovery skipped', e);
    }
  }, [activeProjectId]);
  // 2. บันทึก Draft อัตโนมัติ + sync projects list
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        // Sync into projects list & localStorage
        setProjects((prev) => {
          const currentProj = prev.find((p) => p.id === activeProjectId);
          const state: ProjectSaveState = {
            id: activeProjectId || generateId(),
            version: '1.0',
            savedAt: new Date().toISOString(),
            projectName,
            houseAreaSqm,
            overheadPercent,
            vatPercent,
            items,
            quotationMeta,
            milestones,
            projectStartDate,
            projectEndDate,
            customTasks: ganttTasks,
            actualExpenses,
            procurementCheckedItems,
            status: currentProj?.status || activeProject?.status || 'draft',
            regionalConfig: activeRegionalConfig
          };
          const next = prev.map((p) => (p.id === activeProjectId ? state : p));
          saveProjectsList(next);
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state));
          }
          return next;
        });

        const now = new Date();
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setLastAutoSavedTime(timeStr);
      } catch (e) {
        console.warn('Auto-save error', e);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [projectName, houseAreaSqm, overheadPercent, vatPercent, items, quotationMeta, milestones, projectStartDate, projectEndDate, activeProjectId, actualExpenses, procurementCheckedItems, ganttTasks, activeRegionalConfig]);
  // ======== MULTI-PROJECT HANDLERS ========
  const handleSwitchProject = (id: string) => {
    // 1. Save current active project state first
    setProjects((prev) => {
      const currentProj = prev.find((p) => p.id === activeProjectId);
      const currentState: ProjectSaveState = {
        id: activeProjectId,
        version: '1.0',
        savedAt: new Date().toISOString(),
        projectName,
        houseAreaSqm,
        overheadPercent,
        vatPercent,
        items,
        quotationMeta,
        milestones,
        projectStartDate,
        projectEndDate,
        customTasks: ganttTasks,
        actualExpenses,
        procurementCheckedItems,
        status: currentProj?.status || activeProject?.status || 'draft',
        regionalConfig: activeRegionalConfig
      };
      const next = prev.map((p) => (p.id === activeProjectId ? currentState : p));
      saveProjectsList(next);
      return next;
    });

    // 2. Load target project
    const target = projects.find((p) => p.id === id);
    if (!target) return;

    setActiveProjectId(id);
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, id);
    setProjectName(target.projectName);
    setHouseAreaSqm(target.houseAreaSqm);
    setAreaInputText(String(target.houseAreaSqm || 120));
    try {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(target));
    } catch {}
    setOverheadPercent(target.overheadPercent ?? 7);
    setVatPercent(target.vatPercent ?? 7);
    setItems(target.items || DEFAULT_STANDARD_BOQ);
    if (target.quotationMeta) setQuotationMeta(target.quotationMeta);
    if (Array.isArray(target.milestones) && target.milestones.length > 0) {
      setMilestones(target.milestones);
    } else {
      setMilestones(DEFAULT_PAYMENT_MILESTONES);
    }
    if (target.projectStartDate) {
      setProjectStartDate(target.projectStartDate);
    } else {
      setProjectStartDate(new Date().toISOString().split('T')[0]);
    }
    setProjectEndDate(target.projectEndDate || '');
    if (Array.isArray(target.actualExpenses)) {
      setActualExpenses(target.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-')));
    } else {
      setActualExpenses([]);
    }
    if (target.procurementCheckedItems) {
      setProcurementCheckedItems(target.procurementCheckedItems);
    } else {
      setProcurementCheckedItems({});
    }
    if (Array.isArray(target.customTasks)) {
      setGanttTasks(target.customTasks);
    } else {
      setGanttTasks([]);
    }

    // 3. Load target project's regional pricing config
    const targetRegional = normalizeProjectRegionalConfig(target.regionalConfig);
    setActiveRegionalConfig(targetRegional);

    setSelectedCategory('all');
    setBoqSearchQuery('');
    clearUndoHistory();
    setSaveStatusToast(`เปิดโครงการ "${target.projectName}" เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleCreateProject = (
    name: string,
    area: number,
    clientName?: string,
    clientPhone?: string,
    clientAddress?: string,
    status?: ProjectStatus,
    regionId?: RegionalZoneId
  ) => {
    if (!canAccessFeature('multi_projects', licenseSession.tier) && projects.length >= 1) {
      setUpgradeModalFeature('สร้างหลายโครงการไม่จำกัด (สิทธิ์ Pro)');
      return;
    }
    let effectiveRegionId: RegionalZoneId = regionId || 'central_bkk';
    let effectiveClientName = clientName;
    if (clientName && REGIONAL_PRESETS.some(p => p.id === clientName)) {
      effectiveRegionId = clientName as RegionalZoneId;
      effectiveClientName = undefined;
    }
    const initRegional = getDefaultProjectRegionalConfig(effectiveRegionId);
    const newProj = makeDefaultProject(
      name,
      area,
      effectiveClientName?.trim() || '-',
      clientPhone?.trim() || '-',
      clientAddress?.trim() || '-',
      status || 'draft',
      initRegional
    );

    const currentSnapshot: ProjectSaveState = {
      id: activeProjectId,
      version: '1.0',
      savedAt: new Date().toISOString(),
      projectName,
      houseAreaSqm,
      overheadPercent,
      vatPercent,
      items,
      quotationMeta,
      milestones,
      projectStartDate,
      projectEndDate,
      customTasks: ganttTasks,
      actualExpenses,
      procurementCheckedItems,
      status: activeProject?.status || 'draft',
      regionalConfig: activeRegionalConfig
    };
    const nextProjects = [
      ...projects.map((p) => (p.id === activeProjectId ? currentSnapshot : p)),
      newProj
    ];
    setProjects(nextProjects);
    saveProjectsList(nextProjects, setSaveStatusToast);

    // Switch to new project immediately
    setActiveProjectId(newProj.id);
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, newProj.id);
    setProjectName(newProj.projectName);
    setHouseAreaSqm(newProj.houseAreaSqm);
    setAreaInputText(String(newProj.houseAreaSqm || 120));
    try {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(newProj));
    } catch {}
    setOverheadPercent(newProj.overheadPercent);
    setVatPercent(newProj.vatPercent);
    setItems(newProj.items);
    setQuotationMeta(newProj.quotationMeta);
    setMilestones(newProj.milestones || DEFAULT_PAYMENT_MILESTONES);
    setProjectStartDate(newProj.projectStartDate || new Date().toISOString().split('T')[0]);
    setProjectEndDate(newProj.projectEndDate || '');
    setActualExpenses([]);
    setProcurementCheckedItems({});
    setGanttTasks([]);
    setActiveRegionalConfig(initRegional);
    clearUndoHistory();

    setActiveMainTab('boq_estimate');
    setSaveStatusToast(`สร้างโครงการ "${newProj.projectName}" เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleUpdateProjectExpenses = (projectId: string, newExpenses: ActualExpenseItem[]) => {
    if (projectId === activeProjectId) {
      setActualExpenses(newExpenses);
    }
    setProjects((prev) => {
      const updated = prev.map((p) => (p.id === projectId ? { ...p, actualExpenses: newExpenses } : p));
      try {
        localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save projects to localStorage:', e);
      }
      return updated;
    });
  };

  const handleUpdateProjectStatus = (id: string, newStatus: ProjectStatus) => {
    setProjects((prev) => {
      const updated = prev.map((p) => (p.id === id ? { ...p, status: newStatus } : p));
      saveProjectsList(updated, setSaveStatusToast);
      return updated;
    });
    const statusLabels: Record<ProjectStatus, string> = {
      draft: 'ร่างแบบ',
      quotation: 'เสนอราคา',
      construction: 'กำลังก่อสร้าง',
      completed: 'แล้วเสร็จ',
    };
    setSaveStatusToast(`เปลี่ยนสถานะโครงการเป็น "${statusLabels[newStatus] || newStatus}" เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleDuplicateProject = (id: string) => {
    if (!canAccessFeature('multi_projects', licenseSession.tier)) {
      setUpgradeModalFeature('คัดลอกโครงการและสร้างหลายโครงการ (สิทธิ์ Pro)');
      return;
    }
    const baseSource = id === activeProjectId
      ? {
          id: activeProjectId,
          version: '1.0',
          savedAt: new Date().toISOString(),
          projectName,
          houseAreaSqm,
          overheadPercent,
          vatPercent,
          items,
          quotationMeta,
          milestones,
          projectStartDate,
          projectEndDate,
          customTasks: ganttTasks,
          actualExpenses,
          procurementCheckedItems,
          status: activeProject?.status || 'draft',
          regionalConfig: activeRegionalConfig
        }
      : projects.find((p) => p.id === id);
    if (!baseSource) return;

    const copy: ProjectSaveState = {
      ...baseSource,
      id: generateId(),
      projectName: `${baseSource.projectName} (สำเนา)`,
      savedAt: new Date().toISOString(),
      items: (baseSource.items || []).map(i => ({ ...i })),
      milestones: (baseSource.milestones || []).map(m => ({ ...m, deliverables: [...(m.deliverables || [])] })),
      quotationMeta: { ...baseSource.quotationMeta },
      actualExpenses: (baseSource.actualExpenses || []).map(e => ({ ...e })),
      customTasks: (baseSource.customTasks || []).map(t => ({ ...t })),
      procurementCheckedItems: { ...(baseSource.procurementCheckedItems || {}) },
      regionalConfig: normalizeProjectRegionalConfig(baseSource.regionalConfig)
    };
    const next = [...projects, copy];
    setProjects(next);
    saveProjectsList(next, setSaveStatusToast);
    setSaveStatusToast(`ทำสำเนา "${baseSource.projectName}" เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleRenameProject = (id: string, newName: string) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, projectName: newName } : p));
      saveProjectsList(next);
      return next;
    });
    if (id === activeProjectId) setProjectName(newName);
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) {
      setSaveStatusToast('⚠️ ไม่สามารถลบได้ เนื่องจากต้องมีอย่างน้อย 1 โครงการในระบบ');
      setTimeout(() => setSaveStatusToast(''), 3000);
      return;
    }
    const isActive = id === activeProjectId;
    const next = projects.filter((p) => p.id !== id);
    setProjects(next);
    saveProjectsList(next, setSaveStatusToast);

    if (isActive && next.length > 0) {
      const first = next[0];
      setActiveProjectId(first.id);
      localStorage.setItem(ACTIVE_PROJECT_ID_KEY, first.id);
      setProjectName(first.projectName);
      setHouseAreaSqm(first.houseAreaSqm);
      setAreaInputText(String(first.houseAreaSqm || 120));
      try {
        window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(first));
      } catch {}
      setOverheadPercent(first.overheadPercent ?? 7);
      setVatPercent(first.vatPercent ?? 7);
      setItems(first.items || DEFAULT_STANDARD_BOQ);
      if (first.quotationMeta) setQuotationMeta(first.quotationMeta);
      if (Array.isArray(first.milestones) && first.milestones.length > 0) {
        setMilestones(first.milestones);
      } else {
        setMilestones(DEFAULT_PAYMENT_MILESTONES);
      }
      setProjectStartDate(first.projectStartDate || new Date().toISOString().split('T')[0]);
      setProjectEndDate(first.projectEndDate || '');
      setActualExpenses(Array.isArray(first.actualExpenses) ? first.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-')) : []);
      setProcurementCheckedItems(first.procurementCheckedItems || {});
      setGanttTasks(Array.isArray(first.customTasks) ? first.customTasks : []);
      setActiveRegionalConfig(normalizeProjectRegionalConfig(first.regionalConfig));
      clearUndoHistory();
    }

    setSaveStatusToast('ลบโครงการเรียบร้อย ✓');
    setTimeout(() => setSaveStatusToast(''), 2500);
  };

  // ปรับสเกลปริมาณงานทุกรายการใน BOQ ตามพื้นที่บ้าน
  const handleAreaChange = (newArea: number) => {
    const targetArea = Math.max(10, newArea);
    if (targetArea === houseAreaSqm) return;
    pushUndoSnapshot(`ปรับพื้นที่บ้านเป็น ${targetArea} ตร.ม.`, 'house_area');
    setHouseAreaSqm(targetArea);
    setAreaInputText(String(targetArea));
    setItems(prev => scaleBOQByArea(prev, targetArea, houseAreaSqm || DEFAULT_BASE_AREA_SQM));
  };
  const handleStepArea = (delta: number) => {
    handleAreaChange(houseAreaSqm + delta);
  };
  const handleQuickPresetArea = (area: number) => {
    handleAreaChange(area);
  };
  // เซ็ต 0 ปริมาณงานทั้งหมดใน BOQ เพื่อเริ่มใหม่
  const handleResetAllToZero = () => {
    pushUndoSnapshot('เซ็ตปริมาณงานทั้งหมดเป็น 0');
    setItems(prev => prev.map(item => ({
      ...item,
      quantity: 0,
      basePerSqm: 0
    })));
    setIsResetZeroModalOpen(false);
    setSaveStatusToast('เซ็ตปริมาณงานเป็น 0 เรียบร้อย ✓');
    setTimeout(() => setSaveStatusToast(''), 3000);
  };
  // รีเซ็ตกลับเป็นค่าเริ่มต้นมาตรฐาน (120 ตร.ม.)
  const handleResetToDefaultStandard = () => {
    pushUndoSnapshot('รีเซ็ตกลับค่ามาตรฐาน 120 ตร.ม.');
    setHouseAreaSqm(120);
    setAreaInputText('120');
    setItems(DEFAULT_STANDARD_BOQ);
    setIsResetZeroModalOpen(false);
    setSaveStatusToast('รีเซ็ตกลับเป็นค่ามาตรฐาน 120 ตร.ม. เรียบร้อย ✓');
    setTimeout(() => setSaveStatusToast(''), 3000);
  };
  // Compute Total BOQ Summary
  const summary = useMemo(() => {
    return computeBOQSummary(items, overheadPercent, vatPercent);
  }, [items, overheadPercent, vatPercent]);
  // สรุปรายการวัสดุสั่งซื้อหน้างานจริง
  const siteMaterialItems = useMemo(() => {
    return generateSiteMaterialsProcurementList(items, houseAreaSqm, milestones);
  }, [items, houseAreaSqm, milestones]);
  // ราคาเฉลี่ยต่อ ตารางเมตร
  const costPerSqm = useMemo(() => {
    if (houseAreaSqm <= 0) return 0;
    return Math.round(summary.grandTotal / houseAreaSqm);
  }, [summary.grandTotal, houseAreaSqm]);
  // กรองรายการ BOQ ตามคำค้นหา
  const displayedItems = useMemo(() => {
    if (!boqSearchQuery.trim()) return items;
    const q = boqSearchQuery.toLowerCase();
    return items.filter(i => 
      (i.name && i.name.toLowerCase().includes(q)) || 
      (i.spec && i.spec.toLowerCase().includes(q)) || 
      (i.unit && i.unit.toLowerCase().includes(q))
    );
  }, [items, boqSearchQuery]);
  const handleUpdateItem = (id: string, updated: Partial<BOQItem>) => {
    const targetItem = items.find(i => i.id === id);
    const editedFields = Object.keys(updated).sort().join(',');
    const fieldLabel =
      'quantity' in updated ? 'แก้ไขปริมาณ' :
      'materialUnitPrice' in updated ? 'แก้ไขค่าของ' :
      'laborUnitPrice' in updated ? 'แก้ไขค่าแรง' :
      'wastePercent' in updated ? 'แก้ไข % เผื่อเศษ' :
      'name' in updated ? 'แก้ไขชื่อรายการ' :
      'spec' in updated ? 'แก้ไขสเปก' :
      'แก้ไขรายการ';
    pushUndoSnapshot(`${fieldLabel}${targetItem?.name ? ` "${targetItem.name.slice(0, 24)}"` : ''}`, `edit:${id}:${editedFields}`);

    setItems(prev => prev.map(item => {
      if (item.id !== id) return item;
      const nextItem = { ...item, ...updated };
      // อัปเดต basePerSqm เมื่อผู้ใช้แก้ไขปริมาณเอง เพื่อไม่ให้การปรับพื้นที่ภายหลังดีดค่าทิ้ง
      if (typeof updated.quantity === 'number') {
        nextItem.basePerSqm = updated.quantity / Math.max(1, houseAreaSqm);
      }
      // อัปเดต baseMaterialUnitPrice และ baseLaborUnitPrice ด้วยเมื่อผู้ใช้แก้ไขราคาเอง
      // เพื่อไม่ให้ราคาที่ผู้ใช้ตั้งใจแก้ไขเพี้ยนหรือทบซ้ำเวลาเปลี่ยนโซนภูมิภาค
      // หารย้อนกลับเฉพาะเมื่อ item เดิมมี base อยู่แล้ว (เคยถูกคูณโซนมาก่อน) มิฉะนั้นเก็บค่าตรงๆ
      if (typeof updated.materialUnitPrice === 'number') {
        const matMul = priceBookConfig.materialMultiplier || 1.0;
        const hasExistingBase = typeof item.baseMaterialUnitPrice === 'number';
        nextItem.baseMaterialUnitPrice = hasExistingBase 
          ? Math.round(updated.materialUnitPrice / matMul) 
          : updated.materialUnitPrice;
      }
      if (typeof updated.laborUnitPrice === 'number') {
        const labMul = priceBookConfig.laborMultiplier || 1.0;
        const hasExistingBase = typeof item.baseLaborUnitPrice === 'number';
        nextItem.baseLaborUnitPrice = hasExistingBase 
          ? Math.round(updated.laborUnitPrice / labMul) 
          : updated.laborUnitPrice;
      }
      return nextItem;
    }));
  };
  const handleDeleteItem = (id: string) => {
    const targetItem = items.find(i => i.id === id);
    pushUndoSnapshot(`ลบรายการ${targetItem?.name ? ` "${targetItem.name.slice(0, 24)}"` : ''}`);
    setItems(prev => prev.filter(item => item.id !== id));
  };
  const handleAddItem = (category: ConstructionCategory) => {
    pushUndoSnapshot('เพิ่มแถวรายการใหม่');
    let newItem: BOQItem = {
      id: `custom-${Date.now()}`,
      category,
      name: 'รายการใหม่',
      spec: 'ระบุขนาด/ยี่ห้อ/มาตรฐาน',
      quantity: 1,
      unit: 'หน่วย',
      materialUnitPrice: 0,
      laborUnitPrice: 0,
      wastePercent: 0,
      basePerSqm: 1 / Math.max(1, houseAreaSqm),
    };
    if (priceBookConfig.autoApplyToNewItems) {
      newItem = applyPriceBookToSingleItem(newItem, priceBookConfig);
    }
    setItems(prev => [...prev, newItem]);
    setSaveStatusToast('เพิ่มแถวรายการใหม่เรียบร้อย ✓');
    setTimeout(() => setSaveStatusToast(''), 2500);
  };
  const handleMergeNewItems = (newItems: BOQItem[]) => {
    pushUndoSnapshot(`เพิ่มวัสดุ ${newItems.length} รายการ`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    setItems(prev => [...prev, ...finalItems]);
    setSaveStatusToast(`เพิ่มวัสดุ ${finalItems.length} รายการลง BOQ เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleMergePlanItems = (newItems: BOQItem[], mode: 'replace' | 'append' = 'replace') => {
    pushUndoSnapshot(mode === 'replace' ? 'สแกนแปลนสร้าง BOQ ใหม่' : `เพิ่มรายการจากสแกนแปลน (${newItems.length} รายการ)`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    if (mode === 'replace') {
      setItems(finalItems);
      setSaveStatusToast(`สร้างตาราง BOQ ใหม่จากการสแกนแปลน (${finalItems.length} รายการ) เรียบร้อยแล้ว ✓`);
    } else {
      setItems(prev => [...prev, ...finalItems]);
      setSaveStatusToast(`เพิ่มรายการจากการสแกนแปลน (${finalItems.length} รายการ) ต่อท้าย BOQ เดิมเรียบร้อย ✓`);
    }
    setTimeout(() => setSaveStatusToast(''), 3500);
  };

  const handleApplyCategoryItems = (newItems: BOQItem[], replaceCategory?: ConstructionCategory | ConstructionCategory[]) => {
    pushUndoSnapshot(`อัปเดตคำนวณหมวดงาน (${newItems.length} รายการ)`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    setItems(prev => {
      if (!replaceCategory) {
        return [...prev, ...finalItems];
      }
      const catsToReplace = Array.isArray(replaceCategory) ? replaceCategory : [replaceCategory];
      
      const filtered = prev.filter(item => {
        if (catsToReplace.includes(item.category)) {
          // อย่าลบรายการบันไดเมื่องานโครงสร้างอัปเดตใหม่
          if (catsToReplace.includes('structure') && item.id.startsWith('stair-')) {
            return true;
          }
          // อย่าลบรายการสุขภัณฑ์/อุปกรณ์ห้องน้ำเมื่องานสุขาภิบาลอัปเดตใหม่
          if (catsToReplace.includes('sanitary')) {
            const isSanFixture = item.id.startsWith('san-fixture-') ||
              item.id === 'san-toilet-std' ||
              item.id === 'san-bidet-spray' ||
              item.id === 'san-basin-counter' ||
              item.id === 'san-rain-shower' ||
              item.id === 'san-accessories-set' ||
              item.id.startsWith('wiz-sanitary-fixtures-');
            if (isSanFixture) {
              return true;
            }
          }
          return false;
        }
        if (catsToReplace.includes('structure') && item.category === 'preparation') {
          const nameLower = item.name.toLowerCase();
          const isPileOrFoundation = nameLower.includes('เสาเข็ม') || 
                                     nameLower.includes('ลีน') || 
                                     nameLower.includes('ทราย') || 
                                     nameLower.includes('ขุดหลุม') ||
                                     nameLower.includes('ขุดดิน') ||
                                     nameLower.includes('ถมดิน') ||
                                     item.id.startsWith('prep-pile') || 
                                     item.id.startsWith('prep-excavation') || 
                                     item.id.startsWith('prep-backfill') || 
                                     item.id.startsWith('prep-sand') || 
                                     item.id.startsWith('prep-lean') ||
                                     item.id === 'prep-2' || 
                                     item.id === 'prep-3';
          if (isPileOrFoundation) {
            return false;
          }
        }
        return true;
      });

      return [...filtered, ...finalItems];
    });

    setSaveStatusToast(`อัปเดตคำนวณใหม่ ${finalItems.length} รายการลง BOQ เรียบร้อย (ไม่มียอดซ้ำ) ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleApplyMasonryItems = (newItems: BOQItem[], mode: 'replace' | 'append' = 'replace') => {
    if (mode === 'append') {
      handleMergeNewItems(newItems);
    } else {
      handleApplyCategoryItems(newItems, 'masonry_wall');
    }
  };

  const handleApplyStairItems = (newItems: BOQItem[]) => {
    pushUndoSnapshot(`อัปเดตงานบันได (${newItems.length} รายการ)`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    setItems(prev => {
      const filtered = prev.filter(item => !item.id.startsWith('stair-'));
      return [...filtered, ...finalItems];
    });
    setSaveStatusToast(`อัปเดตงานบันได ${finalItems.length} รายการลง BOQ เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleApplyCeilingItems = (newItems: BOQItem[]) => {
    pushUndoSnapshot(`อัปเดตงานฝ้าเพดาน (${newItems.length} รายการ)`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    setItems(prev => {
      const filtered = prev.filter(item => !(
        item.id.startsWith('fin-ceiling-') || 
        item.id.startsWith('ceil-') ||
        item.id === 'fin-1' ||
        item.id.startsWith('wiz-ceiling-')
      ));
      return [...filtered, ...finalItems];
    });
    setSaveStatusToast(`อัปเดตงานฝ้าเพดาน ${finalItems.length} รายการลง BOQ เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };

  const handleApplyPaintItems = (newItems: BOQItem[]) => {
    pushUndoSnapshot(`อัปเดตงานสี (${newItems.length} รายการ)`);
    const finalItems = priceBookConfig.autoApplyToNewItems 
      ? applyPriceBookToItems(newItems, priceBookConfig) 
      : newItems;
    setItems(prev => {
      const filtered = prev.filter(item => !(
        item.id.startsWith('paint-') ||
        item.id === 'fin-paint' ||
        item.id.startsWith('wiz-paint-')
      ));
      return [...filtered, ...finalItems];
    });
    setSaveStatusToast(`อัปเดตงานสี ${finalItems.length} รายการลง BOQ เรียบร้อย ✓`);
    setTimeout(() => setSaveStatusToast(''), 3000);
  };
  const handleSaveMilestones = (updatedMilestones: PaymentMilestone[]) => {
    setMilestones(updatedMilestones);
    setQuotationMeta(prev => ({ ...prev, paymentTerms: '' }));
    setSaveStatusToast('อัปเดตงวดงานเรียบร้อย ✓');
    setTimeout(() => setSaveStatusToast(''), 3000);
  };
  const handleSaveProjectFile = async () => {
    if (!canAccessFeature('project_files_json', licenseSession.tier)) {
      setUpgradeModalFeature('บันทึกไฟล์โครงการ (.json)');
      return;
    }
    try {
      const state: ProjectSaveState = {
        id: activeProjectId || generateId(),
        version: '1.0',
        savedAt: new Date().toISOString(),
        projectName,
        houseAreaSqm,
        overheadPercent,
        vatPercent,
        items,
        quotationMeta,
        milestones,
        projectStartDate,
        projectEndDate,
        actualExpenses,
        customTasks: ganttTasks,
        procurementCheckedItems,
        status: activeProject?.status || 'draft',
        regionalConfig: activeRegionalConfig
      };
      const jsonStr = JSON.stringify(state, null, 2);
      const bytes = new TextEncoder().encode(jsonStr);
      const base64 = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
      const safeProjectName = projectName.replace(/[^a-zA-Z0-9ก-๙]/g, '_') || 'Project';
      await Flow.download({
        base64,
        mimeType: 'application/json',
        filename: `${safeProjectName}_${houseAreaSqm}sqm_${Date.now()}.json`
      });
      setSaveStatusToast('บันทึกไฟล์โปรเจกต์สำเร็จแล้ว ✓');
      setTimeout(() => setSaveStatusToast(''), 3000);
    } catch (e) {
      console.error('Save project file failed:', e);
      setSaveStatusToast('บันทึกไฟล์ไม่สำเร็จ กรุณาลองใหม่');
      setTimeout(() => setSaveStatusToast(''), 3000);
    }
  };
  const handleLoadProjectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canAccessFeature('project_files_json', licenseSession.tier)) {
      setUpgradeModalFeature('ระบบเปิดไฟล์โครงการเดิม (.json)');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed: any = JSON.parse(text);

        // ตรวจสอบว่าเป็นไฟล์สำรองทั้งระบบ (.boqbackup.json) หรือไม่
        if (parsed && parsed.backupType === 'thai_boq_full_backup' && Array.isArray(parsed.projects)) {
          setPendingBackupRestore(parsed as WorkspaceBackupFile);
          setActiveMainTab('dashboard');
          return;
        }

        if (parsed && Array.isArray(parsed.items)) {
          const importedId = parsed.id && !projects.some(p => p.id === parsed.id) ? parsed.id : generateId();
          const cleanExpenses = Array.isArray(parsed.actualExpenses) 
            ? parsed.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-')) 
            : [];
          const cleanRegional = normalizeProjectRegionalConfig(parsed.regionalConfig);
          const cleanProject: ProjectSaveState = {
            ...parsed,
            id: importedId,
            projectName: parsed.projectName || 'โปรเจกต์นำเข้า',
            houseAreaSqm: parsed.houseAreaSqm || 120,
            overheadPercent: parsed.overheadPercent ?? 7,
            vatPercent: parsed.vatPercent ?? 7,
            items: parsed.items,
            quotationMeta: parsed.quotationMeta || DEFAULT_QUOTATION_META,
            milestones: Array.isArray(parsed.milestones) && parsed.milestones.length > 0 ? parsed.milestones : DEFAULT_PAYMENT_MILESTONES,
            projectStartDate: parsed.projectStartDate || new Date().toISOString().split('T')[0],
            projectEndDate: parsed.projectEndDate || '',
            actualExpenses: cleanExpenses,
            procurementCheckedItems: parsed.procurementCheckedItems || {},
            customTasks: Array.isArray(parsed.customTasks) ? parsed.customTasks : [],
            status: parsed.status || 'draft',
            regionalConfig: cleanRegional
          };

          setActiveProjectId(cleanProject.id);
          localStorage.setItem(ACTIVE_PROJECT_ID_KEY, cleanProject.id);
          setProjectName(cleanProject.projectName);
          setHouseAreaSqm(cleanProject.houseAreaSqm);
          setAreaInputText(String(cleanProject.houseAreaSqm || 120));
          try {
            window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(cleanProject));
          } catch {}
          setOverheadPercent(cleanProject.overheadPercent);
          setVatPercent(cleanProject.vatPercent);
          setItems(cleanProject.items);
          setQuotationMeta(cleanProject.quotationMeta);
          setMilestones(cleanProject.milestones || DEFAULT_PAYMENT_MILESTONES);
          setProjectStartDate(cleanProject.projectStartDate || new Date().toISOString().split('T')[0]);
          setProjectEndDate(cleanProject.projectEndDate || '');
          setActualExpenses(cleanExpenses);
          setProcurementCheckedItems(cleanProject.procurementCheckedItems || {});
          setGanttTasks(cleanProject.customTasks || []);
          setActiveRegionalConfig(cleanRegional);
          clearUndoHistory();

          setProjects(prev => {
            const exists = prev.some(p => p.id === cleanProject.id);
            const next = exists ? prev.map(p => p.id === cleanProject.id ? cleanProject : p) : [...prev, cleanProject];
            saveProjectsList(next, setSaveStatusToast);
            return next;
          });

          setSaveStatusToast(`นำเข้าโครงการ "${cleanProject.projectName}" สำเร็จ ✓`);
          setTimeout(() => setSaveStatusToast(''), 3500);
        } else {
          setSaveStatusToast('⚠️ รูปแบบไฟล์ไม่ถูกต้อง หรือไม่มีรายการข้อมูล');
          setTimeout(() => setSaveStatusToast(''), 4000);
        }
      } catch (err) {
        console.error('Load project error:', err);
        setSaveStatusToast('⚠️ เกิดข้อผิดพลาดในการอ่านไฟล์ JSON ของระบบ');
        setTimeout(() => setSaveStatusToast(''), 4000);
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // ======== FULL WORKSPACE BACKUP & RESTORE ========
  const handleExportFullBackup = async () => {
    if (!canAccessFeature('project_files_json', licenseSession.tier)) {
      setUpgradeModalFeature('สำรองข้อมูลทั้งระบบ (.boqbackup.json)');
      return;
    }
    try {
      // 1. Prepare current active project snapshot
      const currentProjSnapshot: ProjectSaveState = {
        id: activeProjectId || generateId(),
        version: '1.0',
        savedAt: new Date().toISOString(),
        projectName,
        houseAreaSqm,
        overheadPercent,
        vatPercent,
        items,
        quotationMeta,
        milestones,
        projectStartDate,
        projectEndDate,
        actualExpenses,
        customTasks: ganttTasks,
        procurementCheckedItems,
        status: activeProject?.status || 'draft',
        regionalConfig: activeRegionalConfig
      };

      // 2. Merge with all projects list
      const allProjects = projects.map(p => p.id === activeProjectId ? currentProjSnapshot : p);
      if (!allProjects.some(p => p.id === activeProjectId)) {
        allProjects.push(currentProjSnapshot);
      }

      // 3. Create full workspace backup object
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const backupData: WorkspaceBackupFile = {
        backupType: 'thai_boq_full_backup',
        backupVersion: 1,
        exportedAt: now.toISOString(),
        activeProjectId,
        projects: allProjects,
        globalPriceBookItems: globalSavedItems,
        isDaylightMode
      };

      const jsonStr = JSON.stringify(backupData, null, 2);
      const bytes = new TextEncoder().encode(jsonStr);
      const base64 = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
      const filename = `ThaiBOQ_FullBackup_${allProjects.length}projects_${dateStr}.boqbackup.json`;

      await Flow.download({
        base64,
        mimeType: 'application/json',
        filename
      });

      setSaveStatusToast(`สำรองข้อมูลทั้งระบบสำเร็จ (${allProjects.length} โครงการ, ${globalSavedItems.length} รายการคลัง) ✓`);
      setTimeout(() => setSaveStatusToast(''), 3500);
    } catch (e) {
      console.error('Export full backup failed:', e);
      setSaveStatusToast('สำรองข้อมูลไม่สำเร็จ กรุณาลองใหม่');
      setTimeout(() => setSaveStatusToast(''), 3000);
    }
  };

  const handleRestoreFullBackup = (backup: WorkspaceBackupFile, mode: 'merge' | 'replace') => {
    if (!canAccessFeature('project_files_json', licenseSession.tier)) {
      setUpgradeModalFeature('กู้คืนข้อมูลทั้งระบบ (.boqbackup.json)');
      return;
    }
    if (!backup || backup.backupType !== 'thai_boq_full_backup' || !Array.isArray(backup.projects) || backup.projects.length === 0) {
      setSaveStatusToast('⚠️ รูปแบบไฟล์สำรองไม่ถูกต้อง หรือไม่มีข้อมูลโครงการ');
      setTimeout(() => setSaveStatusToast(''), 4000);
      return;
    }

    // Normalize imported projects
    const normalizedImportedProjects: ProjectSaveState[] = backup.projects.map((p) => {
      const cleanExpenses = Array.isArray(p.actualExpenses)
        ? p.actualExpenses.filter((e: any) => !e.id?.startsWith('exp-init-'))
        : [];
      return {
        ...p,
        id: p.id || generateId(),
        projectName: p.projectName || 'โครงการนำเข้า',
        houseAreaSqm: p.houseAreaSqm || 120,
        overheadPercent: p.overheadPercent ?? 7,
        vatPercent: p.vatPercent ?? 7,
        items: Array.isArray(p.items) && p.items.length > 0 ? p.items : DEFAULT_STANDARD_BOQ,
        quotationMeta: p.quotationMeta || DEFAULT_QUOTATION_META,
        milestones: Array.isArray(p.milestones) && p.milestones.length > 0 ? p.milestones : DEFAULT_PAYMENT_MILESTONES,
        projectStartDate: p.projectStartDate || new Date().toISOString().split('T')[0],
        projectEndDate: p.projectEndDate || '',
        actualExpenses: cleanExpenses,
        procurementCheckedItems: p.procurementCheckedItems || {},
        customTasks: Array.isArray(p.customTasks) ? p.customTasks : [],
        status: p.status || 'draft',
        regionalConfig: normalizeProjectRegionalConfig(p.regionalConfig)
      };
    });

    if (mode === 'replace') {
      // 1. Replace projects completely
      setProjects(normalizedImportedProjects);
      saveProjectsList(normalizedImportedProjects);

      // 2. Replace & merge global price book library
      let newCustomItems: SavedPriceBookItem[] = Array.isArray(backup.globalPriceBookItems)
        ? backup.globalPriceBookItems
        : [];
      const existingIds = new Set(newCustomItems.map(i => i.savedId));
      const missingDefaults = INITIAL_SAVED_CUSTOM_ITEMS.filter(def => !existingIds.has(def.savedId));
      const finalCustomItems = [...newCustomItems, ...missingDefaults];
      setGlobalSavedItems(finalCustomItems);
      saveGlobalPriceBookLibrary(finalCustomItems);

      // 3. Set active project
      const targetActive = (backup.activeProjectId && normalizedImportedProjects.find(p => p.id === backup.activeProjectId))
        || normalizedImportedProjects[0];

      setActiveProjectId(targetActive.id);
      localStorage.setItem(ACTIVE_PROJECT_ID_KEY, targetActive.id);
      setProjectName(targetActive.projectName);
      setHouseAreaSqm(targetActive.houseAreaSqm);
      setAreaInputText(String(targetActive.houseAreaSqm || 120));
      try {
        window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(targetActive));
      } catch {}
      setOverheadPercent(targetActive.overheadPercent ?? 7);
      setVatPercent(targetActive.vatPercent ?? 7);
      setItems(targetActive.items);
      setQuotationMeta(targetActive.quotationMeta);
      setMilestones(targetActive.milestones || DEFAULT_PAYMENT_MILESTONES);
      setProjectStartDate(targetActive.projectStartDate || new Date().toISOString().split('T')[0]);
      setProjectEndDate(targetActive.projectEndDate || '');
      setActualExpenses(targetActive.actualExpenses || []);
      setProcurementCheckedItems(targetActive.procurementCheckedItems || {});
      setGanttTasks(targetActive.customTasks || []);
      setActiveRegionalConfig(normalizeProjectRegionalConfig(targetActive.regionalConfig));
      clearUndoHistory();

      if (typeof backup.isDaylightMode === 'boolean') {
        setIsDaylightMode(backup.isDaylightMode);
      }

      setPendingBackupRestore(null);
      setSaveStatusToast(`กู้คืนข้อมูลทั้งระบบแทนที่สำเร็จ (${normalizedImportedProjects.length} โครงการ, ${finalCustomItems.length} รายการคลัง) ✓`);
      setTimeout(() => setSaveStatusToast(''), 3500);
    } else {
      // mode === 'merge'
      // 1. Snapshot current active project
      const currentProjSnapshot: ProjectSaveState = {
        id: activeProjectId || generateId(),
        version: '1.0',
        savedAt: new Date().toISOString(),
        projectName,
        houseAreaSqm,
        overheadPercent,
        vatPercent,
        items,
        quotationMeta,
        milestones,
        projectStartDate,
        projectEndDate,
        actualExpenses,
        customTasks: ganttTasks,
        procurementCheckedItems,
        status: activeProject?.status || 'draft',
        regionalConfig: activeRegionalConfig
      };

      const existingProjects = projects.map(p => p.id === activeProjectId ? currentProjSnapshot : p);
      const existingIds = new Set(existingProjects.map(p => p.id));

      // Resolve conflicting IDs
      const importedToMerge = normalizedImportedProjects.map(p => {
        if (existingIds.has(p.id)) {
          return {
            ...p,
            id: generateId(),
            projectName: `${p.projectName} (นำเข้า)`
          };
        }
        return p;
      });

      const mergedProjects = [...existingProjects, ...importedToMerge];
      setProjects(mergedProjects);
      saveProjectsList(mergedProjects);

      // 2. Merge global price book library
      let importedLibrary = Array.isArray(backup.globalPriceBookItems) ? backup.globalPriceBookItems : [];
      const existingLibIds = new Set(globalSavedItems.map(i => i.savedId));
      const newItemsToAdd = importedLibrary.filter(i => !existingLibIds.has(i.savedId));
      const mergedCustomItems = [...globalSavedItems, ...newItemsToAdd];
      setGlobalSavedItems(mergedCustomItems);
      saveGlobalPriceBookLibrary(mergedCustomItems);

      setPendingBackupRestore(null);
      setSaveStatusToast(`ผสานโครงการและคลังราคาเรียบร้อย (เพิ่ม ${importedToMerge.length} โครงการ, คลังรวม ${mergedCustomItems.length} รายการ) ✓`);
      setTimeout(() => setSaveStatusToast(''), 3500);
    }
  };
  const handleExportExcel = async () => {
    if (!canAccessFeature('export_excel', licenseSession.tier)) {
      setUpgradeModalFeature('ส่งออกไฟล์ Excel (.xlsx) ยื่นกู้ธนาคาร');
      return;
    }
    setIsExporting(true);
    try {
      await exportBOQToExcel({
        items,
        projectName: projectName || 'โครงการก่อสร้าง',
        houseAreaSqm: houseAreaSqm || 120,
        quotationMeta,
        milestones,
        overheadPercent: overheadPercent ?? 7,
        vatPercent: vatPercent ?? 7
      });
    } catch (err) {
      console.error('Failed to export Excel:', err);
      setSaveStatusToast('⚠️ เกิดข้อผิดพลาดในการสร้างไฟล์ Excel');
      setTimeout(() => setSaveStatusToast(''), 4000);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCSV = async () => {
    if (!canAccessFeature('export_csv', licenseSession.tier)) {
      setUpgradeModalFeature('ส่งออกไฟล์ตาราง CSV');
      return;
    }
    setIsExporting(true);
    try {
      let csvContent = '\uFEFF';
      csvContent += `โครงการ,"${(projectName || 'โครงการ').replace(/"/g, '""')}"\n`;
      csvContent += `พื้นที่ใช้สอยบ้าน,${houseAreaSqm},ตร.ม.\n`;
      csvContent += `งบประมาณเฉลี่ยต่อ ตร.ม.,${costPerSqm},บาท/ตร.ม.\n\n`;
      csvContent += 'หมวด,รายการ,สเปก,ปริมาณ,หน่วย,ราคาวัสดุต่อหน่วย,เผื่อเศษ(%),รวมค่าวัสดุ,ราคาค่าแรงต่อหน่วย,รวมค่าแรง,รวมทั้งสิ้น\n';
      items.forEach(item => {
        const wasteMult = 1 + ((item.wastePercent || 0) / 100);
        const matTotal = (item.quantity || 0) * (item.materialUnitPrice || 0) * wasteMult;
        const labTotal = (item.quantity || 0) * (item.laborUnitPrice || 0);
        const lineTotal = matTotal + labTotal;
        const catName = CATEGORY_LABELS[item.category]?.title || item.category;
        const cleanName = `"${(item.name || '').replace(/"/g, '""')}"`;
        const cleanSpec = `"${(item.spec || '').replace(/"/g, '""')}"`;
        const cleanCat = `"${(catName || '').replace(/"/g, '""')}"`;
        csvContent += `${cleanCat},${cleanName},${cleanSpec},${item.quantity},"${item.unit}",${item.materialUnitPrice},${item.wastePercent},${Math.round(matTotal)},${item.laborUnitPrice},${Math.round(labTotal)},${Math.round(lineTotal)}\n`;
      });
      csvContent += `\n,,,,,,,,,สรุปรวมค่าวัสดุ,${summary.totalMaterial}\n`;
      csvContent += `,,,,,,,,,สรุปรวมค่าแรงงาน,${summary.totalLabor}\n`;
      csvContent += `,,,,,,,,,รวมต้นทุนตรง (Direct Cost),${summary.directCost}\n`;
      csvContent += `,,,,,,,,,ค่าดำเนินการ/กำไร (${overheadPercent}%),${summary.overheadCost}\n`;
      csvContent += `,,,,,,,,,ภาษีมูลค่าเพิ่ม VAT (${vatPercent}%),${summary.vatAmount}\n`;
      csvContent += `,,,,,,,,,ราคาสุทธิรวมทั้งสิ้น (Grand Total),${summary.grandTotal}\n`;
      csvContent += `,,,,,,,,,ราคาต่อ ตร.ม. (บาท/ตร.ม.),${costPerSqm}\n\n`;
      const bytes = new TextEncoder().encode(csvContent);
      const base64 = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
      await Flow.download({
        base64,
        mimeType: 'text/csv',
        filename: `BOQ_${projectName.replace(/[^a-zA-Z0-9ก-๙]/g, '_')}_${houseAreaSqm}sqm_${Date.now()}.csv`
      });
    } catch (e) {
      console.error('CSV Export failed:', e);
    } finally {
      setIsExporting(false);
    }
  };
  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Hidden File Input for Loading Projects */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleLoadProjectFile}
        accept=".json,application/json"
        className="hidden"
      />
      {/* Header Bar */}
      <header className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-col gap-2 shrink-0">
        {/* Row 1: ชื่อโครงการ + โหมดหลัก + ปุ่มฟังก์ชันหลัก */}
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          {/* Logo & Project Title */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-cyan-500 flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
              <span className="material-symbols-outlined text-white text-xl">real_estate_agent</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="font-bold text-sm bg-transparent border-0 border-b border-transparent hover:border-slate-700 focus:border-indigo-400 focus:outline-none text-white w-56 sm:w-72 px-1"
                  placeholder="ชื่อโครงการ / สัญญาจ้าง"
                />
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-mono font-semibold shrink-0">
                  {houseAreaSqm} ตร.ม.
                </span>
              </div>
              <div className="flex items-center gap-2 pl-1 text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>ร่างอัตโนมัติ {lastAutoSavedTime ? `(${lastAutoSavedTime})` : ''}</span>
                </span>
                {saveStatusToast && (
                  <span className="text-amber-300 font-medium px-1.5 py-0.2 rounded bg-amber-500/10 border border-amber-500/20">
                    {saveStatusToast}
                  </span>
                )}
              </div>
            </div>
          </div>
          {/* Main Views Tabs */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800 shadow-inner">
              <button
                onClick={() => {
                  if (!canAccessFeature('multi_projects', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบจัดการหลายโครงการ (Multi-Projects)');
                    return;
                  }
                  setActiveMainTab('dashboard');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMainTab === 'dashboard'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 font-black'
                    : 'text-amber-400/90 hover:text-amber-300'
                }`}
              >
                <span className="material-symbols-outlined text-sm">dashboard</span>
                <span>Dashboard โครงการ ({projects.length})</span>
                {!canAccessFeature('multi_projects', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400 font-normal">🔒</span>
                )}
              </button>
              <button
                onClick={() => setActiveMainTab('boq_estimate')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMainTab === 'boq_estimate'
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className="material-symbols-outlined text-sm">calculate</span>
                <span>1. ตาราง BOQ</span>
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('site_procurement', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบสั่งซื้อวัสดุหน้างาน (Site Procurement)');
                    return;
                  }
                  setActiveMainTab('site_procurement');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMainTab === 'site_procurement'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 font-black'
                    : 'text-amber-400/90 hover:text-amber-300'
                }`}
              >
                <span className="material-symbols-outlined text-sm">local_shipping</span>
                <span>2. สั่งซื้อหน้างาน ({siteMaterialItems.length})</span>
                {!canAccessFeature('site_procurement', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400 font-normal">🔒</span>
                )}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('gantt_schedule', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบตารางแผนงาน Gantt Chart');
                    return;
                  }
                  setActiveMainTab('gantt_schedule');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMainTab === 'gantt_schedule'
                    ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30 font-black'
                    : 'text-cyan-400 hover:text-cyan-300'
                }`}
              >
                <span className="material-symbols-outlined text-sm">timeline</span>
                <span>3. แผนงาน Gantt</span>
                {!canAccessFeature('gantt_schedule', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400 font-normal">🔒</span>
                )}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('actual_cost_tracker', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบคุมต้นทุนจริง & กำไรหน้างาน (Actual Cost)');
                    return;
                  }
                  setActiveMainTab('actual_cost_tracker');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeMainTab === 'actual_cost_tracker'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/30 font-black'
                    : 'text-emerald-400 hover:text-emerald-300'
                }`}
              >
                <span className="material-symbols-outlined text-sm">account_balance_wallet</span>
                <span>4. คุมต้นทุนจริง & กำไร ({actualExpenses.length})</span>
                {!canAccessFeature('actual_cost_tracker', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400 font-normal">🔒</span>
                )}
              </button>
            </div>
            {/* Actions & Export */}
            <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setIsResetZeroModalOpen(true)}
                className="px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-300 hover:text-white text-xs font-bold flex items-center gap-1 shadow-sm transition active:scale-95"
                title="เซ็ต 0 ปริมาณงานทั้งหมดใน BOQ เพื่อเริ่มกรอกใหม่"
              >
                <span className="material-symbols-outlined text-sm text-rose-400">restart_alt</span>
                <span>เซ็ต 0</span>
              </button>
              
              {/* AI ตรวจสอบความถูกต้อง BOQ */}
              <button
                onClick={() => {
                  if (!canAccessFeature('ai_sanity_check', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบ AI ตรวจสอบความถูกต้อง BOQ ตาม วสท.');
                    return;
                  }
                  setIsSanityCheckOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-black flex items-center gap-1 shadow-sm transition active:scale-95"
                title="AI ตรวจสอบความขัดแย้งของปริมาณงาน สัดส่วนวิศวกรรม วสท. และรายการที่อาจลืมคิด"
              >
                <span className="material-symbols-outlined text-sm">verified_user</span>
                <span>AI ตรวจ BOQ</span>
                {!canAccessFeature('ai_sanity_check', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400 font-normal">🔒</span>
                )}
              </button>

              <button
                onClick={() => {
                  if (!canAccessFeature('cost_analytics', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบวิเคราะห์สัดส่วนต้นทุนและกำไรสุทธิ');
                    return;
                  }
                  setIsCostAnalyticsOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-black flex items-center gap-1 shadow-sm transition active:scale-95"
                title="วิเคราะห์สัดส่วนวัสดุ ค่าแรง กำไร และเรดาร์ความเสี่ยงต้นทุน 5 จุด"
              >
                <span className="material-symbols-outlined text-sm">analytics</span>
                <span>วิเคราะห์ต้นทุน</span>
                {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('milestones_manager', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบบริหารและแบ่งงวดงาน');
                    return;
                  }
                  setIsMilestonesModalOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black flex items-center gap-1 shadow-sm transition active:scale-95"
                title="ปรับสัดส่วนเปอร์เซ็นต์งวดงาน 3/4/5/6 งวด"
              >
                <span className="material-symbols-outlined text-sm">payments</span>
                <span>งวดงาน ({milestones.length})</span>
                {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('export_quotation', licenseSession.tier)) {
                    setUpgradeModalFeature('ออกใบเสนอราคาอย่างเป็นทางการและพิมพ์ PDF');
                    return;
                  }
                  setIsQuotationModalOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black flex items-center gap-1 shadow-sm transition active:scale-95"
                title="ออกใบเสนอราคาอย่างเป็นทางการและพิมพ์ / บันทึก PDF"
              >
                <span className="material-symbols-outlined text-sm">picture_as_pdf</span>
                <span>พิมพ์ PDF</span>
                {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('project_files_json', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบบันทึกและสำรองไฟล์โครงการ (.json)');
                    return;
                  }
                  handleSaveProjectFile();
                }}
                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition active:scale-95"
                title="บันทึกไฟล์โครงการ (.json)"
              >
                <span className="material-symbols-outlined text-sm text-emerald-400">save</span>
                <span>เซฟ</span>
                {!canAccessFeature('project_files_json', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400">🔒</span>
                )}
              </button>
              <button
                onClick={() => {
                  if (!canAccessFeature('project_files_json', licenseSession.tier)) {
                    setUpgradeModalFeature('ระบบเปิดไฟล์โครงการเดิม (.json)');
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition active:scale-95"
                title="เปิดไฟล์โครงการเดิมกลับมาทำต่อ"
              >
                <span className="material-symbols-outlined text-sm text-cyan-400">file_open</span>
                <span>เปิด</span>
                {!canAccessFeature('project_files_json', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400">🔒</span>
                )}
              </button>
              <button
                onClick={handleExportExcel}
                disabled={isExporting}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shadow-sm"
                title="ส่งออกรายการเป็นไฟล์ Excel (.xlsx) สวยงามสำหรับยื่นกู้ธนาคาร (ธอส./ออมสิน)"
              >
                <span className="material-symbols-outlined text-sm text-emerald-400">description</span>
                <span>Excel (.xlsx)</span>
                {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
              </button>
              <button
                onClick={handleExportCSV}
                disabled={isExporting}
                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition active:scale-95"
                title="ส่งออกตารางเป็นไฟล์ CSV"
              >
                <span className="material-symbols-outlined text-sm text-amber-300">table_view</span>
                <span>CSV</span>
                {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
              </button>
              <button
                onClick={() => setIsPriceBookModalOpen(true)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shadow-sm"
                title={`ฐานราคาภูมิภาค: ${priceBookConfig.regionName} (วัสดุ ${(priceBookConfig.materialMultiplier * 100).toFixed(0)}%, ค่าแรง ${(priceBookConfig.laborMultiplier * 100).toFixed(0)}%)`}
              >
                <span className="material-symbols-outlined text-sm text-amber-400">public</span>
                <span className="hidden sm:inline">คลังราคา & โซนพื้นที่</span>
                <span className="sm:hidden">คลังราคา</span>
                <span className="text-[10px] bg-amber-500/30 text-amber-200 px-1.5 py-0.2 rounded font-mono hidden md:inline">
                  {priceBookConfig.regionId === 'custom' ? 'Custom' : priceBookConfig.regionName.split(' ')[0]}
                </span>
                {!canAccessFeature('price_book', licenseSession.tier) && (
                  <span className="text-[10px] text-amber-400">🔒</span>
                )}
              </button>
            </div>

            {/* License & Account Status Badge */}
            <div className="flex items-center gap-1.5 shrink-0 pl-1 border-l border-slate-800">
              {licenseSession.tier === 'owner' && (
                <div className="flex items-center gap-1.5 bg-amber-500/20 border border-amber-400/40 text-amber-300 px-2.5 py-1 rounded-xl text-xs font-bold font-prompt">
                  <span>👑 เจ้าของระบบ (Owner)</span>
                  <button
                    onClick={() => setIsOwnerKeyModalOpen(true)}
                    className="ml-1 px-2 py-0.5 bg-amber-500 text-slate-950 rounded hover:bg-amber-400 font-bold transition text-[11px] shadow"
                    title="สร้าง License Key สำหรับลูกค้าที่สั่งซื้อ"
                  >
                    🔑 สร้าง Key ลูกค้า
                  </button>
                </div>
              )}
              {licenseSession.tier === 'starter' && (
                <div className="bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 px-2.5 py-1 rounded-xl text-xs font-bold font-prompt flex items-center gap-1">
                  <span>🟢 แพ็กเกจ Starter</span>
                </div>
              )}
              {licenseSession.tier === 'pro' && (
                <div className="bg-amber-500/20 border border-amber-400/40 text-amber-300 px-2.5 py-1 rounded-xl text-xs font-bold font-prompt flex items-center gap-1">
                  <span>⭐ แพ็กเกจ Pro Contractor</span>
                </div>
              )}
              {(licenseSession.tier === 'vip' || licenseSession.tier === 'enterprise') && (
                <div className="bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 px-2.5 py-1 rounded-xl text-xs font-bold font-prompt flex items-center gap-1">
                  <span>💎 แพ็กเกจ VIP Corporate (100%)</span>
                </div>
              )}
              {licenseSession.tier === 'demo' && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setIsAccessLockOpen(true)}
                    className="bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-300 px-2.5 py-1 rounded-xl text-xs font-bold font-prompt flex items-center gap-1 transition"
                  >
                    <span className="material-symbols-outlined text-sm">lock</span>
                    <span>โหมด Demo (คลิกเพื่อใส่รหัส)</span>
                  </button>
                  <a
                    href="https://kanpisek111-kpn.github.io/construction-boq-salespage/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1 bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-prompt font-bold text-xs px-2.5 py-1 rounded-xl shadow transition"
                  >
                    <span>อัปเกรด</span>
                    <span className="material-symbols-outlined text-xs">arrow_forward</span>
                  </a>
                </div>
              )}
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-rose-400 border border-slate-700/80 transition"
                title="ออกจากระบบ / สลับรหัสผ่าน"
              >
                <span className="material-symbols-outlined text-sm">logout</span>
              </button>
            </div>

            {/* โหมดหน้างานกลางแจ้ง Icon เล็กๆ มุมขวาบนสุด */}
            <button
              onClick={() => setIsDaylightMode(prev => !prev)}
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition active:scale-90 border shrink-0 ${
                isDaylightMode
                  ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-md shadow-amber-400/40 ring-2 ring-amber-300'
                  : 'bg-slate-900 hover:bg-slate-800 text-amber-400 hover:text-amber-300 border-slate-700/80 shadow-sm'
              }`}
              title={isDaylightMode ? 'โหมดสว่างสู้แดด (คลิกเพื่อสลับกลับสู่โหมดปกติ)' : 'โหมดหน้างานกลางแจ้ง (High-Contrast Daylight สำหรับตรวจหน้างานตากแดด)'}
            >
              <span className="material-symbols-outlined text-lg font-bold">
                {isDaylightMode ? 'light_mode' : 'wb_sunny'}
              </span>
            </button>
          </div>
        </div>
        {/* Row 2: แถบเครื่องมือคำนวณวัสดุครบวงจร */}
        <div className="flex items-center justify-between bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-800/90 overflow-x-auto gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] uppercase font-bold text-indigo-400 tracking-wider flex items-center gap-1 shrink-0 mr-1">
              <span className="material-symbols-outlined text-xs">handyman</span>
              เครื่องมือคำนวณ:
            </span>
            
            {/* 🚀 Quick BOQ Wizard 3 นาที */}
            <button
              onClick={() => setIsQuickWizardOpen(true)}
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-md shadow-orange-500/25 transition active:scale-95 shrink-0"
              title="ตัวช่วยสร้าง BOQ สำเร็จรูป 10 หมวดงาน ครบวงจรใน 3 นาที"
            >
              <span className="material-symbols-outlined text-sm text-slate-950 font-black">bolt</span>
              <span>🚀 สร้าง BOQ ด่วน 3 นาที</span>
            </button>
            {/* 1. โครงสร้าง: เสา-คาน-พื้น */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsStructureModalOpen, '1. เสา-คาน-พื้น')}
              className="px-2.5 py-1 rounded-lg bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-cyan-400">apartment</span>
              <span>1. เสา-คาน-พื้น</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 1.1 บันได คสล. */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsStairModalOpen, '1.1 บันได คสล.')}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-950 to-indigo-950 hover:from-cyan-900 hover:to-indigo-900 border border-cyan-400/60 text-cyan-200 text-xs font-black flex items-center gap-1.5 transition active:scale-95 shrink-0 shadow-sm"
              title="คำนวณบันได คสล."
            >
              <span className="material-symbols-outlined text-sm text-cyan-300 font-bold">stairs</span>
              <span>1.1 บันได คสล.</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 2. โครงหลังคา & มุง */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsRoofModalOpen, '2. หลังคา & มุง')}
              className="px-2.5 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-amber-400">roofing</span>
              <span>2. หลังคา & มุง</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 3. ผนังก่อฉาบ & ทับหลัง */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsMasonryModalOpen, '3. ผนังก่อฉาบ')}
              className="px-2.5 py-1 rounded-lg bg-orange-950/70 hover:bg-orange-900 border border-orange-500/40 text-orange-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-orange-400">handyman</span>
              <span>3. ผนังก่อฉาบ</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 4. ประตูห้อง (70/80/90) */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsRoomDoorModalOpen, '4. ประตูห้อง')}
              className="px-2.5 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900 border border-amber-600/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-amber-400">meeting_room</span>
              <span>4. ประตูห้อง</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 5. อลูมิเนียม */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsAluminumModalOpen, '5. อลูมิเนียม')}
              className="px-2.5 py-1 rounded-lg bg-teal-950/70 hover:bg-teal-900 border border-teal-500/40 text-teal-200 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-teal-400">door_front</span>
              <span>5. อลูมิเนียม</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 6. กระเบื้องพื้น & ผนัง */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsTileModalOpen, '6. กระเบื้อง')}
              className="px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-emerald-400">grid_view</span>
              <span>6. กระเบื้อง</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 6.1 ฝ้าเพดาน & C-Line */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsCeilingModalOpen, '6.1 ฝ้าเพดาน & C-Line')}
              className="px-2.5 py-1 rounded-lg bg-teal-950/80 hover:bg-teal-900 border border-teal-500/60 text-teal-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0 shadow-sm"
              title="คำนวณงานฝ้าเพดาน ถอดโครง C-Line ฉากริม ปูนฉาบ และอุปกรณ์ครบชุด"
            >
              <span className="material-symbols-outlined text-sm text-teal-400 font-bold">view_quilt</span>
              <span>6.1 ฝ้า & C-Line</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 7. ท่อประปา & สุขาภิบาล */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsSanitaryModalOpen, '7. ท่อประปา')}
              className="px-2.5 py-1 rounded-lg bg-blue-950/80 hover:bg-blue-900 border border-blue-500/60 text-blue-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-blue-400 font-bold">plumbing</span>
              <span>7. ท่อประปา</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 7.1 อุปกรณ์ห้องน้ำและสุขภัณฑ์ */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsSanitaryFixtureModalOpen, '7.1 สุขภัณฑ์ & อุปกรณ์')}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-blue-950 via-cyan-950 to-teal-950 hover:from-blue-900 hover:to-cyan-900 border border-cyan-400/80 text-cyan-200 text-xs font-black flex items-center gap-1.5 transition active:scale-95 shrink-0 shadow-md"
            >
              <span className="material-symbols-outlined text-sm text-cyan-300 font-bold">wash</span>
              <span>7.1 สุขภัณฑ์ & อุปกรณ์</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 8. สายไฟ วสท. */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsElectricalModalOpen, '8. คำนวณสายไฟ')}
              className="px-2.5 py-1 rounded-lg bg-yellow-950/80 hover:bg-yellow-900 border border-yellow-500/60 text-yellow-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-yellow-400 font-bold">bolt</span>
              <span>8. คำนวณสายไฟ</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 9. บัวพื้น-บัวปูน-หินกาบ */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsDecorationModalOpen, '9. ตกแต่งบัว-หิน')}
              className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-rose-400">architecture</span>
              <span>9. ตกแต่งบัว-หิน</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 10. งานภายนอก */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsExternalModalOpen, '10. งานภายนอก')}
              className="px-2.5 py-1 rounded-lg bg-purple-950/70 hover:bg-purple-900 border border-purple-500/40 text-purple-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-purple-400">fence</span>
              <span>10. งานภายนอก</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
            {/* 11. สีอาคาร & สีเหล็ก */}
            <button
              onClick={() => openEstimatorIfAllowed(setIsPaintModalOpen, '11. สีอาคาร & เหล็ก')}
              className="px-2.5 py-1 rounded-lg bg-pink-950/80 hover:bg-pink-900 border border-pink-500/60 text-pink-200 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-sm text-pink-400 font-bold">format_paint</span>
              <span>11. สีอาคาร & เหล็ก</span>
              {licenseSession.tier === 'demo' && <span className="text-[10px]">🔒</span>}
            </button>
          </div>
          {/* 📸 AI สแกนแปลนบ้านด้วยภาพถ่าย (Gemini Multimodal Takeoff) */}
          <div className="shrink-0 pl-2 border-l border-slate-800">
            <button
              onClick={() => {
                if (!canAccessFeature('plan_analyzer', licenseSession.tier)) {
                  setUpgradeModalFeature('📸 AI สแกนแบบแปลนบ้าน (Gemini Multimodal Takeoff)');
                  return;
                }
                setIsPlanModalOpen(true);
              }}
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-cyan-500/25 transition active:scale-95 shrink-0 animate-pulse hover:animate-none"
              title="ถ่ายภาพแปลนบ้านด้วยมือถือหรืออัปโหลดแบบ PDF ให้ Gemini AI แกะแบบและคำนวณ BOQ อัตโนมัติ"
            >
              <span className="material-symbols-outlined text-sm font-black">document_scanner</span>
              <span>📸 AI สแกนแปลนบ้าน</span>
              {!canAccessFeature('plan_analyzer', licenseSession.tier) && (
                <span className="text-[10px] text-amber-400 font-normal">🔒</span>
              )}
            </button>
          </div>
        </div>
      </header>
      {/* Main Container */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 min-w-0 overflow-y-auto md:overflow-hidden">
        {/* Left Side: Category Navigator & House Area Controls */}
        {activeMainTab === 'boq_estimate' && (
          <aside className="w-full md:w-72 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-900/70 p-4 flex flex-col justify-between shrink-0 overflow-y-auto max-md:max-h-80">
            <div className="flex flex-col gap-4">
              {/* HOUSE AREA CONTROLLER CARD */}
              <div className="bg-gradient-to-br from-indigo-950/80 via-slate-900 to-cyan-950/80 p-4 rounded-2xl border-2 border-indigo-500/50 shadow-xl shadow-indigo-950/40 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-indigo-400 text-base">square_foot</span>
                    พื้นที่ใช้สอยบ้าน (ตร.ม.)
                  </span>
                  <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold">
                    Scale Mode
                  </span>
                </div>
                <div className="flex items-center gap-2 bg-slate-950/80 border border-indigo-400/50 rounded-xl px-2 py-1.5 focus-within:border-indigo-400 transition">
                  <button
                    type="button"
                    onClick={() => handleStepArea(-10)}
                    className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center justify-center text-sm transition shrink-0"
                    title="ลดขนาด 10 ตร.ม."
                  >
                    -
                  </button>
                  <input
                    type="text"
                    value={areaInputText}
                    placeholder="120"
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setAreaInputText(valStr);
                      const val = parseFloat(valStr);
                      if (!isNaN(val) && val >= 10) {
                        handleAreaChange(val);
                      }
                    }}
                    onBlur={() => {
                      const val = parseFloat(areaInputText);
                      if (isNaN(val) || val < 10) {
                        const fallback = Math.max(10, houseAreaSqm);
                        setAreaInputText(String(fallback));
                        handleAreaChange(fallback);
                      } else {
                        handleAreaChange(val);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full text-center bg-transparent text-2xl font-black font-mono text-amber-400 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-300 shrink-0 pr-1">ตร.ม.</span>
                  <button
                    type="button"
                    onClick={() => handleStepArea(10)}
                    className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold flex items-center justify-center text-sm transition shrink-0"
                    title="เพิ่มขนาด 10 ตร.ม."
                  >
                    +
                  </button>
                </div>
                {/* Area Slider */}
                <div className="flex flex-col gap-1">
                  <input
                    type="range"
                    min="30"
                    max="400"
                    step="5"
                    value={houseAreaSqm}
                    onChange={(e) => handleAreaChange(parseInt(e.target.value) || 30)}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                    <span>30 ตร.ม.</span>
                    <span>150 ตร.ม.</span>
                    <span>400 ตร.ม.</span>
                  </div>
                </div>
                {/* Quick Area Presets */}
                <div className="flex flex-col gap-1 pt-1 border-t border-slate-800">
                  <span className="text-[10px] text-slate-400 font-medium">ขนาดบ้านยอดนิยม:</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[60, 90, 120, 150, 180, 220, 260, 320].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleQuickPresetArea(preset)}
                        className={`py-1 text-[11px] rounded-lg font-mono font-semibold transition ${
                          houseAreaSqm === preset
                            ? 'bg-amber-400 text-slate-950 font-bold shadow'
                            : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResetZeroModalOpen(true)}
                  className="w-full py-1.5 px-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 border border-rose-500/40 text-rose-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
                >
                  <span className="material-symbols-outlined text-sm text-rose-400">restart_alt</span>
                  <span>เซ็ต 0 งานทั้งหมดเพื่อเริ่มใหม่</span>
                </button>
              </div>
              {/* งวดงานชำระเงิน */}
              <div className="p-3 bg-gradient-to-br from-emerald-950/60 to-slate-950 rounded-xl border border-emerald-500/40 flex flex-col gap-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-emerald-400">payments</span>
                    งวดงานชำระเงิน ({milestones.length} งวด)
                  </span>
                  <button
                    onClick={() => {
                      if (!canAccessFeature('gantt_schedule', licenseSession.tier)) {
                        setUpgradeModalFeature('ผังความคืบหน้าโครงการ Gantt Chart');
                        return;
                      }
                      setActiveMainTab('gantt_schedule');
                    }}
                    className="text-[10px] font-mono text-cyan-400 hover:underline flex items-center gap-0.5"
                  >
                    <span>ผัง Gantt</span>
                    <span className="material-symbols-outlined text-xs">arrow_forward</span>
                  </button>
                </div>
                <div className="flex flex-col gap-1 text-[11px] font-mono">
                  {milestones.slice(0, 3).map((m) => (
                    <div key={m.id} className="flex justify-between items-center text-slate-300 py-0.5">
                      <span className="truncate pr-1 text-slate-400">• งวด {m.milestoneNumber} ({m.percentage}%):</span>
                      <span className="font-bold text-white shrink-0">฿{Math.round(summary.grandTotal * (m.percentage / 100)).toLocaleString()}</span>
                    </div>
                  ))}
                  {milestones.length > 3 && (
                    <span className="text-[10px] text-slate-500 italic text-right">+ อีก {milestones.length - 3} งวดงาน</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!canAccessFeature('milestones_manager', licenseSession.tier)) {
                      setUpgradeModalFeature('ระบบจัดการงวดงานและเกณฑ์การตรวจรับ');
                      return;
                    }
                    setIsMilestonesModalOpen(true);
                  }}
                  className="w-full mt-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow"
                >
                  <span className="material-symbols-outlined text-sm">tune</span>
                  <span>ปรับแต่งงวดงาน & เกณฑ์ตรวจรับ</span>
                </button>
              </div>
              {/* Category Navigator List */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between px-2 mb-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    หมวดหมู่งาน ({Object.keys(CATEGORY_LABELS).length})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddItem(selectedCategory === 'all' ? 'structure' : selectedCategory)}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-0.5"
                    title="เพิ่มรายการใหม่"
                  >
                    <span className="material-symbols-outlined text-xs">add_circle</span>
                    <span>+ รายการ</span>
                  </button>
                </div>
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                    selectedCategory === 'all'
                      ? 'bg-indigo-600 text-white font-bold shadow-md shadow-indigo-600/30'
                      : 'text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">view_list</span>
                    <span>แสดงทุกหมวดหมู่งาน</span>
                  </div>
                  <span className="font-mono text-[10px] opacity-80">{items.length}</span>
                </button>
                {(Object.keys(CATEGORY_LABELS) as ConstructionCategory[]).map(catKey => {
                  const info = CATEGORY_LABELS[catKey];
                  const count = items.filter(i => i.category === catKey).length;
                  const isSelected = selectedCategory === catKey;
                  return (
                    <button
                      key={catKey}
                      onClick={() => setSelectedCategory(catKey)}
                      className={`flex items-center justify-between px-3 py-1.5 rounded-xl text-xs transition text-left ${
                        isSelected
                          ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40 font-semibold'
                          : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="material-symbols-outlined text-sm">{info.icon}</span>
                        <span className="truncate">{info.title.split('. ')[1] || info.title}</span>
                      </div>
                      <span className="font-mono text-[10px] ml-1 bg-slate-800 px-1.5 py-0.5 rounded text-slate-400">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {/* Rate Adjuster Card */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 mt-4 flex flex-col gap-2.5">
              <span className="text-[11px] font-semibold text-amber-400 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">settings_suggest</span>
                ตัวคูณกำไรและภาษี
              </span>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                  <span>ค่าดำเนินการ/กำไร (Overhead):</span>
                  <span className="font-mono text-white font-bold">{overheadPercent}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="20"
                  value={overheadPercent}
                  onChange={(e) => {
                    const nextVal = parseInt(e.target.value) || 0;
                    pushUndoSnapshot(`ปรับค่าดำเนินการ/กำไรเป็น ${nextVal}%`, 'overhead_percent');
                    setOverheadPercent(nextVal);
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                  <span>ภาษีมูลค่าเพิ่ม (VAT):</span>
                  <span className="font-mono text-white font-bold">{vatPercent}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="10"
                  value={vatPercent}
                  onChange={(e) => {
                    const nextVal = parseInt(e.target.value) || 0;
                    pushUndoSnapshot(`ปรับ VAT เป็น ${nextVal}%`, 'vat_percent');
                    setVatPercent(nextVal);
                  }}
                  className="w-full accent-indigo-400 cursor-pointer"
                />
              </div>
            </div>
          </aside>
        )}
        {/* Middle/Center: Workspace */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto p-0 bg-slate-950 flex flex-col">
          {/* TAB 0: PROJECT DASHBOARD */}
          {activeMainTab === 'dashboard' && (
            <ProjectDashboardView
              projects={projects}
              activeProjectId={activeProjectId}
              onOpenProject={(id) => {
                handleSwitchProject(id);
                setActiveMainTab('boq_estimate');
              }}
              onCreateProject={handleCreateProject}
              onDuplicateProject={handleDuplicateProject}
              onDeleteProject={handleDeleteProject}
              onImportProjectFile={handleLoadProjectFile}
              onUpdateProjectExpenses={handleUpdateProjectExpenses}
              onUpdateProjectStatus={handleUpdateProjectStatus}
              onExportFullBackup={handleExportFullBackup}
              onRestoreFullBackup={handleRestoreFullBackup}
              pendingBackupRestore={pendingBackupRestore}
              onSetPendingBackupRestore={setPendingBackupRestore}
              globalLibraryCount={globalSavedItems.length}
            />
          )}
          {/* TAB 1: BOQ ESTIMATE TABLE */}
          {activeMainTab === 'boq_estimate' && (
            <div className="p-4 sm:p-6 flex flex-col gap-5 flex-1 min-w-0">
            <>
              {/* Summary Metric Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col">
                  <span className="text-xs text-slate-400 font-medium">รวมค่าวัสดุ (Material)</span>
                  <span className="text-xl font-bold font-mono text-white mt-1">
                    ฿{summary.totalMaterial.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-1">คำนวณตามสัดส่วน {houseAreaSqm} ตร.ม.</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col">
                  <span className="text-xs text-slate-400 font-medium">รวมค่าแรงช่าง (Labor)</span>
                  <span className="text-xl font-bold font-mono text-cyan-400 mt-1">
                    ฿{summary.totalLabor.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-1">ตามมาตรฐานราคากลางช่างไทย</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col">
                  <span className="text-xs text-slate-400 font-medium">ต้นทุนตรง (Direct Cost)</span>
                  <span className="text-xl font-bold font-mono text-amber-400 mt-1">
                    ฿{summary.directCost.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-1">
                    ของ {Math.round((summary.totalMaterial / (summary.directCost || 1)) * 100)}% : แรง {Math.round((summary.totalLabor / (summary.directCost || 1)) * 100)}%
                  </span>
                </div>
                <div className="bg-gradient-to-br from-indigo-950/90 to-slate-900 border border-indigo-500/40 p-4 rounded-xl flex flex-col shadow-lg shadow-indigo-950/20">
                  <span className="text-xs text-indigo-300 font-bold">ราคาเฉลี่ยต่อ ตร.ม.</span>
                  <span className="text-2xl font-black font-mono text-amber-300 mt-1">
                    ฿{costPerSqm.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-indigo-200/60 mt-1">
                    บาท / 1 ตร.ม. (สร้างเสร็จพร้อมอยู่)
                  </span>
                </div>
                <div className="bg-gradient-to-br from-cyan-950/80 to-slate-900 border border-cyan-500/40 p-4 rounded-xl flex flex-col shadow-lg shadow-cyan-950/30 col-span-2 md:col-span-1">
                  <span className="text-xs text-cyan-300 font-bold">ราคาสุทธิทั้งหลัง</span>
                  <span className="text-2xl font-black font-mono text-cyan-400 mt-1">
                    ฿{summary.grandTotal.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-cyan-200/60 mt-1">
                    รวม OH ฿{summary.overheadCost.toLocaleString()} + VAT ฿{summary.vatAmount.toLocaleString()}
                  </span>
                </div>
              </div>
              {/* Milestone Payment Schedule Preview Banner */}
              <div className="bg-gradient-to-r from-emerald-950/40 via-slate-900 to-indigo-950/40 border border-emerald-500/40 p-3.5 rounded-xl flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-2xl">payments</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-white">
                        กำหนดการแบ่งชำระเงินตามงวดงานก่อสร้าง ({milestones.length} งวดงาน)
                      </h4>
                      <span className="px-1.5 py-0.2 rounded bg-emerald-400 text-slate-950 font-bold text-[10px]">
                        ครบ 100%
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-300 mt-1 flex-wrap font-mono">
                      {milestones.map((m) => (
                        <span key={m.id} className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                          งวด {m.milestoneNumber}: <strong className="text-emerald-300">{m.percentage}%</strong> (~฿{Math.round(summary.grandTotal * (m.percentage / 100)).toLocaleString()})
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => {
                      if (!canAccessFeature('gantt_schedule', licenseSession.tier)) {
                        setUpgradeModalFeature('ผังความคืบหน้าโครงการ Gantt Chart');
                        return;
                      }
                      setActiveMainTab('gantt_schedule');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition shadow flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-sm">timeline</span>
                    <span>ดูผัง Gantt</span>
                  </button>
                  <button
                    onClick={() => {
                      if (!canAccessFeature('milestones_manager', licenseSession.tier)) {
                        setUpgradeModalFeature('ระบบจัดการงวดงานและเกณฑ์การตรวจรับ');
                        return;
                      }
                      setIsMilestonesModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-sm">tune</span>
                    <span>ปรับแต่งงวดงาน</span>
                  </button>
                  <button
                    onClick={() => {
                      if (!canAccessFeature('export_quotation', licenseSession.tier)) {
                        setUpgradeModalFeature('พิมพ์และส่งออกใบเสนอราคา PDF');
                        return;
                      }
                      setIsQuotationModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold transition border border-slate-700 flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-sm">picture_as_pdf</span>
                    <span>ใบเสนอราคา</span>
                  </button>
                  <button
                    onClick={() => setIsPriceBookModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition shadow flex items-center gap-1.5"
                    title={`ปรับฐานราคาตามภูมิภาคปัจจุบัน: ${priceBookConfig.regionName}`}
                  >
                    <span className="material-symbols-outlined text-sm">public</span>
                    <span>ฐานราคาภูมิภาค ({priceBookConfig.regionName.split(' ')[0]})</span>
                  </button>
                </div>
              </div>
              {/* BOQ Search Bar, Undo/Redo & Count */}
              <div className="flex items-center justify-between flex-wrap gap-3 bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[220px]">
                  <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 w-full sm:w-72 focus-within:border-indigo-400 transition">
                    <span className="material-symbols-outlined text-slate-500 text-sm">search</span>
                    <input
                      type="text"
                      placeholder="ค้นหาชื่อวัสดุ สเปก หรือหน่วยใน BOQ..."
                      value={boqSearchQuery}
                      onChange={(e) => setBoqSearchQuery(e.target.value)}
                      className="bg-transparent text-xs text-white focus:outline-none w-full"
                    />
                    {boqSearchQuery && (
                      <button onClick={() => setBoqSearchQuery('')} className="text-slate-500 hover:text-white">
                        <span className="material-symbols-outlined text-xs">close</span>
                      </button>
                    )}
                  </div>

                  {/* Undo / Redo Buttons */}
                  <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={undoStack.length === 0}
                      title={
                        undoStack.length > 0
                          ? `ย้อนกลับ: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
                          : 'ยังไม่มีรายการให้ย้อนกลับ (Ctrl+Z)'
                      }
                      className="px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 text-amber-300 hover:bg-slate-800 disabled:text-slate-600 disabled:hover:bg-transparent disabled:cursor-not-allowed transition"
                    >
                      <span className="material-symbols-outlined text-sm">undo</span>
                      <span>ย้อนกลับ</span>
                      {undoStack.length > 0 && (
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300">
                          {undoStack.length}
                        </span>
                      )}
                    </button>
                    <div className="w-px h-4 bg-slate-800" />
                    <button
                      type="button"
                      onClick={handleRedo}
                      disabled={redoStack.length === 0}
                      title={
                        redoStack.length > 0
                          ? `ทำซ้ำ: ${redoStack[redoStack.length - 1].label} (Ctrl+Y)`
                          : 'ยังไม่มีรายการให้ทำซ้ำ (Ctrl+Y)'
                      }
                      className="px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 text-slate-300 hover:bg-slate-800 disabled:text-slate-600 disabled:hover:bg-transparent disabled:cursor-not-allowed transition"
                    >
                      <span className="material-symbols-outlined text-sm">redo</span>
                      <span className="hidden sm:inline">ทำซ้ำ</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
                  <span>แสดง <strong>{displayedItems.length}</strong> จากทั้งหมด {items.length} รายการ</span>
                  {boqSearchQuery && (
                    <span className="text-amber-400 font-sans text-[11px] bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      กรองด้วย "{boqSearchQuery}"
                    </span>
                  )}
                </div>
              </div>
              {/* BOQ Main Table */}
              <BOQTable
                items={displayedItems}
                selectedCategory={selectedCategory}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onAddItem={handleAddItem}
              />
            </>
            </div>
          )}
          {/* TAB 2: สรุปรายการวัสดุที่ต้องใช้รวมทั้งหมด */}
          {activeMainTab === 'site_procurement' && (
            <div className="p-4 sm:p-6 flex-1 min-w-0">
              <SiteProcurementView
              items={siteMaterialItems}
              projectName={projectName}
              houseAreaSqm={houseAreaSqm}
              milestones={milestones}
              checkedItems={procurementCheckedItems}
              onToggleCheck={(id) => {
                setProcurementCheckedItems(prev => ({ ...prev, [id]: !prev[id] }));
              }}
              onBulkCheck={(updated) => setProcurementCheckedItems(updated)}
            />
            </div>
          )}
          {/* TAB 3: แผนงาน Gantt Chart */}
          {activeMainTab === 'gantt_schedule' && (
            <div className="p-4 sm:p-6 flex-1 min-w-0">
              <GanttChartScheduleView
              milestones={milestones}
              projectName={projectName}
              projectStartDate={projectStartDate}
              projectEndDate={projectEndDate}
              onUpdateMilestones={handleSaveMilestones}
              grandTotal={summary.grandTotal}
              tasks={ganttTasks}
              onUpdateTasks={setGanttTasks}
              onUpdateProjectStartDate={setProjectStartDate}
              onUpdateProjectEndDate={setProjectEndDate}
              />
            </div>
          )}
          {/* TAB 4: คุมต้นทุนจริง vs BOQ ป้องกันขาดทุน */}
          {activeMainTab === 'actual_cost_tracker' && (
            <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
              <ActualCostTrackerView
                items={items}
                overheadPercent={overheadPercent}
                vatPercent={vatPercent}
                projectName={projectName}
                houseAreaSqm={houseAreaSqm}
                milestones={milestones}
                expenses={actualExpenses}
                onUpdateExpenses={setActualExpenses}
              />
            </div>
          )}
        </main>
      </div>
      {/* Modal ยืนยันการเซ็ต 0 งานทั้งหมด */}
      {isResetZeroModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-md rounded-2xl shadow-2xl p-6 flex flex-col gap-4 text-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">restart_alt</span>
              </div>
              <div>
                <h3 className="text-base font-bold text-white">เซ็ตปริมาณงานทั้งหมดเป็น 0 หรือไม่?</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  เลือกวิธีที่คุณต้องการจัดการกับข้อมูลในตาราง BOQ
                </p>
              </div>
            </div>
            <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 text-xs text-slate-300 leading-relaxed space-y-2">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-sm text-rose-400 shrink-0 mt-0.5">check</span>
                <span><strong>เซ็ต 0 ทุกรายการ:</strong> ปริมาณงาน (Quantity) ทุกแถวจะถูกปรับเป็น 0 โดยชื่อรายการ สเปก และราคาต่อหน่วยจะยังคงอยู่ครบ ให้คุณเริ่มกรอกตัวเลขใหม่ได้ทันที</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-sm text-cyan-400 shrink-0 mt-0.5">refresh</span>
                <span><strong>รีเซ็ตกลับเป็นค่ามาตรฐาน (120 ตร.ม.):</strong> คืนค่าปริมาณและรายการ BOQ ทุกหมวดกลับสู่สูตรคำนวณมาตรฐานเริ่มต้น</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsResetZeroModalOpen(false)}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleResetToDefaultStandard}
                className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/40 text-xs font-bold transition flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-xs">refresh</span>
                <span>คืนค่ามาตรฐาน</span>
              </button>
              <button
                type="button"
                onClick={handleResetAllToZero}
                className="py-2 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition flex items-center justify-center gap-1 shadow-lg shadow-rose-600/30 active:scale-95"
              >
                <span className="material-symbols-outlined text-xs">restart_alt</span>
                <span>ยืนยันเซ็ต 0 ทั้งหมด</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 🪜 Stair Estimator Modal 🪜 */}
      <StairEstimatorModal
        isOpen={isStairModalOpen}
        onClose={() => setIsStairModalOpen(false)}
        onApplyToBOQ={handleApplyStairItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* 🚿 Sanitary & Plumbing Estimator Modal 🚿 */}
      <SanitaryEstimatorModal
        isOpen={isSanitaryModalOpen}
        onClose={() => setIsSanitaryModalOpen(false)}
        onApplyToBOQ={(newItems) => handleApplyCategoryItems(newItems, 'sanitary')}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* 🚽 Sanitary Fixtures & Bathroom Accessories Modal 🚽 */}
      <SanitaryFixtureSelectorModal
        isOpen={isSanitaryFixtureModalOpen}
        onClose={() => setIsSanitaryFixtureModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* 🌟 Ceiling & C-Line Estimator Modal 🌟 */}
      <CeilingEstimatorModal
        isOpen={isCeilingModalOpen}
        onClose={() => setIsCeilingModalOpen(false)}
        onApplyToBOQ={handleApplyCeilingItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* 🎨 Paint & Steel Coating Estimator Modal 🎨 */}
      <PaintEstimatorModal
        isOpen={isPaintModalOpen}
        onClose={() => setIsPaintModalOpen(false)}
        onApplyToBOQ={handleApplyPaintItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Milestones Manager Modal */}
      <MilestonesManagerModal
        isOpen={isMilestonesModalOpen}
        onClose={() => setIsMilestonesModalOpen(false)}
        milestones={milestones}
        onSaveMilestones={handleSaveMilestones}
        grandTotal={summary.grandTotal}
      />
      {/* Official Quotation & PDF Print Modal */}
      <QuotationPrintModal
        isOpen={isQuotationModalOpen}
        onClose={() => setIsQuotationModalOpen(false)}
        projectName={projectName}
        houseAreaSqm={houseAreaSqm}
        items={items}
        overheadPercent={overheadPercent}
        vatPercent={vatPercent}
        quotationMeta={quotationMeta}
        onUpdateMeta={setQuotationMeta}
        onUpdateProjectName={setProjectName}
        milestones={milestones}
        licenseTier={licenseSession.tier}
        onRequestUpgrade={(feature) => setUpgradeModalFeature(feature)}
      />
      {/* Electrical & Wire Sizing Modal */}
      <ElectricalEstimatorModal
        isOpen={isElectricalModalOpen}
        onClose={() => setIsElectricalModalOpen(false)}
        onApplyToBOQ={(newItems) => handleApplyCategoryItems(newItems, 'electrical')}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Decoration Estimator Modal */}
      <DecorationEstimatorModal
        isOpen={isDecorationModalOpen}
        onClose={() => setIsDecorationModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* External Works Modal */}
      <ExternalWorksModal
        isOpen={isExternalModalOpen}
        onClose={() => setIsExternalModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Masonry Estimator Modal */}
      <MasonryEstimatorModal
        isOpen={isMasonryModalOpen}
        onClose={() => setIsMasonryModalOpen(false)}
        onApplyToBOQ={handleApplyMasonryItems}
        currentHouseAreaSqm={houseAreaSqm}
        existingMasonryItems={items.filter(item => item.category === 'masonry_wall')}
      />
      {/* Room Door Selector Modal */}
      <RoomDoorSelectorModal
        isOpen={isRoomDoorModalOpen}
        onClose={() => setIsRoomDoorModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Aluminum Selector Modal */}
      <AluminumSelectorModal
        isOpen={isAluminumModalOpen}
        onClose={() => setIsAluminumModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Tile Selector Modal */}
      <TileSelectorModal
        isOpen={isTileModalOpen}
        onClose={() => setIsTileModalOpen(false)}
        onAddItems={handleMergeNewItems}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Structure Estimator Modal */}
      <StructureEstimatorModal
        isOpen={isStructureModalOpen}
        onClose={() => setIsStructureModalOpen(false)}
        onApplyToBOQ={(newItems) => handleApplyCategoryItems(newItems, 'structure')}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* Roof Estimator Modal */}
      <RoofEstimatorModal
        isOpen={isRoofModalOpen}
        onClose={() => setIsRoofModalOpen(false)}
        onApplyToBOQ={(newItems) => handleApplyCategoryItems(newItems, 'roof')}
        currentHouseAreaSqm={houseAreaSqm}
      />
      {/* AI Plan Analyzer Modal */}
      <PlanAnalyzerModal
        isOpen={isPlanModalOpen}
        onClose={() => setIsPlanModalOpen(false)}
        onMergeItems={handleMergePlanItems}
        onUpdateHouseArea={handleAreaChange}
      />
    
      {/* Quick BOQ Wizard Modal */}
      
      {/* AI Sanity & Safety Check Modal */}
      <AISanityCheckModal
        isOpen={isSanityCheckOpen}
        onClose={() => setIsSanityCheckOpen(false)}
        items={items}
        houseAreaSqm={houseAreaSqm}
        overheadPercent={overheadPercent}
        vatPercent={vatPercent}
        projectName={projectName}
        onApplyFixes={(updatedItems) => {
          pushUndoSnapshot('แก้ไขรายการอัตโนมัติ (AI Sanity Check)');
          setItems(updatedItems);
        }}
      />
      <QuickBOQWizardModal
        isOpen={isQuickWizardOpen}
        onClose={() => setIsQuickWizardOpen(false)}
        currentHouseAreaSqm={houseAreaSqm}
        onApplyBOQ={(newItems, name, area) => {
          pushUndoSnapshot(`สร้าง BOQ ด่วน (${name})`);
          const finalItems = priceBookConfig.autoApplyToNewItems 
            ? applyPriceBookToItems(newItems, priceBookConfig) 
            : newItems;
          setItems(finalItems);
          setProjectName(name);
          setHouseAreaSqm(area);
          setAreaInputText(String(area));
          setSelectedCategory('all');
          setBoqSearchQuery('');
          setActiveMainTab('boq_estimate');
          setSaveStatusToast(`สร้างรายการ BOQ สำหรับ "${name}" (${area} ตร.ม.) สำเร็จเรียบร้อย ✓`);
          setTimeout(() => setSaveStatusToast(''), 4000);
        }}
      />
      {/* Cost Analytics & Profit Visualizer Modal */}
      <CostAnalyticsModal
        isOpen={isCostAnalyticsOpen}
        onClose={() => setIsCostAnalyticsOpen(false)}
        items={items}
        houseAreaSqm={houseAreaSqm}
        overheadPercent={overheadPercent}
        vatPercent={vatPercent}
        projectName={projectName}
      />

      {/* Price Book & Regional Pricing Modal */}
      <PriceBookModal
        isOpen={isPriceBookModalOpen}
        onClose={() => setIsPriceBookModalOpen(false)}
        currentConfig={priceBookConfig}
        onSaveConfig={handleSavePriceBookConfig}
        currentBOQItems={items}
        onApplyToBOQ={(updatedItems) => {
          pushUndoSnapshot('ปรับราคาทั้งตารางตามฐานภูมิภาค');
          setItems(updatedItems);
          setSaveStatusToast('ปรับปรุงราคาทั้งตาราง BOQ ตามฐานภูมิภาคสำเร็จแล้ว ✓');
          setTimeout(() => setSaveStatusToast(''), 3000);
        }}
        onInsertCustomItem={handleInsertPriceBookItem}
        licenseTier={licenseSession.tier}
        onRequestUpgrade={(feature) => setUpgradeModalFeature(feature)}
        currentHouseAreaSqm={houseAreaSqm}
        projectName={projectName || activeProject.projectName}
      />

      {/* Security & Access Lock Modal */}
      <AccessLockModal
        isOpen={isAccessLockOpen}
        onSuccess={(tier, label, keyOrPass) => {
          setAccessLockNotice('');
          handleAuthSuccess(tier, label, keyOrPass);
        }}
        onEnterDemo={handleEnterDemo}
        initialMessage={accessLockNotice}
        allowClose={licenseSession.tier !== 'locked'}
        onClose={() => setIsAccessLockOpen(false)}
      />

      {/* Upgrade / Feature Locked Prompt Modal */}
      <UpgradePromptModal
        isOpen={!!upgradeModalFeature}
        featureName={upgradeModalFeature || ''}
        currentTier={licenseSession.tier}
        onClose={() => setUpgradeModalFeature(null)}
        onUnlocked={(tier, label, keyOrPass) => handleAuthSuccess(tier, label || '', keyOrPass || '')}
      />

      {/* Owner Key Manager Modal */}
      <OwnerKeyManagerModal
        isOpen={isOwnerKeyModalOpen}
        onClose={() => setIsOwnerKeyModalOpen(false)}
      />
    </div>
  );
}