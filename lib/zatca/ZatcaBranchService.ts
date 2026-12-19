import crypto from 'crypto';
import {
  asCertificatePem,
  extractCertificateSignature,
  extractRawPublicKey,
  generateCreditNoteXml,
  generateCSR,
  generateECDSAKeyPair,
  generateInvoiceXml,
  generatePhase2TLV,
  parseCertificate,
  signInvoice,
  ZatcaApiClient,
  ZatcaError,
  type CreditNoteData,
  type InvoiceData,
  type InvoiceLineItem,
  type TaxCategoryId,
  type TaxSubtotal,
} from '@talha7k/zatca';
import { prisma } from '@/lib/prisma';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import { roundMoney, toDec } from '@/lib/money';
import { generateZatcaQR } from '@/lib/zatca';
import { dispatchWebhookEvent } from '@/lib/webhooks/dispatcher';

const DEFAULT_PIH =
  'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

function mapEnvironment(env: string): 'sandbox' | 'production' {
  return env === 'PRODUCTION' ? 'production' : 'sandbox';
}

export async function getOrCreateBranchEgs(branchId: number) {
  let egs = await prisma.zatcaEgsUnit.findUnique({
    where: { branchId },
    include: { branch: true },
  });

  if (!egs) {
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new Error('الفرع غير موجود.');
    egs = await prisma.zatcaEgsUnit.create({
      data: {
        branchId,
        egsSerial: `1-AutoERP|2-${branch.code}|3-${String(branch.id).padStart(3, '0')}`,
        modelName: `AutoERP-${branch.code}`,
        crn: branch.crNumber,
        vatName: branch.nameAr,
        location: branch.city,
        environment: 'SANDBOX',
        icv: 0,
        lastPih: DEFAULT_PIH,
        status: 'DRAFT',
      },
      include: { branch: true },
    });
  }

  return egs;
}

export async function getBranchZatcaStatus(branchId: number) {
  const egs = await getOrCreateBranchEgs(branchId);
  let certificateExpiry: string | null = null;

  const activeCert = egs.pcsid || egs.complianceCsid;
  if (activeCert) {
    try {
      const certPem = asCertificatePem(activeCert);
        const certInfo = parseCertificate(certPem);
      if (certInfo?.validTo) {
        certificateExpiry = new Date(certInfo.validTo).toISOString();
      }
    } catch {
      certificateExpiry = null;
    }
  }

  const [pendingCount, rejectedCount, clearedCount] = await Promise.all([
    prisma.invoice.count({
      where: {
        branchId,
        invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'] },
        zatcaStatus: { in: ['PENDING', 'QUEUED'] },
      },
    }),
    prisma.invoice.count({
      where: {
        branchId,
        invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'] },
        zatcaStatus: 'REJECTED',
      },
    }),
    prisma.invoice.count({
      where: {
        branchId,
        invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'] },
        zatcaStatus: { in: ['CLEARED', 'REPORTED'] },
      },
    }),
  ]);

  return {
    branchId: egs.branchId,
    branchNameAr: egs.branch.nameAr,
    branchCode: egs.branch.code,
    egsSerial: egs.egsSerial,
    modelName: egs.modelName,
    crn: egs.crn || '',
    vatNumber: egs.vatNumber || '',
    vatName: egs.vatName || '',
    location: egs.location || '',
    environment: egs.environment,
    status: egs.status,
    icv: egs.icv,
    hasPrivateKey: !!egs.privateKeyEncrypted,
    hasComplianceCsid: !!egs.complianceCsid,
    hasProductionCsid: !!egs.pcsid,
    certificateExpiry,
    stats: {
      pending: pendingCount,
      rejected: rejectedCount,
      cleared: clearedCount,
    },
    updatedAt: egs.updatedAt.toISOString(),
  };
}

