declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Razorpay?: any;
  }
}

const RAZORPAY_KEY = import.meta.env.VITE_RAZORPAY_KEY_ID || '';

export const isRazorpayLive = Boolean(RAZORPAY_KEY && RAZORPAY_KEY.startsWith('rzp_'));

let razorpayScriptPromise: Promise<boolean> | null = null;

/**
 * Dynamically injects Razorpay Checkout script into document head (deduplicated with timeout)
 */
export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing && window.Razorpay) {
      resolve(true);
      return;
    }

    const timeout = setTimeout(() => {
      razorpayScriptPromise = null;
      resolve(false);
    }, 10000);

    const script = existing || document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      clearTimeout(timeout);
      resolve(Boolean(window.Razorpay));
    };
    script.onerror = () => {
      clearTimeout(timeout);
      razorpayScriptPromise = null;
      resolve(false);
    };
    if (!existing) {
      document.body.appendChild(script);
    }
  });

  return razorpayScriptPromise;
}

export interface PaymentParams {
  amountRupees: number;
  customerName: string;
  customerPhone: string;
  description: string;
  notes?: Record<string, string>;
  onSuccess: (paymentId: string) => void;
  onError: (errorMsg: string) => void;
}

/**
 * Initiates Razorpay payment (dev simulation strictly gated behind import.meta.env.DEV)
 */
export async function initiatePayment({
  amountRupees,
  customerName,
  customerPhone,
  description,
  notes = {},
  onSuccess,
  onError,
}: PaymentParams): Promise<void> {
  if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
    onError('Invalid payment amount.');
    return;
  }

  const amountPaise = Math.round(amountRupees * 100);
  if (amountPaise < 100) {
    onError('Payment amount must be at least ₹1.');
    return;
  }

  if (isRazorpayLive) {
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      onError('Unable to load payment gateway. Please check your internet connection.');
      return;
    }

    let settled = false;
    const finishError = (msg: string) => {
      if (settled) return;
      settled = true;
      onError(msg);
    };

    const options = {
      key: RAZORPAY_KEY,
      amount: amountPaise, // Razorpay takes integer amount in paise
      currency: 'INR',
      name: 'MadadMitra Services',
      description: description,
      image: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=128&auto=format&fit=crop&q=80',
      prefill: {
        name: customerName,
        contact: customerPhone,
      },
      notes: notes,
      theme: {
        color: '#1d4ed8', // Brand blue
      },
      handler: function (response: { razorpay_payment_id?: string }) {
        if (settled) return;
        settled = true;
        if (response?.razorpay_payment_id) {
          onSuccess(response.razorpay_payment_id);
        } else {
          onError('Payment confirmation not received');
        }
      },
      modal: {
        ondismiss: function () {
          finishError('Payment cancelled by user');
        },
      },
    };

    try {
      const rzp = new window.Razorpay(options);
      if (typeof rzp.on === 'function') {
        rzp.on('payment.failed', (failure: { error?: { description?: string } }) => {
          finishError(failure?.error?.description || 'Payment failed at gateway.');
        });
      }
      rzp.open();
    } catch (err) {
      finishError(err instanceof Error ? err.message : 'Unable to open Razorpay checkout.');
    }
    return;
  }

  if (import.meta.env.DEV) {
    // Dev-only simulated test payment when VITE_RAZORPAY_KEY_ID is not set
    setTimeout(() => {
      const mockTxnId = `pay_mock_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      onSuccess(mockTxnId);
    }, 1200);
    return;
  }

  onError('Online payment gateway is not configured in production.');
}
