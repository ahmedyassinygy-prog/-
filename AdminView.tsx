import React, { useEffect, useState } from 'react';
import { Database, Shield, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { RoleKey } from '../lib/permissions';
import { ConfirmModal } from './ConfirmModal';

interface UserRow {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: RoleKey;
  isActive: boolean;
}

interface RoleRow {
  role: RoleKey;
  labelAr: string;
  permissions: string[];
}

interface PermDef {
  key: string;
  label: string;
  group: string;
}

interface AuditRow {
  id: number;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export const AdminView: React.FC<{
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onNotify }) => {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permDefs, setPermDefs] = useState<PermDef[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [activeTab, setActiveTab] = useState<'users' | 'roles' | 'audit'>('users');
  const [seedModalOpen, setSeedModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [uRes, lRes] = await Promise.all([
        apiFetch<{
          users: UserRow[];
          roles: RoleRow[];
          allPermissionDefs: PermDef[];
        }>('/api/admin/users'),
        apiFetch<AuditRow[]>('/api/admin/audit-logs'),
      ]);
      setUsers(uRes.users);
      setRoles(uRes.roles);
      setPermDefs(uRes.allPermissionDefs);
      setLogs(lRes);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUserChange = async (
    id: number,
    patch: { role?: RoleKey; isActive?: boolean }
  ) => {
    try {
      await apiFetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onNotify('تم تحديث بيانات المستخدم بنجاح.');
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  const toggleRolePermission = async (roleRow: RoleRow, permKey: string) => {
    const exists = roleRow.permissions.includes(permKey);
    const nextPerms = exists
      ? roleRow.permissions.filter((p) => p !== permKey)
      : [...roleRow.permissions, permKey];
    try {
      await apiFetch(`/api/admin/roles/${roleRow.role}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: nextPerms }),
      });
      onNotify(`تم تحديث صلاحيات دور "${roleRow.labelAr}".`);
      load();
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  };

  const handleSeedSample = async () => {
    try {
      const res = await apiFetch<{ productsCount: number }>(
        '/api/admin/seed-sample',
        { method: 'POST' }
      );
      onNotify(
        `تمت إضافة ${res.productsCount} منتجات تجريبية اختيارية وحركات اختبار.`
      );
      setSeedModalOpen(false);
    } catch (err: any) {
      onNotify(err.message, 'error');
      setSeedModalOpen(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Shield className="h-5 w-5 text-slate-700" />
            الإدارة والصلاحيات وسجل التدقيق
          </h2>
          <p className="text-sm text-slate-500">
            إدارة أدوار المستخدمين وتخصيص صلاحيات كل دور ومتابعة سجل التعديلات
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSeedModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Database className="h-4 w-4" />
          إضافة بيانات تجريبية اختيارية (للاختبار فقط)
        </button>
      </div>

      <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 text-xs font-bold rounded-lg ${
            activeTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          المستخدمون ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`px-4 py-2 text-xs font-bold rounded-lg ${
            activeTab === 'roles' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          صلاحيات الأدوار
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 text-xs font-bold rounded-lg ${
            activeTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          سجل التدقيق ({logs.length})
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">جاري التحميل...</div>
      ) : activeTab === 'users' ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right font-semibold">الاسم</th>
                  <th className="py-3 px-4 text-right font-semibold">البريد الإلكتروني</th>
                  <th className="py-3 px-4 text-right font-semibold">الدور الوظيفي</th>
                  <th className="py-3 px-4 text-center font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                      <Users className="h-4 w-4 text-slate-400" />
                      {u.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">
                      {u.email}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleUserChange(u.id, {
                            role: e.target.value as RoleKey,
                          })
                        }
                        className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs bg-white font-semibold"
                      >
                        <option value="admin">مدير</option>
                        <option value="sales">موظف مبيعات</option>
                        <option value="warehouse">موظف مخزن</option>
                        <option value="accountant">محاسب</option>
                        <option value="viewer">مشاهد (قراءة فقط)</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          handleUserChange(u.id, { isActive: !u.isActive })
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {u.isActive ? 'نشط' : 'معطل'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'roles' ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="py-3 px-4 text-right font-bold">الصلاحية</th>
                  {roles.map((r) => (
                    <th key={r.role} className="py-3 px-3 text-center font-bold">
                      {r.labelAr}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {permDefs.map((p) => (
                  <tr key={p.key} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      <span className="text-slate-400 ml-1.5">{p.group} ·</span>
                      {p.label}
                    </td>
                    {roles.map((r) => (
                      <td key={r.role} className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={r.permissions.includes(p.key)}
                          disabled={r.role === 'admin' && p.key === 'admin:users'}
                          onChange={() => toggleRolePermission(r, p.key)}
                          className="h-4 w-4 rounded cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-right">الوقت</th>
                  <th className="py-3 px-4 text-right">المستخدم</th>
                  <th className="py-3 px-4 text-right">الإجراء</th>
                  <th className="py-3 px-4 text-right">الكيان</th>
                  <th className="py-3 px-4 text-right">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString('ar-EG')}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {l.actorName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {l.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">
                      {l.entityType} #{l.entityId}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 max-w-md truncate">
                      {JSON.stringify(l.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={seedModalOpen}
        title="إضافة بيانات تجريبية اختيارية"
        description="تُضاف هذه البيانات فقط إذا كانت قاعدة البيانات فارغة تمامًا حتى لا تختلط مع بياناتك الحقيقية."
        confirmLabel="إضافة البيانات التجريبية"
        onConfirm={handleSeedSample}
        onCancel={() => setSeedModalOpen(false)}
      />
    </div>
  );
};
