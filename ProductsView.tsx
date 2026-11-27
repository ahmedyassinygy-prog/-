import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Power,
  Search,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  exportRowsToCsv,
  exportRowsToExcel,
  formatCurrency,
  formatInt,
} from '../lib/api';
import { ConfirmModal } from './ConfirmModal';
import { GoogleSheetsExportModal } from './GoogleSheetsExportModal';

export interface ProductItem {
  id: number;
  code: string;
  shortCode: string;
  name: string;
  category: string;
  supplier: string;
  lastPurchasePrice: number;
  sellingPrice: number;
  openingStock: number;
  reorderLevel: number;
  isActive: boolean;
  purchasedQty: number;
  completedSalesQty: number;
  livePaidQty: number;
  returnedQty: number;
  currentStock: number;
  inventoryValue: number;
  unitProfit: number;
  stockStatus: 'متوفر' | 'منخفض' | 'نفد';
}

export const ProductsView: React.FC<{
  canWrite: boolean;
  canExport: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canWrite, canExport, onNotify }) => {
  const [items, setItems] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('الكل');
  const [supplierFilter, setSupplierFilter] = useState('الكل');
  const [statusFilter, setStatusFilter] = useState('الكل');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [form, setForm] = useState({
    code: '',
    name: '',
    category: 'عام',
    supplier: 'غير محدد',
    lastPurchasePrice: '0',
    sellingPrice: '0',
    openingStock: '0',
    reorderLevel: '5',
  });
  const [saving, setSaving] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<ProductItem | null>(null);
  const [sheetsOpen, setSheetsOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ProductItem[]>(
        `/api/products?includeInactive=${includeInactive}`
      );
      setItems(data);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [includeInactive]);

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(items.map((i) => i.category)))],
    [items]
  );
  const suppliers = useMemo(
    () => ['الكل', ...Array.from(new Set(items.map((i) => i.supplier)))],
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qStripped = q.replace(/^0+/, '') || q;
    return items.filter((p) => {
      if (q) {
        const match =
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.shortCode.toLowerCase() === q ||
          p.shortCode.toLowerCase() === qStripped;
        if (!match) return false;
      }
      if (categoryFilter !== 'الكل' && p.category !== categoryFilter) return false;
      if (supplierFilter !== 'الكل' && p.supplier !== supplierFilter) return false;
      if (statusFilter !== 'الكل' && p.stockStatus !== statusFilter) return false;
      return true;
    });
  }, [items, search, categoryFilter, supplierFilter, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: '',
      name: '',
      category: 'عام',
      supplier: 'غير محدد',
      lastPurchasePrice: '0',
      sellingPrice: '0',
      openingStock: '0',
      reorderLevel: '5',
    });
    setModalOpen(true);
  };

  const openEdit = (p: ProductItem) => {
    setEditing(p);
    setForm({
      code: p.code,
      name: p.name,
      category: p.category,
      supplier: p.supplier,
      lastPurchasePrice: String(p.lastPurchasePrice),
      sellingPrice: String(p.sellingPrice),
      openingStock: String(p.openingStock),
      reorderLevel: String(p.reorderLevel),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onNotify('يرجى إدخال اسم المنتج.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/products/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            category: form.category,
            supplier: form.supplier,
            lastPurchasePrice: Number(form.lastPurchasePrice || 0),
            sellingPrice: Number(form.sellingPrice || 0),
            openingStock: Number(form.openingStock || 0),
            reorderLevel: Number(form.reorderLevel || 5),
          }),
        });
        onNotify('تم تحديث بيانات المنتج بنجاح.');
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            code: form.code.trim() || undefined,
            name: form.name,
            category: form.category,
            supplier: form.supplier,
            lastPurchasePrice: Number(form.lastPurchasePrice || 0),
            sellingPrice: Number(form.sellingPrice || 0),
            openingStock: Number(form.openingStock || 0),
            reorderLevel: Number(form.reorderLevel || 5),
          }),
        });
        onNotify('تمت إضافة المنتج بنجاح.');
      }
      setModalOpen(false);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivateOrDelete = async () => {
    if (!confirmTarget) return;
    setSaving(true);
    try {
      if (!confirmTarget.isActive) {
        await apiFetch(`/api/products/${confirmTarget.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: true }),
        });
        onNotify('تمت إعادة تفعيل المنتج.');
      } else {
        const res = await apiFetch<{ action: string }>(
          `/api/products/${confirmTarget.id}`,
          { method: 'DELETE' }
        );
        onNotify(
          res.action === 'deactivated'
            ? 'المنتج مرتبط بحركات مبيعات أو مشتريات، لذلك تم تحويله إلى "غير نشط".'
            : 'تم حذف المنتج لعدم ارتباطه بحركات.'
        );
      }
      setConfirmTarget(null);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportHeaders = [
    'الكود',
    'اسم المنتج',
    'التصنيف',
    'المورد',
    'آخر سعر شراء',
    'سعر البيع',
    'الرصيد الافتتاحي',
    'المشتريات',
    'المبيعات المكتملة',
    'اللايف المدفوع',
    'الرصيد الحالي',
    'قيمة المخزون',
    'ربح القطعة',
    'حالة المخزون',
    'نشط',
  ];

  const exportRows = filtered.map((p) => [
    p.code,
    p.name,
    p.category,
    p.supplier,
    p.lastPurchasePrice,
    p.sellingPrice,
    p.openingStock,
    p.purchasedQty,
    p.completedSalesQty,
    p.livePaidQty,
    p.currentStock,
    p.inventoryValue,
    p.unitProfit,
    p.stockStatus,
    p.isActive ? 'نشط' : 'غير نشط',
  ]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">إدارة المنتجات والمخزون</h2>
          <p className="text-sm text-slate-500">
            حساب الرصيد التلقائي = الافتتاحي + المشتريات − المبيعات المكتملة − اللايف المدفوع
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportRowsToExcel('المنتجات', 'المنتجات', exportHeaders, exportRows)
                }
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                تصدير Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv('المنتجات.csv', exportHeaders, exportRows)
                }
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setSheetsOpen(true)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Google Sheets
              </button>
            </>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              إضافة منتج
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المنتج، الكود (ACC-0023)، أو الرقم المختصر (23)..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 pr-10 pl-3 text-sm focus:border-slate-900 focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              التصنيف: {c}
            </option>
          ))}
        </select>
        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
        >
          {suppliers.map((s) => (
            <option key={s} value={s}>
              المورد: {s}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
          >
            <option value="الكل">كل الحالات</option>
            <option value="متوفر">متوفر</option>
            <option value="منخفض">منخفض</option>
            <option value="نفد">نفد</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            غير النشط
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            جاري تحميل المنتجات...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">لا توجد منتجات مطابقة لخيارات البحث.</p>
            {canWrite && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-3 min-h-[44px] rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white"
              >
                إضافة أول منتج
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[980px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-semibold">الكود</th>
                  <th className="py-3 px-4 text-right font-semibold">المنتج</th>
                  <th className="py-3 px-4 text-right font-semibold">التصنيف · المورد</th>
                  <th className="py-3 px-4 text-left font-semibold">آخر شراء</th>
                  <th className="py-3 px-4 text-left font-semibold">سعر البيع</th>
                  <th className="py-3 px-4 text-left font-semibold">ربح القطعة</th>
                  <th className="py-3 px-4 text-left font-semibold">الرصيد الحالي</th>
                  <th className="py-3 px-4 text-left font-semibold">قيمة المخزون</th>
                  <th className="py-3 px-4 text-left font-semibold">الحالة</th>
                  {canWrite && (
                    <th className="py-3 px-4 text-center font-semibold">إجراءات</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50/70 ${!p.isActive ? 'opacity-55' : ''}`}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-700">
                      {p.code}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {p.name}
                      {!p.isActive && (
                        <span className="mr-2 text-xs text-slate-500 font-normal">
                          (غير نشط)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {p.category} · {p.supplier}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums text-slate-700">
                      {formatCurrency(p.lastPurchasePrice)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(p.sellingPrice)}
                    </td>
                    <td
                      className={`py-3 px-4 text-left font-mono tabular-nums font-semibold ${
                        p.unitProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatCurrency(p.unitProfit)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-bold text-slate-900">
                      {formatInt(p.currentStock)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums text-slate-700">
                      {formatCurrency(p.inventoryValue)}
                    </td>
                    <td className="py-3 px-4 text-left">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          p.stockStatus === 'متوفر'
                            ? 'text-emerald-700'
                            : p.stockStatus === 'منخفض'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {p.stockStatus === 'متوفر' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : p.stockStatus === 'منخفض' ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {p.stockStatus}
                      </span>
                    </td>
                    {canWrite && (
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                            title="تعديل"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(p)}
                            className={`h-9 w-9 flex items-center justify-center rounded-lg ${
                              p.isActive
                                ? 'text-red-600 hover:bg-red-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={p.isActive ? 'تعطيل / حذف' : 'إعادة تفعيل'}
                          >
                            <Power className="h-4 w-4" />
                          </button>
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing ? `تعديل المنتج (${editing.code})` : 'إضافة منتج جديد'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!editing && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كود المنتج (اتركه فارغًا للتوليد التلقائي)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="ACC-0001"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono text-left"
                  />
                </div>
              )}
              <div className={editing ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم المنتج *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  التصنيف
                </label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المورد
                </label>
                <input
                  type="text"
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  آخر سعر شراء
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.lastPurchasePrice}
                  onChange={(e) =>
                    setForm({ ...form, lastPurchasePrice: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  سعر البيع
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.sellingPrice}
                  onChange={(e) =>
                    setForm({ ...form, sellingPrice: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الرصيد الافتتاحي
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.openingStock}
                  onChange={(e) =>
                    setForm({ ...form, openingStock: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  حد إعادة الطلب
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.reorderLevel}
                  onChange={(e) =>
                    setForm({ ...form, reorderLevel: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ المنتج'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!confirmTarget}
        title={
          confirmTarget?.isActive ? 'تعطيل أو حذف المنتج' : 'إعادة تفعيل المنتج'
        }
        description={
          confirmTarget?.isActive
            ? `سيتم تعطيل المنتج "${confirmTarget.name}" كـ "غير نشط" إذا كان مرتبطًا بحركات مبيعات أو مشتريات، أو حذفه نهائيًا إذا لم يكن له حركات.`
            : `هل تريد إعادة تفعيل المنتج "${confirmTarget?.name}"؟`
        }
        variant={confirmTarget?.isActive ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleDeactivateOrDelete}
        onCancel={() => setConfirmTarget(null)}
      />

      <GoogleSheetsExportModal
        open={sheetsOpen}
        onClose={() => setSheetsOpen(false)}
        title="قائمة المنتجات والمخزون"
        sheetTitle="المنتجات"
        headers={exportHeaders}
        rows={exportRows}
        onSuccess={(m) => onNotify(m, 'success')}
        onError={(m) => onNotify(m, 'error')}
      />
    </div>
  );
};
