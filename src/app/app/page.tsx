import { MorningQueue } from "@/components/MorningQueue";
import { RefreshQueueButton } from "@/components/RefreshQueueButton";
import { isDemoMode } from "@/lib/demo-mode";
import { getQueueEntities } from "@/lib/queue";

export const dynamic = "force-dynamic";

export default async function Home() {
  const entities = await getQueueEntities();

  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Morning Queue</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {today} · who to contact today, highest priority first
          </p>
        </div>
        <RefreshQueueButton />
      </header>
      {/* Demo mode: letter avatars only — no requests to Google's favicon service. */}
      <MorningQueue entities={entities} showLogos={!isDemoMode()} />
    </div>
  );
}
