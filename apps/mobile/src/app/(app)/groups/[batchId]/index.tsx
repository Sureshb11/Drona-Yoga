import { useLocalSearchParams } from "expo-router";
import { ChatView } from "@/features/groups/chat-view";

export default function GroupChatScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();
  return <ChatView batchId={batchId} />;
}
