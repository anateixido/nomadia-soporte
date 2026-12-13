import { createAdminClient } from "./supabase/admin";
import { classifyEmail } from "./classifier";
import { z } from "zod";
import rawEmails from "@/data/emails.json";

const emailSchema = z.object({
  id: z.string().min(1),
  received_at: z.string().min(1),
  from_name: z.string(),
  from_email: z.string(),
  subject: z.string(),
  body: z.string(),
});

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/**
 * Clasifica un ticket y lo asigna al responsable de la categoria.
 * Si el modelo falla, el ticket queda como "failed" (Sin clasificar) y se puede reintentar.
 * Respeta la categoria corregida por el admin (category_overridden).
 */
export async function classifyTicket(ticketId: string): Promise<{ ok: boolean }> {
  const admin = createAdminClient();

  const { data: ticket, error } = await admin
    .from("tickets")
    .select("id,from_name,from_email,subject,body,category_overridden")
    .eq("id", ticketId)
    .single();
  if (error || !ticket) throw new Error(`Ticket no encontrado: ${ticketId}`);

  const { data: categories } = await admin.from("categories").select("id,name,description,owner_id");
  const cats = (categories ?? []) as {
    id: string;
    name: string;
    description: string;
    owner_id: string | null;
  }[];

  try {
    const result = await classifyEmail(ticket, cats);
    const category = cats.find((c) => c.id === result.category);
    if (!category) throw new Error(`Categoria desconocida: ${result.category}`);

    const base = {
      classification_status: "classified",
      classification_error: null,
      model_category_id: result.category,
      confidence: result.confidence,
      reason: result.reason,
      injection_suspected: result.injection_suspected,
    };
    const assignment = ticket.category_overridden
      ? {}
      : { category_id: category.id, assignee_id: category.owner_id };

    const { error: updError } = await admin
      .from("tickets")
      .update({ ...base, ...assignment })
      .eq("id", ticketId);
    if (updError) throw new Error(updError.message);
    return { ok: true };
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await admin
      .from("tickets")
      .update({ classification_status: "failed", classification_error: message })
      .eq("id", ticketId);
    return { ok: false };
  }
}

export async function classifyMany(ids: string[], concurrency = 1) {
  let classified = 0;
  let failed = 0;
  await pool(ids, concurrency, async (id) => {
    const r = await classifyTicket(id);
    if (r.ok) classified++;
    else failed++;
  });
  return { classified, failed };
}

/**
 * Importa emails.json. Idempotente: source_id es unico, los existentes se ignoran.
 * Despues clasifica todos los tickets de correo pendientes o fallidos.
 */
export async function importEmails() {
  const admin = createAdminClient();
  const emails = z.array(emailSchema).parse(rawEmails);

  const rows = emails.map((e) => ({
    source: "email",
    source_id: e.id,
    from_name: e.from_name,
    from_email: e.from_email,
    subject: e.subject,
    body: e.body,
    received_at: e.received_at,
  }));

  const { data: inserted, error } = await admin
    .from("tickets")
    .upsert(rows, { onConflict: "source_id", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(error.message);

  const { data: todo, error: todoError } = await admin
    .from("tickets")
    .select("id")
    .eq("source", "email")
    .in("classification_status", ["pending", "failed"]);
  if (todoError) throw new Error(todoError.message);

  const ids = (todo ?? []).map((t) => t.id as string);
  const { classified, failed } = await classifyMany(ids);

  return { total: emails.length, inserted: inserted?.length ?? 0, classified, failed };
}

export async function createManualTicket(input: {
  from_name: string;
  from_email: string;
  subject: string;
  body: string;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("tickets")
    .insert({ source: "manual", ...input, received_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "No se pudo crear el ticket");
  const result = await classifyTicket(data.id as string);
  return { id: data.id as string, ...result };
}