export async function saveBranchEgsInfo(
  branchId: number,
  payload: {
    egsSerial?: string;
    modelName?: string;
    crn?: string;
    vatNumber?: string;
    vatName?: string;
    location?: string;
    environment?: string;
  }
) {
  const egs = await getOrCreateBranchEgs(branchId);
  return prisma.zatcaEgsUnit.update({
    where: { id: egs.id },
    data: {
      egsSerial: payload.egsSerial ?? egs.egsSerial,
      modelName: payload.modelName ?? egs.modelName,
      crn: payload.crn ?? egs.crn,
      vatNumber: payload.vatNumber ?? egs.vatNumber,
      vatName: payload.vatName ?? egs.vatName,
      location: payload.location ?? egs.location,
      environment: payload.environment ?? egs.environment,
    },
  });
}

export async function generateBranchCsr(branchId: number) {
  const egs = await getOrCreateBranchEgs(branchId);
  if (!egs.vatName || !egs.vatNumber || !egs.crn || !egs.location) {
    throw new Error('يرجى استكمال بيانات السجل التجاري والرقم الضريبي واسم المنشأة والمدينة للفرع أولاً.');
  }

  const { privateKey } = generateECDSAKeyPair();
  const csrResult = generateCSR({
    organizationNameAr: egs.vatName,
    organizationNameEn: egs.branch.nameEn || egs.vatName,
    vatNumber: egs.vatNumber,
    crNumber: egs.crn,
    country: 'SA',
    commonName: `${egs.vatName} - ${egs.branch.code}`,
    invoiceType: '1111',
    location: {
      city: egs.location,
      district: egs.location,
      street: egs.branch.address || egs.location,
      buildingNumber: '1234',
      postalCode: '12211',
    },
    egsSerialNumber: egs.egsSerial,
  }, egs.environment.toLowerCase());

  const encryptedKey = encryptSecret(privateKey);

  return prisma.zatcaEgsUnit.update({
    where: { id: egs.id },
    data: {
      privateKeyEncrypted: encryptedKey,
      csr: csrResult.csr,
      status: 'CSR_GENERATED',
    },
  });
}

export async function requestBranchComplianceCsid(branchId: number, otp: string) {
  if (!otp) throw new Error('رمز OTP مطلوب لإصدار شهادة الامتثال.');
  const egs = await getOrCreateBranchEgs(branchId);
  if (!egs.csr) throw new Error('يجب توليد طلب الشهادة (CSR) أولاً.');

  const client = new ZatcaApiClient({ environment: mapEnvironment(egs.environment) });
  const compliance = await client.requestComplianceCSID(egs.csr, otp);

  if (compliance.error || !compliance.binarySecurityToken) {
    throw new Error(compliance.error?.message || 'رفضت الهيئة طلب شهادة الامتثال. تحقق من الـ OTP.');
  }

  return prisma.zatcaEgsUnit.update({
    where: { id: egs.id },
    data: {
      complianceCsid: compliance.binarySecurityToken,
      pcsidSecretEncrypted: encryptSecret(compliance.secret),
      requestId: compliance.requestId,
      status: 'COMPLIANCE_CHECKED',
    },
  });
}

export async function requestBranchProductionCsid(branchId: number) {
  const egs = await getOrCreateBranchEgs(branchId);
  if (!egs.complianceCsid || !egs.pcsidSecretEncrypted || !egs.requestId) {
    throw new Error('يجب الحصول على شهادة الامتثال (Compliance CSID) أولاً.');
  }

  const secret = decryptSecret(egs.pcsidSecretEncrypted);
  const client = new ZatcaApiClient({ environment: mapEnvironment(egs.environment) });
  const production = await client.requestProductionCSID(
    { binarySecurityToken: egs.complianceCsid, secret },
    egs.requestId
  );

  if (production.error || !production.binarySecurityToken) {
    throw new Error(production.error?.message || 'فشل استخراج شهادة الإنتاج من الهيئة.');
  }

  return prisma.zatcaEgsUnit.update({
    where: { id: egs.id },
    data: {
      pcsid: production.binarySecurityToken,
      pcsidSecretEncrypted: encryptSecret(production.secret),
      status: 'PRODUCTION_READY',
    },
  });
}

