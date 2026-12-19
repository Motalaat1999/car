# المخطط الهندسي وخارطة طريق تطوير AutoERP (`cardeler`) إلى نظام ERP متكامل

وثيقة مرجعية هندسية مفصّلة برمجياً لتحويل مستودع **AutoERP (`cardeler`)** من نواة مبيعات ومحاسبة مخزون إلى **نظام ERP ومبيعات معارض سيارات متكامل (Full Automotive ERP + Modern DMS)**، مع البناء المباشر فوق المكونات والنماذج ودليل الحسابات القائمة حالياً دون كسر أي تدفق محاسبي.

## 0. جرد البنية الحالية للمستودع (Current System Baseline)

| المكوّن | الوضع الحالي الفعلي في الكود | الملفات المرجعية |
| :--- | :--- | :--- |
| **الإطار واللغة** | Next.js `16.2.4` (App Router) + React `19.2.4` + TypeScript `5` + Tailwind `v4` + Radix UI | `package.json`, `next.config.ts` |
| **قاعدة البيانات** | Prisma `5.22.0` + PostgreSQL (نسخة Vercel) / SQLite محلياً — `20` نموذجاً، `24` حساباً | `prisma/schema.prisma`, `lib/prisma.ts` |
| **المصادقة والصلاحيات** | `HMAC-SHA256` Session Cookie (`autoerp_session`) + `scrypt` + `AES-256-GCM` + 4 أدوار ثابتة + `AuditLog` | `lib/auth.ts`, `lib/crypto.ts` |
| **محرك المحاسبة** | قيد مزدوج غير قابل للتعديل (العكس فقط)، دقة `decimal.js`، ضريبة هامش الربح (`15/115`)، تحويلات عبر `1107` | `lib/accounting/AccountingService.ts`, `lib/accounting/constants.ts`, `lib/money.ts` |
| **ZATCA المرحلة 2** | وحدة `ZatcaEgsUnit` لكل فرع + `ZatcaReportJob` + `BullMQ/ioredis` + `@talha7k/zatca` | `lib/zatca/ZatcaBranchService.ts`, `lib/zatca/ZatcaQueueService.ts` |
| **الواجهات والمسارات** | `35` مسار API تحت `app/api/**` و`21` صفحة تحت `app/**` + تغليف Electron | `components/layout/AppShell.tsx`, `main.js` |

### توسعة دليل الحسابات المقترحة في `lib/accounting/constants.ts`

الحسابات القائمة حالياً تغطي النطاق `1101`–`5104`. تُضاف الحسابات التالية في `Acc` و`prisma/seed.ts` لدعم وحدات الـ ERP الجديدة دون أي تضارب:

```ts
// إضافات مقترحة على Acc في lib/accounting/constants.ts
EmployeeCustodies: '1109',      // ASSET - DEBIT (عُهد الموظفين والمصاريف النثرية)
ChecksUnderCollection: '1110',  // ASSET - DEBIT (شيكات تحت التحصيل)
PartsInventory: '1111',         // ASSET - DEBIT (مخزون قطع الغيار والإكسسوارات)
ImportClearing: '1112',         // ASSET - DEBIT (اعتمادات وتكاليف استيراد قيد التسوية)
FixedAssetsCost: '1201',        // ASSET - DEBIT (الأصول الثابتة - التكلفة)
AccumulatedDepreciation: '1202',// ASSET - CREDIT (مجمع إهلاك الأصول الثابتة)
ChecksPayable: '2107',          // LIABILITY - CREDIT (شيكات مؤجلة تحت الدفع)
SalariesPayable: '2108',        // LIABILITY - CREDIT (رواتب وأجور مستحقة)
GosiPayable: '2109',            // LIABILITY - CREDIT (مستحقات التأمينات الاجتماعية)
EndOfServiceProvision: '2110',  // LIABILITY - CREDIT (مخصص مكافأة نهاية الخدمة)
ZakatAndWhtPayable: '2111',     // LIABILITY - CREDIT (مخصص الزكاة وضريبة الاستقطاع)
AddOnAndFiRevenue: '4105',      // REVENUE - CREDIT (إيرادات الإضافات والتأمين والتمويل)
FxGain: '4106',                 // REVENUE - CREDIT (أرباح فروق عملة)
SalariesExp: '5105',            // EXPENSE - DEBIT (مصروف الرواتب والأجور)
DepreciationExp: '5106',        // EXPENSE - DEBIT (مصروف الإهلاك)
EosAndGosiExp: '5107',          // EXPENSE - DEBIT (مصروف نهاية الخدمة والتأمينات)
FxLoss: '5108',                 // EXPENSE - DEBIT (خسائر فروق عملة)
ZakatExp: '5109',               // EXPENSE - DEBIT (مصروف الزكاة)
```

