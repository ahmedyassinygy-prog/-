import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  exportRowsToExcel,
  formatCurrency,
  formatInt,
} from '../lib/api';
import { ProductItem } from './ProductsView';
import { ConfirmModal } from './ConfirmModal';

interface SaleRecord {
  id: number;
  saleDate: string;
  sellerName: string;
  productId: number;
  productCode: string;
  productName: string;
  quantity: number;
  listPrice: string;
  actualPrice: string;
  totalAmount: string;
  unitCost: string;
  profit: string;
  paymentMethod: string;
  status: 'مسودة' | 'مكتملة' | 'مرتجع' | 'ملغاة';
  stockApplied: number;
  notes: string;
}

export const SalesView: React.FC<{
  userName: string;
  canWrite: boolean;
  canExport: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ userName, canWrite, canExport, onNotify }) => {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [salesList, setSalesList] = useState<SaleRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [sellerName, setSellerName] = useState(userName);
  const [productQuery, setProductQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<number | ''>('');
  const [quantity, setQuantity] = useState('1');
  const [actualPrice, setActualPrice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('نقدي');
  const [status, setStatus] = useState<'مسودة' | 'مكتملة'>('مكتملة');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [reportGroup, setReportGroup] = useState<
    'none' | 'day' | 'seller' | 'product' | 'payment'
  >('none');
  const [statusFilter, setStatusFilter] = useState('الكل');

  const [confirmTransition, setConfirmTransition] = useState<{
    sale: SaleRecord;
    newStatus: 'مكتملة' | 'مرتجع' | 'ملغاة';
  } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [prodData, salesData] = await Promise.all([
        apiFetch<ProductItem[]>('/api/products'),
        apiFetch<SaleRecord[]>('/api/sales'),
      ]);
      setProducts(prodData);
      setSalesList(salesData);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Auto-select product when user types exact code or short code
  const handleCodeOrQueryChange = (val: string) => {
    setProductQuery(val);
    const q = val.trim().toLowerCase();
    const qStripped = q.replace(/^0+/, '') || q;
    const exact = products.find(
      (p) =>
        p.code.toLowerCase() === q ||
        p.shortCode.toLowerCase() === q ||
        p.shortCode.toLowerCase() === qStripped
    );
    if (exact) {
      setSelectedProductId(exact.id);
      setActualPrice(String(exact.sellingPrice));
    }
  };

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const qStripped = q.replace(/^0+/, '') || q;
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.shortCode.toLowerCase() === q ||
        p.shortCode.toLowerCase() === qStripped
    );
  }, [products, productQuery]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === Number(selectedProductId)) || null,
    [products, selectedProductId]
  );

  const handleSelectProduct = (idStr: string) => {
    const id = Number(idStr);
    setSelectedProductId(id || '');
    const found = products.find((p) => p.id === id);
    if (found) {
      setActualPrice(String(found.sellingPrice));
    }
  };

  const qtyNum = Math.max(0, Number(quantity || 0));
  const listPrice = selectedProduct ? selectedProduct.sellingPrice : 0;
  const priceNum =
    actualPrice !== '' ? Math.max(0, Number(actualPrice)) : listPrice;
  const unitCost = selectedProduct ? selectedProduct.lastPurchasePrice : 0;
  const totalAmount = qtyNum * priceNum;
  const profit = (priceNum - unitCost) * qtyNum;

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      onNotify('يرجى اختيار المنتج أولاً.', 'error');
      return;
    }
    if (qtyNum <= 0) {
      onNotify('الكمية يجب أن تكون أكبر من صفر.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          saleDate,
          sellerName,
          productId: selectedProduct.id,
          quantity: qtyNum,
          actualPrice: priceNum,
          paymentMethod,
          status,
          notes,
        }),
      });
      onNotify(
        status === 'مكتملة'
          ? 'تم تسجيل البيع وخصم الكمية من المخزون بنجاح.'
          : 'تم حفظ عملية البيع كمسودة (لم يتم خصم المخزون).'
      );
      setQuantity('1');
      setNotes('');
      setSelectedProductId('');
      setProductQuery('');
      setActualPrice('');
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async () => {
    if (!confirmTransition) return;
    setSaving(true);
    try {
      await apiFetch(`/api/sales/${confirmTransition.sale.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: confirmTransition.newStatus }),
      });
      onNotify(`تم تحديث حالة العملية إلى "${confirmTransition.newStatus}" بنجاح.`);
      setConfirmTransition(null);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const filteredSales = useMemo(() => {
    if (statusFilter === 'الكل') return salesList;
    return salesList.filter((s) => s.status === statusFilter);
  }, [salesList, statusFilter]);

  const groupedSummary = useMemo(() => {
    if (reportGroup === 'none') return [];
    const map = new Map<string, { count: number; qty: number; total: number; profit: number }>();
    for (const s of salesList) {
      if (s.status !== 'مكتملة') continue;
      const key =
        reportGroup === 'day'
          ? s.saleDate
          : reportGroup === 'seller'
          ? s.sellerName
          : reportGroup === 'product'
          ? `${s.productCode} — ${s.productName}`
          : s.paymentMethod;
      const cur = map.get(key) || { count: 0, qty: 0, total: 0, profit: 0 };
      cur.count += 1;
      cur.qty += s.quantity;
      cur.total += Number(s.totalAmount);
      cur.profit += Number(s.profit);
      map.set(key, cur);
    }
    return Array.from(map.entries()).map(([label, v]) => ({ label, ...v }));
  }, [salesList, reportGroup]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">إدارة المبيعات</h2>
          <p className="text-sm text-slate-500">
            تخصم الكمية عند "مكتملة" وتُعاد عند "مرتجع" — دون خصم للمسودات أو الملغاة
          </p>
        </div>
        {canExport && (
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'المبيعات',
                'المبيعات',
                [
                  'التاريخ',
                  'البائع',
                  'الكود',
                  'المنتج',
                  'الكمية',
                  'سعر القائمة',
                  'السعر الفعلي',
                  'الإجمالي',
                  'التكلفة',
                  'الربح',
                  'طريقة الدفع',
                  'الحالة',
                ],
                filteredSales.map((s) => [
                  s.saleDate,
                  s.sellerName,
                  s.productCode,
                  s.productName,
                  s.quantity,
                  Number(s.listPrice),
                  Number(s.actualPrice),
                  Number(s.totalAmount),
                  Number(s.unitCost),
                  Number(s.profit),
                  s.paymentMethod,
                  s.status,
                ])
              )
            }
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            تصدير المبيعات
          </button>
        )}
      </div>

      {/* New Sale Form */}
      {canWrite && (
        <form
          onSubmit={handleCreateSale}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-bold text-slate-900">تسجيل عملية بيع</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                التاريخ
              </label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                اسم البائع
              </label>
              <input
                type="text"
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                إدخال الكود مباشرة أو البحث بالاسم
              </label>
              <input
                type="text"
                value={productQuery}
                onChange={(e) => handleCodeOrQueryChange(e.target.value)}
                placeholder="ACC-0001 أو 23 أو الاسم..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                اختيار المنتج *
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="">-- اختر المنتج --</option>
                {matchingProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name} (متاح: {p.currentStock})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedProduct && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono font-bold text-slate-900">
                  {selectedProduct.code}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-semibold text-slate-900">
                  {selectedProduct.name}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  سعر القائمة:{' '}
                  <strong className="font-mono">{formatCurrency(listPrice)}</strong>
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  تكلفة الوحدة:{' '}
                  <strong className="font-mono">{formatCurrency(unitCost)}</strong>
                </span>
              </div>
              <span className="text-xs text-slate-600">
                المتاح بالمخزن:{' '}
                <strong className="font-mono">{selectedProduct.currentStock}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الكمية *
              </label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                سعر البيع الفعلي
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={actualPrice}
                onChange={(e) => setActualPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                طريقة الدفع
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="نقدي">نقدي</option>
                <option value="تحويل بنكي">تحويل بنكي</option>
                <option value="بطاقة">بطاقة</option>
                <option value="آجل">آجل</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                حالة العملية
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'مسودة' | 'مكتملة')
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="مكتملة">مكتملة (تخصم المخزون)</option>
                <option value="مسودة">مسودة (بدون خصم)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الإجمالي · الربح المتوقع
              </label>
              <div className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 flex items-center justify-between font-mono tabular-nums text-sm">
                <span className="font-bold text-slate-900">
                  {formatCurrency(totalAmount)}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    profit >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {profit >= 0 ? '+' : ''}
                  {formatCurrency(profit)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات اختيارية..."
              className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'جاري التسجيل...' : 'حفظ البيع'}
            </button>
          </div>
        </form>
      )}

      {/* Grouping Reports */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: 'none', label: 'كل العمليات' },
                { id: 'day', label: 'تقرير باليوم' },
                { id: 'seller', label: 'تقرير بالبائع' },
                { id: 'product', label: 'تقرير بالمنتج' },
                { id: 'payment', label: 'بطريقة الدفع' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setReportGroup(g.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  reportGroup === g.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs bg-white"
          >
            <option value="الكل">كل الحالات</option>
            <option value="مكتملة">مكتملة</option>
            <option value="مسودة">مسودة</option>
            <option value="مرتجع">مرتجع</option>
            <option value="ملغاة">ملغاة</option>
          </select>
        </div>

        {reportGroup !== 'none' && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 text-right font-semibold">البند</th>
                  <th className="py-2.5 px-4 text-left font-semibold">العمليات</th>
                  <th className="py-2.5 px-4 text-left font-semibold">الكمية</th>
                  <th className="py-2.5 px-4 text-left font-semibold">إجمالي البيع</th>
                  <th className="py-2.5 px-4 text-left font-semibold">إجمالي الربح</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedSummary.map((r) => (
                  <tr key={r.label}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {r.label}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono tabular-nums">
                      {formatInt(r.count)}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono tabular-nums">
                      {formatInt(r.qty)}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono tabular-nums font-bold">
                      {formatCurrency(r.total)}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono tabular-nums font-bold text-emerald-700">
                      {formatCurrency(r.profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Sales Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
        ) : filteredSales.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا توجد مبيعات مسجلة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[960px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-semibold">التاريخ · البائع</th>
                  <th className="py-3 px-4 text-right font-semibold">المنتج</th>
                  <th className="py-3 px-4 text-left font-semibold">الكمية</th>
                  <th className="py-3 px-4 text-left font-semibold">السعر الفعلي</th>
                  <th className="py-3 px-4 text-left font-semibold">الإجمالي</th>
                  <th className="py-3 px-4 text-left font-semibold">الربح</th>
                  <th className="py-3 px-4 text-right font-semibold">الدفع</th>
                  <th className="py-3 px-4 text-right font-semibold">الحالة</th>
                  {canWrite && (
                    <th className="py-3 px-4 text-center font-semibold">تغيير الحالة</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <span className="font-mono tabular-nums">{s.saleDate}</span> ·{' '}
                      <span className="font-semibold text-slate-800">
                        {s.sellerName}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-slate-500 ml-2">
                        {s.productCode}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {s.productName}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums">
                      {formatInt(s.quantity)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums">
                      {formatCurrency(s.actualPrice)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-bold text-slate-900">
                      {formatCurrency(s.totalAmount)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(s.profit)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {s.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          s.status === 'مكتملة'
                            ? 'text-emerald-700'
                            : s.status === 'مرتجع'
                            ? 'text-amber-700'
                            : s.status === 'ملغاة'
                            ? 'text-red-700'
                            : 'text-slate-600'
                        }
                      >
                        {s.status}
                      </span>
                    </td>
                    {canWrite && (
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1">
                          {s.status !== 'مكتملة' && s.status !== 'ملغاة' && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTransition({
                                  sale: s,
                                  newStatus: 'مكتملة',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              إتمام
                            </button>
                          )}
                          {s.status === 'مكتملة' && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTransition({
                                  sale: s,
                                  newStatus: 'مرتجع',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 inline-flex items-center gap-1"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              مرتجع
                            </button>
                          )}
                          {s.status === 'مسودة' && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmTransition({
                                  sale: s,
                                  newStatus: 'ملغاة',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 inline-flex items-center gap-1"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              إلغاء
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!confirmTransition}
        title={`تغيير حالة البيع إلى "${confirmTransition?.newStatus}"`}
        description={
          confirmTransition?.newStatus === 'مكتملة'
            ? `سيتم خصم ${confirmTransition.sale.quantity} قطعة من مخزون "${confirmTransition.sale.productName}" تلقائيًا.`
            : confirmTransition?.newStatus === 'مرتجع'
            ? `سيتم إعادة ${confirmTransition.sale.quantity} قطعة إلى مخزون "${confirmTransition.sale.productName}" تلقائيًا.`
            : 'سيتم إلغاء هذه العملية بدون أي خصم من المخزون.'
        }
        variant={confirmTransition?.newStatus === 'ملغاة' ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleStatusChange}
        onCancel={() => setConfirmTransition(null)}
      />
    </div>
  );
};
