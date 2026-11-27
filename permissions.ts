export type PermissionKey =
  | 'dashboard:view'
  | 'products:view'
  | 'products:write'
  | 'purchases:view'
  | 'purchases:write'
  | 'sales:view'
  | 'sales:write'
  | 'live:view'
  | 'live:write'
  | 'live:close_day'
  | 'live:reopen_day'
  | 'shipping:view'
  | 'shipping:write'
  | 'invoices:view'
  | 'invoices:write'
  | 'invoices:unlock'
  | 'search:view'
  | 'reports:view'
  | 'reports:export'
  | 'import:execute'
  | 'admin:users';

export type RoleKey = 'admin' | 'sales' | 'warehouse' | 'accountant' | 'viewer';

export const ALL_PERMISSIONS: { key: PermissionKey; label: string; group: string }[] = [
  { key: 'dashboard:view', label: 'عرض لوحة التحكم', group: 'عام' },
  { key: 'search:view', label: 'البحث السريع', group: 'عام' },
  { key: 'products:view', label: 'عرض المنتجات', group: 'المخزون' },
  { key: 'products:write', label: 'إضافة وتعديل وتعطيل المنتجات', group: 'المخزون' },
  { key: 'purchases:view', label: 'عرض المشتريات', group: 'المشتريات' },
  { key: 'purchases:write', label: 'تسجيل المشتريات', group: 'المشتريات' },
  { key: 'sales:view', label: 'عرض المبيعات', group: 'المبيعات' },
  { key: 'sales:write', label: 'تسجيل وتعديل المبيعات والمرتجعات', group: 'المبيعات' },
  { key: 'live:view', label: 'عرض شاشة اللايف والطلبات', group: 'اللايف' },
  { key: 'live:write', label: 'تسجيل وتعديل طلبات اللايف', group: 'اللايف' },
  { key: 'live:close_day', label: 'إغلاق يوم اللايف', group: 'اللايف' },
  { key: 'live:reopen_day', label: 'إعادة إغلاق نفس اليوم (صلاحية المدير)', group: 'اللايف' },
  { key: 'shipping:view', label: 'عرض الشحن والتغليف', group: 'الشحن' },
  { key: 'shipping:write', label: 'تحديث حالات التغليف والشحن', group: 'الشحن' },
  { key: 'invoices:view', label: 'عرض وطباعة الفواتير', group: 'الفواتير' },
  { key: 'invoices:write', label: 'إنشاء واعتماد الفواتير', group: 'الفواتير' },
  { key: 'invoices:unlock', label: 'تعديل فاتورة معتمدة (صلاحية المدير)', group: 'الفواتير' },
  { key: 'reports:view', label: 'عرض التقارير', group: 'التقارير' },
  { key: 'reports:export', label: 'تصدير Excel و CSV و Google Sheets', group: 'التقارير' },
  { key: 'import:execute', label: 'استيراد ملفات Excel', group: 'الإدارة' },
  { key: 'admin:users', label: 'إدارة المستخدمين والصلاحيات', group: 'الإدارة' },
];

export const DEFAULT_ROLE_CONFIG: Record<
  RoleKey,
  { labelAr: string; permissions: PermissionKey[] }
> = {
  admin: {
    labelAr: 'مدير',
    permissions: ALL_PERMISSIONS.map((p) => p.key),
  },
  sales: {
    labelAr: 'موظف مبيعات',
    permissions: [
      'dashboard:view',
      'search:view',
      'products:view',
      'sales:view',
      'sales:write',
      'live:view',
      'live:write',
      'live:close_day',
    ],
  },
  warehouse: {
    labelAr: 'موظف مخزن',
    permissions: [
      'dashboard:view',
      'search:view',
      'products:view',
      'products:write',
      'purchases:view',
      'purchases:write',
      'shipping:view',
      'shipping:write',
    ],
  },
  accountant: {
    labelAr: 'محاسب',
    permissions: [
      'dashboard:view',
      'search:view',
      'products:view',
      'purchases:view',
      'sales:view',
      'sales:write',
      'invoices:view',
      'invoices:write',
      'reports:view',
      'reports:export',
    ],
  },
  viewer: {
    labelAr: 'مشاهد',
    permissions: [
      'dashboard:view',
      'search:view',
      'products:view',
      'purchases:view',
      'sales:view',
      'live:view',
      'shipping:view',
      'invoices:view',
      'reports:view',
    ],
  },
};

export function hasPermission(
  permissions: string[] | undefined,
  required: PermissionKey
): boolean {
  if (!permissions) return false;
  return permissions.includes(required);
}