## المرحلة 1: التثبيت والأمان والأداء والبنية الأساسية (1 – 2 أسبوع)

**الهدف البرمجي:** إصلاح فشل `npm install`، إغلاق ثغرة `/api/reports`، فرض التحقق بـ `Zod`، خفض زمن استجابة Vercel/PostgreSQL من `~1,275ms` إلى `<200ms`، وإضافة اختبارات `Vitest` و`Sentry` و`Docker`.

### 1.1 التعديلات الفورية على الملفات القائمة

| الملف | التعديل البرمجي الدقيق |
| :--- | :--- |
| `package.json` | ترقية `"@talha7k/zatca": "^0.13.2"`، إضافة `zod`، `vitest`، `@sentry/nextjs`، `exceljs`؛ ثم إعادة توليد `package-lock.json`. |
| `app/api/reports/route.ts` | إضافة `requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'])` مباشرة بعد `resolveBranchScope(request)` لإغلاق تسريب القوائم المالية عن `SALES_REP`. |
| `lib/crypto.ts` | تعديل `getSessionSecret()` و`getEncryptionKey()` لرمي خطأ `Fatal` عند `process.env.NODE_ENV === 'production'` إذا غابت `SESSION_SECRET` أو `APP_ENCRYPTION_KEY`. |
| `lib/auth.ts` | في `handleApiError`: إرجاع `status: 400` لأخطاء `ZodError` و`Prisma.PrismaClientKnownRequestError` (`P2002`, `P2025`) وإرجاع `status: 500` برسالة عامة في الإنتاج لأي خطأ غير متوقع؛ وتضمين `role` و`allowedBranchIds` في التوكن مع تحقق خفيف أو Cache قصير (30s) لتقليل استعلامات `getAuthContext`. |
| `app/api/auth/login/route.ts` | إضافة `Rate Limiter` (عبر `lib/rate-limit.ts` باستخدام Redis أو نافذة ذاكرة/قاعدة بيانات: 5 محاولات فاشلة لكل `ip + email` خلال 15 دقيقة ← `429 Too Many Requests`). |
| `next.config.ts` | إضافة `output: 'standalone'` (لـ Docker/Electron) ودالة `headers()` لإرجاع `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, و`Content-Security-Policy`. |
| `prisma/schema.prisma` | إضافة `directUrl = env("DIRECT_URL")` داخل `datasource db`؛ تحويل الحقول النصية الحساسة إلى `enum` حقيقي (`Role`, `VehicleStatus`, `VehicleCondition`, `OwnershipType`, `InvoiceType`, `VatScheme`, `ZatcaStatus`, `TransferStatus`)؛ وإضافة `branchId` اختياري إلى `AccountingPeriod` (`@@unique([branchId, year, month])`). |

### 1.2 طبقة التحقق المركزية (`lib/validation/`)
- [ ] إنشاء `lib/validation/users.ts`:
  - `createUserSchema`: `role: z.enum(['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP'])`، `password: z.string().min(8).regex(/[A-Z]/).regex(/[a-z]/).regex(/[0-9]/)`.
- [ ] إنشاء `lib/validation/vehicles.ts`: التحقق من `vin` (17 خانة أبجدية رقمية)، `year` (`1980..currentYear+2`)، `originalPurchasePrice` (`>= 0`).
- [ ] إنشاء `lib/validation/invoices.ts`: التحقق من `salePrice > 0`، والرقم الضريبي للعميل B2B (`/^\d{15}$/`).

### 1.3 البنية التحتية، ZATCA Cron، التصدير، والاختبارات
- [ ] إنشاء `Dockerfile` (متعدد المراحل مع `node:22-alpine` و`output: 'standalone'`) و`docker-compose.yml` يجمع `app + postgres:16 + redis:7` في شبكة داخلية واحدة (لتقليل الكمون إلى `<50ms` وتشغيل `BullMQ` دائماً).
- [ ] إنشاء `vercel.json` (كخيار بديل للبقاء على Vercel) مع Cron Job كل 5 دقائق إلى `/api/zatca/sync` محمي بترويسة `Authorization: Bearer ${process.env.CRON_SECRET}`.
- [ ] إنشاء `lib/export/excel.ts` باستخدام `exceljs` مع دعم `rightToLeft = true` وتصدير موحّد لجميع شاشات التقارير والمخزون والقيود.
- [ ] إنشاء مجلد `tests/` وإعداد `vitest.config.ts` مع اختبارات إلزامية:
  - [ ] `tests/accounting/money.test.ts`: اختبار `calculateProfitMarginVat` و`assertBalancedLines`.
  - [ ] `tests/accounting/journal.test.ts`: اختبار شراء ← مصروف مرسمَل ← عربون ← بيع ← عكس قيد ومنع العكس المزدوج.
  - [ ] `tests/security/rbac.test.ts`: اختبار رفض `SALES_REP` على `/api/reports` وعزل الفروع ورفض الأدوار الوهمية.
- [ ] إضافة `.github/workflows/ci.yml` لتشغيل `tsc --noEmit` و`npm run lint` و`npx vitest run` و`npm run build`.
- [ ] تهيئة `sentry.client.config.ts` و`sentry.server.config.ts` مع مسجّل JSON مهيكل في `lib/logger.ts`.

## المرحلة 2: المبيعات (CRM وإدارة المناديب) + المحاسبة التشغيلية والسندات (4 – 6 أسابيع)

**الهدف البرمجي:** إضافة وحدات الـ CRM وإدارة المناديب والاستبدال (`Trade-In`) والمصروفات الإدارية والسندات والعُهد فوق محرك `AccountingService.ts` الحالي.

### 2.1 إضافات `prisma/schema.prisma` للمرحلة 2

```prisma
enum LeadSource { SHOWROOM WHATSAPP PHONE WEBSITE SOCIAL REFERRAL }
enum LeadStage  { NEW CONTACTED TEST_DRIVE QUOTED DEPOSIT WON LOST }
enum AppraisalStatus { PENDING APPROVED REJECTED CONVERTED_TO_INVENTORY }
enum VoucherType { RECEIPT PAYMENT }
enum CustodyStatus { OPEN PARTIALLY_SETTLED CLOSED }

