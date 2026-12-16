export async function generateQRImageDataUrl(tlvBase64: string): Promise<string> {
  try {
    const QRCode = (await import('qrcode')).default;
    return await QRCode.toDataURL(tlvBase64, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 200,
    });
  } catch {
    return '';
  }
}
