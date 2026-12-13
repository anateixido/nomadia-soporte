import { redirect } from "next/navigation";
import Header from "@/components/Header";
import Board from "@/components/Board";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LIST_COLUMNS, type TicketListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const profile = await requireProfile();
  if (profile.role === "admin") redirect("/admin");

  const supabase = await createClient();
  const { data } = await supabase
    .from("tickets")
    .select(LIST_COLUMNS)
    .eq("assignee_id", profile.id)
    .order("received_at", { ascending: false });

  return (
    <>
      <Header profile={profile} />
      <main className="wide">
        <h1>Mi tablero</h1>
        <Board initial={(data ?? []) as TicketListItem[]} />
      </main>
    </>
  );
}
