import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_CONFIG,
  PermissionKey,
  RoleKey,
} from './permissions';
import {
  computeStockStatus,
  extractShortCode,
  matchesProductQuery,
} from './inventory-math';

export type SaleStatus = 'مسودة' | 'مكتملة' | 'مرتجع' | 'ملغاة';
export type LiveOrderStatus =
  | 'جديد'
  | 'تم الدفع'
  | 'في الانتظار'
  | 'مكتمل'
  | 'مرتجع'
  | 'ملغى';
export type FulfillmentStatus =
  | 'جاهز'
  | 'تم التغليف'
  | 'تم الشحن'
  | 'تم التسليم'
  | 'مشكلة';

export interface AppUserContext {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: RoleKey;
  isActive: boolean;
  permissions: string[];
}

export interface ProductDoc {
  id: number;
  code: string;
  shortCode: string;
  name: string;
  category: string;
  supplier: string;
  lastPurchasePrice: number;
  sellingPrice: number;
  openingStock: number;
  reorderLevel: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductWithStock extends ProductDoc {
  purchasedQty: number;
  completedSalesQty: number;
  livePaidQty: number;
  returnedQty: number;
  currentStock: number;
  inventoryValue: number;
  unitProfit: number;
  stockStatus: 'متوفر' | 'منخفض' | 'نفد';
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'ahmedyassinygy@gmail.com';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : '';
  const finalStr = s || fallback;
  return finalStr.slice(0, maxLen);
}

function toMoney(val: unknown, fallback = 0): number {
  const n = Number(val ?? fallback);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Number(n.toFixed(2));
}

function toNonNegInt(val: unknown, fallback = 0): number {
  const n = Number(val ?? fallback);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n);
}

function toPosInt(val: unknown, fieldLabel: string): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`قيمة ${fieldLabel} يجب أن تكون رقمًا صحيحًا أكبر من صفر.`);
  }
  return n;
}

function requireFirebaseUser(): User {
  const u = auth.currentUser;
  if (!u) {
    throw new Error('انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجددًا.');
  }
  return u;
}

function isFirestorePermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as any)?.code || '';
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

async function allocateCounterIds(
  counterName: string,
  count = 1
): Promise<number> {
  const ref = doc(db, 'counters', counterName);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists() ? Number(snap.data().nextId || 0) : 0;
      const startId = current + 1;
      const nextId = current + count;
      if (snap.exists()) {
        tx.update(ref, { nextId });
      } else {
        tx.set(ref, { nextId });
      }
      return startId;
    });
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `counters/${counterName}`);
    }
    throw err;
  }
}

export async function recordAudit(
  actor: { uid: string; name: string },
  action: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {}
): Promise<void> {
  try {
    const id = await allocateCounterIds('audit_logs', 1);
    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'audit_logs', String(id)), {
        id,
        actorUid: actor.uid,
        actorName: clampStr(actor.name, 120, 'مستخدم'),
        action: clampStr(action, 80, 'ACTION'),
        entityType: clampStr(entityType, 60, 'system'),
        entityId: clampStr(String(entityId), 64, '0'),
        details,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function getOrCreateAppUser(): Promise<AppUserContext> {
  const fbUser = requireFirebaseUser();
  const uid = fbUser.uid;
  const email = clampStr(fbUser.email, 200, 'user@example.com');
  const displayName = clampStr(
    fbUser.displayName,
    120,
    email.split('@')[0] || 'مستخدم'
  );

  try {
    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const data = existingSnap.data();
      if (data.isActive === false) {
        throw new Error('تم تعطيل هذا الحساب. تواصل مع المدير.');
      }
      if (data.email !== email || (fbUser.displayName && data.name !== displayName)) {
        await runTransaction(db, async (tx) => {
          tx.update(userRef, {
            email,
            name: displayName,
            updatedAt: serverTimestamp(),
          });
        });
      }
      const role = (data.role as RoleKey) || 'viewer';
      const roleSnap = await getDoc(doc(db, 'role_permissions', role));
      const permissions: string[] = roleSnap.exists()
        ? (roleSnap.data().permissions as string[])
        : DEFAULT_ROLE_CONFIG[role]?.permissions ?? [];

      return {
        id: Number(data.id),
        uid,
        email,
        name: displayName,
        role,
        isActive: true,
        permissions,
      };
    }

    // New user creation + seed role_permissions atomically if first user
    const createdUser = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'counters', 'users');
      const counterSnap = await tx.get(counterRef);
      const roleRefs = Object.keys(DEFAULT_ROLE_CONFIG).map((r) => ({
        role: r as RoleKey,
        ref: doc(db, 'role_permissions', r),
      }));
      const roleSnaps = await Promise.all(roleRefs.map((r) => tx.get(r.ref)));

      const isFirstUser = !counterSnap.exists();
      const isBootstrapped =
        email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified;
      const assignedRole: RoleKey =
        isFirstUser || isBootstrapped ? 'admin' : 'viewer';

      const nextId = isFirstUser
        ? 1
        : Number(counterSnap.data()?.nextId || 0) + 1;

      if (isFirstUser) {
        tx.set(counterRef, { nextId: 1 });
      } else {
        tx.update(counterRef, { nextId });
      }

      // Seed missing default roles
      roleRefs.forEach((entry, idx) => {
        if (!roleSnaps[idx].exists()) {
          const cfg = DEFAULT_ROLE_CONFIG[entry.role];
          tx.set(entry.ref, {
            role: entry.role,
            labelAr: cfg.labelAr,
            permissions: cfg.permissions,
            updatedAt: serverTimestamp(),
          });
        }
      });

      tx.set(userRef, {
        id: nextId,
        uid,
        email,
        name: displayName,
        role: assignedRole,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const assignedSnap = roleSnaps.find((_, i) => roleRefs[i].role === assignedRole);
      const permissions = assignedSnap?.exists()
        ? (assignedSnap.data().permissions as string[])
        : DEFAULT_ROLE_CONFIG[assignedRole].permissions;

      return {
        id: nextId,
        uid,
        email,
        name: displayName,
        role: assignedRole,
        isActive: true,
        permissions,
      };
    });

    return createdUser;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
    throw err;
  }
}

async function requireActiveActor(requiredPerm?: PermissionKey): Promise<AppUserContext> {
  const actor = await getOrCreateAppUser();
  if (requiredPerm && !actor.permissions.includes(requiredPerm)) {
    throw new Error('ليس لديك الصلاحية المطلوبة لتنفيذ هذا الإجراء.');
  }
  return actor;
}

async function fetchAllCollectionDocs<T = any>(
  colName: string,
  orderField = 'id',
  direction: 'asc' | 'desc' = 'desc'
): Promise<T[]> {
  try {
    const q = query(
      collection(db, colName),
      where('id', '>=', 1),
      orderBy(orderField, direction)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as T);
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
    throw err;
  }
}

