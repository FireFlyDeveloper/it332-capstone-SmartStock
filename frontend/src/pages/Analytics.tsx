import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
// Last touched: 2026-09-22 (interactive date filter toolbar matching Reports & Sales)
import { 
  TrendingUp, 
  Package, 
  Clock, 
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  X,
  Banknote
} from 'lucide-react';

import { formatCurrency } from '../utils/helpers';
import { formatForecastQuantity } from '../utils/forecastQuantity';
import { getDateRangeForPreset, type DateRangePreset, type QuickDateRangePreset } from '../utils/dateRange';
import { formatCalendarMonth, latestConsecutiveCompleteMonths } from '../utils/monthlyTrend';
import { FullScreenLoading } from '../components/FullScreenLoading';
import DemandForecastEvidence from '../components/DemandForecastEvidence';
import InsightBreakdown from '../components/InsightBreakdown';
import { getAnalyticsInsights, getAnalyticsItemMovementPage, getAnalyticsOrderSummary, getAnalyticsPurchasesPage, getDemandForecastPage, type AnalyticsInsightsResponse, type AnalyticsItemMovementPage, type AnalyticsOrderSummary, type DemandForecastPageResponse, type DemandForecastProduct, type PurchaseAnalyticsPageResponse } from '../api';
import { toast } from 'sonner';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend
} from 'recharts';

type MovementPeriodMode = 'month' | 'range';

function formatPlanQuantity(value: number, unit: string, unitKind?: 'discrete' | 'continuous'): string {
  return formatForecastQuantity(value, unit, unitKind);
}

function formatRecordedQuantity(value: number, unit: string): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}

const STOCK_CHECK_LABELS: Record<DemandForecastProduct['policyAssessment'], string> = {
  below_reorder_point: 'Below restock level',
  below_forecast: 'May run low',
  adequate: 'Stock looks adequate',
  insufficient_history: 'Not enough sales history',
  unit_classification_required: 'Needs unit mapping',
};

function describeFastMovingCutoff(threshold: number): string {
  if (!Number.isFinite(threshold) || threshold < 0) return 'a valid non-negative threshold';
  if (threshold === 0) return 'any recorded movement (products with none remain slow-moving)';
  return `at least ${threshold} ${threshold === 1 ? 'unit' : 'units'} sent out`;
}

