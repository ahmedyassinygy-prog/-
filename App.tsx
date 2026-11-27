import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Search,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { googleSignIn, initAuth, logout } from './lib/firebase';
import { apiFetch } from './lib/api';
import { DEFAULT_ROLE_CONFIG, hasPermission, PermissionKey, RoleKey } from './lib/permissions';
import { DashboardView } from './components/DashboardView';
import { ProductsView } from './components/ProductsView';
import { PurchasesView } from './components/PurchasesView';
import { SalesView } from './components/SalesView';
import { LiveOrdersView } from './components/LiveOrdersView';
import { ShippingView } from './components/ShippingView';
import { InvoicesView } from './components/InvoicesView';
import { QuickSearchView } from './components/QuickSearchView';
import { ReportsView } from './components/ReportsView';
import { ImportView } from './components/ImportView';
import { AdminView } from './components/AdminView';
import { OfflineBanner, PWAInstallButton } from './components/PWAControls';

interface AppUserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: RoleKey;
  permissions: string[];
}

interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission: PermissionKey;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, permission: 'dashboard:view' },
  { id: 'live', label: 'اللايف والطلبات', icon: Radio, permission: 'live:view' },
  { id: 'products', label: 'المنتجات', icon: Boxes, permission: 'products:view' },
  { id: 'purchases', label: 'المشتريات', icon: ShoppingBag, permission: 'purchases:view' },
  { id: 'sales', label: 'المبيعات', icon: ShoppingCart, permission: 'sales:view' },
  { id: 'shipping', label: 'الشحن والتغليف', icon: Truck, permission: 'shipping:view' },
  { id: 'invoices', label: 'الفواتير', icon: FileText, permission: 'invoices:view' },
  { id: 'search', label: 'البحث السريع', icon: Search, permission: 'search:view' },
  { id: 'reports', label: 'التقارير', icon: BarChart3, permission: 'reports:view' },
  { id: 'import', label: 'استيراد Excel', icon: Upload, permission: 'import:execute' },
  { id: 'admin', label: 'الصلاحيات', icon: Shield, permission: 'admin:users' },
];