export async function getProductsWithStock(filters?: {
  search?: string;
  category?: string;
  supplier?: string;
  stockStatus?: string;
  includeInactive?: boolean;
}): Promise<ProductWithStock[]> {
  await requireActiveActor();
  const [allProducts, allPurchases, allSales, allLive] = await Promise.all([
    fetchAllCollectionDocs<any>('products', 'id'),
    fetchAllCollectionDocs<any>('purchases', 'id'),
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('live_orders', 'id'),
  ]);

  const pMap = new Map<number, number>();
  for (const r of allPurchases) {
    pMap.set(r.productId, (pMap.get(r.productId) ?? 0) + Number(r.quantity || 0));
  }

  const sMap = new Map<number, { deducted: number; returned: number }>();
  for (const r of allSales) {
    const prev = sMap.get(r.productId) ?? { deducted: 0, returned: 0 };
    prev.deducted += Number(r.stockApplied || 0);
    if (r.status === 'مرتجع') prev.returned += Number(r.quantity || 0);
    sMap.set(r.productId, prev);
  }

  const lMap = new Map<number, { deducted: number; returned: number }>();
  for (const r of allLive) {
    const prev = lMap.get(r.productId) ?? { deducted: 0, returned: 0 };
    prev.deducted += Number(r.stockApplied || 0);
    if (r.status === 'مرتجع') prev.returned += Number(r.quantity || 0);
    lMap.set(r.productId, prev);
  }

  const enriched: ProductWithStock[] = allProducts.map((p) => {
    const purchasedQty = pMap.get(p.id) ?? 0;
    const saleAgg = sMap.get(p.id);
    const liveAgg = lMap.get(p.id);
    const completedSalesQty = saleAgg?.deducted ?? 0;
    const livePaidQty = liveAgg?.deducted ?? 0;
    const returnedQty = (saleAgg?.returned ?? 0) + (liveAgg?.returned ?? 0);

    const currentStock =
      Number(p.openingStock || 0) + purchasedQty - completedSalesQty - livePaidQty;
    const lastPurchasePrice = Number(p.lastPurchasePrice || 0);
    const sellingPrice = Number(p.sellingPrice || 0);
    const inventoryValue = Number((currentStock * lastPurchasePrice).toFixed(2));
    const unitProfit = Number((sellingPrice - lastPurchasePrice).toFixed(2));
    const stockStatus = computeStockStatus(currentStock, Number(p.reorderLevel || 0));

    return {
      id: Number(p.id),
      code: p.code,
      shortCode: p.shortCode,
      name: p.name,
      category: p.category,
      supplier: p.supplier,
      lastPurchasePrice,
      sellingPrice,
      openingStock: Number(p.openingStock || 0),
      reorderLevel: Number(p.reorderLevel || 0),
      isActive: Boolean(p.isActive),
      purchasedQty,
      completedSalesQty,
      livePaidQty,
      returnedQty,
      currentStock,
      inventoryValue,
      unitProfit,
      stockStatus,
      createdAt: tsToIso(p.createdAt),
      updatedAt: tsToIso(p.updatedAt),
    };
  });

  return enriched.filter((item) => {
    if (!filters?.includeInactive && !item.isActive) return false;
    if (filters?.search && !matchesProductQuery(item, filters.search)) {
      return false;
    }
    if (
      filters?.category &&
      filters.category !== 'الكل' &&
      item.category !== filters.category
    ) {
      return false;
    }
    if (
      filters?.supplier &&
      filters.supplier !== 'الكل' &&
      item.supplier !== filters.supplier
    ) {
      return false;
    }
    if (
      filters?.stockStatus &&
      filters.stockStatus !== 'الكل' &&
      item.stockStatus !== filters.stockStatus
    ) {
      return false;
    }
    return true;
  });
}

async function computeSingleProductStockFromDocs(productId: number): Promise<{
  product: any;
  currentStock: number;
}> {
  const prodSnap = await getDoc(doc(db, 'products', String(productId)));
  if (!prodSnap.exists()) {
    throw new Error('المنتج غير موجود.');
  }
  const product = prodSnap.data();

  const [pRows, sRows, lRows] = await Promise.all([
    fetchAllCollectionDocs<any>('purchases', 'id'),
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('live_orders', 'id'),
  ]);

  let purchased = 0;
  for (const d of pRows) {
    if (Number(d.productId) === productId) purchased += Number(d.quantity || 0);
  }
  let salesDeducted = 0;
  for (const d of sRows) {
    if (Number(d.productId) === productId) salesDeducted += Number(d.stockApplied || 0);
  }
  let liveDeducted = 0;
  for (const d of lRows) {
    if (Number(d.productId) === productId) liveDeducted += Number(d.stockApplied || 0);
  }

  const currentStock =
    Number(product.openingStock || 0) + purchased - salesDeducted - liveDeducted;
  return { product, currentStock };
}

export async function createProduct(input: {
  code?: string;
  name: string;
  category?: string;
  supplier?: string;
  lastPurchasePrice: number;
  sellingPrice: number;
  openingStock: number;
  reorderLevel: number;
}) {
  const actor = await requireActiveActor('products:write');
  const cleanName = clampStr(input.name, 200);
  if (!cleanName) throw new Error('اسم المنتج مطلوب.');

  const allProds = await fetchAllCollectionDocs<any>('products', 'id');
  let maxCodeNum = 0;
  for (const r of allProds) {
    const m = String(r.code || '').match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxCodeNum) maxCodeNum = n;
    }
  }

  let code = clampStr(input.code, 64);
  if (!code) {
    code = `ACC-${String(maxCodeNum + 1).padStart(4, '0')}`;
  }
  if (allProds.some((p) => String(p.code).toLowerCase() === code.toLowerCase())) {
    throw new Error(`كود المنتج ${code} مستخدم بالفعل.`);
  }
  const shortCode = clampStr(extractShortCode(code), 64, code);

  try {
    const id = await allocateCounterIds('products', 1);
    const payload = {
      id,
      code,
      shortCode,
      name: cleanName,
      category: clampStr(input.category, 100, 'عام'),
      supplier: clampStr(input.supplier, 120, 'غير محدد'),
      lastPurchasePrice: toMoney(input.lastPurchasePrice, 0),
      sellingPrice: toMoney(input.sellingPrice, 0),
      openingStock: toNonNegInt(input.openingStock, 0),
      reorderLevel: toNonNegInt(input.reorderLevel, 5),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'products', String(id)), payload);
    });
    await recordAudit(actor, 'CREATE_PRODUCT', 'product', id, {
      code,
      name: cleanName,
    });
    return payload;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, 'products');
    }
    throw new Error(err?.message || 'تعذر إضافة المنتج.');
  }
}

export async function updateProduct(
  id: number,
  input: {
    name?: string;
    category?: string;
    supplier?: string;
    lastPurchasePrice?: number;
    sellingPrice?: number;
    openingStock?: number;
    reorderLevel?: number;
    isActive?: boolean;
  }
) {
  const actor = await requireActiveActor('products:write');
  const prodId = toPosInt(id, 'معرف المنتج');
  const ref = doc(db, 'products', String(prodId));

  try {
    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('المنتج غير موجود.');
      }
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (input.name !== undefined) {
        const n = clampStr(input.name, 200);
        if (!n) throw new Error('اسم المنتج مطلوب.');
        updates.name = n;
      }
      if (input.category !== undefined) {
        updates.category = clampStr(input.category, 100, 'عام');
      }
      if (input.supplier !== undefined) {
        updates.supplier = clampStr(input.supplier, 120, 'غير محدد');
      }
      if (input.lastPurchasePrice !== undefined) {
        updates.lastPurchasePrice = toMoney(input.lastPurchasePrice, 0);
      }
      if (input.sellingPrice !== undefined) {
        updates.sellingPrice = toMoney(input.sellingPrice, 0);
      }
      if (input.openingStock !== undefined) {
        updates.openingStock = toNonNegInt(input.openingStock, 0);
      }
      if (input.reorderLevel !== undefined) {
        updates.reorderLevel = toNonNegInt(input.reorderLevel, 5);
      }
      if (input.isActive !== undefined) {
        updates.isActive = Boolean(input.isActive);
      }
      tx.update(ref, updates);
      return { ...snap.data(), ...updates };
    });

    await recordAudit(actor, 'UPDATE_PRODUCT', 'product', prodId, {
      name: input.name,
      isActive: input.isActive,
    });
    return updated;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${prodId}`);
    }
    throw new Error(err?.message || 'تعذر تحديث بيانات المنتج.');
  }
}

export async function deleteOrDeactivateProduct(id: number) {
  const actor = await requireActiveActor('products:write');
  const prodId = toPosInt(id, 'معرف المنتج');
  const ref = doc(db, 'products', String(prodId));

  try {
    const [pRows, sRows, lRows] = await Promise.all([
      fetchAllCollectionDocs<any>('purchases', 'id'),
      fetchAllCollectionDocs<any>('sales', 'id'),
      fetchAllCollectionDocs<any>('live_orders', 'id'),
    ]);
    const hasMovements =
      pRows.some((d) => Number(d.productId) === prodId) ||
      sRows.some((d) => Number(d.productId) === prodId) ||
      lRows.some((d) => Number(d.productId) === prodId);

    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('المنتج غير موجود.');
      const existing = snap.data();

      if (hasMovements) {
        tx.update(ref, { isActive: false, updatedAt: serverTimestamp() });
        return { action: 'deactivated', product: { ...existing, isActive: false } };
      } else {
        tx.delete(ref);
        return { action: 'deleted', product: existing };
      }
    });

    await recordAudit(
      actor,
      hasMovements ? 'DEACTIVATE_PRODUCT' : 'DELETE_PRODUCT',
      'product',
      prodId,
      hasMovements
        ? { reason: 'مرتبط بحركات مبيعات أو مشتريات' }
        : { code: result.product?.code }
    );

    return result;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, `products/${prodId}`);
    }
    throw new Error(err?.message || 'تعذر تنفيذ الإجراء على المنتج.');
  }
}

export async function listPurchases(filters?: {
  from?: string;
  to?: string;
  supplier?: string;
  productId?: number;
}) {
  await requireActiveActor('purchases:view');
  const [rows, prods] = await Promise.all([
    fetchAllCollectionDocs<any>('purchases', 'id'),
    fetchAllCollectionDocs<any>('products', 'id'),
  ]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));

  return rows
    .map((r) => {
      const prod = prodMap.get(Number(r.productId));
      return {
        ...r,
        productCode: prod?.code || '',
        productName: prod?.name || `#${r.productId}`,
        unitCost: Number(r.unitCost).toFixed(2),
        totalCost: Number(r.totalCost).toFixed(2),
        previousCost: Number(r.previousCost).toFixed(2),
        priceDiff: Number(r.priceDiff).toFixed(2),
        createdAt: tsToIso(r.createdAt),
      };
    })
    .filter((r) => {
      if (filters?.from && r.purchaseDate < filters.from) return false;
      if (filters?.to && r.purchaseDate > filters.to) return false;
      if (
        filters?.supplier &&
        filters.supplier !== 'الكل' &&
        r.supplier !== filters.supplier
      )
        return false;
      if (filters?.productId && r.productId !== filters.productId) return false;
      return true;
    });
}

