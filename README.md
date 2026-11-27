# المتجر الذكي — نظام إدارة المخزون والمبيعات واللايف والشحن (RTL + PWA)

تطبيق ويب عربي متكامل ومتجاوب مع الهاتف والكمبيوتر لإدارة المنتجات والمشتريات والمبيعات وطلبات البث المباشر والشحن والتغليف والفواتير، مع قاعدة بيانات **Firebase Firestore** دائمة، ومصادقة **Google Sign-In**، ومزامنة **Google Sheets**، وقابلية التثبيت كتطبيق **PWA** على Android وiPhone.

---

## 1. التشغيل محليًا

```bash
npm install
cp .env.example .env
npm run dev
```

يعمل التطبيق على: `http://localhost:3000`

### تشغيل الاختبارات وفحص الأنواع وقواعد الأمان
```bash
npm run lint
npx eslint firestore.rules
npx tsx tests/inventory.test.ts
npx tsx firestore.rules.test.ts
```

---

## 2. متغيرات البيئة (`.env.example`)

| المتغير | الوصف |
|---|---|
| `APP_URL` | رابط التطبيق المستضاف |
| `DISABLE_HMR` | تعطيل WebSocket الخاص بـ HMR في بيئات الاستضافة السحابية (`true`) |
| `GEMINI_API_KEY` | مفتاح Gemini الاختياري لميزات الخادم |

*(ملاحظة: إعدادات Firebase Firestore والمصادقة محفوظة في ملف `firebase-applet-config.json` بدون أي مفاتيح سرية خاصة).*

---

## 3. رفع المشروع إلى GitHub

```bash
git init
git add .
git commit -m "Initial commit: Smart Inventory & Live Orders System"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
git push -u origin main
```

---

## 4. ربط GitHub مع Vercel

1. سجّل الدخول إلى [Vercel](https://vercel.com) واختر **Add New Project**.
2. اختر مستودع GitHub الخاص بك.
3. في إعدادات النشر:
   - **Build Command**: `npm run build`
   - **Start / Output**: تشغيل `server.ts` أو تكييف مسارات `/api/sheets/*` كـ Serverless Functions.
4. أضف نطاق Vercel النهائي في إعدادات النطاقات المصرح بها داخل **Firebase Console → Authentication → Settings → Authorized domains** حتى يعمل تسجيل الدخول بحساب Google على رابط الإنتاج.

---

## 5. إنشاء أول مستخدم مدير (Admin)

- عند فتح التطبيق لأول مرة، اضغط **Sign in with Google**.
- **أول مستخدم يسجل الدخول في قاعدة البيانات يُمنح دور "مدير" (Admin) تلقائيًا** بجميع الصلاحيات.
- أي مستخدمين جدد بعده يبدأون بدور **"مشاهد"** إلى أن يقوم المدير بترقية أدوارهم من صفحة **الصلاحيات**.

---

## 6. استيراد ملف Excel لأول مرة

1. سجّل الدخول بحساب المدير ثم افتح صفحة **استيراد Excel**.
2. ارفع ملف `.xlsx` / `.xls` / `.csv` أو أدخل رابط جدول **Google Sheets**.
3. اختر الورقة المطلوبة، وتأكد من مطابقة الأعمدة التلقائية (الكود، الاسم، التصنيف، المورد، سعر الشراء، سعر البيع، الرصيد الافتتاحي، حد إعادة الطلب).
4. راجع تقرير الفحص (كشف الأكواد المكررة، الصفوف بدون اسم، القيم غير الصالحة).
5. اختر **استيراد إضافي** ثم أكد التنفيذ (ينشئ النظام نسخة احتياطية تلقائية قبل أي تعديل).

---

## 7. البيانات التجريبية الاختيارية

لا يتم خلط أي بيانات وهمية مع بياناتك الحقيقية. إذا أردت تجربة النظام قبل رفع ملفك، يمكنك من صفحة **الصلاحيات** الضغط على زر **"إضافة بيانات تجريبية اختيارية"** (يعمل فقط عندما تكون قاعدة البيانات فارغة تمامًا).