export default function App() {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<AppUserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  const syncProfile = async () => {
    try {
      const res = await apiFetch<{ user: AppUserProfile }>('/api/me');
      setProfile(res.user);
      setAuthError(null);
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  useEffect(() => {
    const unsub = initAuth(async (user) => {
      setFbUser(user);
      if (user) {
        await syncProfile();
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await googleSignIn();
      await syncProfile();
    } catch (err: any) {
      setAuthError(err?.message || 'تعذر تسجيل الدخول بحساب Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setProfile(null);
    setFbUser(null);
  };

  const visibleNavItems = useMemo(() => {
    if (!profile) return [];
    return NAV_ITEMS.filter((item) =>
      hasPermission(profile.permissions, item.permission)
    );
  }, [profile]);

  useEffect(() => {
    if (visibleNavItems.length > 0 && !visibleNavItems.some((i) => i.id === activeTab)) {
      setActiveTab(visibleNavItems[0].id);
    }
  }, [visibleNavItems, activeTab]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-slate-600">
          جاري تهيئة النظام...
        </div>
      </div>
    );
  }

  if (!fbUser || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm space-y-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
            <Boxes className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900">
              المتجر الذكي
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              نظام متكامل لإدارة المخزون والمشتريات والمبيعات وطلبات البث المباشر والشحن والفواتير.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 space-y-2">
              <p>{authError}</p>
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block underline text-slate-900 font-bold"
                >
                  فتح التطبيق في نافذة مستقلة لتسجيل الدخول
                </a>
              )}
            </div>
          )}

          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleLogin}
              className="gsi-material-button w-full"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {authLoading ? 'جاري تسجيل الدخول...' : 'Sign in with Google'}
                </span>
              </div>
            </button>

            <PWAInstallButton />
          </div>

          <p className="text-xs text-slate-400">
            أول مستخدم يسجل الدخول يُعتمد تلقائيًا كمدير للنظام، مع مزامنة Google Sheets.
          </p>
        </div>
      </div>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);
  const roleLabel = DEFAULT_ROLE_CONFIG[profile.role]?.labelAr || profile.role;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar (RTL Right) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 border-l border-slate-200 bg-white z-30 no-print">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-400">
            <Boxes className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold text-slate-900 whitespace-nowrap">
            المتجر الذكي
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <div className="font-bold text-slate-900 truncate">{profile.name}</div>
            <div className="text-slate-500 mt-0.5">
              {roleLabel} · <span className="font-mono">{profile.email}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pr-64 flex flex-col min-w-0">
        {/* Top Bar (Compact 48px on mobile, 64px on desktop) */}
        <header className="sticky top-0 z-20 h-12 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden font-bold text-slate-900 whitespace-nowrap">
              المتجر الذكي
            </span>
            <span className="hidden lg:inline font-bold text-slate-900 whitespace-nowrap">
              {activeNav?.label || 'لوحة التحكم'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {hasPermission(profile.permissions, 'search:view') && (
              <button
                type="button"
                onClick={() => setActiveTab('search')}
                className="min-h-[36px] min-w-[36px] lg:px-3 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                title="البحث السريع"
              >
                <Search className="h-4 w-4" />
                <span className="hidden sm:inline">بحث سريع</span>
              </button>
            )}
          </div>
        </header>

        {/* Notification Toast */}
        {toast && (
          <div className="fixed top-16 left-4 right-4 sm:left-6 sm:right-auto sm:w-96 z-50 no-print">
            <div
              className={`rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg flex items-center justify-between gap-3 ${
                toast.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <span>{toast.msg}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 pb-20 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView onNavigate={(tab) => setActiveTab(tab)} />
          )}
          {activeTab === 'products' && (
            <ProductsView
              canWrite={hasPermission(profile.permissions, 'products:write')}
              canExport={hasPermission(profile.permissions, 'reports:export')}
              onNotify={notify}
            />
          )}
          {activeTab === 'purchases' && (
            <PurchasesView
              canWrite={hasPermission(profile.permissions, 'purchases:write')}
              canExport={hasPermission(profile.permissions, 'reports:export')}
              onNotify={notify}
            />
          )}
          {activeTab === 'sales' && (
            <SalesView
              userName={profile.name}
              canWrite={hasPermission(profile.permissions, 'sales:write')}
              canExport={hasPermission(profile.permissions, 'reports:export')}
              onNotify={notify}
            />
          )}
          {activeTab === 'live' && (
            <LiveOrdersView
              canWrite={hasPermission(profile.permissions, 'live:write')}
              canCloseDay={hasPermission(profile.permissions, 'live:close_day')}
              onNotify={notify}
            />
          )}
          {activeTab === 'shipping' && (
            <ShippingView
              canWrite={hasPermission(profile.permissions, 'shipping:write')}
              canExport={hasPermission(profile.permissions, 'reports:export')}
              onNotify={notify}
            />
          )}
          {activeTab === 'invoices' && (
            <InvoicesView
              canWrite={hasPermission(profile.permissions, 'invoices:write')}
              canUnlock={hasPermission(profile.permissions, 'invoices:unlock')}
              onNotify={notify}
            />
          )}
          {activeTab === 'search' && <QuickSearchView onNotify={notify} />}
          {activeTab === 'reports' && (
            <ReportsView
              canExport={hasPermission(profile.permissions, 'reports:export')}
              onNotify={notify}
            />
          )}
          {activeTab === 'import' && <ImportView onNotify={notify} />}
          {activeTab === 'admin' && <AdminView onNotify={notify} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Compact 56px, thumb-zone) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center no-print">
        {[
          { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
          { id: 'live', label: 'اللايف', icon: Radio },
          { id: 'products', label: 'المنتجات', icon: Boxes },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setMobileMenuOpen(false);
              }}
              className={`h-full flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-emerald-700 font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px]">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            mobileMenuOpen ? 'text-slate-900 font-bold' : 'text-slate-500'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span className="text-[11px]">المزيد</span>
        </button>
      </nav>

      {/* Mobile Slide-Up Menu Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs flex items-end no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white p-5 space-y-4 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="font-bold text-slate-900">{profile.name}</div>
                <div className="text-xs text-slate-500">
                  {roleLabel} · {profile.email}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-red-700"
              >
                خروج
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[48px] flex items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold border ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
