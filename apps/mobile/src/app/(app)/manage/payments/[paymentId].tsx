import { useLocalSearchParams } from "expo-router";
import { AdminOnly } from "@/features/manage/admin-only";
import { PaymentAdminDetail } from "@/features/manage/payments/payment-admin-detail";

export default function PaymentScreen() {
  const { paymentId } = useLocalSearchParams<{ paymentId: string }>();
  return (
    <AdminOnly permission="payments.read_all">
      <PaymentAdminDetail paymentId={paymentId} />
    </AdminOnly>
  );
}
