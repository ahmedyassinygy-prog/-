import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Plus,
  Radio,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatCurrency, formatInt } from '../lib/api';
import { ProductItem } from './ProductsView';
import { ConfirmModal } from './ConfirmModal';

interface LiveOrderRecord {
  id: number;
  orderNumber: string;
  orderDate: string;
  recordedAt: string;
  customerName: string;
  productId: number;
  productCode: string;
  productShortCode: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  status: 'جديد' | 'تم الدفع' | 'في الانتظار' | 'مكتمل' | 'مرتجع' | 'ملغى';
  isArchived: boolean;
  notes: string;
}

interface ClosingRecord {
  id: number;
  closingDate: string;
  closedAt: string;
  closedByName: string;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  totalPaidAmount: string;
  isOverride: boolean;
  notes: string;
}

export const LiveOrdersView: React.FC<{
  canWrite: boolean;
  canCloseDay: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canWrite, canCloseDay, onNotify }) => {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [orders, setOrders] = useState<LiveOrderRecord[]>([]);
  const [closings, setClosings] = useState<ClosingRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [initialStatus, setInitialStatus] = useState<'جديد' | 'تم الدفع'>('جديد');
  const [saving, setSaving] = useState(false);

  const [viewMode, setViewMode] = useState<'active' | 'archived' | 'all'>('active');
  const [statusFilter, setStatusFilter] = useState('الكل');

  const [confirmStatus, setConfirmStatus] = useState<{
    order: LiveOrderRecord;
    newStatus: LiveOrderRecord['status'];
  } | null>(null);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeDate, setCloseDate] = useState(new Date().toISOString().slice(0, 10));
  const [closeNotes, setCloseNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [prods, ords, cls] = await Promise.all([
        apiFetch<ProductItem[]>('/api/products'),
        apiFetch<LiveOrderRecord[]>('/api/live-orders'),
        apiFetch<ClosingRecord[]>('/api/live-closings'),
      ]);
      setProducts(prods);
      setOrders(ords);
      setClosings(cls);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const qStripped = q.replace(/^0+/, '') || q;
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.shortCode.toLowerCase() === q ||
          p.shortCode.toLowerCase() === qStripped
      )
      .slice(0, 8);
  }, [products, query]);

  const handleSelectSuggestion = (p: ProductItem) => {
    setSelectedProduct(p);
    setQuery(`${p.code} — ${p.name}`);
    setShowSuggestions(false);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      onNotify('اختر منتجًا من الاقتراحات بالاسم أو الكود أو الرقم المختصر.', 'error');
      return;
    }
    if (!customerName.trim()) {
      onNotify('يرجى إدخال اسم العميل.', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await apiFetch<LiveOrderRecord>('/api/live-orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          productId: selectedProduct.id,
          quantity,
          status: initialStatus,
          notes,
        }),
      });
      onNotify(`تم تسجيل طلب اللايف ${created.orderNumber} بنجاح.`);
      setQuery('');
      setSelectedProduct(null);
      setQuantity(1);
      setCustomerName('');
      setNotes('');
      setInitialStatus('جديد');
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStatusUpdate = async () => {
    if (!confirmStatus) return;
    setSaving(true);
    try {
      await apiFetch(`/api/live-orders/${confirmStatus.order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: confirmStatus.newStatus }),
      });
      onNotify(
        `تم تحديث الطلب ${confirmStatus.order.orderNumber} إلى "${confirmStatus.newStatus}".`
      );
      setConfirmStatus(null);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseDay = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<ClosingRecord>('/api/live-closings', {
        method: 'POST',
        body: JSON.stringify({ closingDate: closeDate, notes: closeNotes }),
      });
      onNotify(
        `تم إغلاق يوم اللايف (${res.closingDate}): ${res.paidOrdersCount} طلب مدفوع أُرشف، و${res.pendingOrdersCount} في قائمة الانتظار.`
      );
      setCloseModalOpen(false);
      setCloseNotes('');
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (viewMode === 'active' && o.isArchived) return false;
      if (viewMode === 'archived' && !o.isArchived) return false;
      if (statusFilter !== 'الكل' && o.status !== statusFilter) return false;
      return true;
    });
  }, [orders, viewMode, statusFilter]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayStats = useMemo(() => {
    const dayActive = orders.filter(
      (o) => o.orderDate === closeDate && !o.isArchived
    );
    const paid = dayActive.filter(
      (o) => o.status === 'تم الدفع' || o.status === 'مكتمل'
    );
    const pending = dayActive.filter(
      (o) => o.status === 'جديد' || o.status === 'في الانتظار'
    );
    return {
      paidCount: paid.length,
      pendingCount: pending.length,
      paidTotal: paid.reduce((a, b) => a + Number(b.totalAmount), 0),
    };
  }, [orders, closeDate]);

  return (
    <div className="space-y-6">
      {/* Header + Close Live Day Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Radio className="h-5 w-5 text-emerald-600" />
            شاشة طلبات اللايف السريعة
          </h2>
          <p className="text-sm text-slate-500">
            بحث فوري بالاسم أو الكود أو الرقم المختصر (مثل 23) وأزرار لمس كبيرة
          </p>
        </div>

        {canCloseDay && (
          <button
            type="button"
            onClick={() => {
              setCloseDate(todayStr);
              setCloseModalOpen(true);
            }}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Lock className="h-4 w-4 text-emerald-400" />
            إغلاق يوم اللايف
          </button>
        )}
      </div>

      {/* Fast Mobile-First Entry Form */}
      {canWrite && (
        <form
          onSubmit={handleSubmitOrder}
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
        >
          {/* Autocomplete Product Search */}
          <div className="relative">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              البحث السريع عن المنتج (بالاسم، ACC-0023، أو الرقم 23)
            </label>
            <div className="relative">
              <Search className="h-5 w-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedProduct(null);
                  setShowSuggestions(true);
                }}
                placeholder="ابدأ الكتابة: 23 أو 0023 أو اسم المنتج..."
                className="w-full min-h-[52px] rounded-xl border border-slate-300 pr-11 pl-4 text-base focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100">
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectSuggestion(p)}
                    className="w-full min-h-[52px] px-4 py-2.5 text-right hover:bg-emerald-50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-mono text-xs font-bold text-emerald-700 ml-2">
                        {p.code}
                      </span>
                      <span className="font-semibold text-slate-900 text-sm">
                        {p.name}
                      </span>
                    </div>
                    <div className="text-left font-mono text-xs shrink-0">
                      <span className="font-bold text-slate-900">
                        {formatCurrency(p.sellingPrice)}
                      </span>
                      <span className="mr-2 text-slate-500">
                        (متاح: {p.currentStock})
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Confirmed Product Summary */}
          {selectedProduct && (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-bold text-emerald-800">
                  {selectedProduct.code} · متاح: {selectedProduct.currentStock}
                </div>
                <div className="text-base font-bold text-slate-900">
                  {selectedProduct.name}
                </div>
              </div>
              <div className="text-left">
                <div className="text-xs text-slate-600">سعر البيع</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(selectedProduct.sellingPrice)}
                </div>
              </div>
            </div>
          )}

          {/* Customer, Quantity Stepper & Initial Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                اسم العميل *
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اسم العميل على اللايف"
                className="w-full min-h-[50px] rounded-xl border border-slate-300 px-3.5 text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                الكمية
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="h-[50px] w-[50px] flex items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100"
                >
                  <Minus className="h-5 w-5" />
                </button>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(1, Number(e.target.value || 1)))
                  }
                  className="flex-1 min-h-[50px] rounded-xl border border-slate-300 text-center font-mono text-lg font-bold"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="h-[50px] w-[50px] flex items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات الطلب (مقاس / لون / عنوان)..."
              className="w-full min-h-[48px] rounded-xl border border-slate-200 px-3.5 text-sm"
            />
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2">
              <span className="text-xs font-semibold text-slate-600">
                إجمالي السطر:
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatCurrency(
                  (selectedProduct?.sellingPrice ?? 0) * quantity
                )}
              </span>
            </div>
          </div>

          {/* Big Action Submit Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              onClick={() => setInitialStatus('جديد')}
              className="min-h-[52px] rounded-xl bg-slate-900 px-5 text-base font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              تسجيل طلب (جديد)
            </button>
            <button
              type="submit"
              disabled={saving}
              onClick={() => setInitialStatus('تم الدفع')}
              className="min-h-[52px] rounded-xl bg-emerald-600 px-5 text-base font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              تسجيل كـ (تم الدفع) فورًا
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
          {(
            [
              { id: 'active', label: 'الطلبات الحالية' },
              { id: 'archived', label: 'أرشيف اللايف' },
              { id: 'all', label: 'الكل' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setViewMode(t.id)}
              className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                viewMode === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm"
        >
          <option value="الكل">كل الحالات</option>
          <option value="جديد">جديد</option>
          <option value="في الانتظار">في الانتظار</option>
          <option value="تم الدفع">تم الدفع</option>
          <option value="مكتمل">مكتمل</option>
          <option value="مرتجع">مرتجع</option>
          <option value="ملغى">ملغى</option>
        </select>
      </div>

      {/* Live Orders Cards & Quick Payment Command Panel */}
      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          لا توجد طلبات مطابقة في هذه القائمة.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredOrders.map((o) => (
            <div
              key={o.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {o.orderNumber} · {o.orderDate} ·{' '}
                    {new Date(o.recordedAt).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  <h4 className="text-base font-bold text-slate-900 mt-0.5">
                    {o.customerName}
                  </h4>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                    o.status === 'تم الدفع' || o.status === 'مكتمل'
                      ? 'bg-emerald-50 text-emerald-700'
                      : o.status === 'في الانتظار'
                      ? 'bg-amber-50 text-amber-800'
                      : o.status === 'مرتجع' || o.status === 'ملغى'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {o.status}
                </span>
              </div>

              <div className="text-sm text-slate-700 flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl p-3">
                <div>
                  <span className="font-mono text-xs text-slate-500 ml-2">
                    {o.productCode}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {o.productName}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                  {formatInt(o.quantity)} × {formatCurrency(o.unitPrice)} ={' '}
                  {formatCurrency(o.totalAmount)}
                </div>
              </div>

              {o.notes && (
                <p className="text-xs text-slate-500">ملاحظة: {o.notes}</p>
              )}

              {canWrite && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {o.status !== 'تم الدفع' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmStatus({ order: o, newStatus: 'تم الدفع' })
                      }
                      className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center justify-center gap-1"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      تم الدفع
                    </button>
                  )}
                  {o.status === 'جديد' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmStatus({ order: o, newStatus: 'في الانتظار' })
                      }
                      className="min-h-[44px] rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-100 flex items-center justify-center gap-1"
                    >
                      <Clock className="h-4 w-4" />
                      انتظار
                    </button>
                  )}
                  {(o.status === 'تم الدفع' || o.status === 'مكتمل') && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmStatus({ order: o, newStatus: 'مرتجع' })
                      }
                      className="min-h-[44px] rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-100 flex items-center justify-center gap-1"
                    >
                      <RotateCcw className="h-4 w-4" />
                      مرتجع
                    </button>
                  )}
                  {o.status !== 'ملغى' && o.status !== 'تم الدفع' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmStatus({ order: o, newStatus: 'ملغى' })
                      }
                      className="min-h-[44px] rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 flex items-center justify-center gap-1"
                    >
                      <XCircle className="h-4 w-4" />
                      إلغاء
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Closings Log */}
      {closings.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-bold text-slate-900 mb-3">
            سجل عمليات إغلاق يوم اللايف
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 text-right font-semibold">تاريخ اليوم</th>
                  <th className="py-2.5 px-4 text-right font-semibold">وقت الإغلاق</th>
                  <th className="py-2.5 px-4 text-right font-semibold">المستخدم</th>
                  <th className="py-2.5 px-4 text-left font-semibold">المدفوعة (مؤرشف)</th>
                  <th className="py-2.5 px-4 text-left font-semibold">المعلقة</th>
                  <th className="py-2.5 px-4 text-left font-semibold">إجمالي المدفوع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closings.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                      {c.closingDate}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {new Date(c.closedAt).toLocaleString('ar-EG')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">{c.closedByName}</td>
                    <td className="py-2.5 px-4 text-left font-mono font-semibold text-emerald-700">
                      {formatInt(c.paidOrdersCount)}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono text-amber-700">
                      {formatInt(c.pendingOrdersCount)}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono font-bold text-slate-900">
                      {formatCurrency(c.totalPaidAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirm Order Status Modal */}
      <ConfirmModal
        open={!!confirmStatus}
        title={`تأكيد تغيير حالة الطلب ${confirmStatus?.order.orderNumber || ''}`}
        description={
          confirmStatus?.newStatus === 'تم الدفع'
            ? `سيتم تحويل الطلب إلى "تم الدفع" وخصم ${confirmStatus.order.quantity} قطعة من المخزون وظهور الطلب تلقائيًا في الشحن والفواتير.`
            : confirmStatus?.newStatus === 'مرتجع'
            ? `سيتم تسجيل الطلب كمرتجع وإعادة ${confirmStatus.order.quantity} قطعة إلى المخزون.`
            : `هل تريد تغيير حالة الطلب إلى "${confirmStatus?.newStatus}"؟`
        }
        variant={confirmStatus?.newStatus === 'ملغى' ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleConfirmStatusUpdate}
        onCancel={() => setConfirmStatus(null)}
      />

      {/* Confirm Close Live Day Modal */}
      <ConfirmModal
        open={closeModalOpen}
        title="تأكيد إغلاق يوم اللايف"
        description="سيتم أرشفة جميع الطلبات المدفوعة والمكتملة لهذا اليوم وإتاحتها تلقائيًا في الشحن والفواتير، مع إبقاء الطلبات غير المدفوعة في قائمة الانتظار دون حذف أي بيانات."
        confirmLabel="تنفيذ إغلاق اليوم"
        loading={saving}
        onConfirm={handleCloseDay}
        onCancel={() => setCloseModalOpen(false)}
      >
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              تاريخ اليوم المراد إغلاقه
            </label>
            <input
              type="date"
              value={closeDate}
              onChange={(e) => setCloseDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono"
            />
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
            <div className="flex justify-between">
              <span>طلبات مدفوعة/مكتملة ستُؤرشف:</span>
              <strong className="font-mono text-emerald-700">
                {todayStats.paidCount} طلب ({formatCurrency(todayStats.paidTotal)})
              </strong>
            </div>
            <div className="flex justify-between">
              <span>طلبات غير مدفوعة ستبقى للمتابعة:</span>
              <strong className="font-mono text-amber-700">
                {todayStats.pendingCount} طلب
              </strong>
            </div>
          </div>
          <input
            type="text"
            value={closeNotes}
            onChange={(e) => setCloseNotes(e.target.value)}
            placeholder="ملاحظات الإغلاق (اختياري)..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
          />
        </div>
      </ConfirmModal>
    </div>
  );
};
