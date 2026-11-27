import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  DollarSign,
  PackageCheck,
  Radio,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Truck,
} from 'lucide-react';
import { apiFetch, formatCurrency, formatInt } from '../lib/api';

interface DashboardData {
  totalProducts: number;
  totalInventoryValue: number;
  totalSalesRevenue: number;
  totalPurchasesAmount: number;
  salesProfit: number;
  openOrdersCount: number;
  paidOrdersCount: number;
  readyForShippingCount: number;
  lowStockAlerts: {
    id: number;
    code: string;
    name: string;
    currentStock: number;
    reorderLevel: number;
    stockStatus: string;
  }[];
  priceIncreaseAlerts: {
    id: number;
    purchaseDate: string;
    productName: string;
    productCode: string;
    previousCost: number;
    unitCost: number;
    priceDiff: number;
  }[];
  periods: {
    daily: { revenue: number; purchases: number; orders: number };
    weekly: { revenue: number; purchases: number; orders: number };
    monthly: { revenue: number; purchases: number; orders: number };
  };
  dailySeries: { date: string; sales: number; purchases: number }[];
}

export const DashboardView: React.FC<{
  onNavigate: (tab: string) => void;
}> = ({ onNavigate }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [periodTab, setPeriodTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-2xl border border-slate-200 bg-white animate-pulse p-4"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
        <p className="font-semibold">{error}</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!data) return null;

  const kpis = [
    {
      label: 'عدد المنتجات النشطة',
      value: formatInt(data.totalProducts),
      icon: Boxes,
      action: () => onNavigate('products'),
    },
    {
      label: 'قيمة المخزون الحالية',
      value: `${formatCurrency(data.totalInventoryValue)}`,
      icon: PackageCheck,
      action: () => onNavigate('products'),
    },
    {
      label: 'إجمالي المبيعات',
      value: `${formatCurrency(data.totalSalesRevenue)}`,
      icon: DollarSign,
      action: () => onNavigate('sales'),
    },
    {
      label: 'إجمالي المشتريات',
      value: `${formatCurrency(data.totalPurchasesAmount)}`,
      icon: ShoppingBag,
      action: () => onNavigate('purchases'),
    },
    {
      label: 'صافي أرباح البيع',
      value: `${formatCurrency(data.salesProfit)}`,
      icon: TrendingUp,
      highlight: data.salesProfit >= 0 ? 'text-emerald-700' : 'text-red-700',
      action: () => onNavigate('reports'),
    },
    {
      label: 'طلبات لايف مفتوحة',
      value: formatInt(data.openOrdersCount),
      icon: Radio,
      action: () => onNavigate('live'),
    },
    {
      label: 'طلبات مدفوعة',
      value: formatInt(data.paidOrdersCount),
      icon: ArrowUpRight,
      action: () => onNavigate('invoices'),
    },
    {
      label: 'جاهزة للشحن والتغليف',
      value: formatInt(data.readyForShippingCount),
      icon: Truck,
      action: () => onNavigate('shipping'),
    },
  ];

  const activePeriod = data.periods[periodTab];
  const maxSeriesVal = Math.max(
    1,
    ...data.dailySeries.flatMap((d) => [d.sales, d.purchases])
  );

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">ملخص التشغيل اليومي</h2>
          <p className="text-sm text-slate-500">
            متابعة المخزون، المبيعات، المشتريات، وحالة طلبات البث المباشر
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            فتح شاشة اللايف
          </button>
          <button
            type="button"
            onClick={load}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            title="تحديث البيانات"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 8 Core KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.action}
              className="text-right rounded-2xl border border-slate-200 bg-white p-4 hover:border-slate-300 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-medium">{kpi.label}</span>
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
              </div>
              <div
                className={`mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums ${
                  kpi.highlight || 'text-slate-900'
                }`}
              >
                {kpi.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Period Summary + 7-Day Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">ملخص الفترات</h3>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: 'daily', label: 'اليوم' },
                  { id: 'weekly', label: 'أسبوعي' },
                  { id: 'monthly', label: 'شهري' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPeriodTab(t.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    periodTab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 divide-y divide-slate-100">
            <div className="py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">إيرادات المبيعات واللايف</span>
              <span className="font-mono tabular-nums font-bold text-emerald-700">
                {formatCurrency(activePeriod.revenue)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">تكلفة المشتريات</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatCurrency(activePeriod.purchases)}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">عدد طلبات اللايف</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatInt(activePeriod.orders)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-bold text-slate-900">
              حركة المبيعات والمشتريات (آخر 7 أيام)
            </h3>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                المبيعات واللايف
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-800" />
                المشتريات
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
            {data.dailySeries.map((day) => {
              const sPct = Math.round((day.sales / maxSeriesVal) * 100);
              const pPct = Math.round((day.purchases / maxSeriesVal) * 100);
              return (
                <div
                  key={day.date}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <div className="flex items-end gap-1 w-full justify-center h-32">
                    <div
                      className="w-3 sm:w-4 rounded-t bg-emerald-600 transition-all"
                      style={{ height: `${Math.max(4, sPct)}%` }}
                      title={`مبيعات: ${formatCurrency(day.sales)}`}
                    />
                    <div
                      className="w-3 sm:w-4 rounded-t bg-slate-800 transition-all"
                      style={{ height: `${Math.max(4, pPct)}%` }}
                      title={`مشتريات: ${formatCurrency(day.purchases)}`}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {day.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Alerts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Low Stock Alerts */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-slate-900">
              تنبيهات المخزون المنخفض والنافد
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {data.lowStockAlerts.length} منتج
            </span>
          </div>
          {data.lowStockAlerts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              جميع المنتجات في مستوى مخزون آمن حاليًا.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 text-xs">
                    <th className="py-2 text-right font-semibold">الكود</th>
                    <th className="py-2 text-right font-semibold">المنتج</th>
                    <th className="py-2 text-left font-semibold">الرصيد / الحد</th>
                    <th className="py-2 text-left font-semibold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.lowStockAlerts.slice(0, 8).map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 font-mono tabular-nums text-xs text-slate-700">
                        {item.code}
                      </td>
                      <td className="py-2.5 font-medium text-slate-900">
                        {item.name}
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums text-xs">
                        {item.currentStock} / {item.reorderLevel}
                      </td>
                      <td className="py-2.5 text-left">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            item.stockStatus === 'نفد'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {item.stockStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Price Increase Alerts */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-slate-900">
              تنبيهات ارتفاع أسعار الشراء
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              آخر {data.priceIncreaseAlerts.length} تنبيهات
            </span>
          </div>
          {data.priceIncreaseAlerts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              لا توجد زيادات مسجلة في أسعار الشراء حتى الآن.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 text-xs">
                    <th className="py-2 text-right font-semibold">التاريخ</th>
                    <th className="py-2 text-right font-semibold">المنتج</th>
                    <th className="py-2 text-left font-semibold">السابق / الجديد</th>
                    <th className="py-2 text-left font-semibold">الزيادة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.priceIncreaseAlerts.map((al) => (
                    <tr key={al.id}>
                      <td className="py-2.5 font-mono tabular-nums text-xs text-slate-500">
                        {al.purchaseDate}
                      </td>
                      <td className="py-2.5 font-medium text-slate-900">
                        {al.productName}
                        <span className="mr-1.5 text-xs font-mono text-slate-400">
                          {al.productCode}
                        </span>
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums text-xs">
                        {formatCurrency(al.previousCost)} ←{' '}
                        {formatCurrency(al.unitCost)}
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums text-xs font-bold text-red-700">
                        +{formatCurrency(al.priceDiff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