export async function createPurchase(input: {
  purchaseDate: string;
  supplier: string;
  productId: number;
  quantity: number;
  unitCost: number;
  notes?: string;
}) {
  const actor = await requireActiveActor('purchases:write');
  const productId = toPosInt(input.productId, 'المنتج');
  const quantity = toPosInt(input.quantity, 'الكمية');
  const unitCost = toMoney(input.unitCost, 0);

  try {
    const allPurchases = await fetchAllCollectionDocs<any>('purchases', 'id');
    const hasPriorRow = allPurchases.some((p) => Number(p.productId) === productId);
    const id = await allocateCounterIds('purchases', 1);

    const created = await runTransaction(db, async (tx) => {
      const prodRef = doc(db, 'products', String(productId));
      const prodSnap = await tx.get(prodRef);
      if (!prodSnap.exists()) throw new Error('المنتج غير موجود.');
      const product = prodSnap.data();

      const previousCost = Number(product.lastPurchasePrice || 0);
      const totalCost = toMoney(quantity * unitCost);
      const hasPriorPurchase = hasPriorRow || previousCost > 0;
      const priceDiff = hasPriorPurchase
        ? Number((unitCost - previousCost).toFixed(2))
        : 0;

      let priceAlert = 'ثابت';
      if (!hasPriorPurchase) {
        priceAlert = 'أول شراء';
      } else if (priceDiff > 0) {
        priceAlert = 'زيادة عن السابق';
      } else if (priceDiff < 0) {
        priceAlert = 'انخفاض عن السابق';
      }

      const supplierName = clampStr(input.supplier, 120, product.supplier || 'غير محدد');
      const docData = {
        id,
        purchaseDate: clampStr(
          input.purchaseDate,
          20,
          new Date().toISOString().slice(0, 10)
        ),
        supplier: supplierName,
        productId,
        quantity,
        unitCost,
        totalCost,
        previousCost,
        priceDiff,
        priceAlert,
        notes: clampStr(input.notes, 500, ''),
        createdByUid: actor.uid,
        createdByName: clampStr(actor.name, 120, 'مستخدم'),
        createdAt: serverTimestamp(),
      };

      tx.set(doc(db, 'purchases', String(id)), docData);
      tx.update(prodRef, {
        lastPurchasePrice: unitCost,
        supplier: supplierName,
        updatedAt: serverTimestamp(),
      });

      return { ...docData, code: product.code };
    });

    await recordAudit(actor, 'CREATE_PURCHASE', 'purchase', id, {
      productId,
      code: created.code,
      quantity,
      unitCost,
      priceDiff: created.priceDiff,
      priceAlert: created.priceAlert,
    });

    return created;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, 'purchases');
    }
    throw new Error(err?.message || 'تعذر تسجيل عملية الشراء.');
  }
}

export async function listSales(filters?: {
  from?: string;
  to?: string;
  sellerName?: string;
  paymentMethod?: string;
  status?: string;
  productId?: number;
}) {
  await requireActiveActor('sales:view');
  const [rows, prods] = await Promise.all([
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('products', 'id'),
  ]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));

  return rows
    .map((r) => {
      const prod = prodMap.get(Number(r.productId));
      return {
        ...r,
        productCode: prod?.code || '',
        productName: prod?.name || `#${r.productId}`,
        listPrice: Number(r.listPrice).toFixed(2),
        actualPrice: Number(r.actualPrice).toFixed(2),
        totalAmount: Number(r.totalAmount).toFixed(2),
        unitCost: Number(r.unitCost).toFixed(2),
        profit: Number(r.profit).toFixed(2),
        createdAt: tsToIso(r.createdAt),
      };
    })
    .filter((r) => {
      if (filters?.from && r.saleDate < filters.from) return false;
      if (filters?.to && r.saleDate > filters.to) return false;
      if (
        filters?.sellerName &&
        filters.sellerName !== 'الكل' &&
        r.sellerName !== filters.sellerName
      )
        return false;
      if (
        filters?.paymentMethod &&
        filters.paymentMethod !== 'الكل' &&
        r.paymentMethod !== filters.paymentMethod
      )
        return false;
      if (
        filters?.status &&
        filters.status !== 'الكل' &&
        r.status !== filters.status
      )
        return false;
      if (filters?.productId && r.productId !== filters.productId) return false;
      return true;
    });
}

export async function createSale(input: {
  saleDate: string;
  sellerName: string;
  productId: number;
  quantity: number;
  actualPrice?: number;
  paymentMethod: string;
  status: SaleStatus;
  notes?: string;
}) {
  const actor = await requireActiveActor('sales:write');
  const productId = toPosInt(input.productId, 'المنتج');
  const quantity = toPosInt(input.quantity, 'الكمية');
  const validStatuses: SaleStatus[] = ['مسودة', 'مكتملة', 'مرتجع', 'ملغاة'];
  const status: SaleStatus = validStatuses.includes(input.status)
    ? input.status
    : 'مسودة';

  try {
    const { product, currentStock } = await computeSingleProductStockFromDocs(
      productId
    );
    if (!product.isActive) {
      throw new Error('هذا المنتج غير نشط حاليًا.');
    }

    const listPrice = Number(product.sellingPrice || 0);
    const actualPrice =
      input.actualPrice !== undefined ? toMoney(input.actualPrice) : listPrice;
    const unitCost = Number(product.lastPurchasePrice || 0);
    const totalAmount = toMoney(actualPrice * quantity);
    const profit = Number(((actualPrice - unitCost) * quantity).toFixed(2));
    const targetApplied = status === 'مكتملة' ? quantity : 0;

    if (targetApplied > currentStock) {
      throw new Error(
        `الرصيد الحالي غير كافٍ (${currentStock} متاح، المطلوب ${targetApplied}).`
      );
    }

    const id = await allocateCounterIds('sales', 1);
    const docData = {
      id,
      saleDate: clampStr(
        input.saleDate,
        20,
        new Date().toISOString().slice(0, 10)
      ),
      sellerName: clampStr(input.sellerName, 120, actor.name || 'بائع'),
      productId,
      quantity,
      listPrice,
      actualPrice,
      totalAmount,
      unitCost,
      profit,
      paymentMethod: clampStr(input.paymentMethod, 60, 'نقدي'),
      status,
      stockApplied: targetApplied,
      notes: clampStr(input.notes, 500, ''),
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'sales', String(id)), docData);
    });

    await recordAudit(actor, 'CREATE_SALE', 'sale', id, {
      code: product.code,
      quantity,
      status,
      totalAmount,
    });

    return docData;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, 'sales');
    }
    throw new Error(err?.message || 'تعذر تسجيل عملية البيع.');
  }
}

