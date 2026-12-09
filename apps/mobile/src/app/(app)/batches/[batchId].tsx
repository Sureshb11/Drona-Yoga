import { useLocalSearchParams } from "expo-router";
import { BatchDetail } from "@/features/batches/batch-detail";

export default function BatchScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return <BatchDetail batchId={batchId} />;
}
