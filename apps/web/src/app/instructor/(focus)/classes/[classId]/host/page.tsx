import type { Metadata } from "next";
import { LiveClassroom } from "@/components/classroom/live-classroom";

export const metadata: Metadata = { title: "Host classroom" };

/** The live class for its instructors: start, host, moderate and end. */
export default async function InstructorHostPage({
  params,
}: PageProps<"/instructor/classes/[classId]/host">) {
  const { classId } = await params;
  return <LiveClassroom classId={classId} backHref="/instructor/schedule" />;
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