export async function updateSaleStatus(saleIdInput: number, newStatus: SaleStatus) {
  const actor = await requireActiveActor('sales:write');
  const saleId = toPosInt(saleIdInput, 'معرف البيع');
  const validStatuses: SaleStatus[] = ['مسودة', 'مكتملة', 'مرتجع', 'ملغاة'];
  if (!validStatuses.includes(newStatus)) {
    throw new Error('حالة البيع غير صالحة.');
  }

  try {
    const saleRef = doc(db, 'sales', String(saleId));
    const saleSnapPre = await getDoc(saleRef);
    if (!saleSnapPre.exists()) {
      throw new Error('عملية البيع غير موجودة.');
    }
    const preData = saleSnapPre.data();
    const { currentStock } = await computeSingleProductStockFromDocs(
      Number(preData.productId)
    );

    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(saleRef);
      if (!snap.exists()) throw new Error('عملية البيع غير موجودة.');
      const saleRow = snap.data();

      const nextApplied = newStatus === 'مكتملة' ? Number(saleRow.quantity) : 0;
      const delta = nextApplied - Number(saleRow.stockApplied || 0);

      if (delta > 0 && currentStock < delta) {
        throw new Error(
          `الرصيد الحالي غير كافٍ لإتمام البيع (${currentStock} متاح، المطلوب ${delta}).`
        );
      }

      tx.update(saleRef, {
        status: newStatus,
        stockApplied: nextApplied,
        updatedAt: serverTimestamp(),
      });

      return { fromStatus: saleRow.status, delta, updated: { ...saleRow, status: newStatus, stockApplied: nextApplied } };
    });

    await recordAudit(actor, 'UPDATE_SALE_STATUS', 'sale', saleId, {
      fromStatus: result.fromStatus,
      toStatus: newStatus,
      stockDelta: -result.delta,
    });

    return result.updated;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `sales/${saleId}`);
    }
    throw new Error(err?.message || 'تعذر تحديث حالة البيع.');
  }
}

function isLiveOrderStockDeducted(status: LiveOrderStatus): boolean {
  return status === 'تم الدفع' || status === 'مكتمل';
}

export async function listLiveOrders(filters?: {
  date?: string;
  status?: string;
  archived?: 'all' | 'active' | 'archived';
  customer?: string;
}) {
  await requireActiveActor('live:view');
  const [rows, prods] = await Promise.all([
    fetchAllCollectionDocs<any>('live_orders', 'id'),
    fetchAllCollectionDocs<any>('products', 'id'),
  ]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));

  return rows
    .map((r) => {
      const prod = prodMap.get(Number(r.productId));
      return {
        ...r,
        productCode: prod?.code || '',
        productShortCode: prod?.shortCode || '',
        productName: prod?.name || `#${r.productId}`,
        unitPrice: Number(r.unitPrice).toFixed(2),
        totalAmount: Number(r.totalAmount).toFixed(2),
        unitCost: Number(r.unitCost).toFixed(2),
        recordedAt: tsToIso(r.recordedAt),
      };
    })
    .filter((r) => {
      if (filters?.date && r.orderDate !== filters.date) return false;
      if (
        filters?.status &&
        filters.status !== 'الكل' &&
        r.status !== filters.status
      )
        return false;
      if (filters?.archived === 'active' && r.isArchived) return false;
      if (filters?.archived === 'archived' && !r.isArchived) return false;
      if (
        filters?.customer &&
        !String(r.customerName)
          .toLowerCase()
          .includes(filters.customer.trim().toLowerCase())
      )
        return false;
      return true;
    });
}

export async function createLiveOrder(input: {
  customerName: string;
  productId: number;
  quantity: number;
  status?: LiveOrderStatus;
  notes?: string;
  orderDate?: string;
}) {
  const actor = await requireActiveActor('live:write');
  const customerName = clampStr(input.customerName, 120);
  if (!customerName) throw new Error('اسم العميل مطلوب.');
  const productId = toPosInt(input.productId, 'المنتج');
  const quantity = toPosInt(input.quantity, 'الكمية');

  const validStatuses: LiveOrderStatus[] = [
    'جديد',
    'تم الدفع',
    'في الانتظار',
    'مكتمل',
    'مرتجع',
    'ملغى',
  ];
  const status: LiveOrderStatus =
    input.status && validStatuses.includes(input.status) ? input.status : 'جديد';

  try {
    const { product, currentStock } = await computeSingleProductStockFromDocs(
      productId
    );
    if (!product.isActive) {
      throw new Error('هذا المنتج غير نشط حاليًا.');
    }

    const targetApplied = isLiveOrderStockDeducted(status) ? quantity : 0;
    if (targetApplied > currentStock) {
      throw new Error(
        `الرصيد الحالي غير كافٍ (${currentStock} متاح، المطلوب ${targetApplied}).`
      );
    }

    const id = await allocateCounterIds('live_orders', 1);
    const orderNumber = `LIVE-${String(id).padStart(4, '0')}`;
    const unitPrice = Number(product.sellingPrice || 0);
    const unitCost = Number(product.lastPurchasePrice || 0);
    const totalAmount = toMoney(unitPrice * quantity);
    const orderDate = clampStr(
      input.orderDate,
      20,
      new Date().toISOString().slice(0, 10)
    );

    const docData = {
      id,
      orderNumber,
      orderDate,
      recordedAt: serverTimestamp(),
      customerName,
      productId,
      quantity,
      unitPrice,
      totalAmount,
      unitCost,
      status,
      stockApplied: targetApplied,
      fulfillmentStatus: 'جاهز' as FulfillmentStatus,
      fulfillmentNotes: '',
      isArchived: false,
      closingId: null,
      invoiceId: null,
      notes: clampStr(input.notes, 500, ''),
      createdByUid: actor.uid,
      createdByName: clampStr(actor.name, 120, 'مستخدم'),
      updatedAt: serverTimestamp(),
    };

    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'live_orders', String(id)), docData);
    });

    await recordAudit(actor, 'CREATE_LIVE_ORDER', 'live_order', id, {
      orderNumber,
      customerName,
      code: product.code,
      quantity,
      status,
    });

    return {
      ...docData,
      recordedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, 'live_orders');
    }
    throw new Error(err?.message || 'تعذر تسجيل طلب اللايف.');
  }
}

export async function updateLiveOrderStatus(
  orderIdInput: number,
  newStatus: LiveOrderStatus
) {
  const actor = await requireActiveActor('live:write');
  const orderId = toPosInt(orderIdInput, 'معرف الطلب');
  const validStatuses: LiveOrderStatus[] = [
    'جديد',
    'تم الدفع',
    'في الانتظار',
    'مكتمل',
    'مرتجع',
    'ملغى',
  ];
  if (!validStatuses.includes(newStatus)) {
    throw new Error('حالة الطلب غير صالحة.');
  }

  try {
    const orderRef = doc(db, 'live_orders', String(orderId));
    const preSnap = await getDoc(orderRef);
    if (!preSnap.exists()) throw new Error('طلب اللايف غير موجود.');
    const preOrder = preSnap.data();

    if (
      preOrder.invoiceId !== null &&
      preOrder.invoiceId !== undefined &&
      newStatus !== 'تم الدفع' &&
      newStatus !== 'مكتمل'
    ) {
      throw new Error('هذا الطلب مرتبط بفاتورة معتمدة ولا يمكن إلغاء دفعه.');
    }

    const { currentStock } = await computeSingleProductStockFromDocs(
      Number(preOrder.productId)
    );

    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('طلب اللايف غير موجود.');
      const order = snap.data();

      if (
        order.invoiceId !== null &&
        order.invoiceId !== undefined &&
        newStatus !== 'تم الدفع' &&
        newStatus !== 'مكتمل'
      ) {
        throw new Error('هذا الطلب مرتبط بفاتورة معتمدة ولا يمكن إلغاء دفعه.');
      }

      const nextApplied = isLiveOrderStockDeducted(newStatus)
        ? Number(order.quantity)
        : 0;
      const delta = nextApplied - Number(order.stockApplied || 0);

      if (delta > 0 && currentStock < delta) {
        throw new Error(
          `الرصيد الحالي غير كافٍ لتأكيد الدفع (${currentStock} متاح، المطلوب ${delta}).`
        );
      }

      tx.update(orderRef, {
        status: newStatus,
        stockApplied: nextApplied,
        updatedAt: serverTimestamp(),
      });

      return { order, delta };
    });

    await recordAudit(actor, 'UPDATE_LIVE_STATUS', 'live_order', orderId, {
      orderNumber: result.order.orderNumber,
      fromStatus: result.order.status,
      toStatus: newStatus,
      stockDelta: -result.delta,
    });

    return { ...result.order, status: newStatus };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `live_orders/${orderId}`);
    }
    throw new Error(err?.message || 'تعذر تحديث حالة الطلب.');
  }
}

