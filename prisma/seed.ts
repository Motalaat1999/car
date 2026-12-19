import { PrismaClient, Prisma } from '@prisma/client';
import crypto from 'crypto';
import { DEFAULT_CAR_BRANDS } from '../lib/brands';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

async function main() {
  console.log('🚀 Starting Multi-Branch Car Dealership ERP seed...');

  // 1. Seed Branches (Riyadh Main + Jeddah Demo)
  const riyadhBranch = await prisma.branch.upsert({
    where: { code: 'RYD-01' },
    update: {},
    create: {
      code: 'RYD-01',
      nameAr: 'الفرع الرئيسي — الرياض',
      nameEn: 'Main Branch — Riyadh',
      city: 'الرياض',
      address: 'طريق خريص، حي النسيم، الرياض',
      phone: '0112345678',
      crNumber: '1010123456',
      isActive: true,
      isMain: true,
    },
  });

  const jeddahBranch = await prisma.branch.upsert({
    where: { code: 'JED-02' },
    update: {},
    create: {
      code: 'JED-02',
      nameAr: 'فرع جدة — السليمانية',
      nameEn: 'Jeddah Branch — Sulaymaniyah',
      city: 'جدة',
      address: 'طريق المدينة المنورة، حي السليمانية، جدة',
      phone: '0126543210',
      crNumber: '4030654321',
      isActive: true,
      isMain: false,
    },
  });

  // 1b. Seed Car Brands Database
  const brandMap = new Map<string, number>();
  for (const b of DEFAULT_CAR_BRANDS) {
    const upsertedBrand = await prisma.carBrand.upsert({
      where: { slug: b.slug },
      update: {
        nameAr: b.nameAr,
        nameEn: b.nameEn,
        country: b.country,
        logoUrl: b.logoUrl,
        accentHex: b.accentHex,
        sortOrder: b.sortOrder,
      },
      create: b,
    });
    brandMap.set(b.slug, upsertedBrand.id);
  }

  // 2. Seed Unified Chart of Accounts (including 1107 Vehicles in Transit)
  const accounts = [
    // Current Assets (الأصول المتداولة)
    { code: '1101', nameAr: 'الصندوق الرئيسي والعُهد النقدية', nameEn: 'Cash & Petty Cash', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1102', nameAr: 'البنوك والحسابات الجارية', nameEn: 'Banks & Current Accounts', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1103', nameAr: 'الذمم المدينة (العملاء)', nameEn: 'Accounts Receivable', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1104', nameAr: 'ذمم جهات وبنوك التمويل', nameEn: 'Financing Banks Receivable', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1105', nameAr: 'مخزون السيارات الجديدة', nameEn: 'New Vehicles Inventory', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1106', nameAr: 'مخزون السيارات المستعملة', nameEn: 'Used Vehicles Inventory', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1107', nameAr: 'سيارات في الطريق (ترانزيت)', nameEn: 'Vehicles in Transit', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1108', nameAr: 'ضريبة القيمة المضافة - مدخلات', nameEn: 'VAT Input Receivable', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1109', nameAr: 'عُهد الموظفين والمصاريف النثرية', nameEn: 'Employee Custodies & Petty Cash', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1110', nameAr: 'شيكات تحت التحصيل', nameEn: 'Checks Under Collection', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1111', nameAr: 'مخزون قطع الغيار والإكسسوارات', nameEn: 'Parts & Accessories Inventory', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1112', nameAr: 'اعتمادات وتكاليف استيراد قيد التسوية', nameEn: 'Import & Landed Cost Clearing', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },

    // Fixed Assets (الأصول الثابتة)
    { code: '1201', nameAr: 'الأصول الثابتة - التكلفة', nameEn: 'Fixed Assets - Cost', type: 'ASSET', normalSide: 'DEBIT', isSystem: true },
    { code: '1202', nameAr: 'مجمع إهلاك الأصول الثابتة', nameEn: 'Accumulated Depreciation', type: 'ASSET', normalSide: 'CREDIT', isSystem: true },

    // Liabilities (الالتزامات)
    { code: '2101', nameAr: 'الموردون (الذمم الدائنة)', nameEn: 'Accounts Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2102', nameAr: 'عربون العملاء (إيرادات مقدمة)', nameEn: 'Customer Deposits / Unearned Revenue', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2103', nameAr: 'ذمم ملاك سيارات الأمانة', nameEn: 'Consignment Owners Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2104', nameAr: 'ضريبة القيمة المضافة - مخرجات', nameEn: 'VAT Output Liability', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2105', nameAr: 'ضريبة القيمة المضافة المستحقة للتسوية', nameEn: 'VAT Payable (Net Settlement)', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2106', nameAr: 'عمولات ومصروفات مستحقة', nameEn: 'Accrued Commissions & Expenses', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2107', nameAr: 'شيكات مؤجلة تحت الدفع', nameEn: 'Post-Dated Checks Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2108', nameAr: 'رواتب وأجور مستحقة', nameEn: 'Salaries & Wages Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2109', nameAr: 'مستحقات التأمينات الاجتماعية', nameEn: 'GOSI Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2110', nameAr: 'مخصص مكافأة نهاية الخدمة', nameEn: 'End of Service Provision', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },
    { code: '2111', nameAr: 'مخصص الزكاة وضريبة الاستقطاع', nameEn: 'Zakat & WHT Payable', type: 'LIABILITY', normalSide: 'CREDIT', isSystem: true },

    // Equity (حقوق الملكية)
    { code: '3101', nameAr: 'رأس المال', nameEn: 'Share Capital', type: 'EQUITY', normalSide: 'CREDIT', isSystem: true },
    { code: '3102', nameAr: 'الأرباح المبقاة', nameEn: 'Retained Earnings', type: 'EQUITY', normalSide: 'CREDIT', isSystem: true },

    // Revenues (الإيرادات)
    { code: '4101', nameAr: 'إيراد مبيعات السيارات الجديدة', nameEn: 'New Vehicle Sales Revenue', type: 'REVENUE', normalSide: 'CREDIT', isSystem: true },
    { code: '4102', nameAr: 'إيراد مبيعات السيارات المستعملة', nameEn: 'Used Vehicle Sales Revenue', type: 'REVENUE', normalSide: 'CREDIT', isSystem: true },
    { code: '4103', nameAr: 'إيراد عمولات بيع سيارات الأمانة', nameEn: 'Consignment Commission Revenue', type: 'REVENUE', normalSide: 'CREDIT', isSystem: true },
    { code: '4104', nameAr: 'مردودات ومسموحات المبيعات', nameEn: 'Sales Returns & Allowances', type: 'REVENUE', normalSide: 'DEBIT', isSystem: true },
    { code: '4105', nameAr: 'إيرادات الإضافات والتأمين والتمويل', nameEn: 'Add-ons, Insurance & F&I Revenue', type: 'REVENUE', normalSide: 'CREDIT', isSystem: true },
    { code: '4106', nameAr: 'أرباح فروق عملة', nameEn: 'Foreign Exchange Gain', type: 'REVENUE', normalSide: 'CREDIT', isSystem: true },

    // Expenses & COGS (التكاليف والمصروفات)
    { code: '5101', nameAr: 'تكلفة السيارات المباعة (COGS)', nameEn: 'Cost of Vehicles Sold', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5102', nameAr: 'مصروفات تشغيلية وإدارية', nameEn: 'Operating & Administrative Expenses', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5103', nameAr: 'مصروف عمولات مناديب المبيعات', nameEn: 'Sales Commissions Expense', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5104', nameAr: 'مصروفات نقل وتجهيز غير مرسملة', nameEn: 'Non-Capitalized Transport & Prep Expenses', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5105', nameAr: 'مصروف الرواتب والأجور', nameEn: 'Salaries & Wages Expense', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5106', nameAr: 'مصروف الإهلاك', nameEn: 'Depreciation Expense', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5107', nameAr: 'مصروف نهاية الخدمة والتأمينات', nameEn: 'EOS & GOSI Expense', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5108', nameAr: 'خسائر فروق عملة', nameEn: 'Foreign Exchange Loss', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
    { code: '5109', nameAr: 'مصروف الزكاة', nameEn: 'Zakat Expense', type: 'EXPENSE', normalSide: 'DEBIT', isSystem: true },
  ];

  const accountMap = new Map<string, number>();
  for (const acc of accounts) {
    const upserted = await prisma.account.upsert({
      where: { code: acc.code },
      update: { nameAr: acc.nameAr, nameEn: acc.nameEn, type: acc.type, normalSide: acc.normalSide },
      create: acc,
    });
    accountMap.set(acc.code, upserted.id);
  }

  // 3. Seed Branch Cash & Bank Sub-accounts
  const cashAccId = accountMap.get('1101')!;
  const bankAccId = accountMap.get('1102')!;

  const cashAccounts = [
    { branchId: riyadhBranch.id, accountId: cashAccId, code: 'RYD-CASH-01', nameAr: 'الصندوق الرئيسي — الرياض', type: 'CASH_SAFE', balance: new Prisma.Decimal('500000.00') },
    { branchId: riyadhBranch.id, accountId: bankAccId, code: 'RYD-BANK-01', nameAr: 'حساب البنك الأهلي — الرياض', type: 'BANK_ACCOUNT', balance: new Prisma.Decimal('2000000.00') },
    { branchId: riyadhBranch.id, accountId: cashAccId, code: 'RYD-PETTY-01', nameAr: 'عهدة الصيانة والنقل — الرياض', type: 'PETTY_CASH', balance: new Prisma.Decimal('25000.00') },
    { branchId: jeddahBranch.id, accountId: cashAccId, code: 'JED-CASH-01', nameAr: 'الصندوق الرئيسي — جدة', type: 'CASH_SAFE', balance: new Prisma.Decimal('250000.00') },
    { branchId: jeddahBranch.id, accountId: bankAccId, code: 'JED-BANK-01', nameAr: 'حساب مصرف الراجحي — جدة', type: 'BANK_ACCOUNT', balance: new Prisma.Decimal('1000000.00') },
    { branchId: jeddahBranch.id, accountId: cashAccId, code: 'JED-PETTY-01', nameAr: 'عهدة الصيانة والنقل — جدة', type: 'PETTY_CASH', balance: new Prisma.Decimal('15000.00') },
  ];

  for (const ca of cashAccounts) {
    await prisma.branchCashAccount.upsert({
      where: { branchId_code: { branchId: ca.branchId, code: ca.code } },
      update: {},
      create: ca,
    });
  }

  // 4. Seed ZatcaEgsUnit per Branch
  const defaultPih = 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

  await prisma.zatcaEgsUnit.upsert({
    where: { branchId: riyadhBranch.id },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      egsSerial: '1-AutoERP|2-RYD01|3-001',
      modelName: 'AutoERP-RYD-POS',
      crn: riyadhBranch.crNumber,
      vatNumber: '310123456700003',
      vatName: 'شركة النخبة لتجارة السيارات — الفرع الرئيسي الرياض',
      location: 'الرياض',
      environment: 'SANDBOX',
      icv: 0,
      lastPih: defaultPih,
      status: 'DRAFT',
    },
  });

  await prisma.zatcaEgsUnit.upsert({
    where: { branchId: jeddahBranch.id },
    update: {},
    create: {
      branchId: jeddahBranch.id,
      egsSerial: '1-AutoERP|2-JED02|3-002',
      modelName: 'AutoERP-JED-POS',
      crn: jeddahBranch.crNumber,
      vatNumber: '310123456700003',
      vatName: 'شركة النخبة لتجارة السيارات — فرع جدة',
      location: 'جدة',
      environment: 'SANDBOX',
      icv: 0,
      lastPih: defaultPih,
      status: 'DRAFT',
    },
  });

  // 5. Seed Users & Branch Access (SUPER_ADMIN + test roles)
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@autoerp.sa' },
    update: {},
    create: {
      name: 'المدير العام (الإدارة التنفيذية)',
      email: 'admin@autoerp.sa',
      passwordHash: hashPassword('Admin@1234'),
      phone: '0500000001',
      isActive: true,
    },
  });

  for (const branch of [riyadhBranch, jeddahBranch]) {
    await prisma.userBranchAccess.upsert({
      where: { userId_branchId: { userId: superAdmin.id, branchId: branch.id } },
      update: { role: 'SUPER_ADMIN' },
      create: { userId: superAdmin.id, branchId: branch.id, role: 'SUPER_ADMIN' },
    });
  }

  const branchManagerRyd = await prisma.user.upsert({
    where: { email: 'manager.ryd@autoerp.sa' },
    update: {},
    create: {
      name: 'مدير فرع الرياض',
      email: 'manager.ryd@autoerp.sa',
      passwordHash: hashPassword('Manager@1234'),
      phone: '0500000002',
      isActive: true,
    },
  });
  await prisma.userBranchAccess.upsert({
    where: { userId_branchId: { userId: branchManagerRyd.id, branchId: riyadhBranch.id } },
    update: { role: 'BRANCH_MANAGER' },
    create: { userId: branchManagerRyd.id, branchId: riyadhBranch.id, role: 'BRANCH_MANAGER' },
  });

  const accountant = await prisma.user.upsert({
    where: { email: 'accountant@autoerp.sa' },
    update: {},
    create: {
      name: 'المحاسب المالي',
      email: 'accountant@autoerp.sa',
      passwordHash: hashPassword('Account@1234'),
      phone: '0500000003',
      isActive: true,
    },
  });
  for (const branch of [riyadhBranch, jeddahBranch]) {
    await prisma.userBranchAccess.upsert({
      where: { userId_branchId: { userId: accountant.id, branchId: branch.id } },
      update: { role: 'ACCOUNTANT' },
      create: { userId: accountant.id, branchId: branch.id, role: 'ACCOUNTANT' },
    });
  }

  const salesRepRyd = await prisma.user.upsert({
    where: { email: 'sales.ryd@autoerp.sa' },
    update: {},
    create: {
      name: 'مندوب مبيعات الرياض',
      email: 'sales.ryd@autoerp.sa',
      passwordHash: hashPassword('Sales@1234'),
      phone: '0500000004',
      isActive: true,
    },
  });
  await prisma.userBranchAccess.upsert({
    where: { userId_branchId: { userId: salesRepRyd.id, branchId: riyadhBranch.id } },
    update: { role: 'SALES_REP' },
    create: { userId: salesRepRyd.id, branchId: riyadhBranch.id, role: 'SALES_REP' },
  });

  // 6. Seed Opening Capital Journal Entries (matching Branch Cash Accounts balances)
  const existingOpening = await prisma.journalEntry.findUnique({ where: { entryNumber: 'JRN-OB-RYD-001' } });
  if (!existingOpening) {
    const capitalAccId = accountMap.get('3101')!;
    const rydCashTotal = new Prisma.Decimal('525000.00');
    const rydBankTotal = new Prisma.Decimal('2000000.00');
    const rydTotal = rydCashTotal.plus(rydBankTotal);

    await prisma.journalEntry.create({
      data: {
        branchId: riyadhBranch.id,
        entryNumber: 'JRN-OB-RYD-001',
        sourceType: 'OPENING',
        reference: 'رصيد افتتاحي — فرع الرياض',
        description: 'إثبات الأرصدة النقدية والبنكية الافتتاحية لفرع الرياض',
        totalDebit: rydTotal,
        totalCredit: rydTotal,
        createdById: superAdmin.id,
        lines: {
          create: [
            { branchId: riyadhBranch.id, accountId: cashAccId, debit: rydCashTotal, credit: new Prisma.Decimal(0), description: 'الصندوق والعهد الافتتاحية — الرياض' },
            { branchId: riyadhBranch.id, accountId: bankAccId, debit: rydBankTotal, credit: new Prisma.Decimal(0), description: 'رصيد البنك الافتتاحي — الرياض' },
            { branchId: riyadhBranch.id, accountId: capitalAccId, debit: new Prisma.Decimal(0), credit: rydTotal, description: 'رأس المال الافتتاحي — فرع الرياض' },
          ],
        },
      },
    });

    const jedCashTotal = new Prisma.Decimal('265000.00');
    const jedBankTotal = new Prisma.Decimal('1000000.00');
    const jedTotal = jedCashTotal.plus(jedBankTotal);

    await prisma.journalEntry.create({
      data: {
        branchId: jeddahBranch.id,
        entryNumber: 'JRN-OB-JED-001',
        sourceType: 'OPENING',
        reference: 'رصيد افتتاحي — فرع جدة',
        description: 'إثبات الأرصدة النقدية والبنكية الافتتاحية لفرع جدة',
        totalDebit: jedTotal,
        totalCredit: jedTotal,
        createdById: superAdmin.id,
        lines: {
          create: [
            { branchId: jeddahBranch.id, accountId: cashAccId, debit: jedCashTotal, credit: new Prisma.Decimal(0), description: 'الصندوق والعهد الافتتاحية — جدة' },
            { branchId: jeddahBranch.id, accountId: bankAccId, debit: jedBankTotal, credit: new Prisma.Decimal(0), description: 'رصيد البنك الافتتاحي — جدة' },
            { branchId: jeddahBranch.id, accountId: capitalAccId, debit: new Prisma.Decimal(0), credit: jedTotal, description: 'رأس المال الافتتاحي — فرع جدة' },
          ],
        },
      },
    });
  }

  // 7. Seed Sample Parties (Customers, Bank, Supplier) & Vehicles
  const supplier = await prisma.supplier.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'شركة التوريد الوطنية للسيارات',
      taxId: '300011223300003',
      crNumber: '1010998877',
      phone: '0114445566',
      address: 'الرياض — المنطقة الصناعية الثانية',
      city: 'الرياض',
    },
  });

  await prisma.customer.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'عبدالله محمد القحطاني',
      customerType: 'INDIVIDUAL',
      nationalId: '1098765432',
      phone: '0551122334',
      address: 'حي الملقا، الرياض',
      city: 'الرياض',
    },
  });

  await prisma.customer.upsert({
    where: { id: 2 },
    update: {},
    create: {
      name: 'شركة الأفق اللوجستية المحدودة',
      customerType: 'COMPANY',
      taxId: '310987654300003',
      crNumber: '1010554433',
      phone: '0118889900',
      address: 'طريق الملك فهد، الرياض',
      city: 'الرياض',
    },
  });

  await prisma.customer.upsert({
    where: { id: 3 },
    update: {},
    create: {
      name: 'شركة عبد اللطيف جميل للتمويل',
      customerType: 'FINANCE_BANK',
      taxId: '300055667700003',
      crNumber: '4030112233',
      phone: '8002442211',
      address: 'طريق الملك عبدالعزيز، جدة',
      city: 'جدة',
    },
  });

  const existingVeh1 = await prisma.vehicle.findUnique({ where: { vin: 'JTDKN3DU5A0123456' } });
  if (!existingVeh1) {
    const newInvAccId = accountMap.get('1105')!;
    const usedInvAccId = accountMap.get('1106')!;
    const capitalAccId = accountMap.get('3101')!;

    const v1Cost = new Prisma.Decimal('115000.00');
    const v1 = await prisma.vehicle.create({
      data: {
        branchId: riyadhBranch.id,
        brandId: brandMap.get('toyota') ?? null,
        vin: 'JTDKN3DU5A0123456',
        plateNumber: 'أ ب ج 1024',
        make: 'تويوتا',
        model: 'كامري GLE',
        year: 2026,
        color: 'أبيض لؤلؤي',
        condition: 'NEW',
        ownershipType: 'OWNED',
        mileage: 0,
        originalPurchasePrice: v1Cost,
        capitalizedExpenses: new Prisma.Decimal('0.00'),
        suggestedSalePrice: new Prisma.Decimal('132000.00'),
        status: 'AVAILABLE',
        supplierId: supplier.id,
        notes: 'مخزون افتتاحي — فرع الرياض',
      },
    });

    await prisma.journalEntry.create({
      data: {
        branchId: riyadhBranch.id,
        entryNumber: 'JRN-OB-VEH-001',
        sourceType: 'OPENING',
        sourceId: v1.id,
        reference: `مخزون افتتاحي — ${v1.vin}`,
        description: `إثبات سيارة ${v1.make} ${v1.model} بالمخزون الافتتاحي`,
        totalDebit: v1Cost,
        totalCredit: v1Cost,
        createdById: superAdmin.id,
        lines: {
          create: [
            { branchId: riyadhBranch.id, accountId: newInvAccId, vehicleId: v1.id, debit: v1Cost, credit: new Prisma.Decimal(0), description: `مخزون سيارات جديدة - ${v1.vin}` },
            { branchId: riyadhBranch.id, accountId: capitalAccId, vehicleId: v1.id, debit: new Prisma.Decimal(0), credit: v1Cost, description: `رصيد افتتاحي - ${v1.vin}` },
          ],
        },
      },
    });

    const v2Cost = new Prisma.Decimal('145000.00');
    const v2 = await prisma.vehicle.create({
      data: {
        branchId: jeddahBranch.id,
        brandId: brandMap.get('lexus') ?? null,
        vin: '5UXCR6C09L9B98765',
        plateNumber: 'ح ط ي 5588',
        make: 'لكزس',
        model: 'ES 350',
        year: 2023,
        color: 'أسود ملكي',
        condition: 'USED',
        ownershipType: 'OWNED',
        mileage: 42000,
        originalPurchasePrice: v2Cost,
        capitalizedExpenses: new Prisma.Decimal('0.00'),
        suggestedSalePrice: new Prisma.Decimal('172000.00'),
        status: 'AVAILABLE',
        notes: 'سيارة مستعملة مؤهلة لهامش الربح — فرع جدة',
      },
    });

    await prisma.journalEntry.create({
      data: {
        branchId: jeddahBranch.id,
        entryNumber: 'JRN-OB-VEH-002',
        sourceType: 'OPENING',
        sourceId: v2.id,
        reference: `مخزون افتتاحي — ${v2.vin}`,
        description: `إثبات سيارة ${v2.make} ${v2.model} بالمخزون الافتتاحي`,
        totalDebit: v2Cost,
        totalCredit: v2Cost,
        createdById: superAdmin.id,
        lines: {
          create: [
            { branchId: jeddahBranch.id, accountId: usedInvAccId, vehicleId: v2.id, debit: v2Cost, credit: new Prisma.Decimal(0), description: `مخزون سيارات مستعملة - ${v2.vin}` },
            { branchId: jeddahBranch.id, accountId: capitalAccId, vehicleId: v2.id, debit: new Prisma.Decimal(0), credit: v2Cost, description: `رصيد افتتاحي - ${v2.vin}` },
          ],
        },
      },
    });
  }

  // 8. Seed System Settings
  const defaultSettings = [
    { key: 'company_name_ar', value: 'شركة النخبة لتجارة السيارات' },
    { key: 'company_name_en', value: 'Al-Nokhba Automotive Co.' },
    { key: 'vat_number', value: '310123456700003' },
    { key: 'default_commission_rate', value: '0.015' },
  ];

  for (const s of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  // 9. Seed Default Add-on Products (F&I)
  const addOns = [
    { code: 'TINT-01', nameAr: 'تظليل عازل حراري', nameEn: 'Thermal Window Tint', defaultPrice: new Prisma.Decimal('1500.00') },
    { code: 'PPF-01', nameAr: 'حماية طلاء نانو سيراميك', nameEn: 'Nano Ceramic Protection', defaultPrice: new Prisma.Decimal('3200.00') },
    { code: 'WARR-EXT', nameAr: 'ضمان ممتد (سنتان إضافيتان)', nameEn: 'Extended Warranty (2 Years)', defaultPrice: new Prisma.Decimal('4500.00') },
    { code: 'INS-01', nameAr: 'عمولة تأمين وتمويل', nameEn: 'Insurance & F&I Fee', defaultPrice: new Prisma.Decimal('800.00') },
  ];
  for (const a of addOns) {
    await prisma.addOnProduct.upsert({
      where: { code: a.code },
      update: {},
      create: { ...a, vatRate: new Prisma.Decimal('0.1500'), accountCode: '4105' },
    });
  }

  // 10. Seed Default Currencies
  const currencies = [
    { code: 'SAR', nameAr: 'ريال سعودي', symbol: 'ر.س', isBase: true },
    { code: 'USD', nameAr: 'دولار أمريكي', symbol: '$', isBase: false },
    { code: 'AED', nameAr: 'درهم إماراتي', symbol: 'د.إ', isBase: false },
  ];
  for (const c of currencies) {
    await prisma.currency.upsert({
      where: { code: c.code },
      update: {},
      create: c,
    });
  }

  // 11. Seed Phase 2-6 Operational & ERP Demo Data (Idempotent)
  const existingOrg = await prisma.organization.upsert({
    where: { code: 'NOKHBA' },
    update: {},
    create: { code: 'NOKHBA', nameAr: 'مجموعة النخبة للسيارات', nameEn: 'Al-Nokhba Automotive Group' },
  });
  await prisma.branch.updateMany({
    where: { organizationId: null },
    data: { organizationId: existingOrg.id },
  });

  const seededVehicle1 = await prisma.vehicle.findUnique({ where: { vin: 'JTDKN3DU5A0123456' } });
  const rydBankAcc = await prisma.branchCashAccount.findFirst({
    where: { branchId: riyadhBranch.id, type: 'BANK_ACCOUNT' },
  });

  const repProfile = await prisma.salesRepProfile.upsert({
    where: { userId: salesRepRyd.id },
    update: {},
    create: {
      userId: salesRepRyd.id,
      branchId: riyadhBranch.id,
      commissionMode: 'PERCENTAGE',
      baseCommissionValue: new Prisma.Decimal('0.015'),
      maxDiscountPercent: new Prisma.Decimal('3.00'),
    },
  });
  const nowDate = new Date();
  await prisma.salesTarget.upsert({
    where: {
      repProfileId_year_month: {
        repProfileId: repProfile.id,
        year: nowDate.getFullYear(),
        month: nowDate.getMonth() + 1,
      },
    },
    update: {},
    create: {
      repProfileId: repProfile.id,
      year: nowDate.getFullYear(),
      month: nowDate.getMonth() + 1,
      targetCars: 8,
      targetRevenue: new Prisma.Decimal('950000.00'),
    },
  });

  if ((await prisma.lead.count()) === 0) {
    const lead = await prisma.lead.create({
      data: {
        branchId: riyadhBranch.id,
        assignedRepId: salesRepRyd.id,
        customerId: 1,
        vehicleId: seededVehicle1?.id ?? null,
        fullName: 'فهد سعد العتيبي',
        phone: '0559988776',
        source: 'SHOWROOM',
        stage: 'TEST_DRIVE',
        budget: new Prisma.Decimal('135000.00'),
        nextFollowUpAt: new Date(Date.now() + 2 * 86_400_000),
      },
    });
    if (seededVehicle1) {
      await prisma.testDrive.create({
        data: {
          branchId: riyadhBranch.id,
          leadId: lead.id,
          vehicleId: seededVehicle1.id,
          driverLicense: 'DL-10998877',
          scheduledAt: new Date(Date.now() + 86_400_000),
          status: 'SCHEDULED',
        },
      });
    }
  }

  if ((await prisma.tradeInAppraisal.count()) === 0) {
    await prisma.tradeInAppraisal.create({
      data: {
        branchId: riyadhBranch.id,
        customerId: 1,
        vin: '2T1BURHE5JC099887',
        make: 'تويوتا',
        model: 'كورولا',
        year: 2021,
        mileage: 64000,
        estimatedValue: new Prisma.Decimal('48000.00'),
        approvedValue: new Prisma.Decimal('46000.00'),
        status: 'APPROVED',
        approvedById: branchManagerRyd.id,
        inspectionNotes: 'فحص سليم — دهان وكالة',
      },
    });
  }

  await prisma.fixedAsset.upsert({
    where: { assetCode: 'FA-RYD-001' },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      assetCode: 'FA-RYD-001',
      nameAr: 'أجهزة تشخيص وفحص إلكتروني للسيارات',
      category: 'EQUIPMENT',
      purchaseDate: new Date(nowDate.getFullYear(), 0, 15),
      purchaseCost: new Prisma.Decimal('48000.00'),
      salvageValue: new Prisma.Decimal('0.00'),
      usefulLifeMonths: 48,
      status: 'ACTIVE',
    },
  });

  if ((await prisma.postDatedCheck.count()) === 0) {
    await prisma.postDatedCheck.create({
      data: {
        branchId: riyadhBranch.id,
        direction: 'RECEIVABLE',
        checkNumber: 'CHK-884102',
        bankName: 'مصرف الراجحي',
        dueDate: new Date(Date.now() + 5 * 86_400_000),
        amount: new Prisma.Decimal('45000.00'),
        customerId: 2,
        status: 'PENDING',
      },
    });
  }

  await prisma.purchaseOrder.upsert({
    where: { poNumber: 'PO-RYD-2026-0001' },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      poNumber: 'PO-RYD-2026-0001',
      supplierId: supplier.id,
      status: 'APPROVED',
      totalAmount: new Prisma.Decimal('330000.00'),
      currency: 'SAR',
      itemsJson: JSON.stringify([{ make: 'تويوتا', model: 'كامري 2026', qty: 3, unitPrice: 110000 }]),
      createdById: superAdmin.id,
      approvedById: superAdmin.id,
    },
  });

  await prisma.inventoryItem.upsert({
    where: { branchId_sku: { branchId: riyadhBranch.id, sku: 'PART-FILT-01' } },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      sku: 'PART-FILT-01',
      nameAr: 'فلتر زيت أصلي تويوتا',
      quantity: new Prisma.Decimal('45.000'),
      avgCost: new Prisma.Decimal('35.00'),
      salePrice: new Prisma.Decimal('65.00'),
    },
  });

  await prisma.employee.upsert({
    where: { employeeNumber: 'EMP-1001' },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      userId: salesRepRyd.id,
      employeeNumber: 'EMP-1001',
      fullName: 'خالد ناصر الحربي',
      nationalId: '1088776655',
      jobTitle: 'مستشار مبيعات سيارات',
      basicSalary: new Prisma.Decimal('6500.00'),
      housingAllow: new Prisma.Decimal('1500.00'),
      transportAllow: new Prisma.Decimal('600.00'),
      hireDate: new Date(nowDate.getFullYear() - 1, 2, 1),
    },
  });

  await prisma.costCenter.upsert({
    where: { branchId_code: { branchId: riyadhBranch.id, code: 'CC-SHOWROOM' } },
    update: {},
    create: { branchId: riyadhBranch.id, code: 'CC-SHOWROOM', nameAr: 'مركز تكلفة صالة العرض — الرياض' },
  });

  if (seededVehicle1 && (await prisma.vehicleReconditioningStep.count()) === 0) {
    await prisma.vehicleReconditioningStep.create({
      data: {
        branchId: riyadhBranch.id,
        vehicleId: seededVehicle1.id,
        stage: 'INSPECTION',
        status: 'COMPLETED',
        cost: new Prisma.Decimal('0.00'),
        completedAt: new Date(),
        notes: 'فحص الاستلام مكتمل بدون ملاحظات',
      },
    });
  }

  if (rydBankAcc && (await prisma.bankStatementLine.count()) === 0) {
    await prisma.bankStatementLine.create({
      data: {
        branchId: riyadhBranch.id,
        cashAccountId: rydBankAcc.id,
        statementDate: new Date(),
        reference: 'OB-STMT-001',
        description: 'رصيد افتتاحي مطابق للحساب البنكي — الرياض',
        debit: new Prisma.Decimal('0.00'),
        credit: new Prisma.Decimal('2000000.00'),
        status: 'UNMATCHED',
        createdById: superAdmin.id,
      },
    });
  }

  await prisma.notification.upsert({
    where: { dedupeKey: 'welcome-autoerp-seed' },
    update: {},
    create: {
      branchId: riyadhBranch.id,
      type: 'APPROVAL_PENDING',
      title: 'مرحباً بك في AutoERP المتكامل',
      message: 'تم تفعيل جميع وحدات المبيعات والمحاسبة والمطابقة البنكية ومركز التنبيهات بنجاح.',
      link: '/accounting/reconciliation',
      dedupeKey: 'welcome-autoerp-seed',
    },
  });

  console.log('✅ Multi-Branch Seed completed successfully:');
  console.log(`   - Branches: ${riyadhBranch.code}, ${jeddahBranch.code}`);
  console.log(`   - Accounts: ${accounts.length} (including 1107 Vehicles in Transit)`);
  console.log('   - Users: admin@autoerp.sa (SUPER_ADMIN), manager.ryd@autoerp.sa, accountant@autoerp.sa, sales.ryd@autoerp.sa');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
