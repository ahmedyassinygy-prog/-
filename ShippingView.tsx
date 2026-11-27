import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Search, Truck } from 'lucide-react';
import {
  apiFetch,
  exportRowsToExcel,
  formatCurrency,
  formatInt,
} from '../lib/api';

interface ShippingOrder {
  id: number;
  orderNumber: string;
  orderDate: string;
  recordedAt: string;
  customerName: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  status: string;
  fulfillmentStatus: 'جاهز' | 'تم التغليف' | 'تم الشحن' | 'تم التسليم' | 'مشكلة';
  fulfillmentNotes: string;
}

const FULFILLMENT_STATES: ShippingOrder['fulfillmentStatus'][] = [
  'جاهز',
  'تم التغليف',
  'تم الشحن',
  'تم التسليم',
  'مشكلة',
];

export const ShippingView: React.FC<{
  canWrite: boolean;
  canExport: boolean;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ canWrite, canExport, onNotify }) => {
  const [orders, setOrders] = useState<ShippingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('الكل');
  const [dateFilter, setDateFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [editingNotes, setEditingNotes] = useState<Record<number, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ShippingOrder[]>('/api/shipping');
      setOrders(data);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'الكل' && o.fulfillmentStatus !== statusFilter)
        return false;
      if (dateFilter && o.orderDate !== dateFilter) return false;
      if (
        customerFilter.trim() &&
        !o.customerName
          .toLowerCase()
          .includes(customerFilter.trim().toLowerCase())
      )
        return false;
      return true;
    });
  }, [orders, statusFilter, dateFilter, customerFilter]);

  const handleUpdate = async (
    order: ShippingOrder,
    nextStatus: ShippingOrder['fulfillmentStatus']
  ) => {
    try {
      await apiFetch(`/api/shipping/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fulfillmentStatus: nextStatus,
          fulfillmentNotes:
            editingNotes[order.id] !== undefined
              ? editingNotes[order.id]
              : order.fulfillmentNotes,
        }),
      });
      onNotify(`تم تحديث تجهيز الطلب ${order.orderNumber} إلى "${nextStatus}".`);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="h-5 w-5 text-slate-700" />
            الشحن والتغليف
          </h2>
          <p className="text-sm text-slate-500">
            تظهر هنا تلقائيًا كل الطلبات المدفوعة الجاهزة للتجهيز والشحن
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            طباعة قائمة التغليف
          </button>
          {canExport && (
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  'قائمة_الشحن_والتغليف',
                  'الشحن',
                  [
                    'رقم الطلب',
                    'التاريخ',
                    'العميل',
                    'الكود',
                    'المنتج',
                    'الكمية',
                    'سعر الوحدة',
                    'الإجمالي',
                    'حالة التجهيز',
                    'ملاحظات',
                  ],
                  filtered.map((o) => [
                    o.orderNumber,
                    o.orderDate,
                    o.customerName,
                    o.productCode,
                    o.productName,
                    o.quantity,
                    Number(o.unitPrice),
                    Number(o.totalAmount),
                    o.fulfillmentStatus,
                    o.fulfillmentNotes,
                  ])
                )
              }
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              تحميل Excel
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            placeholder="بحث باسم العميل..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 pr-10 pl-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
        >
          <option value="الكل">كل حالات التجهيز</option>
          {FULFILLMENT_STATES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono"
        />
      </div>

      {/* Printable Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden print-surface">
        <div className="hidden print-only p-4 border-b border-slate-300">
          <h1 className="text-lg font-bold">قائمة التغليف والشحن ({filtered.length} طلب)</h1>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            لا توجد طلبات مدفوعة مطابقة للفلاتر.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[960px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-semibold">رقم الطلب · الحجز</th>
                  <th className="py-3 px-4 text-right font-semibold">العميل</th>
                  <th className="py-3 px-4 text-right font-semibold">الكود · المنتج</th>
                  <th className="py-3 px-4 text-left font-semibold">الكمية</th>
                  <th className="py-3 px-4 text-left font-semibold">سعر الوحدة</th>
                  <th className="py-3 px-4 text-left font-semibold">الإجمالي</th>
                  <th className="py-3 px-4 text-right font-semibold">حالة التجهيز</th>
                  <th className="py-3 px-4 text-right font-semibold">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono font-bold text-slate-900">
                        {o.orderNumber}
                      </div>
                      <div className="font-mono text-slate-500">
                        {o.orderDate} ·{' '}
                        {new Date(o.recordedAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {o.customerName}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-slate-500 ml-2">
                        {o.productCode}
                      </span>
                      <span className="font-medium text-slate-900">
                        {o.productName}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-bold">
                      {formatInt(o.quantity)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums">
                      {formatCurrency(o.unitPrice)}
                    </td>
                    <td className="py-3 px-4 text-left font-mono tabular-nums font-bold text-slate-900">
                      {formatCurrency(o.totalAmount)}
                    </td>
                    <td className="py-3 px-4">
                      {canWrite ? (
                        <select
                          value={o.fulfillmentStatus}
                          onChange={(e) =>
                            handleUpdate(
                              o,
                              e.target.value as ShippingOrder['fulfillmentStatus']
                            )
                          }
                          className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-semibold bg-white ${
                            o.fulfillmentStatus === 'تم التسليم'
                              ? 'border-emerald-300 text-emerald-800'
                              : o.fulfillmentStatus === 'مشكلة'
                              ? 'border-red-300 text-red-700'
                              : 'border-slate-200 text-slate-800'
                          }`}
                        >
                          {FULFILLMENT_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold">
                          {o.fulfillmentStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {canWrite ? (
                        <input
                          type="text"
                          value={
                            editingNotes[o.id] !== undefined
                              ? editingNotes[o.id]
                              : o.fulfillmentNotes
                          }
                          onChange={(e) =>
                            setEditingNotes({
                              ...editingNotes,
                              [o.id]: e.target.value,
                            })
                          }
                          onBlur={() => handleUpdate(o, o.fulfillmentStatus)}
                          placeholder="أضف ملاحظة..."
                          className="w-full min-w-[140px] min-h-[36px] rounded-lg border border-slate-200 px-2.5 text-xs"
                        />
                      ) : (
                        <span className="text-xs text-slate-500">
                          {o.fulfillmentNotes || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
