import { WalkList } from "@/components/discovery/walk-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site Walks" };

export default function DiscoveryListPage() {
  return <WalkList kind="walk" />;
}