function formatMonthlyLabel(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatAnalyticsDateRange(fromDate: string, toDate: string): string {
  if (!fromDate && !toDate) return 'No date range selected';
  return `${fromDate || 'Any date'} to ${toDate || 'Any date'}`;
}

function simplifyInsightText(text: string): string {
  return text
    .replace(/\bsimple exponential smoothing\s*(?:\(\s*SES\s*\))?\s*(?:demand\s+)?forecast\b/gi, 'sales estimate based on past orders')
    .replace(/\bsimple exponential smoothing\b/gi, 'sales estimate method')
    .replace(/\baggregated\b/gi, 'combined')
    .replace(/\baggregates\b/gi, 'overall totals')
    .replace(/\baggregate\b/gi, 'overall')
    .replace(/\bSES\b/gi, 'sales estimate')
    .replace(/\breorder points\b/gi, 'restock levels')
    .replace(/\breorder point\b/gi, 'restock level')
    .replace(/\breorder thresholds\b/gi, 'restock levels')
    .replace(/\breorder threshold\b/gi, 'restock level')
    .replace(/\boutbound stock movements\b/gi, 'stock sent out')
    .replace(/\boutbound movements\b/gi, 'stock sent out')
    .replace(/\boutbound\b/gi, 'sent out')
    .replace(/\bSKUs\b/g, 'products')
    .replace(/\bSKU\b/g, 'product code')
    .replace(/\blead times?\b/gi, 'time it takes to restock')
    .replace(/\breplenishment\b/gi, 'restocking')
    .replace(/\binventory turnover\b/gi, 'how often products sell')
    .replace(/\bstock coverage\b/gi, 'how long stock may last')
    .replace(/\bpolicy assessment\b/gi, 'stock check')
    .replace(/\bforecasts\b/gi, 'estimates')
    .replace(/\bforecast\b/gi, 'estimate')
    .replace(/\bprojected\b/gi, 'expected')
    .replace(/\bvolatility\b/gi, 'frequent changes')
    .replace(/\bshortfalls\b/gi, 'shortages')
    .replace(/\bshortfall\b/gi, 'shortage')
    .replace(/\bvariances\b/gi, 'differences')
    .replace(/\bvariance\b/gi, 'difference');
}

export const Analytics: React.FC = () => {
  const navigate = useNavigate();
  const [defaultDateRange] = useState(() => getDateRangeForPreset('30d'));
  const [datePreset, setDatePreset] = useState<DateRangePreset>('30d');
  const [fromDate, setFromDate] = useState(defaultDateRange.fromDate);
  const [toDate, setToDate] = useState(defaultDateRange.toDate);
  const [orderSummary, setOrderSummary] = useState<AnalyticsOrderSummary | null>(null);
  const [orderSummaryLoading, setOrderSummaryLoading] = useState(true);
  const [orderSummaryError, setOrderSummaryError] = useState('');
  const [orderSummaryRetry, setOrderSummaryRetry] = useState(0);
  const orderSummaryRequestRef = useRef(0);
  const [purchaseYear, setPurchaseYear] = useState(() => String(new Date().getUTCFullYear()));
  const [purchaseRetry, setPurchaseRetry] = useState(0);
  const [purchaseData, setPurchaseData] = useState<PurchaseAnalyticsPageResponse | null>(null);
  const [purchaseRows, setPurchaseRows] = useState<PurchaseAnalyticsPageResponse['groups']>([]);
  const [purchaseLoading, setPurchaseLoading] = useState(true);
  const [purchaseLoadingMore, setPurchaseLoadingMore] = useState(false);
  const [purchaseError, setPurchaseError] = useState('');
  const [purchaseLoadMoreError, setPurchaseLoadMoreError] = useState('');
  const purchaseRequestRef = useRef(0);
  const purchaseLoadingMoreRef = useRef(false);
  const [forecast, setForecast] = useState<DemandForecastProduct[]>([]);
  const [forecastLoading, setForecastLoading] = useState(true);
  const [forecastError, setForecastError] = useState('');
  const [forecastRefreshKey, setForecastRefreshKey] = useState(0);
  const [forecastGraphProductId, setForecastGraphProductId] = useState<string | null>(null);
  const [forecastPage, setForecastPage] = useState<DemandForecastPageResponse['page'] | null>(null);
  const [forecastMetadata, setForecastMetadata] = useState<Pick<DemandForecastPageResponse, 'method' | 'alpha' | 'horizonMonths' | 'minimumPositiveMonths' | 'historyMonths' | 'assumption'> | null>(null);
  const [forecastUnitClassificationRequired, setForecastUnitClassificationRequired] = useState(0);
  const [forecastLoadingMore, setForecastLoadingMore] = useState(false);
  const [forecastLoadMoreError, setForecastLoadMoreError] = useState('');
  const forecastSentinelRef = useRef<HTMLDivElement | null>(null);
  const forecastScrollerRef = useRef<HTMLDivElement | null>(null);
  const forecastRequestRef = useRef(0);
  const forecastLoadingMoreRef = useRef(false);
  const [movementThreshold, setMovementThreshold] = useState('10');
  const [movementPeriodMode, setMovementPeriodMode] = useState<MovementPeriodMode>('month');
  const [movementMonth, setMovementMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [movementRetry, setMovementRetry] = useState(0);
  const [movementRows, setMovementRows] = useState<AnalyticsItemMovementPage['rows']>([]);
  const [movementSummary, setMovementSummary] = useState<AnalyticsItemMovementPage['summary'] | null>(null);
  const [movementPage, setMovementPage] = useState<AnalyticsItemMovementPage['page'] | null>(null);
  const [movementLoading, setMovementLoading] = useState(true);
  const [movementLoadingMore, setMovementLoadingMore] = useState(false);
  const [movementError, setMovementError] = useState('');
  const [movementLoadMoreError, setMovementLoadMoreError] = useState('');
  const movementSentinelRef = useRef<HTMLDivElement | null>(null);
  const movementScrollerRef = useRef<HTMLDivElement | null>(null);
  const movementRequestRef = useRef(0);
  const movementLoadingMoreRef = useRef(false);
  const [aiInsight, setAiInsight] = useState<AnalyticsInsightsResponse | null>(null);
  const [aiInsightLoading, setAiInsightLoading] = useState(false);
  const [aiInsightError, setAiInsightError] = useState('');
  const [aiInsightCriteria, setAiInsightCriteria] = useState<{ fromDate: string; toDate: string; threshold: number } | null>(null);
  const aiInsightRequestRef = useRef(0);
  const aiInsightAutoRequestedRef = useRef(false);
  const aiInsightDateRangeRef = useRef({ fromDate, toDate });
  const aiInsightIsStale = !!aiInsightCriteria && (aiInsightCriteria.fromDate !== fromDate || aiInsightCriteria.toDate !== toDate || aiInsightCriteria.threshold !== Number(movementThreshold));

  useEffect(() => {
    aiInsightRequestRef.current += 1;
    setAiInsightLoading(false);
    setAiInsightError('');
  }, [fromDate, toDate, movementThreshold]);

  useEffect(() => {
    const requestId = ++orderSummaryRequestRef.current;
    setOrderSummary(null);
    setOrderSummaryError('');
    setOrderSummaryLoading(true);
    getAnalyticsOrderSummary({ fromDate: fromDate || undefined, toDate: toDate || undefined })
      .then((summary) => {
        if (requestId === orderSummaryRequestRef.current) setOrderSummary(summary);
      })
      .catch((error) => {
        if (requestId === orderSummaryRequestRef.current) setOrderSummaryError(error instanceof Error ? error.message : 'Could not load Analytics order summary.');
      })
      .finally(() => {
        if (requestId === orderSummaryRequestRef.current) setOrderSummaryLoading(false);
      });
    return () => {
      if (requestId === orderSummaryRequestRef.current) orderSummaryRequestRef.current += 1;
    };
  }, [fromDate, toDate, orderSummaryRetry]);

  useEffect(() => {
    const requestId = ++purchaseRequestRef.current;
    const year = Number(purchaseYear);
    setPurchaseData(null);
    setPurchaseRows([]);
    setPurchaseError('');
    setPurchaseLoadMoreError('');
    setPurchaseLoading(true);
    setPurchaseLoadingMore(false);
    purchaseLoadingMoreRef.current = false;
    if (!/^\d{4}$/.test(purchaseYear) || !Number.isInteger(year) || year < 1900 || year > 3000) {
      setPurchaseError('Enter a year between 1900 and 3000.');
      setPurchaseLoading(false);
      return () => {
        if (requestId === purchaseRequestRef.current) purchaseRequestRef.current += 1;
      };
    }
    getAnalyticsPurchasesPage({ year, limit: 25 })
      .then((result) => {
        if (requestId !== purchaseRequestRef.current) return;
        setPurchaseData(result);
        setPurchaseRows(result.groups);
      })
      .catch((error) => {
        if (requestId === purchaseRequestRef.current) setPurchaseError(error instanceof Error ? error.message : 'Could not load annual purchases.');
      })
      .finally(() => {
        if (requestId === purchaseRequestRef.current) setPurchaseLoading(false);
      });
    return () => {
      if (requestId === purchaseRequestRef.current) purchaseRequestRef.current += 1;
    };
  }, [purchaseYear, purchaseRetry]);

  const loadMorePurchases = useCallback(async () => {
    if (!purchaseData?.page.hasMore || !purchaseData.page.nextCursor || purchaseLoading || purchaseLoadingMoreRef.current) return;
    const requestId = purchaseRequestRef.current;
    purchaseLoadingMoreRef.current = true;
    setPurchaseLoadingMore(true);
    setPurchaseLoadMoreError('');
    try {
      const result = await getAnalyticsPurchasesPage({ year: purchaseData.year, limit: 25, cursor: purchaseData.page.nextCursor });
      if (requestId !== purchaseRequestRef.current) return;
      setPurchaseRows((current) => [...current, ...result.groups]);
      setPurchaseData(result);
    } catch (error) {
      if (requestId === purchaseRequestRef.current) setPurchaseLoadMoreError(error instanceof Error ? error.message : 'Could not load more annual purchase groups.');
    } finally {
      if (requestId === purchaseRequestRef.current) {
        purchaseLoadingMoreRef.current = false;
        setPurchaseLoadingMore(false);
      }
    }
  }, [purchaseData, purchaseLoading]);

  useEffect(() => {
    const requestId = ++movementRequestRef.current;
    const threshold = Number(movementThreshold);
    setMovementRows([]);
    setMovementSummary(null);
    setMovementPage(null);
    setMovementError('');
    setMovementLoadMoreError('');
    setMovementLoading(true);
    movementLoadingMoreRef.current = false;
    setMovementLoadingMore(false);

    if ((movementPeriodMode === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(movementMonth))
      || (movementPeriodMode === 'range' && fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate))
      || (movementPeriodMode === 'range' && toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate))
      || (movementPeriodMode === 'range' && fromDate && toDate && fromDate > toDate)
      || movementThreshold.trim() === '' || !Number.isFinite(threshold) || threshold < 0) {
      setMovementError('Choose a valid month or date range and enter a non-negative number of units.');
      setMovementLoading(false);
      return () => {
        if (requestId === movementRequestRef.current) movementRequestRef.current += 1;
      };
    }

    getAnalyticsItemMovementPage({
      ...(movementPeriodMode === 'month'
        ? { month: movementMonth }
        : { fromDate: fromDate || undefined, toDate: toDate || undefined }),
      threshold,
      limit: 25,
    })
      .then((response) => {
        if (requestId !== movementRequestRef.current) return;
        setMovementRows(response.rows);
        setMovementSummary(response.summary);
        setMovementPage(response.page);
      })
      .catch((error) => {
        if (requestId === movementRequestRef.current) setMovementError(error instanceof Error ? error.message : 'Could not load product movement.');
      })
      .finally(() => {
        if (requestId === movementRequestRef.current) setMovementLoading(false);
      });
    return () => {
      if (requestId === movementRequestRef.current) movementRequestRef.current += 1;
    };
  }, [fromDate, toDate, movementThreshold, movementRetry, movementPeriodMode, movementMonth]);

  const loadMoreMovement = useCallback(async () => {
    if (!movementPage?.hasMore || !movementPage.nextCursor || movementLoading || movementLoadingMoreRef.current) return;
    const threshold = Number(movementThreshold);
    const requestId = movementRequestRef.current;
    movementLoadingMoreRef.current = true;
    setMovementLoadingMore(true);
    setMovementLoadMoreError('');
    try {
      const response = await getAnalyticsItemMovementPage({
        ...(movementPeriodMode === 'month'
          ? { month: movementMonth }
          : { fromDate: fromDate || undefined, toDate: toDate || undefined }),
        threshold,
        limit: 25,
        cursor: movementPage.nextCursor,
      });
      if (requestId !== movementRequestRef.current) return;
      setMovementRows((current) => [...current, ...response.rows]);
      setMovementSummary(response.summary);
      setMovementPage(response.page);
    } catch (error) {
      if (requestId === movementRequestRef.current) setMovementLoadMoreError(error instanceof Error ? error.message : 'Could not load more movement rows.');
    } finally {
      if (requestId === movementRequestRef.current) {
        movementLoadingMoreRef.current = false;
        setMovementLoadingMore(false);
      }
    }
  }, [movementPage, movementLoading, fromDate, toDate, movementThreshold, movementPeriodMode, movementMonth]);

  useEffect(() => {
    const sentinel = movementSentinelRef.current;
    if (!sentinel || !movementPage?.hasMore || movementLoading || movementLoadingMore || movementLoadMoreError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreMovement();
    }, { root: movementScrollerRef.current, rootMargin: '120px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [movementPage?.hasMore, movementLoading, movementLoadingMore, movementLoadMoreError, loadMoreMovement]);

  const generateInsights = useCallback(async () => {
    const threshold = Number(movementThreshold);
    if (movementThreshold.trim() === '' || !Number.isFinite(threshold) || threshold < 0) {
      setAiInsightError('Enter a valid number of units to mark a product as fast-moving.');
      return;
    }
    const requestId = ++aiInsightRequestRef.current;
    const criteria = { fromDate, toDate, threshold };
    setAiInsightError('');
    setAiInsightLoading(true);
    try {
      const result = await getAnalyticsInsights({ fromDate: fromDate || undefined, toDate: toDate || undefined, threshold });
      if (requestId === aiInsightRequestRef.current) {
        setAiInsight(result);
        setAiInsightCriteria(criteria);
      }
    } catch (error) {
      if (requestId === aiInsightRequestRef.current) {
        setAiInsightError(error instanceof Error ? error.message : 'The AI could not prepare the analytics summary. Please try again.');
      }
    } finally {
      if (requestId === aiInsightRequestRef.current) setAiInsightLoading(false);
    }
  }, [fromDate, toDate, movementThreshold]);

  const generateInsightsRef = useRef(generateInsights);
  generateInsightsRef.current = generateInsights;

  useEffect(() => {
    const previous = aiInsightDateRangeRef.current;
    const datesChanged = previous.fromDate !== fromDate || previous.toDate !== toDate;
    aiInsightDateRangeRef.current = { fromDate, toDate };
    if (!datesChanged || !aiInsightAutoRequestedRef.current) return;

    const timeout = window.setTimeout(() => {
      void generateInsightsRef.current();
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [fromDate, toDate]);

  useEffect(() => {
    if (aiInsightAutoRequestedRef.current) return;
    aiInsightAutoRequestedRef.current = true;
    void generateInsights();
  }, [generateInsights]);

  const handleDatePreset = (preset: QuickDateRangePreset) => {
    setDatePreset(preset);
    const range = getDateRangeForPreset(preset);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    toast.success(`Filtered to last ${range.days} days (${range.fromDate} to ${range.toDate})`);
  };

  const handleFromDateChange = (val: string) => {
    if (!val && !toDate) {
      handleDatePreset('30d');
      return;
    }
    setFromDate(val);
    setDatePreset('custom');
  };

  const handleToDateChange = (val: string) => {
    if (!val && !fromDate) {
      handleDatePreset('30d');
      return;
    }
    setToDate(val);
    setDatePreset('custom');
  };

  const handleClearDates = () => {
    handleDatePreset('30d');
  };

  useEffect(() => {
    const requestId = ++forecastRequestRef.current;
    setForecastGraphProductId(null);
    setForecast([]);
    setForecastPage(null);
    setForecastMetadata(null);
    setForecastUnitClassificationRequired(0);
    setForecastLoading(true);
    setForecastError('');
    setForecastLoadMoreError('');
    forecastLoadingMoreRef.current = false;
    setForecastLoadingMore(false);
    getDemandForecastPage({ historyMonths: 12, limit: 25 })
      .then((result) => {
        if (requestId !== forecastRequestRef.current) return;
        setForecast(result.products);
        setForecastPage(result.page);
        setForecastUnitClassificationRequired(result.summary.unitClassificationRequired ?? 0);
        setForecastMetadata({
          method: result.method,
          alpha: result.alpha,
          horizonMonths: result.horizonMonths,
          minimumPositiveMonths: result.minimumPositiveMonths,
          historyMonths: result.historyMonths,
          assumption: result.assumption,
        });
      })
      .catch((error) => {
        if (requestId === forecastRequestRef.current) setForecastError(error instanceof Error ? error.message : 'Could not load demand forecast.');
      })
      .finally(() => {
        if (requestId === forecastRequestRef.current) setForecastLoading(false);
      });
    return () => {
      if (requestId === forecastRequestRef.current) forecastRequestRef.current += 1;
    };
  }, [forecastRefreshKey]);

  const loadMoreForecast = useCallback(async () => {
    if (!forecastPage?.hasMore || !forecastPage.nextCursor || forecastLoading || forecastLoadingMoreRef.current) return;
    const requestId = forecastRequestRef.current;
    forecastLoadingMoreRef.current = true;
    setForecastLoadingMore(true);
    setForecastLoadMoreError('');
    try {
      const result = await getDemandForecastPage({ historyMonths: 12, limit: 25, cursor: forecastPage.nextCursor });
      if (requestId !== forecastRequestRef.current) return;
      setForecast((current) => [...current, ...result.products]);
      setForecastPage(result.page);
      setForecastUnitClassificationRequired(result.summary.unitClassificationRequired ?? 0);
    } catch (error) {
      if (requestId === forecastRequestRef.current) setForecastLoadMoreError(error instanceof Error ? error.message : 'Could not load more forecast rows.');
    } finally {
      if (requestId === forecastRequestRef.current) {
        forecastLoadingMoreRef.current = false;
        setForecastLoadingMore(false);
      }
    }
  }, [forecastPage, forecastLoading]);

  const handleForecastScroll = useCallback(() => {
    const scroller = forecastScrollerRef.current;
    if (!scroller || !forecastPage?.hasMore || forecastLoading || forecastLoadingMoreRef.current || forecastLoadMoreError) return;
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 120) void loadMoreForecast();
  }, [forecastPage?.hasMore, forecastLoading, forecastLoadMoreError, loadMoreForecast]);

  useEffect(() => {
    const sentinel = forecastSentinelRef.current;
    if (!sentinel || !forecastPage?.hasMore || forecastLoading || forecastLoadingMore || forecastLoadMoreError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMoreForecast();
    }, { root: forecastScrollerRef.current, rootMargin: '120px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [forecastPage?.hasMore, forecastLoading, forecastLoadingMore, forecastLoadMoreError, loadMoreForecast]);

  const availableForecastRows = useMemo(
    () => forecast.filter((item) => item.forecastQuantity !== null),
    [forecast],
  );
  const forecastGraphProduct = forecastGraphProductId
    ? availableForecastRows.find((item) => item.productId === forecastGraphProductId) ?? null
    : null;

  const salesTrendData = orderSummary?.salesTrendData ?? [];
  const chartSalesData = salesTrendData;
  const comparableMonths = latestConsecutiveCompleteMonths(salesTrendData, fromDate, toDate);
  const grossSalesChange = comparableMonths
    ? comparableMonths.current.grossSales - comparableMonths.previous.grossSales
    : null;
  const orderTrendChange = comparableMonths
    ? comparableMonths.current.orders - comparableMonths.previous.orders
    : null;
  const comparisonLabel = comparableMonths
    ? `${formatCalendarMonth(comparableMonths.current.month)} vs ${formatCalendarMonth(comparableMonths.previous.month)}`
    : '';
  const hasMonthToDate = salesTrendData.some((row) => row.month === new Date().toISOString().slice(0, 7));
  const movementPeriodLabel = movementPeriodMode === 'month'
    ? `${formatMonthlyLabel(movementMonth)}${movementMonth === new Date().toISOString().slice(0, 7) ? ' · month-to-date' : ''}`
    : formatAnalyticsDateRange(fromDate, toDate);

  if (orderSummaryLoading) {
    return <FullScreenLoading label="Loading SmartStock analytics..." />;
  }
  const sourceError = orderSummaryError;
  if (sourceError) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-white p-8 text-center">
        <p className="font-semibold text-rose-700">We could not load your analytics. Please try again.</p>
        <button
          type="button"
          onClick={() => {
            setOrderSummaryRetry((current) => current + 1);
          }}
          className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
      <div className="space-y-6 sm:space-y-8 animate-fadeIn">
        {aiInsightLoading && !aiInsight && <FullScreenLoading label="Loading SmartStock Insights..." overlay />}
        {/* Page Title Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-[-0.02em]">
              Analytics
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Detailed sales, inventory, purchase, and movement analysis. Current workload and low-stock alerts remain on Dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/daily-sales')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-indigo-50 text-[#4f46e5] hover:bg-indigo-100/80 border border-indigo-100 text-xs font-bold transition-all shadow-2xs self-start sm:self-auto"
          >
            <Banknote className="w-4 h-4" />
            <span>Daily Sales</span>
          </button>
        </div>


        {/* Filter Toolbar Card: Date Range (presets + specific From/To) */}
        <div className="bg-white rounded-[28px] p-5 sm:p-6 border border-[#f1f5f9] shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider mr-1">
                <Calendar className="w-4 h-4 text-slate-400" />
                <span>Delivery Date Range:</span>
              </div>
              <select
                aria-label="Analytics date range"
                value={datePreset}
                onChange={(event) => {
                  const value = event.target.value as DateRangePreset;
                  if (value === 'custom') setDatePreset('custom');
                  else handleDatePreset(value);
                }}
                className="input w-full sm:w-44"
              >
                <option value="30d">Last 30 days</option>
                <option value="7d">Last 7 days</option>
                <option value="custom">Custom range</option>
              </select>
            </div>

            {/* Specific Date From -> To */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label htmlFor="analytics-from-date" className="text-xs font-bold text-slate-500 whitespace-nowrap">
                  From:
                </label>
                <input
                  id="analytics-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => handleFromDateChange(e.target.value)}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#4f46e5] focus:outline-none transition-all shadow-2xs"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="analytics-to-date" className="text-xs font-bold text-slate-500 whitespace-nowrap">
                  To:
                </label>
                <input
                  id="analytics-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => handleToDateChange(e.target.value)}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#4f46e5] focus:outline-none transition-all shadow-2xs"
                />
              </div>

              {datePreset !== '30d' && (fromDate || toDate) && (
                <button
                  type="button"
                  onClick={handleClearDates}
                  title="Reset date range to the last 30 days"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/70 transition-colors shadow-2xs"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}

            </div>
          </div>
        </div>

        {/* Aggregate AI interpretation — forecasts are computed separately by SES */}
        <section className="space-y-4 rounded-[28px] border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">SmartStock Insights</h3>
              <p className="mt-1 max-w-3xl text-xs text-slate-500">AI-assisted interpretations for the revised manuscript’s five analytics objectives. Only bounded computed summaries are sent—no customer details or raw records.</p>
            </div>
            <button type="button" onClick={() => void generateInsights()} disabled={aiInsightLoading} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60">
              {aiInsightLoading ? 'Preparing…' : aiInsight ? 'Refresh summary' : 'Get a quick summary'}
            </button>
          </div>
          {aiInsightIsStale && aiInsight && <p role="status" className="text-sm font-medium text-amber-700">These insights use earlier criteria and are out of date. Refresh the summary to apply the current filters.</p>}
          {aiInsightError && <p role="alert" className="text-sm text-rose-700">{aiInsightError}</p>}
          {aiInsightLoading && <p role="status" className="text-sm text-slate-500">Reviewing sales, purchases, and stock activity…</p>}
          {aiInsight && <div aria-live="polite" className="space-y-4 rounded-2xl bg-indigo-50/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">Configured model: {aiInsight.model}</span>
              {aiInsightCriteria && <span className="text-xs text-slate-500">Selected dates: {formatAnalyticsDateRange(aiInsightCriteria.fromDate, aiInsightCriteria.toDate)} · Sales and transactions use delivery dates · Fast-moving cutoff: {describeFastMovingCutoff(aiInsightCriteria.threshold)}</span>}
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">At a glance</h4>
              <p className="mt-2 text-sm leading-6 text-slate-800">{simplifyInsightText(aiInsight.summary)}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">What you can do</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{aiInsight.recommendations.map((item, index) => <li key={`rec-${index}`}>{simplifyInsightText(item)}</li>)}</ul></div>
              <div><h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">Things to watch</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{aiInsight.risks.map((item, index) => <li key={`risk-${index}`}>{simplifyInsightText(item)}</li>)}</ul></div>
            </div>
            <InsightBreakdown interpretations={aiInsight.interpretations} />
          </div>}
        </section>

        {/* Charts Row 1 */}
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950">
          Charts always use calendar-month buckets. {hasMonthToDate ? 'The current month is marked MTD; month-over-month comparisons use only the latest two complete, consecutive months in the selected range.' : 'Month-over-month comparisons are shown only for complete, consecutive calendar months.'}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Delivered sales */}
          <div className="bg-white rounded-[28px] shadow-sm border border-[#f1f5f9] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Monthly Gross Sales {grossSalesChange !== null && <span title={`Complete-month change: ${comparisonLabel}`} className={`ml-2 inline-flex items-center text-xs font-semibold ${grossSalesChange >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{grossSalesChange >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}{formatCurrency(Math.abs(grossSalesChange))} vs {comparableMonths ? formatCalendarMonth(comparableMonths.previous.month) : 'prior month'}</span>}</h3>
                <p className="text-xs text-slate-500">Delivered orders only, by recorded delivery date. No separate completion timestamp is stored; refunds are not deducted.</p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 shadow-2xs"><TrendingUp className="w-4 h-4" /></div>
            </div>
            <ResponsiveContainer className="min-w-0 overflow-hidden" width="100%" height={260}>
              <AreaChart data={chartSalesData}>
                <defs><linearGradient id="grossSalesGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.28}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tickFormatter={(month) => formatCalendarMonth(String(month))} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={{ stroke: '#f1f5f9' }} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={{ stroke: '#f1f5f9' }} tickFormatter={(value) => value >= 1000 ? `₱${Math.round(value/1000)}k` : `₱${value}`} />
                <Tooltip labelFormatter={(month) => formatCalendarMonth(String(month))} formatter={(value: number) => [formatCurrency(value), 'Gross sales']} contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #f1f5f9', borderRadius: '12px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.08)', fontSize: '12px', fontWeight: '600' }} />
                <Area type="monotone" dataKey="grossSales" name="Gross Sales" stroke="#10b981" strokeWidth={2.5} fill="url(#grossSalesGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* All recorded order transactions */}
          <div className="bg-white rounded-[28px] shadow-sm border border-[#f1f5f9] p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Monthly Order Transactions {orderTrendChange !== null && <span title={`Complete-month change: ${comparisonLabel}`} className={`ml-2 inline-flex items-center text-xs font-semibold ${orderTrendChange >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{orderTrendChange >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}{Math.abs(orderTrendChange)} vs {comparableMonths ? formatCalendarMonth(comparableMonths.previous.month) : 'prior month'}</span>}</h3>
                <p className="text-xs text-slate-500">Counts all recorded orders by delivery date, including cancelled and non-cancelled transactions.</p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#4f46e5] flex items-center justify-center shrink-0 shadow-2xs"><Package className="w-4 h-4" /></div>
            </div>
            <ResponsiveContainer className="min-w-0 overflow-hidden" width="100%" height={260}>
              <BarChart data={chartSalesData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tickFormatter={(month) => formatCalendarMonth(String(month))} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={{ stroke: '#f1f5f9' }} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={{ stroke: '#f1f5f9' }} allowDecimals={false} />
                <Tooltip labelFormatter={(month) => formatCalendarMonth(String(month))} formatter={(value: number, name: string) => [value, name]} contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #f1f5f9', borderRadius: '12px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.08)', fontSize: '12px', fontWeight: '600' }} />
                <Legend />
                <Bar dataKey="nonCancelledOrders" name="Non-cancelled" stackId="transactions" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="cancelledOrders" name="Cancelled" stackId="transactions" fill="#f97316" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <section className="space-y-4 rounded-[28px] border border-amber-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Annual Purchased materials and procurement summary</h3>
              <p className="mt-1 max-w-3xl text-xs text-slate-500">Recorded inbound receipts grouped by product and supplier. Spend includes only entered acquisition costs; unpriced receipts are shown separately, and quantity is kept in each product’s own unit.</p>
            </div>
            <label className="text-xs font-semibold text-slate-600">Year
              <input aria-label="Annual purchase year" type="number" min="1900" max="3000" value={purchaseYear} onChange={(event) => setPurchaseYear(event.target.value)} className="input mt-1 block w-32" />
            </label>
          </div>
          {purchaseLoading && <p role="status" className="py-6 text-center text-sm text-slate-500">Loading annual purchases…</p>}
          {purchaseError && <div role="alert" className="py-4 text-center text-sm text-rose-700"><p>{purchaseError}</p><button type="button" onClick={() => setPurchaseRetry((current) => current + 1)} className="mt-2 font-semibold text-indigo-600">Retry</button></div>}
          {purchaseData && !purchaseLoading && !purchaseError && <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-2xl bg-amber-50 p-4"><p className="text-xs uppercase text-amber-800">Recorded purchase spend · {purchaseData.year}</p><p className="mt-1 text-xl font-black text-slate-900">{formatCurrency(purchaseData.totalSpend)}</p></div>
              <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase text-slate-600">Priced receipts</p><p className="mt-1 text-xl font-black text-slate-900">{purchaseData.pricedReceiptCount}</p></div>
              <div className="rounded-2xl bg-orange-50 p-4"><p className="text-xs uppercase text-orange-700">Unpriced receipts</p><p className="mt-1 text-xl font-black text-orange-900">{purchaseData.unpricedReceiptCount}</p></div>
            </div>
            {purchaseRows.length === 0 ? <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No inbound purchase receipts were recorded for {purchaseData.year}.</p> : <div className="max-h-96 overflow-auto rounded-xl border border-slate-100">
              <div className="min-w-[980px]"><table className="w-full text-left">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 shadow-sm"><tr>
                  <th className="px-4 py-3">Product</th><th className="px-4 py-3">Material type</th><th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Priced receipts</th><th className="px-4 py-3 text-right">Unpriced receipts</th>
                  <th className="px-4 py-3 text-right">Quantity</th><th className="px-4 py-3 text-right">Recorded spend</th><th className="px-4 py-3 text-right">Unpriced qty</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">{purchaseRows.map((row) => <tr key={`${row.productId}-${row.supplier}`}>
                  <td className="px-4 py-3 text-sm font-semibold text-slate-800">{row.productName}<span className="block text-xs font-normal text-slate-500">Code: {row.sku}</span></td>
                  <td className="px-4 py-3 text-sm capitalize">{row.materialType}</td><td className="px-4 py-3 text-sm">{row.supplier}</td>
                  <td className="px-4 py-3 text-right text-sm">{Math.max(0, row.transactionCount - row.unpricedReceiptCount)}</td>
                  <td className="px-4 py-3 text-right text-sm">{row.unpricedReceiptCount}</td><td className="px-4 py-3 text-right text-sm">{row.totalQuantity} {row.unit}</td>
                  <td className="px-4 py-3 text-right text-sm font-semibold">{formatCurrency(row.totalCost)}</td><td className="px-4 py-3 text-right text-sm">{row.unpricedQuantity} {row.unit}</td>
                </tr>)}</tbody>
              </table></div>
            </div>}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>Showing {purchaseRows.length} of {purchaseData.page.totalCount} product-and-supplier groups; the totals above cover all groups.</span>
              {purchaseData.page.hasMore && <button type="button" onClick={() => void loadMorePurchases()} disabled={purchaseLoadingMore} className="rounded-lg border border-amber-200 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50">{purchaseLoadingMore ? 'Loading…' : purchaseLoadMoreError ? 'Retry loading purchases' : 'Load more purchases'}</button>}
            </div>
            {purchaseLoadingMore && <p role="status" className="py-2 text-center text-xs text-slate-400">Loading more purchase groups…</p>}
            {purchaseLoadMoreError && <p role="alert" className="text-center text-sm text-rose-700">{purchaseLoadMoreError}</p>}
          </>}
        </section>

        {/* Item-level stock movement classification */}
        <section className="space-y-4 rounded-[28px] border border-sky-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Movement by Product</h3>
              <p className="mt-1 max-w-3xl text-xs text-slate-500">Movement speed uses recorded outbound units in the selected period, with the cutoff applied in each product’s own unit. Current stock and restock point are shown alongside it: low current stock can constrain observed movement, so low movement alone should not be treated as low demand. This is a current snapshot; historical stockout periods are not inferred.</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-slate-600">Classification period
                <select aria-label="Product classification period" value={movementPeriodMode} onChange={(event) => setMovementPeriodMode(event.target.value as MovementPeriodMode)} className="input mt-1 block min-w-44">
                  <option value="month">One calendar month</option>
                  <option value="range">Analytics date range</option>
                </select>
              </label>
              {movementPeriodMode === 'month' && <label className="text-xs font-semibold text-slate-600">Month (UTC)
                <input aria-label="Product classification month" type="month" value={movementMonth} onChange={(event) => setMovementMonth(event.target.value)} className="input mt-1 block" />
              </label>}
              <label className="text-xs font-semibold text-slate-600">Movement needed to count as fast-moving (in each item’s unit)
                <input aria-label="Movement required for fast-moving products" type="number" min="0" step="1" value={movementThreshold} onChange={(event) => setMovementThreshold(event.target.value)} className="input mt-1 block w-36" />
              </label>
            </div>
          </div>

          {movementSummary && <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-emerald-50 p-4"><p className="text-xs uppercase text-emerald-700">Fast-moving items</p><p className="mt-1 text-xl font-black text-emerald-900">{movementSummary.fastMovingCount}</p></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase text-slate-600">Slow-moving items</p><p className="mt-1 text-xl font-black text-slate-900">{movementSummary.slowMovingCount}</p></div>
            <div className="rounded-2xl bg-sky-50 p-4"><p className="text-xs uppercase text-sky-700">Units sent out · {movementPeriodLabel}</p><p className="mt-1 text-sm font-black text-sky-900">{movementSummary.outboundByUnit.length ? movementSummary.outboundByUnit.map((item) => `${item.quantity} ${item.unit}`).join(' · ') : 'No stock sent out'}</p></div>
          </div>}

          {movementLoading && <p role="status" className="py-6 text-center text-sm text-slate-500">Loading product movement…</p>}
          {movementError && <div role="alert" className="py-4 text-center text-sm text-rose-700"><p>{movementError}</p><button type="button" onClick={() => setMovementRetry((current) => current + 1)} className="mt-2 font-semibold text-indigo-600">Retry</button></div>}
          {!movementLoading && !movementError && movementRows.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No products are available for this report.</p>}
          {movementRows.length > 0 && <div ref={movementScrollerRef} className="max-h-96 overflow-auto rounded-xl border border-slate-100"><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500 shadow-sm"><tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Product status</th><th className="px-4 py-3 text-right">Units sent out</th><th className="px-4 py-3 text-right">Current stock / restock point</th><th className="px-4 py-3">Current availability</th><th className="px-4 py-3">Movement speed</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{movementRows.map((row) => <tr key={row.productId}>
              <td className="px-4 py-3 text-sm font-semibold text-slate-800">{row.name}<span className="block text-xs font-normal text-slate-500">Code: {row.sku}</span></td>
              <td className="px-4 py-3 text-sm capitalize">{row.category}</td>
              <td className="px-4 py-3 text-sm capitalize">{row.status}</td>
              <td className="px-4 py-3 text-right text-sm">{row.quantity} {row.unit}</td>
              <td className="px-4 py-3 text-right text-sm text-slate-700">{row.currentStock} / {row.reorderPoint} {row.unit}</td>
              <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${row.availabilityStatus === 'out_of_stock' ? 'bg-rose-100 text-rose-700' : row.availabilityStatus === 'low_stock' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>{row.availabilityStatus === 'out_of_stock' ? 'Out of stock now' : row.availabilityStatus === 'low_stock' ? 'At/below restock point now' : 'Above restock point now'}</span></td>
              <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${row.classification === 'fast_moving' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{row.classification.replaceAll('_', ' ')}</span></td>
            </tr>)}</tbody>
          </table></div>
          {movementPage?.hasMore && <div ref={movementSentinelRef} role="status" className="py-3 text-center text-xs text-slate-400">More products are available below.</div>}
          </div>}
          {movementPage && <p className="text-xs text-slate-500">Showing {movementRows.length} of {movementPage.totalCount} products for {movementPeriodLabel}; stock movement uses its recorded UTC date, and fast-moving means {describeFastMovingCutoff(Number(movementThreshold))}. Current availability is not a historical stockout adjustment.</p>}
          {movementPage?.hasMore && typeof IntersectionObserver === 'undefined' && <div className="flex justify-center py-3"><button type="button" onClick={() => void loadMoreMovement()} disabled={movementLoadingMore} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{movementLoadingMore ? 'Loading…' : 'Load more products'}</button></div>}
          {movementLoadingMore && <p role="status" className="py-2 text-center text-xs text-slate-400">Loading more products…</p>}
          {movementLoadMoreError && <div role="alert" className="text-center text-sm text-rose-700"><p>{movementLoadMoreError}</p><button type="button" onClick={() => void loadMoreMovement()} className="mt-2 font-semibold text-indigo-600">Retry</button></div>}
        </section>

        {/* Order-history demand estimates */}
        <div className="bg-gradient-to-r from-violet-50/70 to-indigo-50/70 rounded-[28px] border border-violet-100/80 p-6">
          <div>
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-violet-100 rounded-xl flex items-center justify-center shadow-2xs">
                <Package className="w-5 h-5 text-violet-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Sales Estimate for Next Month</h3>
                <p className="text-xs text-slate-600">A statistical estimate for the next month, with its method and history window shown below.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Clock className="w-3.5 h-3.5 text-violet-500" />
              <span>Based on past orders</span>
            </div>
          </div>
          
          <div className="mb-6 overflow-hidden rounded-2xl border border-violet-100/80 bg-white shadow-2xs">
            <div className="border-b border-violet-100 bg-violet-50/60 p-4 text-xs text-slate-600">
              {forecastMetadata ? <><p className="font-semibold text-slate-700">Method: {forecastMetadata.method === 'simple_exponential_smoothing' ? 'Simple Exponential Smoothing (SES)' : forecastMetadata.method} · α = {forecastMetadata.alpha} · {forecastMetadata.horizonMonths}-month forecast horizon.</p><p className="mt-1">Select View graph on a product row to open its historical forecast comparison. History: up to the previous {forecastMetadata.historyMonths} complete UTC calendar months. Delivered orders are grouped by their order-created month, independent of this page’s delivery-date filter. A product needs sales in at least {forecastMetadata.minimumPositiveMonths} different months. Current-month delivered sales are shown separately as month-to-date and are excluded from the estimate.</p><p className="mt-1">{forecastMetadata.assumption}</p></> : <p>Loading forecast method and history details…</p>}
            </div>
            {!forecastLoading && !forecastError && forecastUnitClassificationRequired > 0 && <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{forecastUnitClassificationRequired} product{forecastUnitClassificationRequired === 1 ? '' : 's'} need an explicit discrete or continuous unit mapping in Inventory before a forecast and suggested restock can be shown. Existing nonstandard labels are not guessed.</p>}
            {forecastLoading ? <p className="p-8 text-center text-sm text-slate-500">Preparing demand estimates…</p>
              : forecastError ? <div role="alert" className="p-8 text-center text-sm text-rose-700"><p>We could not load the demand estimates. Please try again.</p><button type="button" onClick={() => setForecastRefreshKey((current) => current + 1)} className="mt-3 font-semibold text-indigo-600 hover:text-indigo-800">Retry</button></div>
                : availableForecastRows.length === 0 ? <p className="p-6 text-center text-sm text-slate-600">No products currently meet both forecast requirements: recorded sales in at least three months and an explicit unit mapping.</p>
                  : <div ref={forecastScrollerRef} onScroll={handleForecastScroll} className="max-h-96 overflow-auto">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[920px]">
                        <thead className="sticky top-0 z-10 bg-violet-50/95 shadow-sm">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-bold uppercase text-violet-700">Product</th>
                            <th title="Current stock compared with the minimum restock level." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Stock / reorder point</th>
                            <th title="Based on recent completed orders; discrete-item estimates round up to whole pieces." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Sales estimate</th>
                            <th title="Delivered orders created in the current UTC month through now. This partial quantity is not used in the estimate." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Current month actual (MTD)</th>
                            <th title="Backend suggested restock quantity; whole pieces are shown for discrete units." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Suggested restock</th>
                            <th title="Estimated days current stock may cover demand." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Days of supply</th>
                            <th className="px-4 py-3 text-left text-xs font-bold uppercase text-violet-700">Stock status</th>
                            <th title="Number of recent months with recorded sales." className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Months with sales</th>
                            <th className="px-4 py-3 text-right text-xs font-bold uppercase text-violet-700">Chart</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {availableForecastRows.map((item) => {
                            const stockRatio = item.reorderPoint > 0 ? Math.min(100, item.currentStock / item.reorderPoint * 100) : item.currentStock > 0 ? 100 : 0;
                            const statusClass = item.policyAssessment === 'below_reorder_point' ? 'bg-rose-100 text-rose-700' : item.policyAssessment === 'below_forecast' ? 'bg-amber-100 text-amber-800' : item.policyAssessment === 'adequate' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700';
                            return <tr key={item.productId}>
                              <td className="px-4 py-3"><p className="text-sm font-semibold text-slate-800">{item.name}</p><p className="text-xs text-slate-500">Code: {item.sku} · {item.category}</p></td>
                              <td className="px-4 py-3 text-right text-sm text-slate-700"><span title="On hand / minimum level">{item.currentStock} / {item.reorderPoint} {item.unit}</span><div className="ml-auto mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${item.currentStock < item.reorderPoint ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${stockRatio}%` }} /></div></td>
                              <td className="px-4 py-3 text-right text-sm font-semibold text-slate-700">{formatPlanQuantity(item.forecastQuantity!, item.unit, item.unitKind)}</td>
                              <td className="px-4 py-3 text-right text-sm text-slate-500">{Number.isFinite(item.currentMonthToDateQuantity) ? formatRecordedQuantity(item.currentMonthToDateQuantity, item.unit) : 'Not available from API'}</td>
                              <td className="px-4 py-3 text-right text-sm font-bold text-violet-700">{item.recommendedOrderQuantity === null ? '—' : formatPlanQuantity(item.recommendedOrderQuantity, item.unit, item.unitKind)}</td>
                              <td className="px-4 py-3 text-right text-sm text-slate-700">{item.stockCoverageDays === null ? '—' : `${item.stockCoverageDays} days`}</td>
                              <td className="px-4 py-3 text-sm text-slate-700"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusClass}`}>{STOCK_CHECK_LABELS[item.policyAssessment]}</span></td>
                              <td className="px-4 py-3 text-right text-sm text-slate-500">{item.positiveMonths} months</td>
                              <td className="px-4 py-3 text-right"><button type="button" aria-label={`View forecast graph for ${item.name}`} onClick={() => setForecastGraphProductId(item.productId)} className="rounded-lg border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50 focus:outline-none focus:ring-2 focus:ring-violet-500">View graph</button></td>
                            </tr>;
                          })}
                        </tbody>
                      </table>
                    </div>
                    {forecastPage?.hasMore && <div ref={forecastSentinelRef} role="status" className="py-3 text-center text-xs text-slate-400">More estimate rows are available below.</div>}
                  </div>}
          </div>
          {forecastPage && <p className="text-xs text-slate-500 mt-2">Showing {availableForecastRows.length} of {forecastPage.totalCount} products with sufficient history.</p>}
          {forecastPage?.hasMore && typeof IntersectionObserver === 'undefined' && <div className="flex justify-center py-3"><button type="button" onClick={() => void loadMoreForecast()} disabled={forecastLoadingMore} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{forecastLoadingMore ? 'Loading…' : 'Load estimates'}</button></div>}
          {forecastLoadingMore && <div role="status" className="py-3 text-center text-xs text-slate-400">Loading more forecast rows…</div>}
          {forecastLoadMoreError && (
            <div role="alert" className="py-3 text-center text-sm text-rose-700">
              <p>{forecastLoadMoreError}</p>
              <button type="button" onClick={() => void loadMoreForecast()} className="mt-2 font-semibold text-indigo-600">Retry</button>
            </div>
          )}
          </div>
          
        </div>
        {forecastGraphProduct && <DemandForecastEvidence product={forecastGraphProduct} onClose={() => setForecastGraphProductId(null)} />}
      </div>
  );
};