model Lead {
  id             Int        @id @default(autoincrement())
  branchId       Int
  branch         Branch     @relation(fields: [branchId], references: [id])
  assignedRepId  Int?
  assignedRep    User?      @relation("LeadAssignedRep", fields: [assignedRepId], references: [id])
  customerId     Int?
  customer       Customer?  @relation(fields: [customerId], references: [id])
  vehicleId      Int?
  vehicle        Vehicle?   @relation(fields: [vehicleId], references: [id])
  fullName       String
  phone          String
  source         LeadSource @default(SHOWROOM)
  stage          LeadStage  @default(NEW)
  budget         Decimal?   @db.Decimal(14, 2)
  lostReason     String?
  nextFollowUpAt DateTime?
  notes          String?
  createdAt      DateTime   @default(now())
  updatedAt      DateTime   @updatedAt
  testDrives     TestDrive[]
  @@index([branchId, stage])
  @@index([assignedRepId, nextFollowUpAt])
}

model TestDrive {
  id            Int      @id @default(autoincrement())
  branchId      Int
  leadId        Int
  lead          Lead     @relation(fields: [leadId], references: [id], onDelete: Cascade)
  vehicleId     Int
  vehicle       Vehicle  @relation(fields: [vehicleId], references: [id])
  driverLicense String
  scheduledAt   DateTime
  completedAt   DateTime?
  status        String   @default("SCHEDULED") // SCHEDULED | COMPLETED | CANCELLED
  notes         String?
  @@index([branchId, scheduledAt])
}

model SalesRepProfile {
  id                   Int      @id @default(autoincrement())
  userId               Int      @unique
  user                 User     @relation(fields: [userId], references: [id])
  branchId             Int
  commissionMode       String   @default("PERCENTAGE") // FIXED_PER_CAR | PERCENTAGE | TIERED
  baseCommissionValue  Decimal  @default(0) @db.Decimal(14, 2)
  tiersJson            String?  // JSON: [{ minCars: 5, rate: 0.015 }, ...]
  maxDiscountPercent   Decimal  @default(3) @db.Decimal(5, 2)
  isActive             Boolean  @default(true)
  targets              SalesTarget[]
}

model SalesTarget {
  id            Int             @id @default(autoincrement())
  repProfileId  Int
  repProfile    SalesRepProfile @relation(fields: [repProfileId], references: [id], onDelete: Cascade)
  year          Int
  month         Int
  targetCars    Int
  targetRevenue Decimal         @db.Decimal(14, 2)
  @@unique([repProfileId, year, month])
}

model TradeInAppraisal {
  id               Int             @id @default(autoincrement())
  branchId         Int
  customerId       Int
  customer         Customer        @relation(fields: [customerId], references: [id])
  vin              String
  make             String
  model            String
  year             Int
  mileage          Int
  inspectionNotes  String?
  estimatedValue   Decimal         @db.Decimal(14, 2)
  approvedValue    Decimal?        @db.Decimal(14, 2)
  status           AppraisalStatus @default(PENDING)
  createdVehicleId Int?
  appliedInvoiceId Int?
  approvedById     Int?
  createdAt        DateTime        @default(now())
  @@index([branchId, status])
}

