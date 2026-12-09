import { useLocalSearchParams } from "expo-router";
import { PaymentDetailView } from "@/features/billing/payment-detail";

export default function PaymentScreen() {
  const { paymentId } = useLocalSearchParams<{ paymentId: string }>();
  return <PaymentDetailView paymentId={paymentId} />;
}
