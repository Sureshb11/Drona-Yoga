import { AdminOnly } from "@/features/manage/admin-only";
import { PaymentList } from "@/features/manage/payments/payment-list";

export default function PaymentsScreen() {
  return (
    <AdminOnly permission="payments.read_all">
      <PaymentList />
    </AdminOnly>
  );
}