model OperatingExpense {
  id             Int                @id @default(autoincrement())
  branchId       Int
  accountCode    String             // افتراضياً 5102 أو حساب مصروف فرعي
  supplierId     Int?
  description    String
  amount         Decimal            @db.Decimal(14, 2)
  vatAmount      Decimal            @default(0) @db.Decimal(14, 2)
  totalAmount    Decimal            @db.Decimal(14, 2)
  paymentMethod  String             // CASH | BANK_TRANSFER | CREDIT | CUSTODY
  cashAccountId  Int?
  custodyId      Int?
  journalEntryId Int?
  expenseDate    DateTime           @default(now())
  createdById    Int?
  @@index([branchId, expenseDate])
}

model Voucher {
  id             Int         @id @default(autoincrement())
  branchId       Int
  voucherNumber  String      @unique
  type           VoucherType
  partyType      String      // CUSTOMER | SUPPLIER | EMPLOYEE | OTHER
  customerId     Int?
  supplierId     Int?
  cashAccountId  Int
  contraAccount  String      // كود الحساب المقابل (1103 / 2101 / 1109 ...)
  amount         Decimal     @db.Decimal(14, 2)
  description    String
  journalEntryId Int?
  voucherDate    DateTime    @default(now())
  createdById    Int?
  @@index([branchId, type, voucherDate])
}

model PettyCashCustody {
  id             Int           @id @default(autoincrement())
  branchId       Int
  employeeUserId Int
  cashAccountId  Int
  issuedAmount   Decimal       @db.Decimal(14, 2)
  settledAmount  Decimal       @default(0) @db.Decimal(14, 2)
  returnedAmount Decimal       @default(0) @db.Decimal(14, 2)
  status         CustodyStatus @default(OPEN)
  journalEntryId Int?
  issuedAt       DateTime      @default(now())
  closedAt       DateTime?
  @@index([branchId, status])
}
```

### 2.2 القيود المحاسبية الدقيقة (إضافات `lib/accounting/AccountingService.ts`)

- **بيع سيارة مع استبدال (`Trade-In`) داخل `postSaleInvoice`:**
  - مدين `1106` (`Acc.UsedInventory`) بقيمة `approvedValue` (مع إنشاء سجل `Vehicle` جديد بحالة `USED` و`originalPurchasePrice = approvedValue` ليكون مؤهلاً لضريبة هامش الربح لاحقاً).
  - مدين `1101/1102/1103` (الصندوق/البنك/العميل) بصافي المبلغ = `totalAmount - depositApplied - approvedValue`.
  - مدين `2102` (`Acc.CustomerDeposits`) بمبلغ العربون المخصوم (إن وجد).
  - دائن `4101/4102` (إيراد المبيعات) ودائن `2104` (`Acc.VATOutput`) + قيد تكلفة البضاعة المباعة (`5101` مدين / `1105` أو `1106` دائن).
- **تسجيل مصروف تشغيلي عام (`postOperatingExpense`):**
  - مدين `5102` (أو حساب المصروف المحدد) بـ `amount`، مدين `1108` (`Acc.VATInput`) بـ `vatAmount`.
  - دائن `1101/1102` (نقدي/بنك) أو `2101` (`Acc.AP` إذا كان آجلاً) أو `1109` (`Acc.EmployeeCustodies` إذا صُرف من عهدة).
- **صرف وتسوية عهدة (`postCustodyIssue` / `postCustodyClose`):**
  - عند الصرف: مدين `1109` (`Acc.EmployeeCustodies`) / دائن `1101` أو `1102` مع تحديث `BranchCashAccount`.
  - عند رد المتبقي: مدين `1101` أو `1102` / دائن `1109`.

### 2.3 مسارات الـ API والواجهات الأمامية
- [ ] **API:** `/api/leads`، `/api/leads/[id]`، `/api/leads/[id]/convert`، `/api/test-drives`، `/api/sales-reps`، `/api/sales-reps/[id]/performance`، `/api/trade-ins`، `/api/operating-expenses`، `/api/vouchers`، `/api/custodies`، `/api/import/bulk`.
- [ ] **الصفحات الجديدة (وربطها في `components/layout/AppShell.tsx`):**
  - [ ] `/crm`: لوحة كانبان + جدول متابعات اليوم المتأخرة.
  - [ ] `/sales-reps`: إدارة ملفات المناديب، الأهداف الشهرية، شرائح العمولة، ولوحة الأداء (`Leaderboard`).
  - [ ] `/trade-ins`: تقييم واعتماد سيارات الاستبدال وربطها بشاشة `/sales`.
  - [ ] `/accounting/expenses` و`/accounting/vouchers` و`/accounting/custodies`.
- [ ] **الطباعة وواتساب:** إنشاء `components/print/` (قوالب طباعة A4 عربية RTL للعرض، العربون، السندات، الفاتورة مع `ZATCA QR`، وعقد المبايعة) و`lib/notifications/whatsapp.ts`.

## المرحلة 3: التمويل والمعرض الرقمي (F&I) + الخزينة وسلسلة الإمداد (5 – 7 أسابيع)

**الهدف البرمجي:** بناء منظومة الإضافات والتمويل والمعرض الرقمي والدفع الإلكتروني، واستكمال الأصول الثابتة والمطابقة البنكية والشيكات ودورة المشتريات والتكلفة الواصلة والمخزون الكمي.

### 3.1 إضافات `prisma/schema.prisma` للمرحلة 3

```prisma
model AddOnProduct {
  id          Int      @id @default(autoincrement())
  code        String   @unique
  nameAr      String
  nameEn      String
  defaultPrice Decimal @db.Decimal(14, 2)
  vatRate     Decimal  @default(0.15) @db.Decimal(5, 4)
  accountCode String   @default("4105")
  isActive    Boolean  @default(true)
}