export async function closeLiveDay(closingDateInput: string, notesInput = '') {
  const actor = await requireActiveActor('live:close_day');
  const closingDate = clampStr(
    closingDateInput,
    20,
    new Date().toISOString().slice(0, 10)
  );

  try {
    const [allClosings, allOrders] = await Promise.all([
      fetchAllCollectionDocs<any>('live_closings', 'id'),
      fetchAllCollectionDocs<any>('live_orders', 'id'),
    ]);

    const isAlreadyClosed = allClosings.some((c) => c.closingDate === closingDate);
    if (isAlreadyClosed && !actor.permissions.includes('live:reopen_day')) {
      throw new Error(
        `تم إغلاق يوم اللايف (${closingDate}) مسبقًا. إعادة الإغلاق متاحة بصلاحية المدير فقط.`
      );
    }

    const dayOrders = allOrders.filter(
      (o) => o.orderDate === closingDate && !o.isArchived
    );
    const paidOrCompleted = dayOrders.filter(
      (o) => o.status === 'تم الدفع' || o.status === 'مكتمل'
    );
    const unpaidPending = dayOrders.filter(
      (o) => o.status === 'جديد' || o.status === 'في الانتظار'
    );
    const totalPaidAmount = toMoney(
      paidOrCompleted.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0)
    );

    const closingId = await allocateCounterIds('live_closings', 1);
    const closingDoc = {
      id: closingId,
      closingDate,
      closedAt: serverTimestamp(),
      closedByUid: actor.uid,
      closedByName: clampStr(actor.name, 120, 'مستخدم'),
      paidOrdersCount: paidOrCompleted.length,
      pendingOrdersCount: unpaidPending.length,
      totalPaidAmount,
      isOverride: isAlreadyClosed,
      notes: clampStr(notesInput, 500, ''),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'live_closings', String(closingId)), closingDoc);
    for (const o of paidOrCompleted) {
      batch.update(doc(db, 'live_orders', String(o.id)), {
        isArchived: true,
        closingId,
        updatedAt: serverTimestamp(),
      });
    }
    for (const o of unpaidPending) {
      batch.update(doc(db, 'live_orders', String(o.id)), {
        status: 'في الانتظار',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await recordAudit(actor, 'CLOSE_LIVE_DAY', 'live_closing', closingId, {
      closingDate,
      paidOrdersCount: paidOrCompleted.length,
      pendingOrdersCount: unpaidPending.length,
      totalPaidAmount,
      isOverride: isAlreadyClosed,
    });

    return {
      ...closingDoc,
      closedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'live_closings');
    }
    throw new Error(err?.message || 'تعذر تنفيذ إغلاق يوم اللايف.');
  }
}

export async function listClosings() {
  await requireActiveActor('live:view');
  const rows = await fetchAllCollectionDocs<any>('live_closings', 'id');
  return rows.map((r) => ({
    ...r,
    totalPaidAmount: Number(r.totalPaidAmount).toFixed(2),
    closedAt: tsToIso(r.closedAt),
  }));
}

export async function listShippingOrders(filters?: {
  fulfillmentStatus?: string;
  date?: string;
  customer?: string;
}) {
  await requireActiveActor('shipping:view');
  const [rows, prods] = await Promise.all([
    fetchAllCollectionDocs<any>('live_orders', 'id'),
    fetchAllCollectionDocs<any>('products', 'id'),
  ]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));

  return rows
    .filter((r) => r.status === 'تم الدفع' || r.status === 'مكتمل')
    .map((r) => {
      const prod = prodMap.get(Number(r.productId));
      return {
        ...r,
        productCode: prod?.code || '',
        productName: prod?.name || `#${r.productId}`,
        unitPrice: Number(r.unitPrice).toFixed(2),
        totalAmount: Number(r.totalAmount).toFixed(2),
        recordedAt: tsToIso(r.recordedAt),
      };
    })
    .filter((r) => {
      if (
        filters?.fulfillmentStatus &&
        filters.fulfillmentStatus !== 'الكل' &&
        r.fulfillmentStatus !== filters.fulfillmentStatus
      )
        return false;
      if (filters?.date && r.orderDate !== filters.date) return false;
      if (
        filters?.customer &&
        !String(r.customerName)
          .toLowerCase()
          .includes(filters.customer.trim().toLowerCase())
      )
        return false;
      return true;
    });
}

export async function updateFulfillment(
  orderIdInput: number,
  fulfillmentStatus: FulfillmentStatus,
  fulfillmentNotes: string
) {
  const actor = await requireActiveActor('shipping:write');
  const orderId = toPosInt(orderIdInput, 'معرف الطلب');
  const valid: FulfillmentStatus[] = [
    'جاهز',
    'تم التغليف',
    'تم الشحن',
    'تم التسليم',
    'مشكلة',
  ];
  if (!valid.includes(fulfillmentStatus)) {
    throw new Error('حالة التجهيز غير صالحة.');
  }

  const ref = doc(db, 'live_orders', String(orderId));
  try {
    const order = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('الطلب غير موجود.');
      tx.update(ref, {
        fulfillmentStatus,
        fulfillmentNotes: clampStr(fulfillmentNotes, 500, ''),
        updatedAt: serverTimestamp(),
      });
      return snap.data();
    });

    await recordAudit(actor, 'UPDATE_FULFILLMENT', 'live_order', orderId, {
      orderNumber: order.orderNumber,
      fulfillmentStatus,
    });

    return { ...order, fulfillmentStatus };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `live_orders/${orderId}`);
    }
    throw new Error(err?.message || 'تعذر تحديث حالة التجهيز.');
  }
}

export async function getPaidOrdersForCustomer(
  customerName: string,
  orderNumber?: string
) {
  await requireActiveActor('invoices:view');
  const [rows, prods] = await Promise.all([
    fetchAllCollectionDocs<any>('live_orders', 'id'),
    fetchAllCollectionDocs<any>('products', 'id'),
  ]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));
  const cQuery = customerName.trim().toLowerCase();
  const oQuery = orderNumber?.trim().toLowerCase() || '';

  return rows
    .filter((r) => r.status === 'تم الدفع')
    .map((r) => {
      const prod = prodMap.get(Number(r.productId));
      return {
        id: Number(r.id),
        orderNumber: r.orderNumber,
        orderDate: r.orderDate,
        customerName: r.customerName,
        productId: Number(r.productId),
        productCode: prod?.code || '',
        productName: prod?.name || `#${r.productId}`,
        quantity: Number(r.quantity),
        unitPrice: Number(r.unitPrice).toFixed(2),
        totalAmount: Number(r.totalAmount).toFixed(2),
        status: r.status,
        invoiceId: r.invoiceId ?? null,
      };
    })
    .filter((r) => {
      if (cQuery && !r.customerName.toLowerCase().includes(cQuery)) return false;
      if (oQuery && !r.orderNumber.toLowerCase().includes(oQuery)) return false;
      return true;
    });
}

export async function listInvoices() {
  await requireActiveActor('invoices:view');
  const [allInvoices, allItems] = await Promise.all([
    fetchAllCollectionDocs<any>('invoices', 'id'),
    fetchAllCollectionDocs<any>('invoice_items', 'id'),
  ]);

  const byInvoice = new Map<number, any[]>();
  for (const item of allItems) {
    const list = byInvoice.get(Number(item.invoiceId)) || [];
    list.push(item);
    byInvoice.set(Number(item.invoiceId), list);
  }

  return allInvoices.map((inv) => ({
    ...inv,
    subtotal: Number(inv.subtotal),
    discount: Number(inv.discount),
    shippingCost: Number(inv.shippingCost),
    finalTotal: Number(inv.finalTotal),
    createdAt: tsToIso(inv.createdAt),
    items: (byInvoice.get(Number(inv.id)) || []).map((it) => ({
      ...it,
      unitPrice: Number(it.unitPrice),
      lineTotal: Number(it.lineTotal),
    })),
  }));
}