/**
 * Generates UBL 2.1 XML, signs it using the branch's ZatcaEgsUnit, and advances the
 * branch's ICV/PIH inside an atomic transaction.
 *
 * Concurrency / Locking:
 * - On PostgreSQL: uses `SELECT * FROM "ZatcaEgsUnit" WHERE "branchId" = $1 FOR UPDATE`.
 * - On SQLite: Prisma `$transaction` serializes write lock across the database, and an
 *   atomic conditional `updateMany` verifies the `icv` did not race before committing.
 */
export async function signBranchInvoice(invoiceId: number) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        branch: true,
        customer: true,
        vehicle: true,
        originalInvoice: true,
        addOns: { include: { product: true } },
      },
    });

    if (!invoice) throw new Error(`الفاتورة رقم ${invoiceId} غير موجودة.`);

    const supportedTypes = ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'];
    if (!supportedTypes.includes(invoice.invoiceType)) {
      throw new Error(`نوع الفاتورة (${invoice.invoiceType}) لا يخضع للفوترة الإلكترونية.`);
    }

    // Lock per-branch EGS Unit
    const dbUrl = process.env.DATABASE_URL || '';
    if (dbUrl.startsWith('postgres')) {
      await tx.$queryRawUnsafe(
        'SELECT * FROM "ZatcaEgsUnit" WHERE "branchId" = $1 FOR UPDATE',
        invoice.branchId
      );
    }

    const egs = await tx.zatcaEgsUnit.findUnique({
      where: { branchId: invoice.branchId },
    });
    if (!egs) {
      throw new Error(`لا توجد وحدة فوترة (ZatcaEgsUnit) مهيأة للفرع رقم ${invoice.branchId}.`);
    }

    const subtotal = roundMoney(invoice.subtotal).toNumber();
    const vatAmount = roundMoney(invoice.vatAmount).toNumber();
    const total = roundMoney(invoice.totalAmount).toNumber();
    const vatRate = toDec(invoice.vatRate).toNumber();

    const uuid = invoice.zatcaUUID || crypto.randomUUID();
    const nextIcv = invoice.zatcaICV ?? egs.icv + 1;
    const pih = invoice.zatcaPIH ?? egs.lastPih;

    const dateObj = new Date(invoice.issueDate);
    const issueDate = dateObj.toISOString().split('T')[0];
    const issueTime = dateObj.toTimeString().split(' ')[0];

    // If EGS onboarding is not completed yet, still generate a Phase 1 fallback QR so printing works in sandbox/local mode
    if (!egs.privateKeyEncrypted || (!egs.pcsid && !egs.complianceCsid)) {
      const fallbackQr = generateZatcaQR(
        egs.vatName || invoice.branch.nameAr,
        egs.vatNumber || '310123456700003',
        `${issueDate}T${issueTime}Z`,
        total.toFixed(2),
        vatAmount.toFixed(2)
      );

      return tx.invoice.update({
        where: { id: invoice.id },
        data: {
          zatcaUUID: uuid,
          zatcaQR: invoice.zatcaQR || fallbackQr,
          zatcaStatus: 'PENDING',
          zatcaErrors: JSON.stringify({
            message: 'وحدة ZATCA لهذا الفرع غير مفعلة بعد (لم يتم توليد الشهادة).',
          }),
        },
      });
    }

    const certPem = asCertificatePem(egs.pcsid || egs.complianceCsid!);
    const privateKeyPem = decryptSecret(egs.privateKeyEncrypted);
    const certSig = extractCertificateSignature(certPem);
    const pubKeyRaw = extractRawPublicKey(certPem);

    const isB2B = invoice.zatcaSubType === 'B2B_STANDARD';
    const isCreditNote = invoice.invoiceType === 'CREDIT_NOTE';
    const isDebitNote = invoice.invoiceType === 'DEBIT_NOTE';

    const invoiceTypeCode = isCreditNote ? '381' : isDebitNote ? '383' : '388';
    const invoiceTypeCodeName = isB2B ? '0100000' : '0200000';
    const profileId = isB2B ? 'clearance:1.0' : 'reporting:1.0';

    let taxSubtotals: TaxSubtotal[] = [];
    let invoiceLines: InvoiceLineItem[] = [];

    const itemName = invoice.vehicle
      ? `${invoice.vehicle.make} ${invoice.vehicle.model} ${invoice.vehicle.year} - VIN: ${invoice.vehicle.vin}`
      : 'مبيعات سيارات';

    // Subtract add-on totals from the vehicle line so XML line sums match invoice header exactly
    const addOnsSumSubtotal = roundMoney(
      (invoice.addOns ?? []).reduce((acc, a) => acc.plus(toDec(a.price)), toDec(0))
    ).toNumber();
    const addOnsSumVat = roundMoney(
      (invoice.addOns ?? []).reduce((acc, a) => acc.plus(toDec(a.vatAmount)), toDec(0))
    ).toNumber();
    const vehicleLineSubtotal = Math.max(0, roundMoney(toDec(subtotal).minus(addOnsSumSubtotal)).toNumber());
    const vehicleLineVat = Math.max(0, roundMoney(toDec(vatAmount).minus(addOnsSumVat)).toNumber());

    if (invoice.vatScheme === 'PROFIT_MARGIN' && invoice.marginBase) {
      // Used vehicle Profit Margin Scheme: taxable portion = marginBase - vehicleLineVat, remainder is out-of-scope ('O')
      const marginNet = Math.max(0, roundMoney(toDec(invoice.marginBase).minus(vehicleLineVat)).toNumber());
      const nonTaxableBase = Math.max(0, roundMoney(toDec(vehicleLineSubtotal).minus(marginNet)).toNumber());

      taxSubtotals = [
        {
          taxableAmount: marginNet + addOnsSumSubtotal,
          taxAmount: vatAmount,
          percent: vatRate * 100,
          taxCategoryId: 'S',
        },
      ];
      if (nonTaxableBase > 0) {
        taxSubtotals.push({
          taxableAmount: nonTaxableBase,
          taxAmount: 0,
          percent: 0,
          taxCategoryId: 'O',
        });
      }

      invoiceLines = [
        {
          id: 1,
          quantity: 1,
          unitCode: 'C62',
          lineExtensionAmount: vehicleLineSubtotal,
          taxAmount: vehicleLineVat,
          itemName: `${itemName} (ضريبة هامش الربح)`,
          taxCategoryId: 'S',
          taxPercent: vatRate * 100,
          priceAmount: vehicleLineSubtotal,
        },
      ];
    } else {
      const categoryId: TaxCategoryId =
        invoice.vatScheme === 'ZERO'
          ? 'Z'
          : invoice.vatScheme === 'EXEMPT'
          ? 'E'
          : 'S';

      taxSubtotals = [
        {
          taxableAmount: subtotal,
          taxAmount: vatAmount,
          percent: categoryId === 'S' ? vatRate * 100 : 0,
          taxCategoryId: categoryId,
        },
      ];

      invoiceLines = [
        {
          id: 1,
          quantity: 1,
          unitCode: 'C62',
          lineExtensionAmount: vehicleLineSubtotal,
          taxAmount: vehicleLineVat,
          itemName,
          taxCategoryId: categoryId,
          taxPercent: categoryId === 'S' ? vatRate * 100 : 0,
          priceAmount: vehicleLineSubtotal,
        },
      ];
    }

    // Append F&I / Add-On products as independent ZATCA XML line items
    if (invoice.addOns && invoice.addOns.length > 0) {
      let nextLineId = invoiceLines.length + 1;
      for (const addOn of invoice.addOns) {
        const linePrice = roundMoney(addOn.price).toNumber();
        const lineVat = roundMoney(addOn.vatAmount).toNumber();
        const linePct = roundMoney(toDec(addOn.product.vatRate).times(100)).toNumber();
        invoiceLines.push({
          id: nextLineId++,
          quantity: 1,
          unitCode: 'C62',
          lineExtensionAmount: linePrice,
          taxAmount: lineVat,
          itemName: addOn.product.nameAr,
          taxCategoryId: lineVat > 0 ? 'S' : 'Z',
          taxPercent: linePct,
          priceAmount: linePrice,
        });
      }
    }

    const baseData: InvoiceData = {
      invoiceNumber: invoice.invoiceNumber,
      uuid,
      issueDate,
      issueTime,
      invoiceTypeCode,
      invoiceTypeCodeName,
      profileId,
      currencyCode: 'SAR',
      invoiceCounter: nextIcv,
      previousInvoiceHash: pih,
      supplier: {
        nameAr: egs.vatName || invoice.branch.nameAr,
        nameEn: invoice.branch.nameEn || egs.vatName || 'AutoERP Showroom',
        vatNumber: egs.vatNumber || '310123456700003',
        crNumber: egs.crn || invoice.branch.crNumber || undefined,
        address: {
          street: invoice.branch.address || egs.location || 'Main Street',
          building: '1234',
          district: egs.location || invoice.branch.city,
          city: invoice.branch.city || egs.location || 'Riyadh',
          postalCode: '12211',
          countryCode: 'SA',
        },
      },
      lineExtensionAmount: subtotal,
      taxExclusiveAmount: subtotal,
      taxInclusiveAmount: total,
      payableAmount: total,
      taxAmount: vatAmount,
      taxSubtotals,
      invoiceLines,
    };

    if (isB2B && invoice.customer?.taxId) {
      baseData.customer = {
        name: invoice.customer.name,
        vatNumber: invoice.customer.taxId,
        address: {
          street: invoice.customer.address || 'Street',
          building: '1234',
          district: invoice.customer.city || 'District',
          city: invoice.customer.city || 'Riyadh',
          postalCode: '12211',
          countryCode: 'SA',
        },
      };
    }

    let xml: string;
    if (isCreditNote || isDebitNote) {
      if (!invoice.originalInvoice) {
        throw new Error('الفاتورة الأصلية مطلوبة لإصدار الإشعار الدائن أو المدين.');
      }
      const creditData: CreditNoteData = {
        ...baseData,
        originalInvoiceNumber: invoice.originalInvoice.invoiceNumber,
        originalInvoiceUuid: invoice.originalInvoice.zatcaUUID || crypto.randomUUID(),
        originalInvoiceDate: new Date(invoice.originalInvoice.issueDate).toISOString().split('T')[0],
        reason: isCreditNote ? 'مردود مبيعات / إشعار دائن' : 'إشعار مدين',
      };
      xml = generateCreditNoteXml(creditData);
    } else {
      xml = generateInvoiceXml(baseData);
    }

    const { signedXml, invoiceHash, signatureValue } = signInvoice({
      xml,
      privateKeyPem,
      certificatePem: certPem,
      qrData: {
        sellerName: baseData.supplier.nameEn || baseData.supplier.nameAr,
        vatNumber: baseData.supplier.vatNumber,
        timestamp: `${issueDate}T${issueTime}`,
        totalWithVat: total.toFixed(2),
        vatTotal: vatAmount.toFixed(2),
        certificateSignature: certSig,
      },
    });

    const qrCodeBase64 = generatePhase2TLV({
      sellerName: baseData.supplier.nameEn || baseData.supplier.nameAr,
      vatNumber: baseData.supplier.vatNumber,
      timestamp: `${issueDate}T${issueTime}`,
      totalWithVat: total.toFixed(2),
      vatTotal: vatAmount.toFixed(2),
      invoiceHash,
      signatureValue,
      publicKey: pubKeyRaw,
      certificateSignature: certSig,
    });

    if (!invoice.zatcaICV) {
      const nextPih = Buffer.from(invoiceHash, 'hex').toString('base64');
      // Atomic optimistic check to guarantee no duplicate ICV even under concurrency
      const updated = await tx.zatcaEgsUnit.updateMany({
        where: { id: egs.id, icv: egs.icv },
        data: { icv: nextIcv, lastPih: nextPih },
      });
      if (updated.count === 0) {
        throw new Error('تعارض تسلسل الفواتير (ICV) — يرجى إعادة المحاولة.');
      }
    }

    return tx.invoice.update({
      where: { id: invoice.id },
      data: {
        zatcaUUID: uuid,
        zatcaICV: nextIcv,
        zatcaPIH: pih,
        zatcaHash: invoiceHash,
        zatcaXML: signedXml,
        zatcaQR: qrCodeBase64,
        zatcaErrors: null,
      },
    });
  });
}

