import { useLocalSearchParams } from "expo-router";
import { ClassScreen } from "@/features/classroom/class-screen";

export default function ClassRoute() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  return <ClassScreen classId={classId} />;
}