export async function createInvoice(input: {
  customerName: string;
  liveOrderIds: number[];
  discount: number;
  shippingCost: number;
  notes?: string;
}) {
  const actor = await requireActiveActor('invoices:write');
  const customerName = clampStr(input.customerName, 120);
  if (!customerName) throw new Error('اسم العميل مطلوب.');
  if (!Array.isArray(input.liveOrderIds) || !input.liveOrderIds.length) {
    throw new Error('اختر طلبًا مدفوعًا واحدًا على الأقل لإنشاء الفاتورة.');
  }

  const orderIds = input.liveOrderIds.map((id) => toPosInt(id, 'معرف الطلب'));

  try {
    const prods = await fetchAllCollectionDocs<any>('products', 'id');
    const prodMap = new Map(prods.map((p) => [Number(p.id), p]));

    const invoiceId = await allocateCounterIds('invoices', 1);
    const firstItemId = await allocateCounterIds('invoice_items', orderIds.length);
    const invoiceNumber = `INV-${String(invoiceId).padStart(4, '0')}`;

    const created = await runTransaction(db, async (tx) => {
      const orderSnaps = await Promise.all(
        orderIds.map((id) => tx.get(doc(db, 'live_orders', String(id))))
      );

      const selectedOrders = orderSnaps.map((snap) => {
        if (!snap.exists()) throw new Error('بعض الطلبات المحددة غير موجودة.');
        return snap.data();
      });

      for (const order of selectedOrders) {
        if (order.status !== 'تم الدفع') {
          throw new Error(
            `الطلب ${order.orderNumber} حالته "${order.status}" وليس "تم الدفع".`
          );
        }
        if (order.invoiceId !== null && order.invoiceId !== undefined) {
          throw new Error(`الطلب ${order.orderNumber} مُصدر له فاتورة مسبقًا.`);
        }
      }

      const subtotal = toMoney(
        selectedOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
      );
      const discount = toMoney(input.discount, 0);
      const shippingCost = toMoney(input.shippingCost, 0);
      const finalTotal = Math.max(0, toMoney(subtotal - discount + shippingCost));

      const invDoc = {
        id: invoiceId,
        invoiceNumber,
        customerName,
        subtotal,
        discount,
        shippingCost,
        finalTotal,
        isLocked: true,
        notes: clampStr(input.notes, 500, ''),
        createdByUid: actor.uid,
        createdByName: clampStr(actor.name, 120, 'مستخدم'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'invoices', String(invoiceId)), invDoc);

      selectedOrders.forEach((order, idx) => {
        const itemId = firstItemId + idx;
        const prod = prodMap.get(Number(order.productId));
        tx.set(doc(db, 'invoice_items', String(itemId)), {
          id: itemId,
          invoiceId,
          liveOrderId: Number(order.id),
          productId: Number(order.productId),
          productCode: clampStr(prod?.code, 64, `#${order.productId}`),
          productName: clampStr(prod?.name, 200, `#${order.productId}`),
          quantity: Number(order.quantity),
          unitPrice: toMoney(order.unitPrice),
          lineTotal: toMoney(order.totalAmount),
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
        });

        tx.update(doc(db, 'live_orders', String(order.id)), {
          invoiceId,
          updatedAt: serverTimestamp(),
        });
      });

      return invDoc;
    });

    await recordAudit(actor, 'CREATE_INVOICE', 'invoice', invoiceId, {
      invoiceNumber,
      customerName,
      finalTotal: created.finalTotal,
      orderCount: orderIds.length,
    });

    return {
      ...created,
      createdAt: new Date().toISOString(),
    };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, 'invoices');
    }
    throw new Error(err?.message || 'تعذر إنشاء الفاتورة.');
  }
}

export async function updateInvoiceAdmin(
  invoiceIdInput: number,
  input: { discount: number; shippingCost: number; notes?: string }
) {
  const actor = await requireActiveActor('invoices:unlock');
  const invoiceId = toPosInt(invoiceIdInput, 'معرف الفاتورة');
  const ref = doc(db, 'invoices', String(invoiceId));

  try {
    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('الفاتورة غير موجودة.');
      const existing = snap.data();

      const subtotal = Number(existing.subtotal || 0);
      const discount = toMoney(input.discount, 0);
      const shippingCost = toMoney(input.shippingCost, 0);
      const finalTotal = Math.max(0, toMoney(subtotal - discount + shippingCost));
      const notes =
        input.notes !== undefined
          ? clampStr(input.notes, 500, '')
          : existing.notes || '';

      tx.update(ref, {
        discount,
        shippingCost,
        finalTotal,
        notes,
        updatedAt: serverTimestamp(),
      });

      return {
        ...existing,
        invoiceNumber: String(existing.invoiceNumber || ''),
        discount,
        shippingCost,
        finalTotal,
        notes,
      };
    });

    await recordAudit(actor, 'ADMIN_EDIT_INVOICE', 'invoice', invoiceId, {
      invoiceNumber: updated.invoiceNumber,
      discount: updated.discount,
      shippingCost: updated.shippingCost,
      finalTotal: updated.finalTotal,
    });

    return updated;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoiceId}`);
    }
    throw new Error(err?.message || 'تعذر تعديل الفاتورة.');
  }
}

export async function quickSearchProductDetails(searchQuery: string) {
  await requireActiveActor('search:view');
  const all = await getProductsWithStock({ includeInactive: true });
  const matches = all.filter((p) => matchesProductQuery(p, searchQuery)).slice(0, 15);
  if (!matches.length) return [];

  const [allSales, allPurchases] = await Promise.all([
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('purchases', 'id'),
  ]);

  return matches.map((p) => ({
    product: p,
    recentSales: allSales
      .filter((s) => Number(s.productId) === p.id)
      .slice(0, 5)
      .map((s) => ({ ...s, createdAt: tsToIso(s.createdAt) })),
    recentPurchases: allPurchases
      .filter((pu) => Number(pu.productId) === p.id)
      .slice(0, 5)
      .map((pu) => ({ ...pu, createdAt: tsToIso(pu.createdAt) })),
  }));
}

export async function getDashboardSummary() {
  await requireActiveActor('dashboard:view');
  const [allProducts, allPurchases, allSales, allLive] = await Promise.all([
    getProductsWithStock({ includeInactive: false }),
    fetchAllCollectionDocs<any>('purchases', 'id'),
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('live_orders', 'id'),
  ]);

  const totalProducts = allProducts.length;
  const totalInventoryValue = Number(
    allProducts.reduce((s, p) => s + Math.max(0, p.inventoryValue), 0).toFixed(2)
  );
  const completedSales = allSales.filter((s) => s.status === 'مكتملة');
  const paidLive = allLive.filter(
    (o) => o.status === 'تم الدفع' || o.status === 'مكتمل'
  );

  const totalSalesRevenue = Number(
    (
      completedSales.reduce((s, r) => s + Number(r.totalAmount || 0), 0) +
      paidLive.reduce((s, r) => s + Number(r.totalAmount || 0), 0)
    ).toFixed(2)
  );
  const totalPurchasesAmount = Number(
    allPurchases.reduce((s, p) => s + Number(p.totalCost || 0), 0).toFixed(2)
  );
  const salesProfit = Number(
    (
      completedSales.reduce((s, r) => s + Number(r.profit || 0), 0) +
      paidLive.reduce(
        (s, r) =>
          s + (Number(r.unitPrice || 0) - Number(r.unitCost || 0)) * Number(r.quantity || 0),
        0
      )
    ).toFixed(2)
  );

  const openOrdersCount = allLive.filter(
    (o) => o.status === 'جديد' || o.status === 'في الانتظار'
  ).length;
  const paidOrdersCount = allLive.filter((o) => o.status === 'تم الدفع').length;
  const readyForShippingCount = allLive.filter(
    (o) =>
      (o.status === 'تم الدفع' || o.status === 'مكتمل') &&
      o.fulfillmentStatus === 'جاهز'
  ).length;

  const lowStockAlerts = allProducts.filter(
    (p) => p.stockStatus === 'منخفض' || p.stockStatus === 'نفد'
  );

  const productCodeMap = new Map(
    allProducts.map((p) => [p.id, { code: p.code, name: p.name }])
  );
  const priceIncreaseAlerts = allPurchases
    .filter((p) => Number(p.priceDiff || 0) > 0)
    .slice(0, 10)
    .map((p) => ({
      id: Number(p.id),
      purchaseDate: p.purchaseDate,
      productName: productCodeMap.get(Number(p.productId))?.name || `#${p.productId}`,
      productCode: productCodeMap.get(Number(p.productId))?.code || '',
      previousCost: Number(p.previousCost),
      unitCost: Number(p.unitCost),
      priceDiff: Number(p.priceDiff),
    }));

  const today = new Date().toISOString().slice(0, 10);
  const d7 = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const d30 = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

  const sumPeriod = (fromDate: string) => {
    const sRev = completedSales
      .filter((r) => r.saleDate >= fromDate)
      .reduce((a, b) => a + Number(b.totalAmount || 0), 0);
    const lRev = paidLive
      .filter((r) => r.orderDate >= fromDate)
      .reduce((a, b) => a + Number(b.totalAmount || 0), 0);
    const pCost = allPurchases
      .filter((r) => r.purchaseDate >= fromDate)
      .reduce((a, b) => a + Number(b.totalCost || 0), 0);
    const orders = allLive.filter((r) => r.orderDate >= fromDate).length;
    return {
      revenue: Number((sRev + lRev).toFixed(2)),
      purchases: Number(pCost.toFixed(2)),
      orders,
    };
  };

  const dailySeries: { date: string; sales: number; purchases: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const daySales =
      completedSales
        .filter((r) => r.saleDate === dt)
        .reduce((a, b) => a + Number(b.totalAmount || 0), 0) +
      paidLive
        .filter((r) => r.orderDate === dt)
        .reduce((a, b) => a + Number(b.totalAmount || 0), 0);
    const dayPurchases = allPurchases
      .filter((r) => r.purchaseDate === dt)
      .reduce((a, b) => a + Number(b.totalCost || 0), 0);
    dailySeries.push({
      date: dt,
      sales: Number(daySales.toFixed(2)),
      purchases: Number(dayPurchases.toFixed(2)),
    });
  }

  return {
    totalProducts,
    totalInventoryValue,
    totalSalesRevenue,
    totalPurchasesAmount,
    salesProfit,
    openOrdersCount,
    paidOrdersCount,
    readyForShippingCount,
    lowStockAlerts,
    priceIncreaseAlerts,
    periods: {
      daily: sumPeriod(today),
      weekly: sumPeriod(d7),
      monthly: sumPeriod(d30),
    },
    dailySeries,
  };
}

