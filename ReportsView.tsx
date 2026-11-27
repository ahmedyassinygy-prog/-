import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import {
  apiFetch,
  exportRowsToCsv,
  exportRowsToExcel,
  formatCurrency,
  formatInt,
} from '../lib/api';
import { ProductItem } from './ProductsView';
import { GoogleSheetsExportModal } from './GoogleSheetsExportModal';

type ReportKey =
  | 'inventory'
  | 'sales'
  | 'purchases'
  | 'profits'
  | 'low_stock'
  | 'product_movement'
  | 'sellers'
  | 'live_orders'
  | 'shipping'
  | 'closings';

const REPORT_LIST: { key: ReportKey; label: string }[] = [
  { key: 'inventory', label: 'تقرير المخزون' },
  { key: 'sales', label: 'تقرير المبيعات' },
  { key: 'purchases', label: 'تقرير المشتريات' },
  { key: 'profits', label: 'تقرير الأرباح' },
  { key: 'low_stock', label: 'تقرير المخزون المنخفض' },
  { key: 'product_movement', label: 'حركة منتج محدد' },
  { key: 'sellers', label: 'مبيعات البائعين' },
  { key: 'live_orders', label: 'طلبات اللايف' },
  { key: 'shipping', label: 'الشحن والتغليف' },
  { key: 'closings', label: 'الإغلاق اليومي' },
];

