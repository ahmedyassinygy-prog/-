import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { apiFetch, extractSpreadsheetId } from '../lib/api';
import { ConfirmModal } from './ConfirmModal';

type TargetField =
  | 'code'
  | 'name'
  | 'category'
  | 'supplier'
  | 'lastPurchasePrice'
  | 'sellingPrice'
  | 'openingStock'
  | 'reorderLevel';

const FIELD_DEFS: { key: TargetField; label: string; aliases: string[] }[] = [
  {
    key: 'code',
    label: 'كود المنتج',
    aliases: ['code', 'sku', 'الكود', 'كود', 'كود المنتج', 'رمز الصنف'],
  },
  {
    key: 'name',
    label: 'اسم المنتج *',
    aliases: ['name', 'product', 'title', 'الاسم', 'اسم المنتج', 'الصنف', 'المنتج'],
  },
  {
    key: 'category',
    label: 'التصنيف',
    aliases: ['category', 'التصنيف', 'الفئة', 'القسم'],
  },
  {
    key: 'supplier',
    label: 'المورد',
    aliases: ['supplier', 'vendor', 'المورد', 'الشركة'],
  },
  {
    key: 'lastPurchasePrice',
    label: 'آخر سعر شراء',
    aliases: [
      'cost',
      'purchase',
      'purchase_price',
      'سعر الشراء',
      'آخر سعر شراء',
      'التكلفة',
    ],
  },
  {
    key: 'sellingPrice',
    label: 'سعر البيع',
    aliases: ['price', 'selling_price', 'sale_price', 'سعر البيع', 'السعر'],
  },
  {
    key: 'openingStock',
    label: 'الرصيد الافتتاحي',
    aliases: [
      'stock',
      'qty',
      'quantity',
      'opening_stock',
      'الرصيد',
      'الرصيد الافتتاحي',
      'الكمية',
    ],
  },
  {
    key: 'reorderLevel',
    label: 'حد إعادة الطلب',
    aliases: ['reorder', 'min_stock', 'حد إعادة الطلب', 'الحد الأدنى'],
  },
];

