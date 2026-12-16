# تقرير تدقيق توافق النظام مع هيئة الزكاة والضريبة والجمارك (ZATCA)
# تقييم جاهزية التشغيل الفعلي في معرض سيارات حقيقي

---

## ملخص تنفيذي

تم إجراء فحص شامل لجميع مكونات النظام المتعلقة بالربط مع هيئة الزكاة والضريبة والجمارك (ZATCA Phase 2).

> [!CAUTION]
> **النظام غير جاهز للتشغيل الفعلي حالياً.** هناك مكونات حرجة مفقودة تمنع التوافق مع المرحلة الثانية من الفوترة الإلكترونية. التفاصيل أدناه.

---

## الحالة الراهنة: ما يعمل ✅ وما لا يعمل ❌

### 1. تسجيل الجهاز (Onboarding) ✅ يعمل فعلياً

| المكون | الحالة | التفاصيل |
|--------|--------|----------|
| توليد مفاتيح ECDSA | ✅ | يستخدم `@talha7k/zatca` |
| توليد CSR | ✅ | يُرسل بيانات المنشأة الحقيقية |
| استخراج Compliance CSID | ✅ | ربط حقيقي مع API الهيئة |
| استخراج Production CSID | ✅ | ربط حقيقي مع API الهيئة |
| تخزين المفاتيح والشهادات | ✅ | في قاعدة البيانات (ZatcaEGS) |

**الملف:** [route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/settings/route.js)

---

### 2. توليد فاتورة UBL XML ❌ غير موجود

> [!CAUTION]
> **هذا هو العائق الأكبر.** لا يوجد أي كود لتوليد فاتورة UBL 2.1 XML المطلوبة من الهيئة.

- المكتبة `@talha7k/zatca` توفر الدوال `generateInvoiceXml` و `generateCreditNoteXml` لكن **لم يتم استخدامها أبداً في النظام**.
- عند إتمام عملية بيع، يتم فقط تسجيل المعاملة في قاعدة البيانات بدون توليد XML.

---

### 3. التوقيع الرقمي للفاتورة ❌ غير موجود

> [!CAUTION]
> الهيئة تتطلب توقيع رقمي باستخدام شهادة Production CSID. لا يوجد كود لاستدعاء `signInvoice`.

المكتبة توفر:
- `signInvoice` — توقيع الفاتورة
- `computeInvoiceHash` — حساب hash الفاتورة
- `verifySignature` — التحقق من التوقيع

**لم يتم استخدام أي منها.**

---

### 4. سلسلة الـ Hash (Invoice Hash Chain) ❌ غير مفعّل

> [!WARNING]
> كل فاتورة يجب أن تحتوي على hash الفاتورة السابقة (PIH) ورقم تسلسلي (ICV).

- الحقول موجودة في قاعدة البيانات (`zatcaICV`, `zatcaPIH`, `zatcaHash`) ✅
- الحقول موجودة في جدول `ZatcaEGS` (`lastIcv`, `lastPih`) ✅
- **لكن لا يوجد كود يستخدمها عند إنشاء فاتورة جديدة** ❌

المكتبة توفر: `initializeHashChain`, `advanceHashChain`, `computeNextHash`

---

### 5. رمز الاستجابة السريعة (QR Code) ⚠️ يعمل جزئياً (المرحلة الأولى فقط)

