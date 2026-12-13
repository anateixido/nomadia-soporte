"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireProfile } from "@/lib/auth";
import { classifyTicket, createManualTicket, importEmails } from "@/lib/tickets";
import { isCategoryId, isStatus } from "@/lib/constants";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const msg = (text: string) => `/admin?msg=${encodeURIComponent(text)}`;

export async function login(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: str(formData, "email"),
    password: String(formData.get("password") ?? ""),
  });
  if (error) redirect("/login?error=1");
  redirect("/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Mueve un ticket de columna. RLS + trigger garantizan que solo toca el suyo. */
export async function moveTicket(ticketId: string, status: string): Promise<{ ok: boolean }> {
  await requireProfile();
  if (!isStatus(status)) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ status })
    .eq("id", ticketId)
    .select("id");
  if (error || !data || data.length === 0) return { ok: false };
  revalidatePath("/board");
  revalidatePath("/admin");
  return { ok: true };
}

export async function updateStatus(formData: FormData) {
  const id = str(formData, "ticket_id");
  await moveTicket(id, str(formData, "status"));
  redirect(`/tickets/${id}`);
}

export async function changeCategory(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "ticket_id");
  const categoryId = str(formData, "category_id");
  if (!isCategoryId(categoryId)) redirect(`/tickets/${id}`);

  // Cliente de usuario: el historial registra quien hizo el cambio.
  const supabase = await createClient();
  const { data: category } = await supabase
    .from("categories")
    .select("id,owner_id")
    .eq("id", categoryId)
    .single();
  if (!category) redirect(`/tickets/${id}`);

  await supabase
    .from("tickets")
    .update({ category_id: category.id, assignee_id: category.owner_id, category_overridden: true })
    .eq("id", id);

  revalidatePath("/admin");
  revalidatePath("/board");
  redirect(`/tickets/${id}`);
}

export async function retryClassification(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "ticket_id");
  const result = await classifyTicket(id);
  revalidatePath("/admin");
  redirect(msg(result.ok ? "Ticket clasificado" : "El modelo ha vuelto a fallar. Se puede reintentar."));
}

const newTicketSchema = z.object({
  from_name: z.string().min(1),
  from_email: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

export async function createTicket(formData: FormData) {
  await requireAdmin();
  const parsed = newTicketSchema.safeParse({
    from_name: str(formData, "from_name"),
    from_email: str(formData, "from_email"),
    subject: str(formData, "subject"),
    body: str(formData, "body"),
  });
  if (!parsed.success) redirect(msg("Revisa los campos del formulario"));

  const result = await createManualTicket(parsed.data);
  revalidatePath("/admin");
  redirect(msg(result.ok ? "Ticket creado y clasificado" : "Ticket creado pero sin clasificar"));
}

export async function importEmailsAction() {
  await requireAdmin();
  const r = await importEmails();
  revalidatePath("/admin");
  redirect(
    msg(
      `Importación: ${r.inserted} nuevos de ${r.total}. Clasificados ahora: ${r.classified}. Fallidos: ${r.failed}.`,
    ),
  );
}
