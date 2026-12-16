import { generatePhase1QRCodeData } from '@talha7k/zatca';

export function generateZatcaQR(
  sellerName: string,
  vatRegistration: string,
  timestamp: string,
  totalAmount: string | number,
  vatAmount: string | number
): string {
  try {
    return generatePhase1QRCodeData({
      sellerName: sellerName || '',
      vatNumber: vatRegistration || '',
      timestamp: timestamp || new Date().toISOString(),
      totalWithVat: String(totalAmount),
      vatTotal: String(vatAmount),
    });
  } catch {
    const l1 = Buffer.from([1, Buffer.byteLength(sellerName), ...Buffer.from(sellerName)]);
    const l2 = Buffer.from([2, Buffer.byteLength(vatRegistration), ...Buffer.from(vatRegistration)]);
    const l3 = Buffer.from([3, Buffer.byteLength(timestamp), ...Buffer.from(timestamp)]);
    const l4 = Buffer.from([4, Buffer.byteLength(String(totalAmount)), ...Buffer.from(String(totalAmount))]);
    const l5 = Buffer.from([5, Buffer.byteLength(String(vatAmount)), ...Buffer.from(String(vatAmount))]);
    return Buffer.concat([l1, l2, l3, l4, l5]).toString('base64');
  }
}

export { generateQRImageDataUrl } from './qr';
