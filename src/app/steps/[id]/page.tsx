import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StepDashboard } from "@/components/StepDashboard";

/** /steps/<id>: one step's dashboard (components/StepDashboard.tsx). The ids are navData.tsx#STAGES's. */
const STEPS: Record<string, string> = {
  outreach: "Cold outreach",
  followups: "Follow-ups",
  replies: "Replies",
  updates: "Status updates",
  applications: "Applications",
  prep: "Interview prep",
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(STEPS).map((id) => ({ id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const name = STEPS[(await params).id];
  return name ? { title: name, alternates: { canonical: `/steps/${(await params).id}` } } : {};
}

export default async function StepPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!STEPS[id]) notFound();
  return <StepDashboard id={id} />;
}