export const ReportsView: React.FC<{
  canExport: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canExport, onNotify }) => {
  const [activeReport, setActiveReport] = useState<ReportKey>('inventory');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [liveOrders, setLiveOrders] = useState<any[]>([]);
  const [closings, setClosings] = useState<any[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | ''>('');
  const [movementData, setMovementData] = useState<any[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [sheetsOpen, setSheetsOpen] = useState(false);

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      try {
        const [p, pu, s, l, c] = await Promise.all([
          apiFetch<ProductItem[]>('/api/products?includeInactive=true'),
          apiFetch<any[]>('/api/purchases'),
          apiFetch<any[]>('/api/sales'),
          apiFetch<any[]>('/api/live-orders'),
          apiFetch<any[]>('/api/live-closings'),
        ]);
        setProducts(p);
        setPurchases(pu);
        setSales(s);
        setLiveOrders(l);
        setClosings(c);
        if (p.length && !selectedProductId) setSelectedProductId(p[0].id);
      } catch (err: any) {
        onNotify(err.message, 'error');
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, []);

  useEffect(() => {
    if (activeReport === 'product_movement' && selectedProductId) {
      apiFetch<{ movements: any[] }>(
        `/api/reports/product-movement/${selectedProductId}`
      )
        .then((res) => setMovementData(res.movements))
        .catch((err) => onNotify(err.message, 'error'));
    }
  }, [activeReport, selectedProductId]);

  const inDateRange = (dt: string) => {
    if (dateFrom && dt < dateFrom) return false;
    if (dateTo && dt > dateTo) return false;
    return true;
  };

  const reportTable = useMemo<{
    title: string;
    headers: string[];
    rows: (string | number)[][];
  }>(() => {
    switch (activeReport) {
      case 'inventory':
        return {
          title: 'تقرير المخزون الشامل',
          headers: [
            'الكود',
            'المنتج',
            'التصنيف',
            'المورد',
            'آخر شراء',
            'سعر البيع',
            'الرصيد الحالي',
            'قيمة المخزون',
            'الحالة',
          ],
          rows: products.map((p) => [
            p.code,
            p.name,
            p.category,
            p.supplier,
            p.lastPurchasePrice,
            p.sellingPrice,
            p.currentStock,
            p.inventoryValue,
            p.stockStatus,
          ]),
        };

      case 'low_stock':
        return {
          title: 'تقرير المنتجات منخفضة المخزون والنافدة',
          headers: ['الكود', 'المنتج', 'المورد', 'الرصيد الحالي', 'حد الطلب', 'الحالة'],
          rows: products
            .filter(
              (p) =>
                p.isActive &&
                (p.stockStatus === 'منخفض' || p.stockStatus === 'نفد')
            )
            .map((p) => [
              p.code,
              p.name,
              p.supplier,
              p.currentStock,
              p.reorderLevel,
              p.stockStatus,
            ]),
        };

      case 'purchases':
        return {
          title: 'تقرير المشتريات',
          headers: [
            'التاريخ',
            'المورد',
            'الكود',
            'المنتج',
            'الكمية',
            'سعر الوحدة',
            'الإجمالي',
            'التنبيه',
          ],
          rows: purchases
            .filter((r) => inDateRange(r.purchaseDate))
            .map((r) => [
              r.purchaseDate,
              r.supplier,
              r.productCode,
              r.productName,
              r.quantity,
              Number(r.unitCost),
              Number(r.totalCost),
              r.priceAlert,
            ]),
        };

      case 'sales':
        return {
          title: 'تقرير المبيعات',
          headers: [
            'التاريخ',
            'البائع',
            'الكود',
            'المنتج',
            'الكمية',
            'السعر الفعلي',
            'الإجمالي',
            'طريقة الدفع',
            'الحالة',
          ],
          rows: sales
            .filter((r) => inDateRange(r.saleDate))
            .map((r) => [
              r.saleDate,
              r.sellerName,
              r.productCode,
              r.productName,
              r.quantity,
              Number(r.actualPrice),
              Number(r.totalAmount),
              r.paymentMethod,
              r.status,
            ]),
        };

      case 'profits': {
        const compSales = sales.filter(
          (r) => r.status === 'مكتملة' && inDateRange(r.saleDate)
        );
        const paidLive = liveOrders.filter(
          (r) =>
            (r.status === 'تم الدفع' || r.status === 'مكتمل') &&
            inDateRange(r.orderDate)
        );
        return {
          title: 'تقرير الأرباح (المبيعات + اللايف)',
          headers: ['المصدر', 'التاريخ', 'المرجع', 'المنتج', 'الكمية', 'الإجمالي', 'التكلفة', 'الربح'],
          rows: [
            ...compSales.map((s) => [
              'مبيعات',
              s.saleDate,
              `بيع #${s.id}`,
              s.productName,
              s.quantity,
              Number(s.totalAmount),
              Number(s.unitCost) * s.quantity,
              Number(s.profit),
            ]),
            ...paidLive.map((l) => {
              const cost = Number(l.unitCost) * l.quantity;
              const total = Number(l.totalAmount);
              return [
                'لايف',
                l.orderDate,
                l.orderNumber,
                l.productName,
                l.quantity,
                total,
                cost,
                Number((total - cost).toFixed(2)),
              ];
            }),
          ],
        };
      }

      case 'sellers': {
        const map = new Map<
          string,
          { orders: number; qty: number; total: number; profit: number }
        >();
        for (const s of sales) {
          if (s.status !== 'مكتملة' || !inDateRange(s.saleDate)) continue;
          const cur = map.get(s.sellerName) || {
            orders: 0,
            qty: 0,
            total: 0,
            profit: 0,
          };
          cur.orders += 1;
          cur.qty += s.quantity;
          cur.total += Number(s.totalAmount);
          cur.profit += Number(s.profit);
          map.set(s.sellerName, cur);
        }
        return {
          title: 'تقرير مبيعات البائعين',
          headers: ['البائع', 'عدد العمليات', 'الكمية المباعة', 'إجمالي المبيعات', 'صافي الربح'],
          rows: Array.from(map.entries()).map(([seller, v]) => [
            seller,
            v.orders,
            v.qty,
            Number(v.total.toFixed(2)),
            Number(v.profit.toFixed(2)),
          ]),
        };
      }

      case 'live_orders':
        return {
          title: 'تقرير طلبات اللايف',
          headers: [
            'رقم الطلب',
            'التاريخ',
            'العميل',
            'الكود',
            'المنتج',
            'الكمية',
            'الإجمالي',
            'الحالة',
          ],
          rows: liveOrders
            .filter((o) => inDateRange(o.orderDate))
            .map((o) => [
              o.orderNumber,
              o.orderDate,
              o.customerName,
              o.productCode,
              o.productName,
              o.quantity,
              Number(o.totalAmount),
              o.status,
            ]),
        };

      case 'shipping':
        return {
          title: 'تقرير الشحن والتغليف',
          headers: [
            'رقم الطلب',
            'التاريخ',
            'العميل',
            'المنتج',
            'الكمية',
            'حالة التجهيز',
            'ملاحظات',
          ],
          rows: liveOrders
            .filter(
              (o) =>
                (o.status === 'تم الدفع' || o.status === 'مكتمل') &&
                inDateRange(o.orderDate)
            )
            .map((o) => [
              o.orderNumber,
              o.orderDate,
              o.customerName,
              o.productName,
              o.quantity,
              o.fulfillmentStatus,
              o.fulfillmentNotes || '',
            ]),
        };

      case 'closings':
        return {
          title: 'تقرير الإغلاق اليومي للايف',
          headers: [
            'تاريخ اليوم',
            'المستخدم',
            'المدفوعة المؤرشفة',
            'المعلقة',
            'إجمالي المدفوع',
            'ملاحظات',
          ],
          rows: closings
            .filter((c) => inDateRange(c.closingDate))
            .map((c) => [
              c.closingDate,
              c.closedByName,
              c.paidOrdersCount,
              c.pendingOrdersCount,
              Number(c.totalPaidAmount),
              c.notes || '',
            ]),
        };

      case 'product_movement':
        return {
          title: 'تقرير حركة منتج محدد',
          headers: ['النوع', 'التاريخ', 'المرجع', 'الطرف', 'تغير الكمية', 'سعر الوحدة', 'الإجمالي', 'الحالة'],
          rows: movementData
            .filter((m) => inDateRange(m.date))
            .map((m) => [
              m.type,
              m.date,
              m.ref,
              m.party,
              m.qtyDelta,
              m.unitPrice,
              m.total,
              m.status,
            ]),
        };
    }
  }, [
    activeReport,
    products,
    purchases,
    sales,
    liveOrders,
    closings,
    movementData,
    dateFrom,
    dateTo,
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-slate-700" />
            التقارير والتحليلات
          </h2>
          <p className="text-sm text-slate-500">
            10 تقارير قابلة للفلترة والتصدير إلى Excel وCSV وGoogle Sheets
          </p>
        </div>
        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  reportTable.title,
                  reportTable.title,
                  reportTable.headers,
                  reportTable.rows
                )
              }
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `${reportTable.title}.csv`,
                  reportTable.headers,
                  reportTable.rows
                )
              }
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => setSheetsOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Google Sheets
            </button>
          </div>
        )}
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-2">
        {REPORT_LIST.map((rep) => (
          <button
            key={rep.key}
            type="button"
            onClick={() => setActiveReport(rep.key)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              activeReport === rep.key
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {rep.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        {activeReport === 'product_movement' && (
          <select
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(Number(e.target.value))}
            className="min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>من:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 font-mono"
          />
          <span>إلى:</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 font-mono"
          />
        </div>
      </div>

      {/* Report Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {reportTable.title}
          </h3>
          <span className="text-xs font-mono text-slate-500">
            {formatInt(reportTable.rows.length)} سجل
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
        ) : reportTable.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا توجد بيانات لهذا التقرير في الفترة المحددة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  {reportTable.headers.map((h) => (
                    <th key={h} className="py-3 px-4 text-right font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportTable.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2.5 px-4 whitespace-nowrap ${
                          typeof cell === 'number'
                            ? 'font-mono tabular-nums font-medium'
                            : 'text-slate-800'
                        }`}
                      >
                        {typeof cell === 'number' && !Number.isInteger(cell)
                          ? formatCurrency(cell)
                          : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <GoogleSheetsExportModal
        open={sheetsOpen}
        onClose={() => setSheetsOpen(false)}
        title={reportTable.title}
        sheetTitle={reportTable.title.slice(0, 28)}
        headers={reportTable.headers}
        rows={reportTable.rows}
        onSuccess={(m) => onNotify(m, 'success')}
        onError={(m) => onNotify(m, 'error')}
      />
    </div>
  );
};
