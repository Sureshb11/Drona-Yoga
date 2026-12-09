import type { Metadata } from "next";
import { LiveClassroom } from "@/components/classroom/live-classroom";

export const metadata: Metadata = { title: "Live classroom" };

/** The live class for students. Access is decided by the API (POST /classes/{id}/join). */
export default async function StudentLiveClassPage({
  params,
}: PageProps<"/student/classes/[classId]/live">) {
  const { classId } = await params;
  return <LiveClassroom classId={classId} backHref="/student/classes" />;
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
