import * as XLSX from 'xlsx';
import { ensureGoogleAccessToken, getFreshIdToken } from './firebase';
import {
  closeLiveDay,
  createInvoice,
  createLiveOrder,
  createProduct,
  createPurchase,
  createSale,
  deleteOrDeactivateProduct,
  executeExcelImport,
  getDashboardSummary,
  getOrCreateAppUser,
  getPaidOrdersForCustomer,
  getProductMovementReport,
  getProductsWithStock,
  listAuditLogs,
  listClosings,
  listInvoices,
  listLiveOrders,
  listPurchases,
  listSales,
  listShippingOrders,
  listUsersAndRoles,
  quickSearchProductDetails,
  seedOptionalSampleData,
  updateFulfillment,
  updateInvoiceAdmin,
  updateLiveOrderStatus,
  updateProduct,
  updateRolePermissionsConfig,
  updateSaleStatus,
  updateUserRoleOrStatus,
} from './firestore-service';
import { RoleKey } from './permissions';

async function dispatchFirestoreApi(
  url: string,
  options: RequestInit
): Promise<unknown> {
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const searchParams = parsedUrl.searchParams;
  const method = (options.method || 'GET').toUpperCase();
  const body =
    typeof options.body === 'string' && options.body
      ? JSON.parse(options.body)
      : {};

  if (pathname === '/api/me' && method === 'GET') {
    return { user: await getOrCreateAppUser() };
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    return await getDashboardSummary();
  }

  if (pathname === '/api/products') {
    if (method === 'GET') {
      return await getProductsWithStock({
        search: searchParams.get('search') || undefined,
        category: searchParams.get('category') || undefined,
        supplier: searchParams.get('supplier') || undefined,
        stockStatus: searchParams.get('stockStatus') || undefined,
        includeInactive: searchParams.get('includeInactive') === 'true',
      });
    }
    if (method === 'POST') {
      return await createProduct(body);
    }
  }

  const productMatch = pathname.match(/^\/api\/products\/(\d+)$/);
  if (productMatch) {
    const id = Number(productMatch[1]);
    if (method === 'PATCH') return await updateProduct(id, body);
    if (method === 'DELETE') return await deleteOrDeactivateProduct(id);
  }

  if (pathname === '/api/purchases') {
    if (method === 'GET') {
      return await listPurchases({
        from: searchParams.get('from') || undefined,
        to: searchParams.get('to') || undefined,
        supplier: searchParams.get('supplier') || undefined,
        productId: searchParams.get('productId')
          ? Number(searchParams.get('productId'))
          : undefined,
      });
    }
    if (method === 'POST') return await createPurchase(body);
  }

  if (pathname === '/api/sales') {
    if (method === 'GET') {
      return await listSales({
        from: searchParams.get('from') || undefined,
        to: searchParams.get('to') || undefined,
        sellerName: searchParams.get('sellerName') || undefined,
        paymentMethod: searchParams.get('paymentMethod') || undefined,
        status: searchParams.get('status') || undefined,
        productId: searchParams.get('productId')
          ? Number(searchParams.get('productId'))
          : undefined,
      });
    }
    if (method === 'POST') return await createSale(body);
  }

  const saleStatusMatch = pathname.match(/^\/api\/sales\/(\d+)\/status$/);
  if (saleStatusMatch && method === 'PATCH') {
    return await updateSaleStatus(Number(saleStatusMatch[1]), body.status);
  }

  if (pathname === '/api/live-orders') {
    if (method === 'GET') {
      const archivedParam = searchParams.get('archived');
      return await listLiveOrders({
        date: searchParams.get('date') || undefined,
        status: searchParams.get('status') || undefined,
        archived:
          archivedParam === 'active' || archivedParam === 'archived'
            ? archivedParam
            : 'all',
        customer: searchParams.get('customer') || undefined,
      });
    }
    if (method === 'POST') return await createLiveOrder(body);
  }

  const liveStatusMatch = pathname.match(/^\/api\/live-orders\/(\d+)\/status$/);
  if (liveStatusMatch && method === 'PATCH') {
    return await updateLiveOrderStatus(Number(liveStatusMatch[1]), body.status);
  }

  if (pathname === '/api/live-closings') {
    if (method === 'GET') return await listClosings();
    if (method === 'POST') {
      return await closeLiveDay(body.closingDate, body.notes || '');
    }
  }

  if (pathname === '/api/shipping' && method === 'GET') {
    return await listShippingOrders({
      fulfillmentStatus: searchParams.get('fulfillmentStatus') || undefined,
      date: searchParams.get('date') || undefined,
      customer: searchParams.get('customer') || undefined,
    });
  }

  const shippingMatch = pathname.match(/^\/api\/shipping\/(\d+)$/);
  if (shippingMatch && method === 'PATCH') {
    return await updateFulfillment(
      Number(shippingMatch[1]),
      body.fulfillmentStatus,
      body.fulfillmentNotes || ''
    );
  }

  if (pathname === '/api/invoices/customer-paid-orders' && method === 'GET') {
    return await getPaidOrdersForCustomer(
      searchParams.get('customer') || '',
      searchParams.get('orderNumber') || undefined
    );
  }

  if (pathname === '/api/invoices') {
    if (method === 'GET') return await listInvoices();
    if (method === 'POST') return await createInvoice(body);
  }

  const invoiceMatch = pathname.match(/^\/api\/invoices\/(\d+)$/);
  if (invoiceMatch && method === 'PATCH') {
    return await updateInvoiceAdmin(Number(invoiceMatch[1]), body);
  }

  if (pathname === '/api/quick-search' && method === 'GET') {
    return await quickSearchProductDetails(searchParams.get('q') || '');
  }

  const movementMatch = pathname.match(/^\/api\/reports\/product-movement\/(\d+)$/);
  if (movementMatch && method === 'GET') {
    return await getProductMovementReport(Number(movementMatch[1]));
  }

  if (pathname === '/api/import/products' && method === 'POST') {
    return await executeExcelImport(body);
  }

  if (pathname === '/api/admin/users' && method === 'GET') {
    return await listUsersAndRoles();
  }

  const adminUserMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (adminUserMatch && method === 'PATCH') {
    return await updateUserRoleOrStatus(Number(adminUserMatch[1]), body);
  }

  const adminRoleMatch = pathname.match(/^\/api\/admin\/roles\/([a-z]+)$/);
  if (adminRoleMatch && method === 'PUT') {
    return await updateRolePermissionsConfig(
      adminRoleMatch[1] as RoleKey,
      body.permissions
    );
  }

  if (pathname === '/api/admin/audit-logs' && method === 'GET') {
    return await listAuditLogs();
  }

  if (pathname === '/api/admin/seed-sample' && method === 'POST') {
    return await seedOptionalSampleData();
  }

  throw new Error(`المسار غير مدعوم: ${pathname}`);
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit & { includeGoogleToken?: boolean } = {}
): Promise<T> {
  if (!url.startsWith('/api/sheets/')) {
    return (await dispatchFirestoreApi(url, options)) as T;
  }

  const sendRequest = async (forceRefresh: boolean) => {
    const idToken = await getFreshIdToken(forceRefresh);
    if (!idToken) {
      throw new Error('انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجددًا.');
    }
    const gToken = options.includeGoogleToken
      ? await ensureGoogleAccessToken(forceRefresh)
      : null;
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${idToken}`);
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (gToken) {
      headers.set('X-Google-Token', gToken);
    }
    return fetch(url, {
      ...options,
      headers,
    });
  };

  let res = await sendRequest(false);
  if (res.status === 401) {
    res = await sendRequest(true);
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    throw new Error(data?.error || `حدث خطأ في الخادم (${res.status})`);
  }

  return data as T;
}

export function formatCurrency(val: number | string | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatInt(val: number | string | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString('en-US');
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean)[][]
) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean)[][]
) {
  const escape = (cell: string | number | boolean) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
      '\n'
    );
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  return trimmed;
}
