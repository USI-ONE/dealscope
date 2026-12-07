import { redirect } from "next/navigation";
import { canCtx, getActiveContext } from "@/lib/auth-helpers";

export default async function HomePage() {
  const ctx = await getActiveContext();
  redirect(ctx && !canCtx("read", "diligence", ctx) ? "/discovery" : "/diligence");
}
