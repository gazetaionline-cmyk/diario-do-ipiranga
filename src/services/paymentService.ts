import { auth } from '../lib/firebase';

export interface PixPaymentData {
  paymentId: string;
  status: string;
  amount: number;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string;
}

export interface PixPaymentStatusResponse {
  adStatus: string;
  paymentStatus: string;
  paid: boolean;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('Faça login para continuar com o pagamento.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function createPixPayment(adId: string): Promise<PixPaymentData> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/payment/create', {
    method: 'POST',
    headers,
    body: JSON.stringify({ adId }),
  });

  const data = (await response.json()) as PixPaymentData & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Erro ao gerar cobrança Pix.');
  }
  return data;
}

export async function checkPixPaymentStatus(
  adId: string
): Promise<PixPaymentStatusResponse> {
  const headers = await getAuthHeaders();
  const response = await fetch(
    `/api/payment/status?adId=${encodeURIComponent(adId)}`,
    {
      method: 'GET',
      headers,
    }
  );

  const data = (await response.json()) as PixPaymentStatusResponse & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Erro ao consultar status do pagamento.');
  }
  return data;
}