export async function submitBranchInvoiceToZatca(invoiceId: number) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { customer: true },
  });
  if (!invoice) throw new Error(`الفاتورة رقم ${invoiceId} غير موجودة.`);

  if (!invoice.zatcaXML || !invoice.zatcaHash || !invoice.zatcaUUID) {
    throw new Error('الفاتورة غير موقعة أو تفتقر إلى ملف XML المعتمد للتوقيع.');
  }

  const egs = await prisma.zatcaEgsUnit.findUnique({
    where: { branchId: invoice.branchId },
  });
  if (!egs) throw new Error('لم يتم العثور على وحدة ZATCA للفرع.');

  const binarySecurityToken = egs.pcsid || egs.complianceCsid;
  const secret = egs.pcsidSecretEncrypted ? decryptSecret(egs.pcsidSecretEncrypted) : '';
  if (!binarySecurityToken || !secret) {
    throw new Error('شهادة الربط (CSID) أو الرمز السري غير متوفرين لهذا الفرع.');
  }

  const client = new ZatcaApiClient({ environment: mapEnvironment(egs.environment) });
  const isB2B = invoice.zatcaSubType === 'B2B_STANDARD';
  const base64Invoice = Buffer.from(invoice.zatcaXML).toString('base64');

  const request = {
    invoiceHash: invoice.zatcaHash,
    uuid: invoice.zatcaUUID,
    invoice: base64Invoice,
  };

  try {
    const result = isB2B
      ? await client.submitForClearance({ binarySecurityToken, secret }, request)
      : await client.submitForReporting({ binarySecurityToken, secret }, request);

    const status = result.success ? (isB2B ? 'CLEARED' : 'REPORTED') : 'REJECTED';
    const errors = result.success
      ? null
      : JSON.stringify(result.error || result.alerts || 'رفضت الهيئة الفاتورة.');

    let clearedXml = invoice.zatcaXML;
    if (result.success && isB2B && result.response?.clearedInvoice) {
      clearedXml = Buffer.from(result.response.clearedInvoice, 'base64').toString('utf8');
    }

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        zatcaStatus: status,
        zatcaXML: clearedXml,
        zatcaClearedAt: result.success ? new Date() : null,
        zatcaErrors: errors,
      },
    });

    if (result.success) {
      void dispatchWebhookEvent('invoice.cleared', {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        branchId: invoice.branchId,
        status,
        totalAmount: invoice.totalAmount.toString(),
      }).catch(() => {});
    }

    return {
      success: result.success,
      status,
      errors: result.error || result.alerts || null,
    };
  } catch (error) {
    const errorMsg = error instanceof ZatcaError ? error.message : String(error);
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        zatcaStatus: 'REJECTED',
        zatcaErrors: JSON.stringify({ message: errorMsg }),
      },
    });
    return {
      success: false,
      status: 'REJECTED',
      errors: errorMsg,
    };
  }
}