export const ImportView: React.FC<{
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onNotify }) => {
  const [sourceType, setSourceType] = useState<'excel' | 'sheets'>('excel');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [columnMap, setColumnMap] = useState<Record<TargetField, string>>({
    code: '',
    name: '',
    category: '',
    supplier: '',
    lastPurchasePrice: '',
    sellingPrice: '',
    openingStock: '',
    reorderLevel: '',
  });

  // Google Sheets import state
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [gsTitle, setGsTitle] = useState('');
  const [gsTabs, setGsTabs] = useState<string[]>([]);
  const [gsLoading, setGsLoading] = useState(false);

  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    updated: number;
    skipped: number;
    backupRows: number;
  } | null>(null);

  const autoMatchColumns = (headers: string[]) => {
    const next: Record<TargetField, string> = {
      code: '',
      name: '',
      category: '',
      supplier: '',
      lastPurchasePrice: '',
      sellingPrice: '',
      openingStock: '',
      reorderLevel: '',
    };
    for (const def of FIELD_DEFS) {
      const found = headers.find((h) => {
        const clean = h.trim().toLowerCase();
        return def.aliases.some(
          (al) => clean === al.toLowerCase() || clean.includes(al.toLowerCase())
        );
      });
      if (found) next[def.key] = found;
    }
    setColumnMap(next);
  };

  const loadSheetFromWorkbook = (wb: XLSX.WorkBook, name: string) => {
    setSelectedSheet(name);
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
    if (!aoa.length) {
      setRawHeaders([]);
      setRawRows([]);
      return;
    }
    const headers = (aoa[0] || []).map((c) => String(c ?? '').trim());
    const rows: Record<string, unknown>[] = [];
    for (let i = 1; i < aoa.length; i++) {
      const r = aoa[i] || [];
      if (r.every((c) => c === undefined || c === null || String(c).trim() === ''))
        continue;
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx];
      });
      rows.push(obj);
    }
    setRawHeaders(headers.filter(Boolean));
    setRawRows(rows);
    autoMatchColumns(headers.filter(Boolean));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);
      if (wb.SheetNames.length > 0) {
        loadSheetFromWorkbook(wb, wb.SheetNames[0]);
      }
      setImportResult(null);
    } catch {
      onNotify('تعذر قراءة ملف Excel. تأكد من صحة الملف.', 'error');
    }
  };

  const handleFetchGoogleSheetMeta = async () => {
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      onNotify('يرجى إدخال رابط أو معرف Google Sheets.', 'error');
      return;
    }
    setGsLoading(true);
    try {
      const meta = await apiFetch<{
        properties: { title: string };
        sheets: { properties: { title: string } }[];
      }>(`/api/sheets/metadata?spreadsheetId=${encodeURIComponent(id)}`, {
        includeGoogleToken: true,
      });
      setGsTitle(meta.properties?.title || 'جدول Google Sheets');
      const tabs = (meta.sheets || []).map((s) => s.properties.title);
      setGsTabs(tabs);
      setSheetNames(tabs);
      if (tabs.length > 0) {
        await handleLoadGoogleSheetTab(id, tabs[0]);
      }
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setGsLoading(false);
    }
  };

  const handleLoadGoogleSheetTab = async (id: string, tabName: string) => {
    setGsLoading(true);
    try {
      setSelectedSheet(tabName);
      const data = await apiFetch<{ values?: unknown[][] }>(
        `/api/sheets/values?spreadsheetId=${encodeURIComponent(id)}&range=${encodeURIComponent(tabName)}`,
        { includeGoogleToken: true }
      );
      const aoa = data.values || [];
      if (!aoa.length) {
        setRawHeaders([]);
        setRawRows([]);
        return;
      }
      const headers = (aoa[0] || []).map((c) => String(c ?? '').trim());
      const rows: Record<string, unknown>[] = [];
      for (let i = 1; i < aoa.length; i++) {
        const r = aoa[i] || [];
        if (r.every((c) => c === undefined || c === null || String(c).trim() === ''))
          continue;
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h] = r[idx];
        });
        rows.push(obj);
      }
      setRawHeaders(headers.filter(Boolean));
      setRawRows(rows);
      autoMatchColumns(headers.filter(Boolean));
      setImportResult(null);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setGsLoading(false);
    }
  };

  // Validate parsed rows before import
  const validation = useMemo(() => {
    const codeCounts = new Map<string, number>();
    const missingNames: number[] = [];
    const invalidNumbers: number[] = [];
    const mappedRows: {
      rowIndex: number;
      code: string;
      name: string;
      category: string;
      supplier: string;
      lastPurchasePrice: number;
      sellingPrice: number;
      openingStock: number;
      reorderLevel: number;
      hasError: boolean;
    }[] = [];

    rawRows.forEach((raw, idx) => {
      const code = columnMap.code ? String(raw[columnMap.code] ?? '').trim() : '';
      const name = columnMap.name ? String(raw[columnMap.name] ?? '').trim() : '';
      const category = columnMap.category
        ? String(raw[columnMap.category] ?? 'عام').trim() || 'عام'
        : 'عام';
      const supplier = columnMap.supplier
        ? String(raw[columnMap.supplier] ?? 'غير محدد').trim() || 'غير محدد'
        : 'غير محدد';

      const parseNum = (col: string, fallback: number) => {
        if (!col || raw[col] === undefined || raw[col] === '') return fallback;
        const n = Number(String(raw[col]).replace(/,/g, '').trim());
        return n;
      };

      const pPrice = parseNum(columnMap.lastPurchasePrice, 0);
      const sPrice = parseNum(columnMap.sellingPrice, 0);
      const openStk = parseNum(columnMap.openingStock, 0);
      const reorder = parseNum(columnMap.reorderLevel, 5);

      let hasError = false;
      if (!name) {
        missingNames.push(idx + 2);
        hasError = true;
      }
      if (
        !Number.isFinite(pPrice) ||
        pPrice < 0 ||
        !Number.isFinite(sPrice) ||
        sPrice < 0 ||
        !Number.isFinite(openStk) ||
        openStk < 0 ||
        !Number.isFinite(reorder) ||
        reorder < 0
      ) {
        invalidNumbers.push(idx + 2);
        hasError = true;
      }
      if (code) {
        codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
      }

      mappedRows.push({
        rowIndex: idx + 2,
        code,
        name,
        category,
        supplier,
        lastPurchasePrice: Number.isFinite(pPrice) ? pPrice : 0,
        sellingPrice: Number.isFinite(sPrice) ? sPrice : 0,
        openingStock: Number.isFinite(openStk) ? Math.round(openStk) : 0,
        reorderLevel: Number.isFinite(reorder) ? Math.round(reorder) : 5,
        hasError,
      });
    });

    const duplicateCodes = Array.from(codeCounts.entries())
      .filter(([, cnt]) => cnt > 1)
      .map(([c]) => c);

    const validRows = mappedRows.filter(
      (r) => !r.hasError && (!r.code || !duplicateCodes.includes(r.code))
    );

    return {
      mappedRows,
      validRows,
      duplicateCodes,
      missingNames,
      invalidNumbers,
    };
  }, [rawRows, columnMap]);

  const handleExecuteImport = async () => {
    setImporting(true);
    try {
      const res = await apiFetch<{
        inserted: number;
        updated: number;
        skipped: number;
        backupRows: number;
      }>('/api/import/products', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          confirmReplace: mode === 'replace',
          rows: validation.validRows,
        }),
      });
      setImportResult(res);
      setConfirmOpen(false);
      onNotify(
        `تم الاستيراد بنجاح: أُضيف ${res.inserted}، حُدث ${res.updated}، مع حفظ نسخة احتياطية (${res.backupRows} سجل).`
      );
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            استيراد ملف Excel أو Google Sheets
          </h2>
          <p className="text-sm text-slate-500">
            فحص التكرارات والأخطاء ومعاينة الصفوف وإنشاء نسخة احتياطية قبل الحفظ
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSourceType('excel')}
            className={`px-4 py-2 text-xs font-bold rounded-lg ${
              sourceType === 'excel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            ملف Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setSourceType('sheets')}
            className={`px-4 py-2 text-xs font-bold rounded-lg ${
              sourceType === 'sheets' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Google Sheets
          </button>
        </div>
      </div>

      {/* Upload / Google Sheet Source Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        {sourceType === 'excel' ? (
          <div className="flex flex-wrap items-center gap-4">
            <label className="min-h-[48px] cursor-pointer inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800">
              <Upload className="h-4 w-4" />
              اختيار ملف Excel (.xlsx / .xls / .csv)
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {sheetNames.length > 0 && workbook && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">الورقة:</span>
                <select
                  value={selectedSheet}
                  onChange={(e) =>
                    loadSheetFromWorkbook(workbook, e.target.value)
                  }
                  className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm bg-white"
                >
                  {sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                dir="ltr"
                value={sheetUrlInput}
                onChange={(e) => setSheetUrlInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="flex-1 min-w-[240px] min-h-[44px] rounded-xl border border-slate-200 px-3 text-sm font-mono text-left"
              />
              <button
                type="button"
                disabled={gsLoading}
                onClick={handleFetchGoogleSheetMeta}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                {gsLoading ? 'جاري الجلب...' : 'قراءة الجدول'}
              </button>
            </div>
            {gsTabs.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-semibold text-slate-800">{gsTitle}</span>
                <select
                  value={selectedSheet}
                  onChange={(e) =>
                    handleLoadGoogleSheetTab(
                      extractSpreadsheetId(sheetUrlInput),
                      e.target.value
                    )
                  }
                  className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs bg-white"
                >
                  {gsTabs.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Column Mapping */}
        {rawHeaders.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              مطابقة الأعمدة ({rawRows.length} صف مقروء)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {FIELD_DEFS.map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {f.label}
                  </label>
                  <select
                    value={columnMap[f.key]}
                    onChange={(e) =>
                      setColumnMap({ ...columnMap, [f.key]: e.target.value })
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs bg-white"
                  >
                    <option value="">-- غير محدد --</option>
                    {rawHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Validation & Preview */}
      {rawRows.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-xs text-slate-500 block">الصفوف الصالحة للاستيراد</span>
              <strong className="text-lg font-mono text-emerald-700">
                {validation.validRows.length}
              </strong>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-xs text-slate-500 block">أكواد مكررة</span>
              <strong
                className={`text-lg font-mono ${
                  validation.duplicateCodes.length ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {validation.duplicateCodes.length}
              </strong>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-xs text-slate-500 block">صفوف بدون اسم</span>
              <strong
                className={`text-lg font-mono ${
                  validation.missingNames.length ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {validation.missingNames.length}
              </strong>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <span className="text-xs text-slate-500 block">قيم رقمية غير صالحة</span>
              <strong
                className={`text-lg font-mono ${
                  validation.invalidNumbers.length ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {validation.invalidNumbers.length}
              </strong>
            </div>
          </div>

          {(validation.duplicateCodes.length > 0 ||
            validation.missingNames.length > 0 ||
            validation.invalidNumbers.length > 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" />
                ملاحظات الفحص قبل الاستيراد:
              </div>
              {validation.duplicateCodes.length > 0 && (
                <div>
                  أكواد مكررة تم استبعادها: {validation.duplicateCodes.join('، ')}
                </div>
              )}
              {validation.missingNames.length > 0 && (
                <div>
                  صفوف بدون اسم منتج (أرقام الصفوف):{' '}
                  {validation.missingNames.slice(0, 10).join('، ')}
                </div>
              )}
              {validation.invalidNumbers.length > 0 && (
                <div>
                  صفوف بها أسعار أو كميات غير صالحة:{' '}
                  {validation.invalidNumbers.slice(0, 10).join('، ')}
                </div>
              )}
            </div>
          )}

          {/* Preview Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-right">الصف</th>
                  <th className="py-2.5 px-3 text-right">الكود</th>
                  <th className="py-2.5 px-3 text-right">الاسم</th>
                  <th className="py-2.5 px-3 text-right">التصنيف</th>
                  <th className="py-2.5 px-3 text-right">المورد</th>
                  <th className="py-2.5 px-3 text-left">الشراء</th>
                  <th className="py-2.5 px-3 text-left">البيع</th>
                  <th className="py-2.5 px-3 text-left">الافتتاحي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {validation.mappedRows.slice(0, 15).map((r) => (
                  <tr
                    key={r.rowIndex}
                    className={r.hasError ? 'bg-red-50/70' : ''}
                  >
                    <td className="py-2 px-3 font-mono">{r.rowIndex}</td>
                    <td className="py-2 px-3 font-mono">
                      {r.code || '(تلقائي)'}
                    </td>
                    <td className="py-2 px-3 font-semibold">{r.name || '—'}</td>
                    <td className="py-2 px-3">{r.category}</td>
                    <td className="py-2 px-3">{r.supplier}</td>
                    <td className="py-2 px-3 text-left font-mono">
                      {r.lastPurchasePrice}
                    </td>
                    <td className="py-2 px-3 text-left font-mono">
                      {r.sellingPrice}
                    </td>
                    <td className="py-2 px-3 text-left font-mono">
                      {r.openingStock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                />
                <span>استيراد إضافي (بدون تعديل الموجود)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-amber-800 font-semibold">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                />
                <span>استبدال / تحديث الكتالوج (بعد تأكيد صريح)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={validation.validRows.length === 0}
              onClick={() => setConfirmOpen(true)}
              className="min-h-[46px] rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              معاينة وتنفيذ الاستيراد ({validation.validRows.length} صف)
            </button>
          </div>
        </div>
      )}

      {importResult && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            تم الاستيراد بنجاح: إضافة <strong>{importResult.inserted}</strong> منتج،
            تحديث <strong>{importResult.updated}</strong>، تخطي{' '}
            <strong>{importResult.skipped}</strong>، مع حفظ نسخة احتياطية (
            {importResult.backupRows} سجل).
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmOpen}
        title={
          mode === 'replace'
            ? 'تأكيد الاستبدال مع النسخة الاحتياطية'
            : 'تأكيد الاستيراد الإضافي'
        }
        description={
          mode === 'replace'
            ? `سيتم إنشاء نسخة احتياطية تلقائية لبياناتك الحالية ثم تعطيل المنتجات غير الموجودة في الملف واستيراد/تحديث ${validation.validRows.length} منتج. هل تؤكد الاستبدال؟`
            : `سيتم إنشاء نسخة احتياطية ثم إضافة ${validation.validRows.length} منتج جديد دون حذف أو تعديل أي بيانات حالية.`
        }
        variant={mode === 'replace' ? 'danger' : 'primary'}
        loading={importing}
        onConfirm={handleExecuteImport}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
