import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch, formatCurrency, formatInt } from '../lib/api';
import { ProductItem } from './ProductsView';

interface SearchResult {
  product: ProductItem;
  recentSales: {
    id: number;
    saleDate: string;
    sellerName: string;
    quantity: number;
    actualPrice: string;
    totalAmount: string;
    status: string;
  }[];
  recentPurchases: {
    id: number;
    purchaseDate: string;
    supplier: string;
    quantity: number;
    unitCost: string;
    totalCost: string;
  }[];
}

export const QuickSearchView: React.FC<{
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onNotify }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e?: React.FormEvent, customQuery?: string) => {
    if (e) e.preventDefault();
    const q = customQuery !== undefined ? customQuery : query;
    setLoading(true);
    setSearched(true);
    try {
      const data = await apiFetch<SearchResult[]>(
        `/api/quick-search?q=${encodeURIComponent(q)}`
      );
      setResults(data);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">البحث السريع</h2>
        <p className="text-sm text-slate-500">
          ابحث بالاسم الجزئي أو الكود الكامل (ACC-0023) أو الرقم المختصر (23 أو 0023)
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-5 w-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.trim().length >= 1) {
                handleSearch(undefined, e.target.value);
              }
            }}
            placeholder="اكتب اسم المنتج أو ACC-0023 أو 23..."
            className="w-full min-h-[50px] rounded-2xl border border-slate-300 bg-white pr-11 pl-4 text-base focus:border-slate-900 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="min-h-[50px] rounded-2xl bg-slate-900 px-6 text-sm font-bold text-white hover:bg-slate-800"
        >
          {loading ? 'جاري البحث...' : 'بحث'}
        </button>
      </form>

      {searched && results.length === 0 && !loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          لا توجد منتجات مطابقة لعبارة البحث "{query}".
        </div>
      )}

      <div className="space-y-4">
        {results.map(({ product, recentSales, recentPurchases }) => (
          <div
            key={product.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {product.code} · {product.category} · {product.supplier}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  {product.name}
                </h3>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">سعر الشراء</span>
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(product.lastPurchasePrice)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">سعر البيع</span>
                  <strong className="font-mono tabular-nums">
                    {formatCurrency(product.sellingPrice)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">الرصيد الحالي</span>
                  <strong className="font-mono tabular-nums text-base">
                    {formatInt(product.currentStock)}
                  </strong>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">الحالة</span>
                  <strong
                    className={
                      product.stockStatus === 'متوفر'
                        ? 'text-emerald-700'
                        : product.stockStatus === 'منخفض'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }
                  >
                    {product.stockStatus}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <h4 className="font-bold text-slate-700 mb-2">آخر المبيعات المرتبطة</h4>
                {recentSales.length === 0 ? (
                  <p className="text-slate-400">لا توجد مبيعات مسجلة.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentSales.map((s) => (
                      <div key={s.id} className="py-1.5 flex justify-between">
                        <span>
                          <span className="font-mono text-slate-500 ml-1">
                            {s.saleDate}
                          </span>
                          {s.sellerName} ({s.status})
                        </span>
                        <span className="font-mono font-bold">
                          {s.quantity} × {formatCurrency(s.actualPrice)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-slate-700 mb-2">آخر المشتريات المرتبطة</h4>
                {recentPurchases.length === 0 ? (
                  <p className="text-slate-400">لا توجد مشتريات مسجلة.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentPurchases.map((pu) => (
                      <div key={pu.id} className="py-1.5 flex justify-between">
                        <span>
                          <span className="font-mono text-slate-500 ml-1">
                            {pu.purchaseDate}
                          </span>
                          {pu.supplier}
                        </span>
                        <span className="font-mono font-bold">
                          {pu.quantity} × {formatCurrency(pu.unitCost)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
