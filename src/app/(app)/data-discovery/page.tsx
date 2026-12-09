import { WalkList } from "@/components/discovery/walk-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Data Discovery" };

export default function DataDiscoveryListPage() {
  return <WalkList kind="data" />;
}
