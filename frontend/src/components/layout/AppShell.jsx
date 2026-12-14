import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster, toast } from "react-hot-toast";
import { ArrowUp, CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { MonthField } from "../DateField.jsx";
import TransactionForm from "../TransactionForm.jsx";
import Sidebar from "./Sidebar.jsx";
import BottomNavigation from "./BottomNavigation.jsx";
import MobileDock from "./MobileDock.jsx";
import Skeleton from "../common/Skeleton.jsx";
import { showDateMoveToast } from "../DateMoveToast.jsx";
import ReceivablesPage, { receivableGroupForId } from "../../pages/ReceivablesPage.jsx";
import InstallmentModal from "../../modals/InstallmentModal.jsx";
import InstallmentDetailsModal from "../../modals/InstallmentDetailsModal.jsx";
import ReceivableModal from "../../modals/ReceivableModal.jsx";
import ReceivableDetailsModal from "../../modals/ReceivableDetailsModal.jsx";
import ReceivablePersonModal from "../../modals/ReceivablePersonModal.jsx";
import useBodyScrollLock from "../../hooks/useBodyScrollLock.js";
import useNewShortcut, { NEW_SHORTCUT_STORAGE_KEY, readNewShortcutEnabled } from "../../hooks/useNewShortcut.js";
import useTopShortcut, { TOP_SHORTCUT_STORAGE_KEY, readTopShortcutEnabled } from "../../hooks/useTopShortcut.js";
import { hasOpenPicker } from "../../hooks/useModalEscape.js";
import ReceivablePaymentModal from "../../modals/ReceivablePaymentModal.jsx";
import CancelReceivablePaymentModal from "../../modals/CancelReceivablePaymentModal.jsx";
import DeleteReceivableModal from "../../modals/DeleteReceivableModal.jsx";
import DeleteTransactionModal from "../../modals/DeleteTransactionModal.jsx";
import DeleteInstallmentModal from "../../modals/DeleteInstallmentModal.jsx";
import BatchTransactionModal from "../../modals/BatchTransactionModal.jsx";
import { useI18n } from "../../i18n/index.ts";
import { useAuth } from "../../hooks/useAuth.jsx";
import { useInvoiceItemModals } from "../../hooks/useInvoiceItemModals.jsx";
import { BRAND_MARK_SRC } from "../../app/constants.js";
import { defaultInstallmentForm, defaultReceivableForm, isInvoiceTransaction, mergeCreatedTransaction, moveTransactionInMonth, normalizeTransactionPayload, patchMonthCardsForTransaction, patchSummaryForTransaction, shiftMonth, todayIsoDate } from "../../app/helpers.js";
import { addInvoiceItem, cancelCardSubscription, createCardPurchase, createCategory, createInstallment, createReceivable, createReceivablePayment, createReceivablePerson, createRecurrence, createTransaction, createTransactionBatch, deleteCategory, deleteInstallment, deleteInstallmentItem, deleteInvoice, deleteInvoiceItem, deleteReceivable, deleteReceivablePayment, deleteTransaction, getCategoryBreakdown, getCurrentCardInvoice, getInstallment, getInvoice, getMonth, getMonthlyBudgetPlan, getMonthSummarySeries, getMonthsSummary, getReceivableSummary, listCards, listCategories, listInvoices, listLinkedReceivableTransactions, listReceivableExpenseOptions, listReceivablePeople, listReceivables, listWallets, setInvoicePaid, updateBudgetReserveRule, updateCardSubscription, updateCategory, updateInstallmentCategory, updateInstallmentItem, updateInstallmentPurchase, updateInvoice, updateInvoiceItem, updateMonthlyBudgetPlan, updateReceivable, updateReceivablePerson, updateRecurrence, updateTransaction } from "../../api/api.js";
import { formatMoney, formatMonthLabel, parseTypedMoneyInput } from "../../utils/format.js";

const Dashboard = lazy(() => import("../Dashboard.jsx"));
const MonthsPage = lazy(() => import("../../pages/MonthsPage.jsx"));
const InvoicesPage = lazy(() => import("../../pages/InvoicesPage.jsx"));
const InstallmentsPage = lazy(() => import("../../pages/InstallmentsPage.jsx"));
const SubscriptionsPage = lazy(() => import("../../pages/SubscriptionsPage.jsx"));
const SimulationPage = lazy(() => import("../../pages/SimulationPage.jsx"));
const CategoriesPage = lazy(() => import("../../pages/CategoriesPage.jsx"));
const WalletsPage = lazy(() => import("../../pages/WalletsPage.jsx"));
const SettingsPage = lazy(() => import("../../pages/SettingsPage.jsx"));
const DesiredProductsPage = lazy(() => import("../../pages/DesiredProductsPage.jsx"));
const CardsPage = lazy(() => import("../../pages/CardsPage.jsx"));

const NAVIGATION_MODE_STORAGE_KEY = "kashy365-navigation-mode";

export default function AppShell() {
  const { t, language } = useI18n();
  const { user } = useAuth();
  const location = useLocation();
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [monthData, setMonthData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [comparisons, setComparisons] = useState([]);
  const [monthCards, setMonthCards] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [cards, setCards] = useState([]);
  const [installmentsRevision, setInstallmentsRevision] = useState(0);
  const [subscriptionsRevision, setSubscriptionsRevision] = useState(0);
  const [categories, setCategories] = useState([]);
  const [walletSummary, setWalletSummary] = useState({ total_balance: 0, active_count: 0, wallets: [] });
  const [walletRefreshKey, setWalletRefreshKey] = useState(0);
  const [categoryBreakdown, setCategoryBreakdown] = useState({ total_expenses: 0, categorized_total: 0, items: [], chart_items: [], total_income: 0, income_categorized_total: 0, income_items: [], income_chart_items: [] });
  const [previousCategoryBreakdown, setPreviousCategoryBreakdown] = useState({ total_expenses: 0, categorized_total: 0, items: [], chart_items: [], total_income: 0, income_categorized_total: 0, income_items: [], income_chart_items: [] });
  const [budgetPlan, setBudgetPlan] = useState(null);
  const [receivables, setReceivables] = useState([]);
  const [linkedReceivableTransactions, setLinkedReceivableTransactions] = useState([]);
  const [receivableBoardSummary, setReceivableBoardSummary] = useState(null);
  const [paidReceivablesLoaded, setPaidReceivablesLoaded] = useState(false);
  const [paidReceivablesLoading, setPaidReceivablesLoading] = useState(false);
  const paidReceivablesLoadedRef = useRef(false);
  const receivableBoardGeneration = useRef(0);
  const [receivablePeople, setReceivablePeople] = useState([]);
  const [receivableExpenseOptions, setReceivableExpenseOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [dashboardLoadError, setDashboardLoadError] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [scrollToTopVisible, setScrollToTopVisible] = useState(false);
  const [mobileDockHidden, setMobileDockHidden] = useState(false);
  const [newShortcutEnabled, setNewShortcutEnabled] = useState(readNewShortcutEnabled);
  const [topShortcutEnabled, setTopShortcutEnabled] = useState(readTopShortcutEnabled);
  const updateTopShortcutEnabled = (enabled) => {
    setTopShortcutEnabled(enabled);
    try { localStorage.setItem(TOP_SHORTCUT_STORAGE_KEY, enabled ? "1" : "0"); } catch { /* Storage unavailable. */ }
  };
  const updateNewShortcutEnabled = (enabled) => {
    setNewShortcutEnabled(enabled);
    try {
      localStorage.setItem(NEW_SHORTCUT_STORAGE_KEY, enabled ? "1" : "0");
    } catch {
      // Ignore unavailable browser storage.
    }
  };
  const [navigationMode, setNavigationMode] = useState(() => {
    try {
      return localStorage.getItem(NAVIGATION_MODE_STORAGE_KEY) === "dock" ? "dock" : "sidebar";
    } catch {
      return "sidebar";
    }
  });
  const [menuOpen, setMenuOpen] = useState(() => {
    try {
      const v = localStorage.getItem("menuOpen");
      if (v === null) return true;
      return v === "1";
    } catch (e) {
      return true;
    }
  });

  useEffect(() => {
    document.title = "Kashy365";
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("menuOpen", menuOpen ? "1" : "0");
    } catch (e) {
      // ignore
    }
  }, [menuOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(NAVIGATION_MODE_STORAGE_KEY, navigationMode);
    } catch {
      // ignore
    }
    if (navigationMode === "dock") setMenuOpen(false);
  }, [navigationMode]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [installmentModal, setInstallmentModal] = useState(false);
  const [installmentForm, setInstallmentForm] = useState(defaultInstallmentForm);
  const [installmentDetails, setInstallmentDetails] = useState(null);
  const [installmentToDelete, setInstallmentToDelete] = useState(null);
  const [deletingInstallment, setDeletingInstallment] = useState(false);
  const [receivableModal, setReceivableModal] = useState(false);
  const [receivablePersonModal, setReceivablePersonModal] = useState(null);
  const [receivableForm, setReceivableForm] = useState(defaultReceivableForm);
  const [editingReceivable, setEditingReceivable] = useState(null);
  const [receivablePayment, setReceivablePayment] = useState(null);
  const [paymentToCancel, setPaymentToCancel] = useState(null);
  const [receivableToDelete, setReceivableToDelete] = useState(null);
  const [receivableDetailsId, setReceivableDetailsId] = useState(null);
  const [transactionToDelete, setTransactionToDelete] = useState(null);
  const [pageOverlayOpen, setPageOverlayOpen] = useState(false);
  const [invoiceItemsOverlay, setInvoiceItemsOverlay] = useState(false);
  const [budgetMobileTab, setBudgetMobileTab] = useState("categories");
  const [dashboardSection, setDashboardSection] = useState("overview");
  const viewGeneration = useRef(0);
  const invoiceDetailRequests = useRef(new Set());
  const extrasInFlight = useRef(new Set());
  const seriesGeneration = useRef(0);
  const freshRef = useRef({ period: "", flags: {} });
  const invoicesRef = useRef(invoices);
  const loadViewRef = useRef(null);
  const loadFailedRef = useRef(false);
  const viewRouteRef = useRef("");
  const dateMoveToastId = useRef(null);
  invoicesRef.current = invoices;
  const selectedPeriodRef = useRef({ year, month, language });
  selectedPeriodRef.current = { year, month, language };

  const monthInputValue = `${year}-${String(month).padStart(2, "0")}`;
  const viewingCurrentMonth = year === today.getFullYear() && month === today.getMonth() + 1;
  const allowOverdueInvoiceEdits = Boolean(user?.allow_overdue_invoice_edits);
  const showMonthHeader = location.pathname === "/" || location.pathname === "/meses" || location.pathname === "/categorias";
  const viewingBudget = location.pathname === "/categorias";
  const stickyMonthHeader = location.pathname === "/" || location.pathname === "/meses";
  const goToMonth = (nextYear, nextMonth) => {
    setYear(nextYear);
    setMonth(nextMonth);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };
  const loadingVariant = location.pathname === "/meses" ? "months" : location.pathname === "/categorias" ? "categories" : "dashboard";
  const loadingLabel = language === "en-US"
    ? `Loading ${formatMonthLabel(year, month, language)}`
    : `Carregando dados de ${formatMonthLabel(year, month, language)}`;
  const loadingHint = language === "en-US" ? "Please wait while the values are updated." : "Aguarde enquanto atualizamos os valores.";
  const receivableDetailsGroup = useMemo(
    () => receivableGroupForId(receivables, receivableDetailsId),
    [receivableDetailsId, receivables]
  );
  const overlayOpen = drawerOpen || batchModalOpen || installmentModal || !!installmentDetails || !!installmentToDelete || receivableModal || !!receivablePersonModal || !!receivableDetailsGroup || !!receivablePayment || !!paymentToCancel || !!receivableToDelete || !!transactionToDelete || pageOverlayOpen || invoiceItemsOverlay;
  useEffect(() => {
    const closeTopDialog = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || hasOpenPicker()) return;
      const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"]')]
        .filter((dialog) => dialog.getClientRects().length || dialog.getAttribute("aria-modal") === "true");
      const top = dialogs.at(-1);
      if (!top) return;
      const close = [...top.querySelectorAll('button')]
        .find((button) => /^(Fechar|Close|Cancelar|Cancel)/i.test(button.getAttribute("aria-label") || button.textContent?.trim() || ""))
        || top.querySelector('button.icon-btn');
      if (!close || close.disabled) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close.click();
    };
    document.addEventListener("keydown", closeTopDialog, true);
    return () => document.removeEventListener("keydown", closeTopDialog, true);
  }, []);

  // Lock the body while modal overlays are active so background content does not jump.
  const bodyLocked = overlayOpen;

  useLayoutEffect(() => {
    if (document.body.style.position === "fixed") document.body.style.top = "0px";
    window.scrollTo(0, 0);
    setChromeHidden(false);
    setScrollToTopVisible(false);
  }, [location.pathname]);

  useEffect(() => {
    setChromeHidden(false);
    let anchor = window.scrollY;
    let frame = 0;

    const update = () => {
      frame = 0;
      const y = Math.max(window.scrollY, 0);
      const pickerOpen = Boolean(document.querySelector(".month-popover, .simulation-tutorial-layer, .modal-layer"));
      if (bodyLocked || pickerOpen) {
        anchor = y;
        setChromeHidden(false);
        setScrollToTopVisible(false);
        return;
      }
      setScrollToTopVisible(y > 320);
      if (y <= 8) {
        anchor = y;
        setChromeHidden(false);
        return;
      }
      const delta = y - anchor;
      if (delta > 8) {
        anchor = y;
        setChromeHidden(true);
      } else if (delta < -8) {
        anchor = y;
        setChromeHidden(false);
      }
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [bodyLocked, location.pathname]);

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, left: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  useBodyScrollLock(bodyLocked);

  useEffect(() => {
    if (receivableDetailsId && !receivableDetailsGroup) setReceivableDetailsId(null);
  }, [receivableDetailsId, receivableDetailsGroup]);

  useEffect(() => {
    if (location.pathname !== "/meses") setReceivableDetailsId(null);
  }, [location.pathname]);

  const periodResources = new Set(["month", "monthSlim", "summary", "summaryPrevious", "summarySeries", "categoryBreakdown", "previousBreakdown", "budgetPlan"]);

  function rememberPeriod() {
    const period = `${year}-${month}`;
    if (freshRef.current.period === period) return;
    const flags = {};
    for (const [key, value] of Object.entries(freshRef.current.flags)) {
      if (!periodResources.has(key)) flags[key] = value;
    }
    freshRef.current = { period, flags };
  }

  function isFresh(name) {
    rememberPeriod();
    const flags = freshRef.current.flags;
    if (name === "monthSlim" && (flags.month || flags.monthSlim)) return true;
    if (name === "summary" && (flags.summary || flags.summarySeries)) return true;
    if (name === "summaryPrevious" && (flags.summaryPrevious || flags.summarySeries)) return true;
    return Boolean(flags[name]);
  }

  function markFresh(name) {
    rememberPeriod();
    freshRef.current.flags[name] = true;
    if (name === "month") freshRef.current.flags.monthSlim = true;
    if (name === "summarySeries") {
      freshRef.current.flags.summary = true;
      freshRef.current.flags.summaryPrevious = true;
    }
  }

  function invalidateResources(names) {
    rememberPeriod();
    names.forEach((name) => {
      delete freshRef.current.flags[name];
    });
  }

  function resourcesForView() {
    const settingsSection = new URLSearchParams(location.search).get("secao") || "conta";
    if (location.pathname === "/") {
      const names = ["monthSlim", "summary", "summaryPrevious", "invoiceHeaders"];
      if (dashboardSection === "history") names.push("summarySeries");
      if (dashboardSection === "categories") names.push("categories", "categoryBreakdown");
      return names;
    }
    if (location.pathname === "/meses") return ["month", "summary", "monthCards", "invoiceHeaders", "expenseOptions", "receivables"];
    if (location.pathname === "/categorias") return ["categories", "categoryBreakdown", "previousBreakdown", "budgetPlan"];
    if (location.pathname.startsWith("/produtos-desejados")) return ["categories"];
    if (location.pathname === "/carteiras") return ["wallets"];
    if (location.pathname === "/faturas" || location.pathname === "/parcelamentos") return ["invoiceHeaders", "categories", "cards"];
    if (location.pathname === "/assinaturas") return ["categories", "cards"];
    if (location.pathname === "/cartoes") return [];
    if (location.pathname === "/simulador") return ["invoiceHeaders", "monthCards", "cards"];
    if (location.pathname === "/recebiveis") return ["receivablesBoard", "people", "categories"];
    if (location.pathname === "/configuracoes") {
      if (settingsSection === "financeiro") return ["summary", "categories"];
      if (settingsSection === "dados") return ["summary", "monthSlim"];
      return ["summary"];
    }
    return ["monthSlim", "summary", "summaryPrevious", "invoiceHeaders"];
  }

  function blocksFirstPaint(name) {
    if (name === "summarySeries") return false;
    if (location.pathname === "/" && (name === "categories" || name === "categoryBreakdown")) return false;
    if (location.pathname === "/meses" && name === "receivables") return false;
    return true;
  }

  function mergeInvoiceHeaders(current, headers) {
    const details = new Map(current.filter((item) => item.items_included !== false).map((item) => [item.id, item]));
    return headers
      .map((row) => {
        const detailed = details.get(row.id);
        if (!detailed) return row;
        return { ...detailed, ...row, items: detailed.items, installment_items: detailed.installment_items, items_included: true };
      })
      .sort((left, right) => String(left.due_date).localeCompare(String(right.due_date)) || left.id - right.id);
  }

  async function loadMissing(missing, signal) {
    const tasks = [];
    const alive = () => !signal.aborted && selectedPeriodRef.current.year === year && selectedPeriodRef.current.month === month;

    if (missing.includes("summarySeries") || missing.includes("summary") || missing.includes("summaryPrevious")) {
      const count = missing.includes("summarySeries") ? 6 : 2;
      const generation = ++seriesGeneration.current;
      tasks.push((async () => {
        const rows = await getMonthSummarySeries(year, month, count, { signal });
        if (!alive() || generation !== seriesGeneration.current) return;
        const currentRow = rows.find((item) => item.year === year && item.month === month) || rows.at(-1);
        setSummary(currentRow);
        setComparisons(rows);
        markFresh(count >= 6 ? "summarySeries" : "summaryPrevious");
        markFresh("summary");
      })());
    }
    if (missing.includes("month") || missing.includes("monthSlim")) {
      const includeLinks = missing.includes("month");
      tasks.push((async () => {
        const payload = await getMonth(year, month, { includeLinks, signal });
        if (!alive()) return;
        setMonthData(payload);
        markFresh(includeLinks ? "month" : "monthSlim");
      })());
    }
    if (missing.includes("invoiceHeaders")) {
      tasks.push((async () => {
        const payload = await listInvoices({ includeItems: false, signal });
        if (!alive()) return;
        setInvoices((current) => mergeInvoiceHeaders(current, payload));
        markFresh("invoiceHeaders");
      })());
    }
    if (missing.includes("categories")) {
      tasks.push((async () => {
        const payload = await listCategories({ signal });
        if (!alive()) return;
        setCategories(payload);
        markFresh("categories");
      })());
    }
    if (missing.includes("wallets")) {
      tasks.push((async () => {
        const payload = await listWallets(true, { signal });
        if (!alive()) return;
        setWalletSummary(payload);
        markFresh("wallets");
      })());
    }
    if (missing.includes("cards")) {
      tasks.push((async () => {
        const payload = await listCards(undefined, { signal });
        if (!alive()) return;
        setCards(payload);
        markFresh("cards");
      })());
    }
    if (missing.includes("categoryBreakdown")) {
      tasks.push((async () => {
        const payload = await getCategoryBreakdown(year, month, { signal });
        if (!alive()) return;
        setCategoryBreakdown(payload);
        markFresh("categoryBreakdown");
      })());
    }
    if (missing.includes("previousBreakdown")) {
      const previousTarget = shiftMonth(year, month, -1);
      tasks.push((async () => {
        const payload = await getCategoryBreakdown(previousTarget.year, previousTarget.month, { signal });
        if (!alive()) return;
        setPreviousCategoryBreakdown(payload);
        markFresh("previousBreakdown");
      })());
    }
    if (missing.includes("budgetPlan")) {
      tasks.push((async () => {
        const payload = await getMonthlyBudgetPlan(year, month, { signal });
        if (!alive()) return;
        setBudgetPlan(payload);
        markFresh("budgetPlan");
      })());
    }
    if (missing.includes("receivables")) {
      tasks.push((async () => {
        const payload = await listReceivables({ signal });
        if (!alive()) return;
        setReceivables(payload);
        markFresh("receivables");
        invalidateResources(["receivablesBoard"]);
      })());
    }
    if (missing.includes("linked")) {
      tasks.push((async () => {
        const payload = await listLinkedReceivableTransactions({ signal });
        if (!alive()) return;
        setLinkedReceivableTransactions(payload);
        markFresh("linked");
        invalidateResources(["receivablesBoard"]);
      })());
    }
    if (missing.includes("receivablesBoard")) {
      tasks.push((async () => {
        const generation = ++receivableBoardGeneration.current;
        paidReceivablesLoadedRef.current = false;
        setPaidReceivablesLoaded(false);
        const [openReceivables, openLinked, boardSummary] = await Promise.all([
          listReceivables({ scope: "open", signal }),
          listLinkedReceivableTransactions({ scope: "open", signal }),
          getReceivableSummary({ signal })
        ]);
        if (!alive() || generation !== receivableBoardGeneration.current) return;
        if (paidReceivablesLoadedRef.current) {
          setReceivables((current) => mergeById(openReceivables, current));
          setLinkedReceivableTransactions((current) => mergeById(openLinked, current));
        } else {
          paidReceivablesLoadedRef.current = false;
          setPaidReceivablesLoaded(false);
          setReceivables(openReceivables);
          setLinkedReceivableTransactions(openLinked);
        }
        setReceivableBoardSummary(boardSummary);
        markFresh("receivablesBoard");
        invalidateResources(["receivables", "linked"]);
      })());
    }
    if (missing.includes("people")) {
      tasks.push((async () => {
        const payload = await listReceivablePeople({ signal });
        if (!alive()) return;
        setReceivablePeople(payload);
        markFresh("people");
      })());
    }
    if (missing.includes("expenseOptions")) {
      tasks.push((async () => {
        const payload = await listReceivableExpenseOptions({ signal });
        if (!alive()) return;
        setReceivableExpenseOptions(payload);
        markFresh("expenseOptions");
      })());
    }
    if (missing.includes("monthCards")) {
      tasks.push((async () => {
        const payload = await getMonthsSummary({ signal });
        if (!alive()) return;
        setMonthCards(payload);
        markFresh("monthCards");
      })());
    }
    await Promise.all(tasks);
  }

  async function loadView({ signal, showSkeleton }) {
    const generation = ++viewGeneration.current;
    const required = resourcesForView();
    const missing = required.filter((name) => !isFresh(name));
    if (!missing.length) {
      if (generation === viewGeneration.current) setLoading(false);
      return;
    }
    if (showSkeleton && missing.some(blocksFirstPaint)) setLoading(true);
    if (location.pathname === "/" && missing.some(blocksFirstPaint)) setDashboardLoadError(false);
    if (missing.includes("summarySeries")) setHistoryLoading(true);
    if (missing.includes("categoryBreakdown")) setCategoriesLoading(true);
    try {
      await loadMissing(missing, signal);
    } catch (error) {
      if (signal.aborted || error?.name === "AbortError") return;
      if (generation !== viewGeneration.current) return;
      loadFailedRef.current = true;
      if (location.pathname === "/") setDashboardLoadError(true);
      toast.error(t("toasts.loadDataError"));
    } finally {
      if (generation === viewGeneration.current && !signal.aborted) {
        setLoading(false);
        setHistoryLoading(false);
        setCategoriesLoading(false);
      }
    }
  }

  loadViewRef.current = loadView;

  async function refresh() {
    freshRef.current = { period: "", flags: {} };
    setWalletRefreshKey((current) => current + 1);
    setLoading(true);
    if (location.pathname === "/") setDashboardLoadError(false);
    const controller = new AbortController();
    await loadView({ signal: controller.signal, showSkeleton: true });
  }

  async function ensureExtras(names) {
    const missing = names.filter((name) => !isFresh(name) && !extrasInFlight.current.has(name));
    if (!missing.length) return;
    missing.forEach((name) => extrasInFlight.current.add(name));
    const controller = new AbortController();
    try {
      await loadMissing(missing, controller.signal);
    } finally {
      missing.forEach((name) => extrasInFlight.current.delete(name));
    }
  }

  const viewRouteKey = `${location.pathname}?${location.search}|${year}-${month}`;
  if (viewRouteRef.current !== viewRouteKey) {
    viewRouteRef.current = viewRouteKey;
    loadFailedRef.current = false;
  }
  const viewBlocked = resourcesForView().some((name) => blocksFirstPaint(name) && !isFresh(name));
  const monthsAlreadyVisible = location.pathname === "/meses" && Number(monthData?.year) === Number(year) && Number(monthData?.month) === Number(month);
  if (viewBlocked && !loading && !loadFailedRef.current && !monthsAlreadyVisible) setLoading(true);

  useEffect(() => {
    const controller = new AbortController();
    loadViewRef.current?.({ signal: controller.signal, showSkeleton: true });
    return () => controller.abort();
  }, [year, month, location.pathname, location.search, dashboardSection]);

  const sortInvoicesByDueDate = (items) => [...items].sort((left, right) => String(left.due_date).localeCompare(String(right.due_date)) || left.id - right.id);

  const upsertInvoice = (updatedInvoice) => {
    setInvoices((current) => {
      const exists = current.some((invoice) => invoice.id === updatedInvoice.id);
      const next = exists
        ? current.map((invoice) => invoice.id === updatedInvoice.id ? updatedInvoice : invoice)
        : [...current, updatedInvoice];
      return sortInvoicesByDueDate(next);
    });
  };

  const syncInvoiceCollections = async () => {
    invalidateResources(["invoiceHeaders"]);
    const invoicesPayload = await listInvoices({ includeItems: false });
    setInvoices((current) => mergeInvoiceHeaders(current, invoicesPayload));
    markFresh("invoiceHeaders");
  };

  const mergeById = (current, incoming) => {
    const incomingIds = new Set(incoming.map((item) => item.id));
    return [...current.filter((item) => !incomingIds.has(item.id)), ...incoming];
  };

  const ensurePaidReceivables = async () => {
    if (paidReceivablesLoadedRef.current) return true;
    const generation = receivableBoardGeneration.current;
    setPaidReceivablesLoading(true);
    try {
      const [paidReceivables, paidLinked, boardSummary] = await Promise.all([
        listReceivables({ scope: "paid" }),
        listLinkedReceivableTransactions({ scope: "paid" }),
        getReceivableSummary()
      ]);
      if (generation !== receivableBoardGeneration.current) return false;
      setReceivables((current) => mergeById(current, paidReceivables));
      setLinkedReceivableTransactions((current) => mergeById(current, paidLinked));
      setReceivableBoardSummary(boardSummary);
      paidReceivablesLoadedRef.current = true;
      setPaidReceivablesLoaded(true);
      return true;
    } catch {
      toast.error(language === "en-US" ? "Could not load paid receivables." : "Não foi possível carregar os recebíveis pagos.");
      return false;
    } finally {
      setPaidReceivablesLoading(false);
    }
  };

  const syncReceivableCollections = async () => {
    const onReceivablesPage = location.pathname === "/recebiveis";
    const peoplePayload = listReceivablePeople();
    const expenseOptionsPayload = listReceivableExpenseOptions();
    if (onReceivablesPage) {
      const requests = [
        listReceivables({ scope: "open" }),
        listLinkedReceivableTransactions({ scope: "open" }),
        getReceivableSummary()
      ];
      if (paidReceivablesLoadedRef.current) {
        requests.push(listReceivables({ scope: "paid" }), listLinkedReceivableTransactions({ scope: "paid" }));
      }
      const results = await Promise.all([...requests, peoplePayload, expenseOptionsPayload]);
      const openReceivables = results[0];
      const openLinked = results[1];
      const boardSummary = results[2];
      const includePaid = paidReceivablesLoadedRef.current;
      const paidReceivables = includePaid ? results[3] : [];
      const paidLinked = includePaid ? results[4] : [];
      const people = results[includePaid ? 5 : 3];
      const expenseOptions = results[includePaid ? 6 : 4];
      setReceivables(includePaid ? mergeById(openReceivables, paidReceivables) : openReceivables);
      setLinkedReceivableTransactions(includePaid ? mergeById(openLinked, paidLinked) : openLinked);
      setReceivableBoardSummary(boardSummary);
      setReceivablePeople(people);
      setReceivableExpenseOptions(expenseOptions);
      markFresh("receivablesBoard");
      markFresh("people");
      markFresh("expenseOptions");
      invalidateResources(["receivables", "linked"]);
      return;
    }
    const [receivablesPayload, linkedReceivablesPayload, people, expenseOptions] = await Promise.all([
      listReceivables(),
      listLinkedReceivableTransactions(),
      peoplePayload,
      expenseOptionsPayload
    ]);
    setReceivables(receivablesPayload);
    setLinkedReceivableTransactions(linkedReceivablesPayload);
    setReceivablePeople(people);
    setReceivableExpenseOptions(expenseOptions);
    markFresh("receivables");
    markFresh("linked");
    markFresh("people");
    markFresh("expenseOptions");
    invalidateResources(["receivablesBoard"]);
  };

  const syncMonthCollections = async () => {
    setWalletRefreshKey((current) => current + 1);
    invalidateResources([
      "month", "monthSlim", "summary", "summaryPrevious", "summarySeries",
      "categoryBreakdown", "previousBreakdown", "budgetPlan", "monthCards", "wallets", "linked", "expenseOptions"
    ]);
    const controller = new AbortController();
    await loadView({ signal: controller.signal, showSkeleton: false });
  };

  const refreshCards = async () => {
    const payload = await listCards();
    setCards(payload);
    markFresh("cards");
  };

  const syncInvoiceAndMonthCollections = async () => {
    await Promise.all([
      syncInvoiceCollections(),
      syncMonthCollections(),
      refreshCards()
    ]);
  };

  const balanceSeries = useMemo(() => monthData?.days?.map((day) => ({ date: day.date, balance: day.balance, hasFuture: day.has_future })) || [], [monthData]);
  const comparisonView = useMemo(() => comparisons.map((item) => ({
    ...item,
    label: formatMonthLabel(item.year, item.month, language).slice(0, 3)
  })), [comparisons, language]);

  const loadCategoryExpenseDetails = (targetYear = year, targetMonth = month) => getCategoryBreakdown(targetYear, targetMonth, { includeDetails: true });

  const openAddForm = (dateString = todayIsoDate()) => {
    setSelectedDate(dateString);
    setEditing(null);
    setDrawerOpen(true);
    void ensureExtras(["categories", "wallets", "expenseOptions"]);
  };

  const loadInvoiceDetails = useCallback(async (ids) => {
    const missing = [...new Set(ids)].filter((id) => {
      const invoice = invoicesRef.current.find((item) => item.id === id);
      return invoice && invoice.items_included === false && !invoiceDetailRequests.current.has(id);
    });
    if (!missing.length) return;
    missing.forEach((id) => invoiceDetailRequests.current.add(id));
    try {
      const details = await listInvoices({ includeItems: true, ids: missing });
      setInvoices((current) => {
        const byId = new Map(details.map((invoice) => [invoice.id, { ...invoice, items_included: true }]));
        return current.map((invoice) => byId.get(invoice.id) || invoice);
      });
    } finally {
      missing.forEach((id) => invoiceDetailRequests.current.delete(id));
    }
  }, []);

  const openInvoiceItems = (invoiceId) => {
    if (!invoiceId) return;
    const invoice = invoices.find((item) => item.id === invoiceId);
    if (!invoice) {
      toast.error(language === "en-US" ? "Invoice not found." : "Fatura não encontrada.");
      return;
    }
    setDrawerOpen(false);
    setEditing(null);
    void ensureExtras(["categories", "expenseOptions"]);
    invoiceModals.openItems(invoice);
  };

  const openReceivableDetails = async (receivable) => {
    if (!receivable?.id) return;
    let group = receivableGroupForId(receivables, receivable.id);
    if (!group) {
      // The receivables list may not be loaded yet on screens that reference
      // receivables from month data (e.g. monthly control). Fetch on demand and
      // retry before giving up so the details modal can still open.
      try {
        const payload = await listReceivables();
        setReceivables(payload);
        markFresh("receivables");
        invalidateResources(["receivablesBoard"]);
        group = receivableGroupForId(payload, receivable.id);
      } catch {
        group = null;
      }
    }
    if (!group) {
      toast.error(language === "en-US" ? "Receivable not found." : "Recebível não encontrado.");
      return;
    }
    setReceivableDetailsId(receivable.id);
  };

  const openTransactionEditor = async (transaction) => {
    if (isInvoiceTransaction(transaction)) {
      openInvoiceItems(transaction.invoice_id);
      return;
    }
    void ensureExtras(["categories", "wallets", "expenseOptions"]);
    let current = transaction;
    if (!isFresh("month")) {
      try {
        const payload = await getMonth(year, month, { includeLinks: true });
        setMonthData(payload);
        markFresh("month");
        const linked = payload.days?.flatMap((day) => day.transactions || []).find((item) => item.id === transaction.id);
        if (linked) current = linked;
      } catch {
        current = transaction;
      }
    }
    setSelectedDate(current.date);
    setEditing(current);
    setDrawerOpen(true);
  };

  const saveTransaction = async (payload) => {
    try {
      if (isInvoiceTransaction(editing)) {
        toast.error(language === "en-US"
          ? "Invoice totals and names are updated through invoice items and models."
          : "Valor e nome da fatura são atualizados pelos itens e pelo modelo.");
        return;
      }
      const normalizedData = normalizeTransactionPayload(payload.data);
      if (editing) {
        if (!normalizedData.date) delete normalizedData.date;
        if (payload.recurrenceUpdate?.enabled) {
          await updateRecurrence(payload.recurrenceUpdate.id, {
            description: normalizedData.description || "Recorrência",
            type: normalizedData.type,
            amount: normalizedData.amount,
            day_of_month: payload.recurrenceUpdate.day_of_month,
            active: true,
            apply_to: payload.recurrenceUpdate.apply_to,
            effective_date: payload.recurrenceUpdate.effective_date,
            category_ids: normalizedData.category_ids,
            wallet_id: normalizedData.wallet_id
          });
        } else {
          await updateTransaction(editing.id, normalizedData);
        }
      } else {
        if (!normalizedData.date) {
          toast.error("Data inválida para criar lançamento");
          return;
        }
        if (payload.recurrence?.enabled) {
          await createRecurrence({
            description: normalizedData.description || "Recorrência",
            type: normalizedData.type,
            amount: normalizedData.amount,
            day_of_month: payload.recurrence.day_of_month,
            recurrence_months: payload.recurrence.recurrence_months,
            start_date: normalizedData.date,
            active: true,
            category_ids: normalizedData.category_ids,
            wallet_id: normalizedData.wallet_id
          });
        } else {
          const created = await createTransaction(normalizedData);
          setDrawerOpen(false);
          if (location.pathname === "/meses" && mergeCreatedTransaction(monthData, created)) {
            toast.success("Lançamento adicionado!");
            setMonthData((current) => mergeCreatedTransaction(current, created) || current);
            setSummary((current) => patchSummaryForTransaction(current, created));
            setMonthCards((current) => patchMonthCardsForTransaction(current, created));
            setComparisons((current) => current.map((item) => patchSummaryForTransaction(item, created)));
            invalidateResources(["summarySeries", "categoryBreakdown", "previousBreakdown", "budgetPlan", "wallets", "expenseOptions"]);
            void ensureExtras(["expenseOptions"]);
            return;
          }
        }
      }
      toast.success(payload.recurrenceUpdate?.enabled ? "Recorrência atualizada" : editing ? "Lançamento salvo" : "Lançamento adicionado!");
      setDrawerOpen(false);
      await syncMonthCollections();
    } catch (error) {
      const details = String(error?.message || "");
      toast.error(
        details.includes("Cancel the linked receivable payment")
          ? "Para alterar o valor ou a data, cancele o pagamento nos detalhes do recebível e registre novamente."
          : details.includes("exceeds expense amount")
          ? "O valor excede a parte disponível do gasto selecionado."
          : details.includes("422")
            ? "Dados inválidos ao salvar. Revise data e valor."
            : "Erro ao salvar lançamento"
      );
    }
  };

  const removeTransaction = async (id) => {
    try {
      await deleteTransaction(id);
      toast.success("Item removido");
      setTransactionToDelete(null);
      await syncMonthCollections();
    } catch (error) {
      toast.error(String(error?.message || "").includes("Cancel the linked receivable payment") ? "Cancele o pagamento nos detalhes do recebível para remover este lançamento." : "Erro ao remover item");
    }
  };

  const addPurchase = async (cardId, payload) => {
    try {
      const updated = await createCardPurchase(cardId, payload);
      upsertInvoice(updated);
      if (payload.recurring) setSubscriptionsRevision((current) => current + 1);
      toast.success(payload.recurring ? "Assinatura adicionada" : "Compra adicionada");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch (error) {
      toast.error(String(error?.message || "").includes("no longer accepts") ? "A fatura deste ciclo não aceita novas compras" : "Erro ao adicionar compra");
      throw error;
    }
  };

  const openInstallmentModal = (cardId = "") => {
    setInstallmentForm(defaultInstallmentForm(cardId));
    setInstallmentModal(true);
  };

  const createNewInstallment = async (payload) => {
    try {
      await createInstallment(payload);
      setInstallmentsRevision((current) => current + 1);
      setInstallmentForm(defaultInstallmentForm());
      setInstallmentModal(false);
      toast.success("Compra parcelada criada");
      await syncInvoiceAndMonthCollections();
      return true;
    } catch (error) {
      toast.error(String(error?.message || "").includes("more than 12 months") ? "A primeira parcela só pode entrar em uma fatura com vencimento em até 12 meses" : String(error?.message || "").includes("Invoice no longer accepts") ? "A fatura escolhida não aceita novos itens" : "Erro ao criar compra parcelada");
      return false;
    }
  };

  const removeInstallment = async (id) => {
    setDeletingInstallment(true);
    try {
      await deleteInstallment(id);
      setInstallmentDetails(null);
      setInstallmentToDelete(null);
      setInstallmentsRevision((current) => current + 1);
      toast.success("Compra parcelada removida");
      await syncInvoiceAndMonthCollections();
      return true;
    } catch {
      toast.error("Erro ao remover compra parcelada");
      return false;
    } finally {
      setDeletingInstallment(false);
    }
  };

  const requestInstallmentDelete = (purchase) => {
    setInstallmentDetails(null);
    setInstallmentToDelete(purchase);
  };

  const removeInstallmentItem = async (id) => {
    try {
      await deleteInstallmentItem(id);
      toast.success("Parcela removida");
      await syncInvoiceAndMonthCollections();
    } catch {
      toast.error("Erro ao remover parcela");
    }
  };

  const saveInstallmentItem = async (id, payload) => {
    try {
      const updated = await updateInstallmentItem(id, payload);
      setInstallmentDetails(updated);
      setInstallmentsRevision((current) => current + 1);
      toast.success("Parcela atualizada");
      await syncInvoiceAndMonthCollections();
    } catch (error) {
      toast.error(String(error?.message || "").includes("more than 12 months") ? "A primeira parcela só pode entrar em uma fatura com vencimento em até 12 meses" : String(error?.message || "").includes("Invoice no longer accepts") ? "A fatura escolhida não aceita novos itens" : "Erro ao atualizar parcela");
      throw error;
    }
  };

  const saveTransactionBatch = async (payload) => {
    try {
      const result = await createTransactionBatch(payload);
      setBatchModalOpen(false);
      toast.success(`${result.created_count} ${result.created_count === 1 ? "lançamento adicionado" : "lançamentos adicionados"}!`);
      await syncMonthCollections();
      return result;
    } catch (error) {
      const details = String(error?.message || "");
      toast.error(details.includes("1000")
        ? "O lote pode ter no máximo 1.000 lançamentos."
        : details.includes("Category not found")
          ? "A categoria selecionada não está mais disponível."
          : "Erro ao adicionar lançamentos em lote.");
      throw error;
    }
  };

  const saveInstallmentCategory = async (id, categoryIds) => {
    try {
      const updated = await updateInstallmentCategory(id, categoryIds);
      setInstallmentDetails(updated);
      setInstallmentsRevision((current) => current + 1);
      toast.success(categoryIds?.length ? "Categorias da compra atualizadas" : "Categorias removidas da compra");
      await syncInvoiceAndMonthCollections();
      return updated;
    } catch (error) {
      toast.error("Erro ao atualizar categoria da compra");
      throw error;
    }
  };

  const saveInstallmentPurchase = async (id, payload) => {
    try {
      const updated = await updateInstallmentPurchase(id, payload);
      setInstallmentDetails(updated);
      setInstallmentsRevision((current) => current + 1);
      toast.success("Nome da compra atualizado");
      await syncInvoiceAndMonthCollections();
      return updated;
    } catch (error) {
      toast.error("Erro ao atualizar o nome da compra");
      throw error;
    }
  };

  const showInstallmentDetails = async (id, startEditing = false) => {
    try {
      const purchase = await getInstallment(id);
      setInstallmentDetails(startEditing ? { ...purchase, __startEditing: true } : purchase);
    } catch {
      toast.error("Erro ao carregar parcelamento");
    }
  };

  const addItem = async (invoiceId, payload) => {
    try {
      const updated = await addInvoiceItem(invoiceId, payload);
      upsertInvoice(updated);
      toast.success(Number(payload.amount) < 0 ? "Reembolso adicionado" : "Item adicionado");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch (error) {
      toast.error(String(error?.message || "").includes("Invoice no longer accepts") ? "Esta fatura não aceita novos itens" : Number(payload.amount) < 0 ? "Erro ao adicionar reembolso" : "Erro ao adicionar item");
      throw error;
    }
  };

  const saveItem = async (invoiceId, itemId, payload) => {
    try {
      const updated = await updateInvoiceItem(invoiceId, itemId, payload);
      upsertInvoice(updated);
      if (Number(updated.id) !== Number(invoiceId)) upsertInvoice(await getInvoice(invoiceId));
      toast.success(Number(payload.amount) < 0 ? "Reembolso atualizado" : "Item atualizado");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch (error) {
      toast.error(Number(payload.amount) < 0 ? "Erro ao atualizar reembolso" : "Erro ao atualizar item");
      throw error;
    }
  };

  const deleteItem = async (invoiceId, itemId) => {
    try {
      const updated = await deleteInvoiceItem(invoiceId, itemId);
      upsertInvoice(updated);
      toast.success("Item removido");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch {
      toast.error("Erro ao remover item");
    }
  };

  const saveCategory = async (payload) => {
    try {
      const saved = await createCategory(payload);
      setCategories((current) => {
        const next = current.some((category) => category.id === saved.id)
          ? current.map((category) => category.id === saved.id ? saved : category)
          : [...current, saved];
        return next.sort((left, right) => left.name.localeCompare(right.name, language));
      });
      toast.success("Categoria criada");
      return saved;
    } catch (error) {
      toast.error("Erro ao criar categoria");
      throw error;
    }
  };

  const editCategory = async (categoryId, payload) => {
    try {
      const saved = await updateCategory(categoryId, payload);
      setCategories((current) => current
        .map((category) => category.id === saved.id ? saved : category)
        .sort((left, right) => left.name.localeCompare(right.name, language)));
      toast.success("Categoria atualizada");
      if (
        Object.hasOwn(payload, "name")
        || Object.hasOwn(payload, "color")
        || Object.hasOwn(payload, "ignore_in_category_analysis")
        || Object.hasOwn(payload, "include_in_income_planning")
      ) {
        await syncMonthCollections();
      }
      return saved;
    } catch (error) {
      toast.error(String(error?.message || "").includes("already exists") ? "Já existe uma categoria com esse nome" : "Erro ao atualizar categoria");
      throw error;
    }
  };

  const removeCategory = async (categoryId) => {
    try {
      await deleteCategory(categoryId);
      setCategories((current) => current.filter((category) => category.id !== categoryId));
      toast.success("Categoria excluída; os itens vinculados ficaram sem categoria");
      await refresh();
    } catch (error) {
      toast.error("Erro ao excluir categoria");
      throw error;
    }
  };

  const saveBudgetPlanning = async (planPayload, reservePayload) => {
    try {
      await updateMonthlyBudgetPlan(year, month, planPayload);
      const saved = await updateBudgetReserveRule(year, month, reservePayload);
      setBudgetPlan(saved);
      toast.success(t("categories.planningSaved"));
      return saved;
    } catch (error) {
      toast.error(t("categories.planningSaveError"));
      throw error;
    }
  };

  const saveInvoiceDueDate = async (invoiceId, payload) => {
    try {
      const updated = await updateInvoice(invoiceId, payload);
      upsertInvoice(updated);
      toast.success("Datas da fatura atualizadas");
      await syncMonthCollections();
    } catch (error) {
      toast.error("Erro ao atualizar data da fatura");
      throw error;
    }
  };

  const moveMonthTransaction = async (transaction, date, { allowRecurring = false, rethrow = false } = {}) => {
    const nextDate = String(date || "").slice(0, 10);
    const currentDate = String(transaction?.date || "").slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)
      || nextDate === currentDate
      || isInvoiceTransaction(transaction)
      || (!allowRecurring && transaction?.recurrence_id)
    ) return;
    const undoLabel = language === "en-US" ? "Undo" : "Desfazer";
    const successMessage = language === "en-US" ? "Date updated" : "Data atualizada";
    const optimisticTransaction = {
      ...transaction,
      date: nextDate,
      is_future: nextDate > todayIsoDate(),
    };
    setMonthData((current) => moveTransactionInMonth(current, transaction, nextDate));
    try {
      await updateTransaction(transaction.id, {
        date: nextDate,
        is_future: optimisticTransaction.is_future,
      });
      invalidateResources(["month", "monthSlim", "summary", "summaryPrevious", "summarySeries", "wallets"]);
      if (dateMoveToastId.current) toast.dismiss(dateMoveToastId.current);
      let undone = false;
      dateMoveToastId.current = showDateMoveToast({
        message: successMessage,
        undoLabel,
        onUndo: async () => {
          if (undone) return;
          undone = true;
          setMonthData((current) => moveTransactionInMonth(current, optimisticTransaction, currentDate));
          try {
            await updateTransaction(transaction.id, {
              date: currentDate,
              is_future: currentDate > todayIsoDate(),
            });
            invalidateResources(["month", "monthSlim", "summary", "summaryPrevious", "summarySeries", "wallets"]);
            toast.success(language === "en-US" ? "Change undone" : "Alteração desfeita");
          } catch {
            setMonthData((current) => moveTransactionInMonth(current, transaction, nextDate));
            toast.error(language === "en-US" ? "Could not undo the date change" : "Erro ao desfazer a alteração");
          }
        },
      });
    } catch (error) {
      setMonthData((current) => moveTransactionInMonth(current, optimisticTransaction, currentDate));
      toast.error(language === "en-US" ? "Could not change the date" : "Erro ao alterar a data");
      if (rethrow) throw error;
    }
  };

  const moveCalendarEntryDate = async (entry, date) => {
    if (entry.kind === "transaction" && !entry.item.invoice_id) {
      return moveMonthTransaction(entry.item, date, { allowRecurring: true, rethrow: true });
    }

    try {
      if (entry.kind === "receivable") {
        await updateReceivable(entry.item.id, { due_date: date });
        await Promise.all([syncReceivableCollections(), syncMonthCollections()]);
      } else if (entry.item.invoice_id) {
        const updated = await updateInvoice(entry.item.invoice_id, { planned_payment_date: date });
        upsertInvoice(updated);
        await syncInvoiceAndMonthCollections();
      } else {
        return;
      }
      toast.success(language === "en-US" ? "Date updated" : "Data atualizada");
    } catch (error) {
      toast.error(language === "en-US" ? "Could not change the date" : "Erro ao alterar a data");
      throw error;
    }
  };

  const removeInvoice = async (invoiceId) => {
    try {
      await deleteInvoice(invoiceId);
      setInvoices((current) => current.filter((invoice) => invoice.id !== invoiceId));
      toast.success("Fatura excluída");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch (error) {
      toast.error(error?.status === 409 ? error.message : "Erro ao excluir fatura");
      throw error;
    }
  };

  const toggleInvoicePaid = async (invoiceId, paid) => {
    try {
      const updated = await setInvoicePaid(invoiceId, paid);
      upsertInvoice(updated);
      toast.success(paid ? "Fatura marcada como paga" : "Fatura marcada como pendente");
      await Promise.all([syncMonthCollections(), refreshCards()]);
    } catch {
      toast.error("Erro ao atualizar fatura");
    }
  };

  const openReceivableModal = (receivable = null, expenseOption = null) => {
    if (receivable) {
      const linked = receivable.linked_expense;
      const purchaseId = linked?.purchase_id;
      const purchaseOption = purchaseId
        ? receivableExpenseOptions.find((option) => option.source_type === "installment_purchase" && option.source_id === purchaseId)
        : null;
      const seriesMates = (receivable.series_id
        ? receivables.filter((item) => item.series_id === receivable.series_id)
        : [receivable]
      ).slice().sort((left, right) => (
        Number(left.series_installment_number || 0) - Number(right.series_installment_number || 0)
        || Number(left.id) - Number(right.id)
      ));
      const editAmount = seriesMates.reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
      const seriesCount = Math.max(
        Number(receivable.series_installment_count || seriesMates.length || purchaseOption?.installment_count || linked?.installment_count || 1),
        1
      );
      const expenseKey = purchaseOption
        ? `installment_purchase:${purchaseOption.source_id}`
        : linked
          ? `${linked.source_type}:${linked.source_id}`
          : "";
      setEditingReceivable(receivable);
      setReceivableForm({
        person_id: String(receivable.person_id || ""),
        person_name: receivable.person_name || "",
        description: receivable.description,
        total_amount: formatMoney(editAmount || receivable.total_amount, language),
        due_date: seriesMates[0]?.due_date || receivable.due_date,
        category_ids: (receivable.category_ids?.length ? receivable.category_ids : receivable.category_id ? [receivable.category_id] : []).map(String),
        notes: receivable.notes || "",
        expense_source_key: expenseKey,
        installment_scope: purchaseOption ? "all" : linked?.source_type === "installment_item" ? "remaining" : "single",
        allocation_mode: "total",
        series_count: seriesCount,
        installment_amounts: seriesMates.map((item) => formatMoney(item.total_amount, language))
      });
    } else {
      setEditingReceivable(null);
      const initial = defaultReceivableForm();
      if (expenseOption) {
        const purchaseOption = expenseOption.source_type === "installment_item" && expenseOption.purchase_id
          ? receivableExpenseOptions.find((option) => option.source_type === "installment_purchase" && option.source_id === expenseOption.purchase_id)
          : expenseOption.source_type === "installment_purchase" ? expenseOption : null;
        const resolved = purchaseOption || expenseOption;
        const installmentRemainder = expenseOption.source_type === "installment_item" && !purchaseOption
          ? receivableExpenseOptions
              .filter((option) => option.source_type === "installment_item" && option.purchase_id === expenseOption.purchase_id && Number(option.installment_number) >= Number(expenseOption.installment_number))
              .reduce((sum, option) => sum + Number(option.available_amount || 0), 0)
          : null;
        initial.description = resolved.description || "";
        initial.total_amount = formatMoney(resolved.amount || purchaseOption?.amount || installmentRemainder || resolved.available_amount, language);
        initial.due_date = resolved.date || initial.due_date;
        initial.category_ids = (resolved.category_ids?.length ? resolved.category_ids : resolved.category_id ? [resolved.category_id] : []).map(String);
        initial.expense_source_key = `${resolved.source_type}:${resolved.source_id}`;
        initial.installment_scope = resolved.source_type === "installment_purchase" ? "all" : resolved.source_type === "installment_item" ? "remaining" : "single";
        initial.series_count = Math.max(Number(resolved.installment_count || 1), 1);
      }
      setReceivableForm(initial);
    }
    setReceivableModal(true);
    void ensureExtras(["people", "categories", "expenseOptions"]);
  };

  const manageExpenseReceivable = (expenseOption) => {
    if (!expenseOption) return;
    const existing = expenseOption.receivable_ids?.map((id) => receivables.find((item) => item.id === id)).find(Boolean);
    setDrawerOpen(false);
    setEditing(null);
    if (existing) openReceivableModal(existing);
    else openReceivableModal(null, expenseOption);
  };

  const editLinkedReceivableTransaction = (transaction) => {
    openTransactionEditor(transaction);
  };

  const openReceivablePersonModal = (person = null, initialName = "", selectOnSave = false) => {
    setReceivablePersonModal({ person, initialName, selectOnSave });
  };

  const saveReceivablePerson = async (payload) => {
    const editingPerson = receivablePersonModal?.person;
    const saved = editingPerson
      ? await updateReceivablePerson(editingPerson.id, payload)
      : await createReceivablePerson(payload);
    setReceivablePeople((current) => {
      const next = current.some((person) => person.id === saved.id)
        ? current.map((person) => person.id === saved.id ? saved : person)
        : [...current, saved];
      return next.sort((left, right) => left.name.localeCompare(right.name, language === "en-US" ? "en" : "pt"));
    });
    setReceivables((current) => current.map((receivable) => (
      receivable.person_id === saved.id
        ? { ...receivable, person_name: saved.name, person: saved }
        : receivable
    )));
    if (receivablePersonModal?.selectOnSave) {
      setReceivableForm((current) => ({ ...current, person_id: String(saved.id), person_name: saved.name }));
    }
    setReceivablePersonModal(null);
    toast.success(editingPerson ? "Pessoa atualizada" : "Pessoa cadastrada");
    return saved;
  };

  const saveReceivable = async (payload) => {
    try {
      const data = {
        person_id: Number(payload.person_id),
        description: payload.description.trim(),
        total_amount: parseTypedMoneyInput(payload.total_amount, language),
        due_date: payload.due_date,
        category_ids: (payload.category_ids || []).map(Number),
        notes: payload.notes?.trim() || null,
        series_count: Math.max(Number(payload.series_count) || 1, 1),
        allocation_mode: payload.allocation_mode || "total",
        ...(Array.isArray(payload.installment_amounts) && payload.installment_amounts.length > 1
          ? { installment_amounts: payload.installment_amounts }
          : {}),
        expense_link: payload.expense_source_key ? (() => {
          const [sourceType, sourceId] = payload.expense_source_key.split(":");
          return {
            source_type: sourceType,
            source_id: Number(sourceId),
            installment_scope: payload.installment_scope || (sourceType === "installment_purchase" ? "all" : "single"),
            allocation_mode: payload.allocation_mode || "total"
          };
        })() : null
      };
      if (editingReceivable) await updateReceivable(editingReceivable.id, data);
      else await createReceivable(data);
      setReceivableModal(false);
      setEditingReceivable(null);
      setReceivableForm(defaultReceivableForm());
      toast.success(editingReceivable ? "Conta a receber atualizada" : "Conta a receber criada");
      await syncReceivableCollections();
    } catch (error) {
      toast.error(error?.message?.includes("exceeds expense amount") ? "O valor excede a parte disponível deste gasto." : "Erro ao salvar conta a receber");
    }
  };

  const openReceivablePaidModal = (receivable) => {
    setReceivablePayment({
      mode: "paid",
      receivable,
      amount: formatMoney(receivable.remaining_amount, language),
      paid_at: todayIsoDate(),
      category_ids: (receivable.category_ids?.length ? receivable.category_ids : receivable.category_id ? [receivable.category_id] : []).map(String)
    });
  };

  const openReceivablePaymentModal = (receivable) => {
    setReceivablePayment({
      mode: "partial",
      receivable,
      amount: "",
      paid_at: todayIsoDate(),
      category_ids: (receivable.category_ids?.length ? receivable.category_ids : receivable.category_id ? [receivable.category_id] : []).map(String)
    });
  };

  const saveReceivablePayment = async (payload) => {
    try {
      const amount = parseTypedMoneyInput(payload.amount, language);
      await createReceivablePayment(payload.receivable.id, {
        amount,
        settle_with_discount: !!payload.settle_with_discount && amount < Number(payload.receivable.remaining_amount),
        paid_at: payload.paid_at,
        category_ids: (payload.category_ids || []).map(Number)
      });
      setReceivablePayment(null);
      toast.success(payload.settle_with_discount || amount === Number(payload.receivable.remaining_amount) ? "Conta marcada como paga" : "Pagamento parcial registrado");
      await Promise.all([syncReceivableCollections(), syncMonthCollections()]);
    } catch {
      toast.error("Erro ao registrar pagamento");
    }
  };

  const removeReceivable = async (receivable) => {
    if (receivable.payments?.length) {
      toast.error("Cancele ou exclua os pagamentos antes de excluir este recebível.");
      return;
    }
    try {
      await deleteReceivable(receivable.id);
      setReceivableToDelete(null);
      toast.success("Recebível excluído");
      await syncReceivableCollections();
    } catch {
      toast.error("Erro ao excluir recebível");
    }
  };

  const removeReceivablePayment = async (receivable, payment) => {
    try {
      await deleteReceivablePayment(receivable.id, payment.id);
      setPaymentToCancel(null);
      toast.success("Pagamento cancelado");
      await Promise.all([syncReceivableCollections(), syncMonthCollections()]);
    } catch {
      toast.error("Erro ao cancelar pagamento");
    }
  };

  const saveSubscription = async (subscriptionId, payload) => {
    try {
      await updateCardSubscription(subscriptionId, payload);
      setSubscriptionsRevision((current) => current + 1);
      toast.success("Assinatura atualizada");
      await Promise.all([syncInvoiceCollections(), refreshCards()]);
    } catch (error) {
      toast.error("Erro ao atualizar assinatura");
      throw error;
    }
  };

  const cancelSubscription = async (subscriptionId) => {
    try {
      await cancelCardSubscription(subscriptionId);
      setSubscriptionsRevision((current) => current + 1);
      toast.success("Recorrência encerrada");
      await Promise.all([syncInvoiceCollections(), refreshCards()]);
    } catch (error) {
      toast.error("Erro ao encerrar recorrência");
      throw error;
    }
  };

  const invoiceModals = useInvoiceItemModals({
    invoices,
    categories,
    cards,
    expenseOptions: receivableExpenseOptions,
    allowOverdueInvoiceEdits,
    addItem,
    addPurchase,
    updateItem: saveItem,
    updateDueDate: saveInvoiceDueDate,
    createInstallment: createNewInstallment,
    deleteItem,
    deleteInstallmentItem: removeInstallmentItem,
    deleteInvoice: removeInvoice,
    onManageReceivable: manageExpenseReceivable,
    onCreateCategory: saveCategory,
    onLoadCategoryDetails: loadCategoryExpenseDetails,
    onLoadInvoiceItems: loadInvoiceDetails,
    onEnsureExpenseContext: () => ensureExtras(["expenseOptions"]),
    onViewInstallment: showInstallmentDetails,
    onCancelSubscription: cancelSubscription,
  });

  useEffect(() => {
    setInvoiceItemsOverlay(invoiceModals.overlayOpen);
  }, [invoiceModals.overlayOpen]);

  const viewCurrentCardInvoice = async (card) => {
    const invoice = await getCurrentCardInvoice(card.id);
    upsertInvoice({ ...invoice, items_included: true });
    invoiceModals.openItems(invoice);
    void ensureExtras(["categories", "expenseOptions"]);
    await refreshCards();
  };

  useTopShortcut({ enabled: topShortcutEnabled, blocked: overlayOpen, onTop: scrollToTop });

  useNewShortcut({
    enabled: newShortcutEnabled,
    blocked: overlayOpen,
    onNew: () => location.pathname === "/recebiveis" ? openReceivableModal() : openAddForm(),
  });

  return (
    <div className={`app-layout navigation-${navigationMode} ${menuOpen ? "sidebar-open" : "sidebar-closed"}${chromeHidden ? " chrome-hidden" : ""}${mobileDockHidden ? " mobile-dock-hidden" : ""}`}>
      <Toaster position="top-right" />
      <Sidebar open={menuOpen} setOpen={setMenuOpen} />
      <header className="mobile-topbar">
        <Link className="mobile-topbar-brand" to="/" aria-label="Kashy365">
          <img src={BRAND_MARK_SRC} alt="" aria-hidden="true" />
          <span><strong>Kashy</strong>365</span>
        </Link>
      </header>
      <main className="content">
        <div className="content-inner pb-24 md:pb-0">
          {showMonthHeader && (
            <>
            {stickyMonthHeader && <div className="sticky-header-sentinel" aria-hidden="true" />}
            <header className={`page-header ${location.pathname === "/meses" ? "months-page-header" : ""} ${viewingBudget ? "budget-page-header" : ""} ${stickyMonthHeader ? "page-header-sticky" : ""}`}>
              <div>
                <p className="eyebrow">{formatMonthLabel(year, month, language)}</p>
                <h1><span className="page-title-default">{t("app.title")}</span>{viewingBudget && <span className="budget-mobile-title">{t("categories.mobileTitle")}</span>}</h1>
              </div>
              <div className="toolbar" data-months-tour={location.pathname === "/meses" ? "period" : undefined}>
                {!viewingCurrentMonth && (
                  <button className="btn month-current-btn" type="button" onClick={() => goToMonth(today.getFullYear(), today.getMonth() + 1)}>
                    <CalendarClock size={16} /> {t("actions.currentMonth")}
                  </button>
                )}
                <button className="btn month-nav-button" type="button" aria-label={t("actions.previous")} onClick={() => { const target = shiftMonth(year, month, -1); goToMonth(target.year, target.month); }}><ChevronLeft className="month-nav-icon" size={22} /><span>{t("actions.previous")}</span></button>
                <MonthField value={monthInputValue} displayLabel={viewingBudget ? formatMonthLabel(year, month, language) : ""} ariaLabel={viewingBudget ? t("categories.chooseMonth") : language === "en-US" ? "Choose month" : "Escolher mês"} onChange={(value) => { const [y, m] = value.split("-").map(Number); if (y && m) goToMonth(y, m); }} />
                <button className="btn month-nav-button" type="button" aria-label={t("actions.next")} onClick={() => { const target = shiftMonth(year, month, 1); goToMonth(target.year, target.month); }}><ChevronRight className="month-nav-icon" size={22} /><span>{t("actions.next")}</span></button>
                <button className="btn btn-primary header-new-btn" data-months-tour={location.pathname === "/meses" ? "new" : undefined} type="button" onClick={() => openAddForm()} aria-keyshortcuts={newShortcutEnabled ? "N" : undefined} title={newShortcutEnabled ? `${t("actions.new")} (N)` : undefined}><Plus size={16} /> {t("actions.new")}</button>
              </div>
            </header>
            </>
          )}

          {loading ? <Skeleton variant={loadingVariant} label={loadingLabel} hint={loadingHint} /> : (
            <Suspense fallback={<Skeleton variant={loadingVariant} label={loadingLabel} hint={loadingHint} />}>
              <Routes>
                <Route path="/" element={<Dashboard summary={summary} balanceSeries={balanceSeries} comparisons={comparisonView} invoices={invoices} monthData={monthData} categories={categories} categoryBreakdown={categoryBreakdown} historyLoading={historyLoading} categoriesLoading={categoriesLoading} loadError={dashboardLoadError} onRetry={() => refresh()} onLoadCategoryDetails={loadCategoryExpenseDetails} onOpenTransaction={openTransactionEditor} onNewTransaction={() => openAddForm()} newShortcutEnabled={newShortcutEnabled} activeSection={dashboardSection} onActiveSectionChange={setDashboardSection} year={year} month={month} walletRefreshKey={walletRefreshKey} />} />
                <Route path="/meses" element={<MonthsPage monthData={monthData} summary={summary} monthCards={monthCards} invoices={invoices} expenseOptions={receivableExpenseOptions} year={year} month={month} setYear={setYear} setMonth={setMonth} openAddForm={openAddForm} newShortcutEnabled={newShortcutEnabled} onEditTransaction={openTransactionEditor} removeTransaction={setTransactionToDelete} onOpenReceivable={openReceivableDetails} onLoadCategoryDetails={loadCategoryExpenseDetails} onOverlayChange={setPageOverlayOpen} onMoveTransaction={moveMonthTransaction} onMoveCalendarEntry={moveCalendarEntryDate} />} />
                <Route path="/categorias" element={<CategoriesPage categories={categories} categoryBreakdown={categoryBreakdown} previousCategoryBreakdown={previousCategoryBreakdown} budgetPlan={budgetPlan} mobileTab={budgetMobileTab} onMobileTabChange={setBudgetMobileTab} onLoadExpenseDetails={loadCategoryExpenseDetails} onUpdateCategory={editCategory} onSavePlanning={saveBudgetPlanning} />} />
                <Route path="/carteiras" element={<WalletsPage summary={walletSummary} onChanged={syncMonthCollections} onOverlayChange={setPageOverlayOpen} />} />
                <Route path="/produtos-desejados" element={<DesiredProductsPage categories={categories} onCreateCategory={saveCategory} onOverlayChange={setPageOverlayOpen} />} />
                <Route path="/produtos-desejados/:productId" element={<DesiredProductsPage categories={categories} onCreateCategory={saveCategory} onOverlayChange={setPageOverlayOpen} />} />
                <Route path="/faturas" element={<InvoicesPage invoices={invoices} cards={cards} categories={categories} expenseOptions={receivableExpenseOptions} onManageReceivable={manageExpenseReceivable} onCreateCategory={saveCategory} onLoadCategoryDetails={loadCategoryExpenseDetails} onLoadInvoiceItems={loadInvoiceDetails} onEnsureExpenseContext={() => ensureExtras(["expenseOptions"])} onOverlayChange={setPageOverlayOpen} allowOverdueInvoiceEdits={allowOverdueInvoiceEdits} addItem={addItem} addPurchase={addPurchase} updateItem={saveItem} updateDueDate={saveInvoiceDueDate} createInstallment={createNewInstallment} deleteItem={deleteItem} deleteInstallmentItem={removeInstallmentItem} togglePaid={toggleInvoicePaid} deleteInvoice={removeInvoice} onViewInstallment={showInstallmentDetails} onCancelSubscription={cancelSubscription} />} />
                <Route path="/cartoes" element={<CardsPage onChanged={syncInvoiceAndMonthCollections} onViewCurrentInvoice={viewCurrentCardInvoice} />} />
                <Route path="/modelos-de-fatura" element={<Navigate to="/cartoes" replace />} />
                <Route path="/parcelamentos" element={<InstallmentsPage categories={categories} invoices={invoices} revision={installmentsRevision} onNew={() => openInstallmentModal()} onDetails={showInstallmentDetails} onRequestDelete={requestInstallmentDelete} />} />
                <Route path="/assinaturas" element={<SubscriptionsPage revision={subscriptionsRevision} cards={cards} categories={categories} onCreateCategory={saveCategory} onNew={() => invoiceModals.openSubscription()} onSave={saveSubscription} onCancel={cancelSubscription} />} />
                <Route path="/simulador" element={<SimulationPage invoices={invoices} cards={cards} allowOverdueInvoiceEdits={allowOverdueInvoiceEdits} monthCards={monthCards} onInserted={refresh} />} />
                <Route path="/recebiveis" element={<ReceivablesPage receivables={receivables} people={receivablePeople} linkedTransactions={linkedReceivableTransactions} summary={receivableBoardSummary} paidLoaded={paidReceivablesLoaded} paidLoading={paidReceivablesLoading} onExpandPaid={ensurePaidReceivables} onNew={() => openReceivableModal()} onNewPerson={() => openReceivablePersonModal()} onEditPerson={(person) => openReceivablePersonModal(person)} onEdit={openReceivableModal} onEditLinkedTransaction={editLinkedReceivableTransaction} onPaid={openReceivablePaidModal} onPayment={openReceivablePaymentModal} onDelete={(receivable) => receivable.payments?.length ? removeReceivable(receivable) : setReceivableToDelete(receivable)} onDeletePayment={(receivable, payment) => setPaymentToCancel({ receivable, payment })} onOverlayChange={setPageOverlayOpen} actionOverlayOpen={receivableModal || !!receivablePersonModal || !!receivablePayment || !!paymentToCancel || !!receivableToDelete} />} />
                <Route path="/contas-a-receber" element={<Navigate to="/recebiveis" replace />} />
                <Route path="/configuracoes" element={<SettingsPage summary={summary} monthLabel={formatMonthLabel(year, month, language)} monthData={monthData} year={year} month={month} categories={categories} navigationMode={navigationMode} onNavigationModeChange={setNavigationMode} newShortcutEnabled={newShortcutEnabled} onNewShortcutEnabledChange={updateNewShortcutEnabled} topShortcutEnabled={topShortcutEnabled} onTopShortcutEnabledChange={updateTopShortcutEnabled} onCreateCategory={saveCategory} onUpdateCategory={editCategory} onDeleteCategory={removeCategory} refresh={refresh} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          )}
        </div>
      </main>

      <BottomNavigation
        hidden={overlayOpen}
      />
      <MobileDock
        newShortcutEnabled={newShortcutEnabled}
        hidden={overlayOpen}
        onHiddenChange={setMobileDockHidden}
        onNew={() => location.pathname === "/recebiveis" ? openReceivableModal() : openAddForm()}
      />

      {scrollToTopVisible && !overlayOpen && (
        <button
          className={`scroll-to-top${location.pathname === "/meses" ? " scroll-to-top-months" : ["/", "/faturas", "/recebiveis"].includes(location.pathname) ? " scroll-to-top-above-fab" : ""}`}
          type="button"
          onClick={scrollToTop}
          aria-label={t("actions.backToTop")}
          title={topShortcutEnabled ? `${t("actions.backToTop")} (T)` : t("actions.backToTop")}
          aria-keyshortcuts={topShortcutEnabled ? "T" : undefined}
        >
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      )}

      <TransactionForm open={drawerOpen && !isInvoiceTransaction(editing)} initial={editing} date={selectedDate} categories={categories} wallets={walletSummary.wallets} expenseOption={editing ? receivableExpenseOptions.find((option) => option.source_type === "transaction" && option.source_id === editing.id) : null} expenseOptions={receivableExpenseOptions} onManageReceivable={manageExpenseReceivable} onCreateCategory={saveCategory} onOpenBatch={() => { setDrawerOpen(false); setBatchModalOpen(true); }} onClose={() => setDrawerOpen(false)} onSave={saveTransaction} />
      <BatchTransactionModal open={batchModalOpen} year={year} month={month} categories={categories} wallets={walletSummary.wallets} onCreateCategory={saveCategory} onOpenSingle={() => { setBatchModalOpen(false); openAddForm(selectedDate || todayIsoDate()); }} onClose={() => setBatchModalOpen(false)} onSave={saveTransactionBatch} />
      {installmentModal && <InstallmentModal form={installmentForm} setForm={setInstallmentForm} cards={cards} categories={categories} onCreateCategory={saveCategory} onSubmit={createNewInstallment} onClose={() => setInstallmentModal(false)} />}
      {installmentDetails && <InstallmentDetailsModal purchase={installmentDetails} invoices={invoices} categories={categories} onCreateCategory={saveCategory} allowOverdueInvoiceEdits={allowOverdueInvoiceEdits} onClose={() => setInstallmentDetails(null)} onRequestDelete={requestInstallmentDelete} onSaveItem={saveInstallmentItem} onSaveCategory={saveInstallmentCategory} onSavePurchase={saveInstallmentPurchase} />}
      {installmentToDelete && <DeleteInstallmentModal purchase={installmentToDelete} deleting={deletingInstallment} onClose={() => setInstallmentToDelete(null)} onConfirm={() => removeInstallment(installmentToDelete.id)} />}
      {receivableDetailsGroup && (
        <ReceivableDetailsModal
          group={receivableDetailsGroup}
          busy={receivableModal || !!receivablePayment || !!paymentToCancel || !!receivableToDelete}
          onClose={() => setReceivableDetailsId(null)}
          onEdit={openReceivableModal}
          onPaid={openReceivablePaidModal}
          onPayment={openReceivablePaymentModal}
          onDelete={(receivable) => receivable.payments?.length ? removeReceivable(receivable) : setReceivableToDelete(receivable)}
          onDeletePayment={(receivable, payment) => setPaymentToCancel({ receivable, payment })}
        />
      )}
      {receivableModal && <ReceivableModal form={receivableForm} setForm={setReceivableForm} editing={editingReceivable} receivables={receivables} people={receivablePeople} categories={categories} expenseOptions={receivableExpenseOptions} onCreateCategory={saveCategory} onCreatePerson={(initialName) => openReceivablePersonModal(null, initialName, true)} onSubmit={saveReceivable} onClose={() => { setReceivableModal(false); setEditingReceivable(null); }} />}
      {receivablePersonModal && <ReceivablePersonModal person={receivablePersonModal.person} initialName={receivablePersonModal.initialName} onSubmit={saveReceivablePerson} onClose={() => setReceivablePersonModal(null)} />}
      {receivablePayment && <ReceivablePaymentModal data={receivablePayment} setData={setReceivablePayment} categories={categories} onCreateCategory={saveCategory} onSubmit={saveReceivablePayment} onClose={() => setReceivablePayment(null)} />}
      {paymentToCancel && <CancelReceivablePaymentModal data={paymentToCancel} onClose={() => setPaymentToCancel(null)} onConfirm={() => removeReceivablePayment(paymentToCancel.receivable, paymentToCancel.payment)} />}
      {receivableToDelete && <DeleteReceivableModal receivable={receivableToDelete} onClose={() => setReceivableToDelete(null)} onConfirm={() => removeReceivable(receivableToDelete)} />}
      {transactionToDelete && <DeleteTransactionModal transaction={transactionToDelete} onClose={() => setTransactionToDelete(null)} onConfirm={() => removeTransaction(transactionToDelete.id)} />}
      {invoiceModals.element}
    </div>
  );
}