model InvoiceAddOn {
  id          Int          @id @default(autoincrement())
  invoiceId   Int
  invoice     Invoice      @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  productId   Int
  product     AddOnProduct @relation(fields: [productId], references: [id])
  price       Decimal      @db.Decimal(14, 2)
  vatAmount   Decimal      @db.Decimal(14, 2)
  totalAmount Decimal      @db.Decimal(14, 2)
}

model VehicleMedia {
  id        Int      @id @default(autoincrement())
  vehicleId Int
  vehicle   Vehicle  @relation(fields: [vehicleId], references: [id], onDelete: Cascade)
  fileKey   String   // R2/S3 Object Key
  url       String
  mediaType String   @default("IMAGE") // IMAGE | VIDEO | INSPECTION_PDF
  isPrimary Boolean  @default(false)
  sortOrder Int      @default(0)
}

model DocumentArchive {
  id         Int       @id @default(autoincrement())
  branchId   Int
  entityType String    // VEHICLE | CUSTOMER | SUPPLIER | BRANCH | EMPLOYEE
  entityId   Int
  docType    String    // CUSTOMS_CARD | ISTIMARA | CR | INSURANCE | ZATCA_CERT | CONTRACT
  fileKey    String
  url        String
  expiresAt  DateTime?
  uploadedBy Int?
  createdAt  DateTime  @default(now())
  @@index([branchId, expiresAt])
}

model FixedAsset {
  id                Int      @id @default(autoincrement())
  branchId          Int
  assetCode         String   @unique
  nameAr            String
  category          String   // BUILDING | EQUIPMENT | FURNITURE | SERVICE_CAR | IT
  purchaseDate      DateTime
  purchaseCost      Decimal  @db.Decimal(14, 2)
  salvageValue      Decimal  @default(0) @db.Decimal(14, 2)
  usefulLifeMonths  Int
  accumulatedDep    Decimal  @default(0) @db.Decimal(14, 2)
  status            String   @default("ACTIVE") // ACTIVE | DISPOSED | FULLY_DEPRECIATED
  @@index([branchId, status])
}

model PostDatedCheck {
  id             Int      @id @default(autoincrement())
  branchId       Int
  direction      String   // RECEIVABLE | PAYABLE
  checkNumber    String
  bankName       String
  dueDate        DateTime
  amount         Decimal  @db.Decimal(14, 2)
  customerId     Int?
  supplierId     Int?
  status         String   @default("PENDING") // PENDING | CLEARED | BOUNCED | CANCELLED
  journalEntryId Int?
  @@index([branchId, status, dueDate])
}

model PurchaseOrder {
  id           Int      @id @default(autoincrement())
  branchId     Int
  poNumber     String   @unique
  supplierId   Int
  status       String   @default("DRAFT") // DRAFT | APPROVED | PARTIALLY_RECEIVED | RECEIVED | CANCELLED
  totalAmount  Decimal  @db.Decimal(14, 2)
  currency     String   @default("SAR")
  exchangeRate Decimal  @default(1) @db.Decimal(12, 6)
  itemsJson    String   // تفاصيل السيارات أو القطع المطلوبة
  createdById  Int?
  approvedById Int?
  createdAt    DateTime @default(now())
}

model LandedCostShipment {
  id              Int      @id @default(autoincrement())
  branchId        Int
  shipmentNumber  String   @unique
  shippingCost    Decimal  @default(0) @db.Decimal(14, 2)
  insuranceCost   Decimal  @default(0) @db.Decimal(14, 2)
  customsDuty     Decimal  @default(0) @db.Decimal(14, 2)
  clearanceFees   Decimal  @default(0) @db.Decimal(14, 2)
  allocationBasis String   @default("BY_VALUE") // BY_VALUE | EQUAL
  status          String   @default("OPEN") // OPEN | ALLOCATED
  vehicleIdsJson  String   // مصفوفة أرقام السيارات المشمولة
  journalEntryId  Int?
}

