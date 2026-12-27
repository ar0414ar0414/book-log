import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import NavBar from "@/components/NavBar";
import OfflineBanner from "@/components/OfflineBanner";
import { ToastProvider } from "@/components/ui/Toast";
import SessionWatcher from "@/components/ui/SessionWatcher";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return (
    <ToastProvider>
    <SessionWatcher />
    <div className="min-h-screen flex flex-col">
      <NavBar />
      <OfflineBanner />
      <main className="flex-1 max-w-2xl mx-auto w-full px-4 pt-6 pb-nav-safe sm:pb-6">
        {children}
      </main>
    </div>
    </ToastProvider>
  );
}
