"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { ApiError, api, errorMessage } from "@/lib/api";

type Order = {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  description: string;
  prefill: { name: string; email: string };
};
type Success = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
declare global {
  interface Window {
    Razorpay?: new (options: object) => { open(): void };
  }
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new ApiError("Couldn't load the payment window. Check your connection and try again."));
    };
    document.head.append(script);
  });
}

export function useCheckout() {
  const router = useRouter();
  const toast = useToast();
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);

  async function pay(planId: string, billingCycle: string) {
    let confirmingPayment = false;
    const done = (message: string, isError = false) => {
      toast(message, isError);
      setPendingPlanId(null);
    };
    // This callback proves nothing by itself: the server checks the signature before activating anything.
    const onSuccess = async (response: Success) => {
      confirmingPayment = true;
      try {
        // Razorpay may add fields of its own, and the server accepts only these three.
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = response;
        const result = await api<{ planChangePending: boolean }>("POST", "/api/payments/verify", {
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
        });
        done(
          result.planChangePending
            ? "Payment received. Open Billing to finish the plan change."
            : "Payment verified. Your plan is up to date.",
        );
        router.push("/billing");
        router.refresh();
      } catch {
        done("We couldn't confirm your payment yet. Check Billing in a few minutes before trying again.", true);
      }
    };
    const onDismiss = async (orderId: string) => {
      if (confirmingPayment) return;
      await api("POST", "/api/payments/cancel", { razorpay_order_id: orderId }).catch(() => {});
      done("Payment not completed. Your plan hasn't changed.", true);
      router.refresh();
    };

    setPendingPlanId(planId);
    let orderId: string | undefined;
    try {
      await loadRazorpay();
      if (!window.Razorpay) throw new ApiError("Couldn't load the payment window. Please try again.");
      const Razorpay = window.Razorpay;
      const order = await api<Order>("POST", "/api/payments/orders", { planId, billingCycle });
      orderId = order.orderId;
      new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "Tenantly",
        description: order.description,
        prefill: order.prefill,
        theme: { color: "#1f5c46" },
        handler: onSuccess,
        modal: { ondismiss: () => onDismiss(order.orderId) },
      }).open();
    } catch (err) {
      if (orderId && !confirmingPayment) {
        await api("POST", "/api/payments/cancel", { razorpay_order_id: orderId }).catch(() => {});
        router.refresh();
      }
      done(errorMessage(err), true);
    }
  }

  return { pay, pendingPlanId };
}
