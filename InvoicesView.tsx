import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Lock, Printer, Search, Unlock } from 'lucide-react';
import { apiFetch, formatCurrency, formatInt } from '../lib/api';

interface PaidOrder {
  id: number;
  orderNumber: string;
  orderDate: string;
  customerName: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  invoiceId: number | null;
}

interface SavedInvoice {
  id: number;
  invoiceNumber: string;
  customerName: string;
  subtotal: number;
  discount: number;
  shippingCost: number;
  finalTotal: number;
  isLocked: boolean;
  notes: string;
  createdByName: string;
  createdAt: string;
  items: {
    id: number;
    productCode: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
}

export const InvoicesView: React.FC<{
  canWrite: boolean;
  canUnlock: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canWrite, canUnlock, onNotify }) => {
  const [customerQuery, setCustomerQuery] = useState('');
  const [orderNumberQuery, setOrderNumberQuery] = useState('');
  const [paidOrders, setPaidOrders] = useState<PaidOrder[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [discount, setDiscount] = useState('0');
  const [shippingCost, setShippingCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [invoices, setInvoices] = useState<SavedInvoice[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<SavedInvoice | null>(null);
  const [adminEditOpen, setAdminEditOpen] = useState(false);

  const loadInvoices = async () => {
    try {
      const data = await apiFetch<SavedInvoice[]>('/api/invoices');
      setInvoices(data);
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  const searchPaidOrders = async () => {
    try {
      const params = new URLSearchParams();
      if (customerQuery.trim()) params.set('customer', customerQuery.trim());
      if (orderNumberQuery.trim())
        params.set('orderNumber', orderNumberQuery.trim());
      const rows = await apiFetch<PaidOrder[]>(
        `/api/invoices/customer-paid-orders?${params.toString()}`
      );
      setPaidOrders(rows);
      const uninvoiced = rows.filter((r) => r.invoiceId === null).map((r) => r.id);
      setSelectedIds(uninvoiced);
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadInvoices();
    searchPaidOrders();
  }, []);

  const selectedOrders = useMemo(
    () =>
      paidOrders.filter(
        (o) => selectedIds.includes(o.id) && o.invoiceId === null
      ),
    [paidOrders, selectedIds]
  );

  const subtotal = useMemo(
    () => selectedOrders.reduce((s, o) => s + Number(o.totalAmount), 0),
    [selectedOrders]
  );
  const discNum = Math.max(0, Number(discount || 0));
  const shipNum = Math.max(0, Number(shippingCost || 0));
  const finalTotal = Math.max(0, subtotal - discNum + shipNum);

  const toggleOrder = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrders.length) {
      onNotify('اختر طلبًا مدفوعًا واحدًا على الأقل غير مفوتر.', 'error');
      return;
    }
    const resolvedCustomer =
      customerQuery.trim() || selectedOrders[0].customerName;

    setSaving(true);
    try {
      const created = await apiFetch<{ id: number; invoiceNumber: string }>(
        '/api/invoices',
        {
          method: 'POST',
          body: JSON.stringify({
            customerName: resolvedCustomer,
            liveOrderIds: selectedOrders.map((o) => o.id),
            discount: discNum,
            shippingCost: shipNum,
            notes,
          }),
        }
      );
      onNotify(`تم إنشاء واعتماد الفاتورة ${created.invoiceNumber} بنجاح.`);
      setNotes('');
      setDiscount('0');
      setShippingCost('0');
      await Promise.all([loadInvoices(), searchPaidOrders()]);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdminUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${activeInvoice.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          discount: Number(discount || 0),
          shippingCost: Number(shippingCost || 0),
          notes,
        }),
      });
      onNotify(`تم تحديث الفاتورة ${activeInvoice.invoiceNumber} بصلاحية المدير.`);
      setAdminEditOpen(false);
      await loadInvoices();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="h-5 w-5 text-slate-700" />
            فواتير العملاء
          </h2>
          <p className="text-sm text-slate-500">
            تُجلب تلقائيًا من الطلبات بحالة "تم الدفع" فقط وتُقفل بعد الاعتماد
          </p>
        </div>
      </div>

      {/* Customer Paid Orders Lookup & Invoice Builder */}
      {canWrite && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 no-print">
          <h3 className="text-base font-bold text-slate-900">
            إصدار فاتورة عميل جديدة
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="ابحث باسم العميل..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 pr-10 pl-3 text-sm"
              />
            </div>
            <input
              type="text"
              value={orderNumberQuery}
              onChange={(e) => setOrderNumberQuery(e.target.value)}
              placeholder="رقم الطلب اختياريًا (LIVE-0001)..."
              className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
            />
            <button
              type="button"
              onClick={searchPaidOrders}
              className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              جلب الطلبات المدفوعة
            </button>
          </div>

          {paidOrders.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              لا توجد طلبات بحالة "تم الدفع" مطابقة للبحث.
            </p>
          ) : (
            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 text-center">اختيار</th>
                      <th className="py-2.5 px-3 text-right">رقم الطلب</th>
                      <th className="py-2.5 px-3 text-right">العميل</th>
                      <th className="py-2.5 px-3 text-right">المنتج</th>
                      <th className="py-2.5 px-3 text-left">الكمية</th>
                      <th className="py-2.5 px-3 text-left">سعر الوحدة</th>
                      <th className="py-2.5 px-3 text-left">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paidOrders.map((o) => {
                      const alreadyInvoiced = o.invoiceId !== null;
                      return (
                        <tr
                          key={o.id}
                          className={alreadyInvoiced ? 'opacity-50 bg-slate-50' : ''}
                        >
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={alreadyInvoiced}
                              checked={selectedIds.includes(o.id)}
                              onChange={() => toggleOrder(o.id)}
                              className="h-4 w-4 rounded"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs font-bold">
                            {o.orderNumber}
                            {alreadyInvoiced && (
                              <span className="mr-1.5 text-[11px] text-slate-500">
                                (مفوتر)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            {o.customerName}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-mono text-xs text-slate-500 ml-1">
                              {o.productCode}
                            </span>
                            {o.productName}
                          </td>
                          <td className="py-2.5 px-3 text-left font-mono tabular-nums">
                            {formatInt(o.quantity)}
                          </td>
                          <td className="py-2.5 px-3 text-left font-mono tabular-nums">
                            {formatCurrency(o.unitPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-left font-mono tabular-nums font-bold">
                            {formatCurrency(o.totalAmount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الإجمالي قبل الخصم والشحن
                  </label>
                  <div className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 flex items-center font-mono font-bold">
                    {formatCurrency(subtotal)}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الخصم
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تكلفة الشحن
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={shippingCost}
                    onChange={(e) => setShippingCost(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الإجمالي النهائي
                  </label>
                  <div className="min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 flex items-center font-mono text-base font-bold text-emerald-800">
                    {formatCurrency(finalTotal)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات الفاتورة..."
                  className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving || selectedOrders.length === 0}
                  className="min-h-[44px] rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'جاري الاعتماد...' : 'حفظ واعتماد الفاتورة'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Saved Invoices + Printable Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 no-print">
          <h3 className="text-base font-bold text-slate-900">
            الفواتير المعتمدة ({invoices.length})
          </h3>
          {invoices.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              لا توجد فواتير صادرة بعد.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setActiveInvoice(inv)}
                  className={`w-full py-3 px-3 text-right rounded-xl flex items-center justify-between gap-2 transition-colors ${
                    activeInvoice?.id === inv.id
                      ? 'bg-slate-100'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="font-mono text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      {inv.invoiceNumber}
                    </div>
                    <div className="font-semibold text-slate-900 text-sm">
                      {inv.customerName}
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="font-mono tabular-nums font-bold text-slate-900">
                      {formatCurrency(inv.finalTotal)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {new Date(inv.createdAt).toLocaleDateString('ar-EG')}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Printable Invoice Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 print-surface">
          {!activeInvoice ? (
            <div className="py-12 text-center text-sm text-slate-500 no-print">
              اختر فاتورة من القائمة لعرضها أو طباعتها بصيغة PDF.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs text-slate-500">فاتورة مبيعات معتمدة</div>
                  <h3 className="text-xl font-bold font-mono text-slate-900">
                    {activeInvoice.invoiceNumber}
                  </h3>
                  <p className="text-sm font-semibold text-slate-800 mt-1">
                    العميل: {activeInvoice.customerName}
                  </p>
                </div>
                <div className="text-left text-xs text-slate-500">
                  <div className="font-mono">
                    {new Date(activeInvoice.createdAt).toLocaleString('ar-EG')}
                  </div>
                  <div className="mt-2 flex items-center gap-2 no-print">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
                    >
                      <Printer className="h-4 w-4" />
                      طباعة / تحميل PDF
                    </button>
                    {canUnlock && (
                      <button
                        type="button"
                        onClick={() => {
                          setDiscount(String(activeInvoice.discount));
                          setShippingCost(String(activeInvoice.shippingCost));
                          setNotes(activeInvoice.notes);
                          setAdminEditOpen(true);
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        تعديل (مدير)
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-2 text-right">الكود · الصنف</th>
                    <th className="py-2 text-left">الكمية</th>
                    <th className="py-2 text-left">سعر الوحدة</th>
                    <th className="py-2 text-left">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeInvoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5">
                        <span className="font-mono text-xs text-slate-500 ml-2">
                          {it.productCode}
                        </span>
                        <span className="font-medium text-slate-900">
                          {it.productName}
                        </span>
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums">
                        {formatInt(it.quantity)}
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums">
                        {formatCurrency(it.unitPrice)}
                      </td>
                      <td className="py-2.5 text-left font-mono tabular-nums font-bold">
                        {formatCurrency(it.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>الإجمالي قبل الخصم والشحن</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(activeInvoice.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>الخصم</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(activeInvoice.discount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>تكلفة الشحن</span>
                  <span className="font-mono tabular-nums">
                    +{formatCurrency(activeInvoice.shippingCost)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-100">
                  <span>الإجمالي النهائي</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatCurrency(activeInvoice.finalTotal)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Admin Edit Locked Invoice Modal */}
      {adminEditOpen && activeInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAdminUpdate}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900">
              تعديل الفاتورة {activeInvoice.invoiceNumber} (صلاحية المدير)
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الخصم
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                تكلفة الشحن
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={shippingCost}
                onChange={(e) => setShippingCost(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ملاحظات
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdminEditOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white"
              >
                حفظ التعديل
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
