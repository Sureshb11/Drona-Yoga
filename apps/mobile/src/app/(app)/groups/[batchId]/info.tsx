import { useLocalSearchParams } from "expo-router";
import { GroupInfo } from "@/features/groups/group-info";

export default function GroupInfoScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return <GroupInfo batchId={batchId} />;
}