model InventoryItem {
  id          Int      @id @default(autoincrement())
  branchId    Int
  sku         String
  nameAr      String
  quantity    Decimal  @default(0) @db.Decimal(14, 3)
  avgCost     Decimal  @default(0) @db.Decimal(14, 2)
  salePrice   Decimal  @default(0) @db.Decimal(14, 2)
  @@unique([branchId, sku])
}
```

### 3.2 القيود المحاسبية والتكاملات الدقيقة للمرحلة 3
- **بنود الإضافات (`InvoiceAddOn`) في `postSaleInvoice` و`ZatcaBranchService.ts`:**
  - إضافة كل بند كسطر مستقل في مصفوفة `InvoiceLineItem[]` لـ ZATCA XML، وترحيل إيراده إلى دائن `4105` (`Acc.AddOnAndFiRevenue`) وضريبته إلى دائن `2104`.
- **الإهلاك الشهري (`runMonthlyDepreciation`):**
  - القسط الشهري = `(purchaseCost - salvageValue) / usefulLifeMonths` بـ `decimal.js`.
  - القيد: مدين `5106` (`Acc.DepreciationExp`) / دائن `1202` (`Acc.AccumulatedDepreciation`).
- **الشيكات المؤجلة:**
  - استلام شيك عميل: مدين `1110` (`Acc.ChecksUnderCollection`) / دائن `1103` (`Acc.AR`). عند التحصيل: مدين `1102` / دائن `1110`.
  - إصدار شيك لمورد: مدين `2101` (`Acc.AP`) / دائن `2107` (`Acc.ChecksPayable`). عند الصرف: مدين `2107` / دائن `1102`.
- **توزيع التكلفة الواصلة (`allocateLandedCost`):**
  - تجميع التكاليف في `1112` (`Acc.ImportClearing`) ثم توزيعها نسبياً على كل سيارة داخل الشحنة بزيادة `capitalizedExpenses` بقيد: مدين `1105/1106` (موزع بـ `vehicleId`) / دائن `1112`.
- **التخزين السحابي والمعرض العام والدفع:**
  - `lib/storage/s3.ts` (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`) لرفع الصور والمستندات مباشرة إلى Cloudflare R2/S3.
  - مسارات عامة `/api/public/showroom` و`/api/public/showroom/[id]` مع `select` صريح يستبعد `originalPurchasePrice`, `capitalizedExpenses`, `supplierId`, `notes` (مع اختبار آلي يؤكد عدم التسريب).
  - صفحة `/showroom` و`/showroom/[id]` + مكون `components/vehicles/WindowQrSticker.tsx` لطباعة بطاقة QR للزجاج.
  - `lib/payments/gateway.ts` (Moyasar) + `/api/webhooks/payments` مع التحقق من `HMAC` وتخزين `externalPaymentId @unique` لمنع التكرار (`Idempotency`).

## المرحلة 4: الموارد البشرية (HR)، الحوكمة، الذكاء التشغيلي والتجهيز (6 – 8 أسابيع)

**الهدف البرمجي:** استكمال وحدات الرواتب والموافقات والصلاحيات المرنة ومراكز التكلفة، وإضافة مسار تجهيز السيارات (`PDI`) وتحليلات المخزون الراكد وفك تشفير `VIN`.

### 4.1 إضافات `prisma/schema.prisma` للمرحلة 4

