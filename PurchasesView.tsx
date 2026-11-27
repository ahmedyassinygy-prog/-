import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  apiFetch,
  exportRowsToExcel,
  formatCurrency,
  formatInt,
} from '../lib/api';
import { ProductItem } from './ProductsView';

interface PurchaseRecord {
  id: number;
  purchaseDate: string;
  supplier: string;
  productId: number;
  productCode: string;
  productName: string;
  quantity: number;
  unitCost: string;
  totalCost: string;
  previousCost: string;
  priceDiff: string;
  priceAlert: string;
  notes: string;
  createdByName: string;
}

export const PurchasesView: React.FC<{
  canWrite: boolean;
  canExport: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canWrite, canExport, onNotify }) => {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [productQuery, setProductQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<number | ''>('');
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [supplier, setSupplier] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterSupplier, setFilterSupplier] = useState('الكل');

  const load = async () => {
    setLoading(true);
    try {
      const [prodData, purData] = await Promise.all([
        apiFetch<ProductItem[]>('/api/products'),
        apiFetch<PurchaseRecord[]>('/api/purchases'),
      ]);
      setProducts(prodData);
      setPurchases(purData);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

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
      if (!supplier) setSupplier(found.supplier);
      if (!unitCost) setUnitCost(String(found.lastPurchasePrice));
    }
  };

  const qtyNum = Math.max(0, Number(quantity || 0));
  const costNum = Math.max(0, Number(unitCost || 0));
  const totalCost = qtyNum * costNum;
  const prevCost = selectedProduct ? selectedProduct.lastPurchasePrice : 0;
  const priceDiff =
    selectedProduct && unitCost !== '' && prevCost > 0 ? costNum - prevCost : 0;

  const handleCreate = async (e: React.FormEvent) => {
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
      await apiFetch('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          purchaseDate,
          supplier: supplier || selectedProduct.supplier,
          productId: selectedProduct.id,
          quantity: qtyNum,
          unitCost: costNum,
          notes,
        }),
      });
      onNotify('تم تسجيل عملية الشراء وتحديث المخزون وآخر سعر شراء بنجاح.');
      setQuantity('1');
      setNotes('');
      setUnitCost('');
      setSelectedProductId('');
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const suppliersList = useMemo(
    () => ['الكل', ...Array.from(new Set(purchases.map((p) => p.supplier)))],
    [purchases]
  );

  const filteredPurchases = useMemo(() => {
    return purchases.filter((p) => {
      if (filterFrom && p.purchaseDate < filterFrom) return false;
      if (filterTo && p.purchaseDate > filterTo) return false;
      if (filterSupplier !== 'الكل' && p.supplier !== filterSupplier) return false;
      return true;
    });
  }, [purchases, filterFrom, filterTo, filterSupplier]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">سجل المشتريات وتكلفة التوريد</h2>
          <p className="text-sm text-slate-500">
            مقارنة تلقائية مع آخر سعر شراء وتحديث فوري للمخزون دون استبدال السجل التاريخي
          </p>
        </div>
        {canExport && (
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'سجل_المشتريات',
                'المشتريات',
                [
                  'التاريخ',
                  'المورد',
                  'الكود',
                  'المنتج',
                  'الكمية',
                  'سعر الوحدة',
                  'الإجمالي',
                  'السعر السابق',
                  'الفرق',
                  'التنبيه',
                ],
                filteredPurchases.map((p) => [
                  p.purchaseDate,
                  p.supplier,
                  p.productCode,
                  p.productName,
                  p.quantity,
                  Number(p.unitCost),
                  Number(p.totalCost),
                  Number(p.previousCost),
                  Number(p.priceDiff),
                  p.priceAlert,
                ])
              )
            }
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            تصدير المشتريات
          </button>
        )}
      </div>

      {/* Purchase Entry Form */}
      {canWrite && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-bold text-slate-900">تسجيل فاتورة شراء جديدة</h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                التاريخ
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                بحث بالاسم أو الكود لاختيار المنتج
              </label>
              <input
                type="text"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="اكتب الاسم أو ACC-0001 أو 23..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                المنتج *
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="">-- اختر المنتج من القائمة --</option>
                {matchingProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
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
                <span className="font-semibold text-slate-800">
                  {selectedProduct.name}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  آخر سعر شراء:{' '}
                  <strong className="font-mono text-slate-900">
                    {formatCurrency(selectedProduct.lastPurchasePrice)}
                  </strong>
                </span>
              </div>
              <span className="text-xs text-slate-500">
                الرصيد الحالي: <strong className="font-mono">{selectedProduct.currentStock}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                المورد
              </label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="اسم المورد"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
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
                سعر الوحدة الجديد *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                إجمالي الشراء (تلقائي)
              </label>
              <div className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 flex items-center font-mono tabular-nums font-bold text-slate-900">
                {formatCurrency(totalCost)}
              </div>
            </div>
          </div>

          {selectedProduct && unitCost !== '' && priceDiff !== 0 && (
            <div
              className={`rounded-xl border p-3 flex items-center gap-2 text-sm font-semibold ${
                priceDiff > 0
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {priceDiff > 0 ? (
                <>
                  <TrendingUp className="h-4 w-4 shrink-0" />
                  <span>
                    تنبيه: زيادة عن آخر سعر شراء بمقدار +
                    <span className="font-mono">{formatCurrency(priceDiff)}</span> للقطعة
                  </span>
                </>
              ) : (
                <>
                  <TrendingDown className="h-4 w-4 shrink-0" />
                  <span>
                    انخفاض عن آخر سعر شراء بمقدار{' '}
                    <span className="font-mono">{formatCurrency(priceDiff)}</span> للقطعة
                  </span>
                </>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات اختيارية على الفاتورة..."
              className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ عملية الشراء'}
            </button>
          </div>
        </form>
      )}

      {/* Filters & History Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-slate-900">تقرير سجل المشتريات</span>
          <input
            type="date"
            value={filterFrom}
            onChange={(e) => setFilterFrom(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono"
          />
          <span className="text-xs text-slate-400">إلى</span>
          <input
            type="date"
            value={filterTo}
            onChange={(e) => setFilterTo(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 px-2.5 text-xs font-mono"
          />
          <select
            value={filterSupplier}
            onChange={(e) => setFilterSupplier(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs bg-white"
          >
            {suppliersList.map((s) => (
              <option key={s} value={s}>
                المورد: {s}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
        ) : filteredPurchases.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا توجد عمليات شراء مسجلة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[880px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-semibold">التاريخ</th>
                  <th className="py-3 px-4 text-right font-semibold">المورد</th>
                  <th className="py-3 px-4 text-right font-semibold">الكود · المنتج</th>
                  <th className="py-3 px-4 text-left font-semibold">الكمية</th>
                  <th className="py-3 px-4 text-left font-semibold">سعر الوحدة</th>
                  <th className="py-3 px-4 text-left font-semibold">الإجمالي</th>
                  <th className="py-3 px-4 text-left font-semibold">فرق السعر</th>
                  <th className="py-3 px-4 text-right font-semibold">التنبيه</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPurchases.map((p) => {
                  const diff = Number(p.priceDiff);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                        {p.purchaseDate}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{p.supplier}</td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs text-slate-500 ml-2">
                          {p.productCode}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {p.productName}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-left font-mono tabular-nums font-semibold">
                        {formatInt(p.quantity)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono tabular-nums">
                        {formatCurrency(p.unitCost)}
                      </td>
                      <td className="py-3 px-4 text-left font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(p.totalCost)}
                      </td>
                      <td
                        className={`py-3 px-4 text-left font-mono tabular-nums font-semibold ${
                          diff > 0
                            ? 'text-red-700'
                            : diff < 0
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {diff > 0 ? `+${formatCurrency(diff)}` : formatCurrency(diff)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            p.priceAlert === 'زيادة عن السابق'
                              ? 'text-red-700'
                              : p.priceAlert === 'انخفاض عن السابق'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {p.priceAlert === 'زيادة عن السابق' && (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          )}
                          {p.priceAlert}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
