export function normalizeSaudiPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('966')) return digits;
  if (digits.startsWith('05')) return `966${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `966${digits}`;
  return digits;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const normalized = normalizeSaudiPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export async function sendWhatsAppMessage(params: {
  phone: string;
  message: string;
}): Promise<{ mode: 'CLOUD_API' | 'LINK_ONLY'; url: string; sent: boolean }> {
  const url = buildWhatsAppLink(params.phone, params.message);
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneId) {
    return { mode: 'LINK_ONLY', url, sent: false };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizeSaudiPhone(params.phone),
        type: 'text',
        text: { body: params.message },
      }),
    });
    return { mode: 'CLOUD_API', url, sent: res.ok };
  } catch {
    return { mode: 'CLOUD_API', url, sent: false };
  }
}