```prisma
model Employee {
  id             Int       @id @default(autoincrement())
  branchId       Int
  userId         Int?      @unique // ربط اختياري بحساب الدخول وعمولات المبيعات
  employeeNumber String    @unique
  fullName       String
  nationalId     String
  jobTitle       String
  basicSalary    Decimal   @db.Decimal(14, 2)
  housingAllow   Decimal   @default(0) @db.Decimal(14, 2)
  transportAllow Decimal   @default(0) @db.Decimal(14, 2)
  gosiRateEmp    Decimal   @default(0.0975) @db.Decimal(5, 4)
  gosiRateComp   Decimal   @default(0.1175) @db.Decimal(5, 4)
  hireDate       DateTime
  isActive       Boolean   @default(true)
  payslips       Payslip[]
  loans          EmployeeLoan[]
}

model PayrollRun {
  id             Int       @id @default(autoincrement())
  branchId       Int
  year           Int
  month          Int
  status         String    @default("DRAFT") // DRAFT | APPROVED | POSTED | PAID
  totalGross     Decimal   @db.Decimal(14, 2)
  totalNet       Decimal   @db.Decimal(14, 2)
  journalEntryId Int?
  payslips       Payslip[]
  @@unique([branchId, year, month])
}

model Payslip {
  id               Int        @id @default(autoincrement())
  payrollRunId     Int
  payrollRun       PayrollRun @relation(fields: [payrollRunId], references: [id], onDelete: Cascade)
  employeeId       Int
  employee         Employee   @relation(fields: [employeeId], references: [id])
  basicSalary      Decimal    @db.Decimal(14, 2)
  allowances       Decimal    @db.Decimal(14, 2)
  commissionsTotal Decimal    @default(0) @db.Decimal(14, 2) // مسحوب تلقائياً من SalesCommission APPROVED
  gosiDeduction    Decimal    @default(0) @db.Decimal(14, 2)
  loanDeduction    Decimal    @default(0) @db.Decimal(14, 2)
  netSalary        Decimal    @db.Decimal(14, 2)
}

model ApprovalRequest {
  id          Int       @id @default(autoincrement())
  branchId    Int
  actionType  String    // HIGH_DISCOUNT | JOURNAL_REVERSAL | DEPOSIT_REFUND | LARGE_PO | LARGE_VOUCHER
  entityType  String
  entityId    Int
  payloadJson String
  requestedBy Int
  approverId  Int?
  status      String    @default("PENDING") // PENDING | APPROVED | REJECTED
  decisionNote String?
  decidedAt   DateTime?
  createdAt   DateTime  @default(now())
  @@index([branchId, status])
}

model CustomRole {
  id              Int     @id @default(autoincrement())
  name            String  @unique
  permissionsJson String  // مصفوفة صلاحيات مثل: ["vehicles:read", "reports:read", "journal:reverse"]
}

model CostCenter {
  id       Int    @id @default(autoincrement())
  branchId Int
  code     String
  nameAr   String
  @@unique([branchId, code])
}

model VehicleReconditioningStep {
  id               Int       @id @default(autoincrement())
  branchId         Int
  vehicleId        Int
  vehicle          Vehicle   @relation(fields: [vehicleId], references: [id], onDelete: Cascade)
  stage            String    // INSPECTION | MECHANICAL | BODY_PAINT | DETAILING | PHOTOGRAPHY | READY
  status           String    @default("PENDING") // PENDING | IN_PROGRESS | COMPLETED
  cost             Decimal   @default(0) @db.Decimal(14, 2)
  vehicleExpenseId Int?      // مرتبط تلقائياً بـ VehicleExpense عند الإكمال
  startedAt        DateTime?
  completedAt      DateTime?
  @@index([branchId, vehicleId, status])
}
```

### 4.2 القيد المحاسبي لمسير الرواتب (`postPayrollRun`) والذكاء التشغيلي
- **قيد ترحيل الرواتب الشهري (`postPayrollRun`):**
  - مدين `5105` (`Acc.SalariesExp`) بإجمالي الرواتب والبدلات.
  - مدين `2106` (`Acc.AccruedCommissions`) بإجمالي العمولات المدمجة من `SalesCommission` (وتحديث حالتها إلى `PAID`).
  - مدين `5107` (`Acc.EosAndGosiExp`) بحصة الشركة في التأمينات + مخصص نهاية الخدمة الشهري.
  - دائن `2108` (`Acc.SalariesPayable`) بصافي الرواتب المستحقة للموظفين.
  - دائن `2109` (`Acc.GosiPayable`) بإجمالي التأمينات (حصة الموظف + حصة الشركة).
  - دائن `2110` (`Acc.EndOfServiceProvision`) بمخصص نهاية الخدمة، ودائن `1109` بقسط السلف المستقطع.
- **مسار التجهيز (`PDI`):** عند تحديث مرحلة في `/api/vehicles/[id]/reconditioning` إلى `COMPLETED` مع `cost > 0`، يُستدعى `postVehicleExpense` تلقائياً داخل نفس الـ `$transaction` لرسملة التكلفة.
- **ذكاء المخزون الراكد (`lib/analytics/InventoryIntelligenceService.ts`):**
  - حساب عمر كل سيارة متاحة `daysInStock = diffDays(now, purchaseDate)` وتصنيفها (`0-30`, `31-60`, `61-90`, `90+`).
  - اقتراح تحويل `BranchTransfer` إذا تجاوزت السيارة 60 يوماً وكان متوسط سرعة بيع نفس الموديل في فرع آخر أقل بنسبة 30%+.
- **فك تشفير `VIN`:** مسار `/api/vehicles/decode-vin?vin=...` يتصل بـ `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{vin}?format=json` بمهلة `4s` مع Cache في الذاكرة/القاعدة.

## المرحلة 5: التحسينات المؤسسية المتقدمة والتوسع (مستمر)

**الهدف البرمجي:** تغطية متطلبات التشغيل طويلة المدى، التحول إلى PWA ميداني بدلاً من Electron، الأمان المتقدم (`2FA` و`PDPL`)، وتعدد الشركات (`Multi-Tenant SaaS`).