| المكون | الحالة |
|--------|--------|
| TLV الأساسي (5 حقول) | ✅ يعمل — [zatca.js](file:///c:/Users/mallawi%20hospital/car/lib/zatca.js) |
| QR المرحلة الثانية (9 حقول + توقيع + شهادة) | ❌ غير موجود |

- الـ QR الحالي يحتوي فقط على: اسم البائع، الرقم الضريبي، التاريخ، المبلغ، الضريبة.
- المرحلة الثانية تتطلب إضافة: hash الفاتورة، التوقيع الرقمي، المفتاح العام، ختم التشفير.
- المكتبة توفر `generatePhase2TLV` و `generatePhase2QRImage` لكن لم تُستخدم.

---

### 6. إرسال الفاتورة لسيرفر الهيئة ❌ بيانات وهمية (Mock)

> [!CAUTION]
> جميع APIs التالية تُعيد بيانات وهمية مُبرمجة مسبقاً وليست متصلة بسيرفر الهيئة:

| API | المشكلة |
|-----|---------|
| [invoices/route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/invoices/route.js) | يُعيد `mockInvoices` — فواتير وهمية ثابتة |
| [status/route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/status/route.js) | يُعيد حالة ثابتة وهمية |
| [errors/route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/errors/route.js) | يُعيد `mockErrors` وهمية |
| [retry/route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/retry/route.js) | يُحاكي النتيجة عشوائياً (70% نجاح) |
| [sync/route.js](file:///c:/Users/mallawi%20hospital/car/app/api/zatca/sync/route.js) | يُغير الحالة بدون إرسال فعلي |

المكتبة توفر: `ClearanceApi` (فواتير B2B) و `ReportingApi` (فواتير B2C) و `submitInvoice` لكن **لم تُستخدم**.

---

### 7. الفاتورة المطبوعة ⚠️ شكلية فقط

- تحتوي على بيانات البائع والمشتري ✅
- تحتوي على جدول المبالغ والضريبة ✅
- تحتوي على QR (مرحلة أولى فقط) ⚠️
- **لا تحتوي على UUID** المطلوب من الهيئة ❌
- **لا تحتوي على Invoice Hash** ❌
- **لا تعرض حالة الاعتماد (Clearance/Reporting)** ❌

---

## الخطة المقترحة للوصول إلى التوافق الكامل

### المرحلة الأولى: محرك الفوترة الإلكترونية (الأولوية القصوى)

#### [NEW] `lib/zatcaInvoiceEngine.js`
ملف جديد يحتوي على:
1. **دالة `generateAndSignInvoice(transaction)`**:
   - توليد UUID عشوائي (`crypto.randomUUID()`)
   - جلب `lastIcv` و `lastPih` من `ZatcaEGS`
   - زيادة ICV بمقدار 1
   - بناء كائن الفاتورة بصيغة UBL باستخدام `generateInvoiceXml()`
   - توقيع الفاتورة باستخدام `signInvoice()` مع الـ Production CSID
   - حساب hash الفاتورة باستخدام `computeInvoiceHash()`
   - توليد QR المرحلة الثانية باستخدام `generatePhase2TLV()`
   - تحديث `lastIcv` و `lastPih` في `ZatcaEGS`
   - حفظ `zatcaUUID`, `zatcaICV`, `zatcaPIH`, `zatcaHash`, `zatcaXML`, `zatcaQR` في `Transaction`

2. **دالة `submitToZatca(transaction)`**:
   - فواتير B2B (Standard مع رقم ضريبي للمشتري) → `ClearanceApi`
   - فواتير B2C (Simplified بدون رقم ضريبي) → `ReportingApi`
   - تحديث `zatcaStatus` و `zatcaClearedAt`
   - تخزين أخطاء الهيئة في `zatcaErrors`

3. **دالة `generateCreditNote(returnTransaction)`**:
   - توليد إشعار دائن بنفس المنطق باستخدام `generateCreditNoteXml()`

---

### المرحلة الثانية: ربط محرك الفوترة بعملية البيع

#### [MODIFY] `app/api/transactions/route.js`
- بعد حفظ معاملة البيع (SLS-01/02/03) أو المرتجع (SLS-05)، استدعاء `generateAndSignInvoice()` ثم `submitToZatca()` تلقائياً.

---

### المرحلة الثالثة: استبدال APIs الوهمية

#### [MODIFY] `app/api/zatca/invoices/route.js`
- استبدال `mockInvoices` بقراءة حقيقية من قاعدة البيانات (جدول `Transaction` مع حقول ZATCA).

#### [MODIFY] `app/api/zatca/status/route.js`
- قراءة الحالة الحقيقية من `ZatcaEGS`.

#### [MODIFY] `app/api/zatca/errors/route.js`
- قراءة الأخطاء الحقيقية من حقل `zatcaErrors` في `Transaction`.

#### [MODIFY] `app/api/zatca/sync/route.js`
- استبدال المنطق الوهمي بالاستدعاء الفعلي لـ `submitToZatca()`.

#### [MODIFY] `app/api/zatca/retry/route.js`
- إعادة محاولة حقيقية لإرسال الفاتورة.

---

### المرحلة الرابعة: تحسين الفاتورة المطبوعة

#### [MODIFY] `app/sales/page.js`
- عرض UUID الفاتورة في الطباعة
- استخدام QR المرحلة الثانية (المُوقّع) بدلاً من QR المرحلة الأولى
- إضافة حالة الاعتماد (Cleared / Reported)

#### [MODIFY] `lib/zatca.js`
- استبدال دالة `generateZatcaQR` البسيطة بدالة تستدعي `generatePhase2TLV` من المكتبة

---

## مخطط التنفيذ

```mermaid
flowchart TD
    A["🔧 المرحلة 1: محرك الفوترة"] --> B["🔗 المرحلة 2: ربط بالمعاملات"]
    B --> C["🔄 المرحلة 3: استبدال APIs الوهمية"]
    C --> D["🖨️ المرحلة 4: تحسين الطباعة"]
    
    A --> A1["generateAndSignInvoice()"]
    A --> A2["submitToZatca()"]
    A --> A3["generateCreditNote()"]
    
    B --> B1["POST /api/transactions"]
    
    C --> C1["invoices API"]
    C --> C2["status API"]
    C --> C3["errors API"]
    C --> C4["sync/retry API"]
```

---

## متطلبات إضافية للتشغيل الفعلي

> [!IMPORTANT]
> بالإضافة إلى الربط التقني، يحتاج المعرض الحقيقي:

| المتطلب | الحالة |
|---------|--------|
| حساب في بوابة هيئة الزكاة | يحتاج إنشاء من المالك |
| رقم ضريبي (VAT TIN) مكون من 15 رقماً | يُدخل في إعدادات النظام |
| رقم سجل تجاري (CRN) | يُدخل في إعدادات النظام |
| OTP حقيقي من بوابة الهيئة | يُدخل أثناء التسجيل |
| تحويل البيئة من Sandbox إلى Production | في إعدادات ZATCA |
| نسخة احتياطية للمفاتيح الخاصة | مهم جداً — لا يمكن استرجاعها |
| اتصال إنترنت مستقر | مطلوب لإرسال الفواتير |

---

## خطة التحقق (Verification)

### اختبارات آلية
- إنشاء فاتورة بيع → التحقق من توليد XML صحيح
- توقيع الفاتورة → التحقق من صحة التوقيع
- إرسال إلى Sandbox → التحقق من الاستجابة
- إنشاء إشعار دائن → التحقق من ربطه بالفاتورة الأصلية
- تسلسل ICV → التحقق من عدم التكرار

### اختبار يدوي
- تنفيذ بيع كامل في بيئة Sandbox والتحقق من Clearance
- طباعة الفاتورة والتحقق من QR بتطبيق الهيئة

---

## Open Questions

> [!IMPORTANT]
> 1. **هل تريد تنفيذ الخطة الكاملة (المراحل الأربع)؟** أم البدء بالمرحلة الأولى فقط ثم التقييم؟
> 2. **هل لديك حساب في بوابة هيئة الزكاة (fatoora.zatca.gov.sa)** ورقم ضريبي جاهز للاختبار في بيئة Sandbox؟
> 3. **هل المعرض يتعامل مع فواتير B2B (بين منشآت) فقط أم B2C (أفراد) أيضاً؟** هذا يحدد هل نحتاج Clearance API أم Reporting API أم كلاهما.
