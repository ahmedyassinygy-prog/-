import React, { useState } from 'react';
import { FileSpreadsheet, ExternalLink, X } from 'lucide-react';
import { apiFetch, extractSpreadsheetId } from '../lib/api';

interface GoogleSheetsExportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  sheetTitle: string;
  headers: string[];
  rows: (string | number | boolean)[][];
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export const GoogleSheetsExportModal: React.FC<GoogleSheetsExportModalProps> = ({
  open,
  onClose,
  title,
  sheetTitle,
  headers,
  rows,
  onSuccess,
  onError,
}) => {
  const [targetId, setTargetId] = useState('');
  const [loading, setLoading] = useState(false);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);

  if (!open) return null;

  const handleConfirmExport = async () => {
    setLoading(true);
    try {
      const cleanId = targetId.trim() ? extractSpreadsheetId(targetId) : '';
      const res = await apiFetch<{
        spreadsheetId: string;
        spreadsheetUrl: string;
        updatedRows: number;
      }>('/api/sheets/export', {
        method: 'POST',
        includeGoogleToken: true,
        body: JSON.stringify({
          title,
          sheetTitle,
          spreadsheetId: cleanId || undefined,
          headers,
          rows,
        }),
      });
      setCreatedUrl(res.spreadsheetUrl);
      onSuccess(`تم تصدير ${res.updatedRows} صفًا إلى Google Sheets بنجاح.`);
    } catch (err: any) {
      onError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                تأكيد التصدير إلى Google Sheets
              </h3>
              <p className="text-xs text-slate-500">
                سيتم كتابة {rows.length} صفًا في ورقة "{sheetTitle}"
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatedUrl(null);
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-700">
          <p>
            عنوان التقرير: <strong className="text-slate-900">{title}</strong>
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              رابط أو معرف ملف Google Sheets حالي (اتركه فارغًا لإنشاء ملف جديد)
            </label>
            <input
              type="text"
              dir="ltr"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm text-left font-mono focus:border-slate-900 focus:outline-none"
            />
          </div>
          {targetId.trim() && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
              تنبيه: سيتم تحديث محتوى الورقة "{sheetTitle}" في الملف المحدد بدءًا من الخلية A1.
            </p>
          )}
        </div>

        {createdUrl && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800">
              الملف جاهز الآن في حسابك
            </span>
            <a
              href={createdUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 underline"
            >
              فتح الجدول
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              setCreatedUrl(null);
              onClose();
            }}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirmExport}
            className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading ? 'جاري التصدير...' : 'موافقة وتصدير البيانات'}
          </button>
        </div>
      </div>
    </div>
  );
};