export async function getProductMovementReport(productIdInput: number) {
  await requireActiveActor('reports:view');
  const productId = toPosInt(productIdInput, 'معرف المنتج');

  const prodSnap = await getDoc(doc(db, 'products', String(productId)));
  if (!prodSnap.exists()) throw new Error('المنتج غير موجود.');
  const product = prodSnap.data();

  const [allPurchases, allSales, allLive] = await Promise.all([
    fetchAllCollectionDocs<any>('purchases', 'id'),
    fetchAllCollectionDocs<any>('sales', 'id'),
    fetchAllCollectionDocs<any>('live_orders', 'id'),
  ]);

  const pRows = allPurchases.filter((d) => Number(d.productId) === productId);
  const sRows = allSales.filter((d) => Number(d.productId) === productId);
  const lRows = allLive.filter((d) => Number(d.productId) === productId);

  return {
    product,
    movements: [
      ...pRows.map((p) => ({
        type: 'شراء',
        date: p.purchaseDate,
        ref: `شراء #${p.id}`,
        party: p.supplier,
        qtyDelta: Number(p.quantity),
        unitPrice: Number(p.unitCost),
        total: Number(p.totalCost),
        status: p.priceAlert,
      })),
      ...sRows.map((s) => ({
        type: 'بيع',
        date: s.saleDate,
        ref: `بيع #${s.id}`,
        party: s.sellerName,
        qtyDelta: s.status === 'مكتملة' ? -Number(s.quantity) : 0,
        unitPrice: Number(s.actualPrice),
        total: Number(s.totalAmount),
        status: s.status,
      })),
      ...lRows.map((l) => ({
        type: 'لايف',
        date: l.orderDate,
        ref: l.orderNumber,
        party: l.customerName,
        qtyDelta:
          l.status === 'تم الدفع' || l.status === 'مكتمل'
            ? -Number(l.quantity)
            : 0,
        unitPrice: Number(l.unitPrice),
        total: Number(l.totalAmount),
        status: l.status,
      })),
    ].sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

export async function executeExcelImport(input: {
  mode: 'append' | 'replace';
  confirmReplace?: boolean;
  rows: {
    code?: string;
    name: string;
    category?: string;
    supplier?: string;
    lastPurchasePrice: number;
    sellingPrice: number;
    openingStock: number;
    reorderLevel: number;
  }[];
}) {
  const actor = await requireActiveActor('import:execute');
  if (input.mode !== 'append' && input.mode !== 'replace') {
    throw new Error('وضع الاستيراد غير صالح.');
  }
  if (!Array.isArray(input.rows) || !input.rows.length) {
    throw new Error('لا توجد صفوف صالحة للاستيراد.');
  }
  if (input.mode === 'replace' && !input.confirmReplace) {
    throw new Error('يتطلب وضع الاستبدال تأكيدًا صريحًا قبل التنفيذ.');
  }

  try {
    const existingProds = await fetchAllCollectionDocs<any>('products', 'id');
    const snapshot = existingProds.slice(0, 2000).map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      category: p.category,
      supplier: p.supplier,
      lastPurchasePrice: p.lastPurchasePrice,
      sellingPrice: p.sellingPrice,
      openingStock: p.openingStock,
      reorderLevel: p.reorderLevel,
      isActive: p.isActive,
    }));

    const backupId = await allocateCounterIds('import_backups', 1);
    await runTransaction(db, async (tx) => {
      tx.set(doc(db, 'import_backups', String(backupId)), {
        id: backupId,
        createdByUid: actor.uid,
        createdByName: clampStr(actor.name, 120, 'مستخدم'),
        mode: input.mode,
        rowCount: snapshot.length,
        snapshotJson: snapshot,
        createdAt: serverTimestamp(),
      });
    });

    const codeMap = new Map<string, any>();
    let maxCodeNum = 0;
    for (const p of existingProds) {
      codeMap.set(String(p.code), p);
      const m = String(p.code || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxCodeNum) maxCodeNum = n;
      }
    }

    const toInsert: any[] = [];
    const toUpdate: { id: number; data: any }[] = [];
    let skipped = 0;

    for (const row of input.rows) {
      const cleanName = clampStr(row.name, 200);
      if (!cleanName) {
        skipped++;
        continue;
      }
      let code = clampStr(row.code, 64);
      if (!code) {
        maxCodeNum += 1;
        code = `ACC-${String(maxCodeNum).padStart(4, '0')}`;
      }
      const shortCode = clampStr(extractShortCode(code), 64, code);
      const existing = codeMap.get(code);

      if (existing) {
        if (input.mode === 'replace') {
          toUpdate.push({
            id: Number(existing.id),
            data: {
              name: cleanName,
              shortCode,
              category: clampStr(row.category, 100, 'عام'),
              supplier: clampStr(row.supplier, 120, 'غير محدد'),
              lastPurchasePrice: toMoney(row.lastPurchasePrice, 0),
              sellingPrice: toMoney(row.sellingPrice, 0),
              openingStock: toNonNegInt(row.openingStock, 0),
              reorderLevel: toNonNegInt(row.reorderLevel, 5),
              isActive: true,
              updatedAt: serverTimestamp(),
            },
          });
        } else {
          skipped++;
        }
      } else {
        const prodObj = {
          code,
          shortCode,
          name: cleanName,
          category: clampStr(row.category, 100, 'عام'),
          supplier: clampStr(row.supplier, 120, 'غير محدد'),
          lastPurchasePrice: toMoney(row.lastPurchasePrice, 0),
          sellingPrice: toMoney(row.sellingPrice, 0),
          openingStock: toNonNegInt(row.openingStock, 0),
          reorderLevel: toNonNegInt(row.reorderLevel, 5),
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        codeMap.set(code, prodObj);
        toInsert.push(prodObj);
      }
    }

    const firstInsertId = toInsert.length
      ? await allocateCounterIds('products', toInsert.length)
      : 0;

    const ops: (() => { type: 'set' | 'update'; id: number; data: any })[] = [];

    if (input.mode === 'replace') {
      const updatedIds = new Set(toUpdate.map((u) => u.id));
      for (const p of existingProds) {
        if (!updatedIds.has(Number(p.id)) && p.isActive) {
          ops.push(() => ({
            type: 'update',
            id: Number(p.id),
            data: { isActive: false, updatedAt: serverTimestamp() },
          }));
        }
      }
    }

    for (const u of toUpdate) {
      ops.push(() => ({ type: 'update', id: u.id, data: u.data }));
    }

    toInsert.forEach((item, idx) => {
      const id = firstInsertId + idx;
      ops.push(() => ({ type: 'set', id, data: { ...item, id } }));
    });

    // Commit in chunks of 400 to respect Firestore batch limits
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const fn of ops.slice(i, i + 400)) {
        const op = fn();
        const ref = doc(db, 'products', String(op.id));
        if (op.type === 'set') batch.set(ref, op.data);
        else batch.update(ref, op.data);
      }
      await batch.commit();
    }

    await recordAudit(actor, 'EXCEL_IMPORT', 'product', 'batch', {
      mode: input.mode,
      inserted: toInsert.length,
      updated: toUpdate.length,
      skipped,
      backupRows: snapshot.length,
    });

    return {
      inserted: toInsert.length,
      updated: toUpdate.length,
      skipped,
      backupCreated: true,
      backupRows: snapshot.length,
    };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
    throw new Error(err?.message || 'تعذر تنفيذ استيراد البيانات.');
  }
}

