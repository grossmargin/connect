import { redirect } from "next/navigation";

// Connection statuses live on the team home page.
export default async function ConnectionStatusesPage({ params }: { params: Promise<{ teamSlug: string }> }) {
  const { teamSlug } = await params;
  redirect(`/${teamSlug}`);
}