### 5.1 المحاسبة المتقدمة والعملات والزكاة
- [ ] **إقفال السنة المالية (`postYearEndClosing` في `AccountingService.ts`):** تصفير أرصدة حسابات `REVENUE` (`4xxx`) و`EXPENSE` (`5xxx`) وترحيل الصافي إلى `3102` (`Acc.RetainedEarnings`) مع إغلاق جميع فترات السنة.
- [ ] **تعدد العملات (`Currency` & `ExchangeRate`):** تخزين `currencyCode` و`exchangeRate` على `PurchaseOrder` و`Invoice` وترحيل فروق الصرف المحققة عند السداد إلى `4106` (`Acc.FxGain`) أو `5108` (`Acc.FxLoss`).
- [ ] **مخصص الزكاة وضريبة الاستقطاع:** خدمة `lib/accounting/ZakatService.ts` لاحتساب وعاء الزكاة السنوي (`2.5%`) وترحيل القيد: مدين `5109` / دائن `2111`.

### 5.2 تجربة الميدان (PWA + VIN Scanner) وثنائية اللغة
- [ ] **تحويل النظام إلى PWA (استبدال Electron):** إضافة `app/manifest.ts` وService Worker خفيف لتثبيت النظام على الكمبيوتر والجوال، ودمج مكتبة `@zxing/browser` لمسح باركود `VIN` بالكاميرا في `/vehicles` (مع الإبقاء على خيار `Tauri` فقط إن احتجت وصولاً مباشراً للعتاد المحلي).
- [ ] **ثنائية اللغة (`AR / EN`):** إضافة `next-intl` وتفعيل `dir={locale === 'ar' ? 'rtl' : 'ltr'}` في `app/layout.tsx` والاستفادة من حقول `nameEn` الموجودة في `Branch` و`Account` و`CarBrand`.
- [ ] **تتبع المفاتيح وسيارات العرض (`KeyCustodyLog` & `DemoCar`):** سجل استلام وتسليم مفاتيح السيارات ولوحات التجربة، وزر تحويل سيارة العرض (`DEMO`) إلى مخزون مستعمل (`USED`).

### 5.3 الأمان المتقدم والامتثال (`2FA` و`PDPL`) والتكامل المفتوح
- [ ] **المصادقة الثنائية وإدارة الجلسات (`UserSession` + `totpSecretEncrypted`):**
  - تخزين `jti` في جدول `UserSession` والتحقق منه في `lib/auth.ts` لإتاحة زر **إنهاء جميع الجلسات فوراً (`Revoke All`)** عند مغادرة موظف.
  - إضافة `otplib` لتفعيل `2FA / TOTP` الإلزامي لـ `SUPER_ADMIN` و`ACCOUNTANT`.
- [ ] **الامتثال لـ `PDPL`:** دالة `maskSensitiveFields` في `lib/privacy.ts` لإخفاء أرقام الهويات والهواتف جزئياً في السجلات والتقارير المصدّرة لغير المصرح لهم.
- [ ] **مفاتيح API وWebhooks (`ApiKey` & `WebhookSubscription`):** إرسال أحداث موقّعة (`vehicle.published`, `vehicle.sold`, `invoice.cleared`) لربط المعرض مع منصات الإعلانات (حراج/سيارة) أو `Power BI`.
- [ ] **تعدد الشركات (`Organization` — Multi-Tenant SaaS):** إضافة `organizationId` على `Branch` و`User` و`Account` و`Customer` و`Supplier` مع فرض العزل على مستوى `resolveBranchScope` (وإمكانية فصل الـ Backend مستقبلاً إلى **NestJS** مع إعادة استخدام نفس `AccountingService.ts` و`prisma/schema.prisma` فقط عند إطلاق تطبيق جوال أصلي).

## الضوابط الهندسية الإلزامية لكل Pull Request

- [ ] **الدقة المالية:** استخدام `decimal.js` عبر `lib/money.ts` حصراً، وتخزين المبالغ في PostgreSQL كـ `@db.Decimal(14, 2)`.
- [ ] **سلامة القيد المزدوج:** كل عملية مالية تُنفّذ داخل `prisma.$transaction` وتمر عبر `assertBalancedLines`؛ لا تعديل ولا حذف للقيود المرحّلة.
- [ ] **الأمان والعزل:** كل مسار محمي يبدأ بـ `resolveBranchScope` + `requireRole` (أو `requirePermission`) + تحقق `Zod` + تسجيل `logAudit`.
- [ ] **أداء PostgreSQL:** استخدام `mode: 'insensitive'` للبحث النصي، وتغطية كل فلتر متكرر بـ `@@index`، وتمرير `tsc --noEmit` و`npm run lint` و`vitest run` و`npm run build`.