export async function listUsersAndRoles() {
  await requireActiveActor('admin:users');
  const [usersRaw, rolesSnap] = await Promise.all([
    fetchAllCollectionDocs<any>('users', 'id', 'asc'),
    getDocs(
      query(
        collection(db, 'role_permissions'),
        where('role', 'in', ['admin', 'sales', 'warehouse', 'accountant', 'viewer'])
      )
    ),
  ]);

  const usersList = usersRaw.map((u) => ({
    ...u,
    createdAt: tsToIso(u.createdAt),
    updatedAt: tsToIso(u.updatedAt),
  }));
  const rolesList = rolesSnap.docs.map((d) => ({
    ...d.data(),
    updatedAt: tsToIso(d.data().updatedAt),
  }));

  return {
    users: usersList,
    roles: rolesList,
    allPermissionDefs: ALL_PERMISSIONS,
  };
}

export async function updateUserRoleOrStatus(
  targetUserIdInput: number,
  input: { role?: RoleKey; isActive?: boolean }
) {
  const actor = await requireActiveActor('admin:users');
  const targetUserId = toPosInt(targetUserIdInput, 'معرف المستخدم');
  const validRoles: RoleKey[] = [
    'admin',
    'sales',
    'warehouse',
    'accountant',
    'viewer',
  ];
  if (input.role && !validRoles.includes(input.role)) {
    throw new Error('الدور الوظيفي غير صالح.');
  }

  try {
    const allUsers = await fetchAllCollectionDocs<any>('users', 'id', 'asc');
    const targetUser = allUsers.find((u) => Number(u.id) === targetUserId);
    if (!targetUser?.uid) throw new Error('المستخدم غير موجود.');
    const targetDocRef = doc(db, 'users', String(targetUser.uid));

    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetDocRef);
      if (!snap.exists()) throw new Error('المستخدم غير موجود.');
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (input.role) updates.role = input.role;
      if (input.isActive !== undefined) updates.isActive = Boolean(input.isActive);
      tx.update(targetDocRef, updates);
      return { ...snap.data(), ...updates };
    });

    await recordAudit(actor, 'UPDATE_USER_ROLE', 'user', targetUserId, {
      role: input.role,
      isActive: input.isActive,
    });
    return updated;
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
    }
    throw new Error(err?.message || 'تعذر تحديث صلاحيات المستخدم.');
  }
}

export async function updateRolePermissionsConfig(
  role: RoleKey,
  permissions: string[]
) {
  const actor = await requireActiveActor('admin:users');
  const validRoles: RoleKey[] = [
    'admin',
    'sales',
    'warehouse',
    'accountant',
    'viewer',
  ];
  if (!validRoles.includes(role)) {
    throw new Error('الدور الوظيفي غير صالح.');
  }
  if (!Array.isArray(permissions)) {
    throw new Error('قائمة الصلاحيات غير صالحة.');
  }

  const labelAr = DEFAULT_ROLE_CONFIG[role]?.labelAr || role;
  const ref = doc(db, 'role_permissions', role);

  try {
    const cleanPerms = permissions
      .filter((p): p is string => typeof p === 'string')
      .slice(0, 30);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        tx.update(ref, {
          labelAr,
          permissions: cleanPerms,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          role,
          labelAr,
          permissions: cleanPerms,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAudit(actor, 'UPDATE_ROLE_PERMISSIONS', 'role', role, {
      permissions: cleanPerms,
    });

    return { role, labelAr, permissions: cleanPerms };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `role_permissions/${role}`);
    }
    throw new Error(err?.message || 'تعذر تحديث صلاحيات الدور.');
  }
}

export async function listAuditLogs() {
  await requireActiveActor('admin:users');
  const rows = await fetchAllCollectionDocs<any>('audit_logs', 'id');
  return rows.slice(0, 150).map((r) => ({
    ...r,
    createdAt: tsToIso(r.createdAt),
  }));
}

export async function seedOptionalSampleData() {
  const actor = await requireActiveActor('admin:users');

  try {
    const existingProds = await fetchAllCollectionDocs<any>('products', 'id');
    if (existingProds.length > 0) {
      throw new Error(
        'توجد منتجات مسجلة بالفعل. يتم تشغيل البيانات التجريبية فقط عندما تكون قاعدة البيانات فارغة لتجنب خلط البيانات.'
      );
    }

    const firstProdId = await allocateCounterIds('products', 3);
    const purchaseId = await allocateCounterIds('purchases', 1);
    const firstLiveId = await allocateCounterIds('live_orders', 2);
    const today = new Date().toISOString().slice(0, 10);

    const p1Id = firstProdId;
    const p2Id = firstProdId + 1;
    const p3Id = firstProdId + 2;

    const batch = writeBatch(db);
    batch.set(doc(db, 'products', String(p1Id)), {
      id: p1Id,
      code: 'ACC-0001',
      shortCode: '1',
      name: 'حقيبة جلد طبيعي كلاسيك',
      category: 'حقائب',
      supplier: 'مصنع النور',
      lastPurchasePrice: 215,
      sellingPrice: 340,
      openingStock: 20,
      reorderLevel: 5,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'products', String(p2Id)), {
      id: p2Id,
      code: 'ACC-0023',
      shortCode: '23',
      name: 'ساعة يد ستانلس ذهبي',
      category: 'ساعات',
      supplier: 'توريدات الخليج',
      lastPurchasePrice: 140,
      sellingPrice: 260,
      openingStock: 12,
      reorderLevel: 4,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'products', String(p3Id)), {
      id: p3Id,
      code: 'ACC-0045',
      shortCode: '45',
      name: 'نظارة شمسية بولاريزد',
      category: 'إكسسوارات',
      supplier: 'رؤية للتجارة',
      lastPurchasePrice: 65,
      sellingPrice: 150,
      openingStock: 3,
      reorderLevel: 5,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'purchases', String(purchaseId)), {
      id: purchaseId,
      purchaseDate: today,
      supplier: 'مصنع النور',
      productId: p1Id,
      quantity: 5,
      unitCost: 215,
      totalCost: 1075,
      previousCost: 195,
      priceDiff: 20,
      priceAlert: 'زيادة عن السابق',
      notes: 'شحنة تجريبية',
      createdByUid: actor.uid,
      createdByName: clampStr(actor.name, 120, 'مدير'),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'live_orders', String(firstLiveId)), {
      id: firstLiveId,
      orderNumber: `LIVE-${String(firstLiveId).padStart(4, '0')}`,
      orderDate: today,
      recordedAt: serverTimestamp(),
      customerName: 'سارة محمد',
      productId: p2Id,
      quantity: 2,
      unitPrice: 260,
      totalAmount: 520,
      unitCost: 140,
      status: 'تم الدفع',
      stockApplied: 2,
      fulfillmentStatus: 'جاهز',
      fulfillmentNotes: '',
      isArchived: false,
      closingId: null,
      invoiceId: null,
      notes: 'طلب تجريبي مدفوع',
      createdByUid: actor.uid,
      createdByName: clampStr(actor.name, 120, 'مدير'),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'live_orders', String(firstLiveId + 1)), {
      id: firstLiveId + 1,
      orderNumber: `LIVE-${String(firstLiveId + 1).padStart(4, '0')}`,
      orderDate: today,
      recordedAt: serverTimestamp(),
      customerName: 'نورة علي',
      productId: p1Id,
      quantity: 1,
      unitPrice: 340,
      totalAmount: 340,
      unitCost: 215,
      status: 'جديد',
      stockApplied: 0,
      fulfillmentStatus: 'جاهز',
      fulfillmentNotes: '',
      isArchived: false,
      closingId: null,
      invoiceId: null,
      notes: 'بانتظار تأكيد التحويل',
      createdByUid: actor.uid,
      createdByName: clampStr(actor.name, 120, 'مدير'),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    await recordAudit(actor, 'SEED_SAMPLE_DATA', 'system', 'sample', {
      productsCount: 3,
    });

    return { ok: true, productsCount: 3 };
  } catch (err: any) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
    throw new Error(err?.message || 'تعذر إضافة البيانات التجريبية.');
  }
}
