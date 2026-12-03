import { requirePageSession } from "@/lib/auth";
import { NavBar } from "@/components/NavBar";
import { AutoRefresh } from "@/components/AutoRefresh";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requirePageSession();
  return (
    <>
      <NavBar />
      <AutoRefresh />
      <main className="container">{children}</main>
    </>
  );
}
