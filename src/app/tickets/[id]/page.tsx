import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import SubmitButton from "@/components/SubmitButton";
import { CategoryTag, ConfidenceValue, StatusChip } from "@/components/Tags";
import { changeCategory, retryClassification, updateStatus } from "@/app/actions";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY_IDS, STATUSES, STATUS_LABELS } from "@/lib/constants";
import { needsReview } from "@/lib/classifier-core";
import { EVENT_LABELS, fmtDate } from "@/lib/format";
import type { Category, Profile, Ticket, TicketEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();

  // RLS: un responsable solo obtiene sus tickets; si no es suyo, no hay fila.
  const { data } = await supabase.from("tickets").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const ticket = data as Ticket;

  const [{ data: cats }, { data: profs }, { data: evs }] = await Promise.all([
    supabase.from("categories").select("id,name,description,owner_id"),
    supabase.from("profiles").select("id,full_name,role"),
    supabase
      .from("ticket_events")
      .select("*")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true }),
  ]);
  const categories = (cats ?? []) as Category[];
  const profiles = (profs ?? []) as Profile[];
  const events = (evs ?? []) as TicketEvent[];

  const catName = (cid: string | null) =>
    cid ? (categories.find((c) => c.id === cid)?.name ?? cid) : "Sin clasificar";
  const personName = (pid: string | null) =>
    pid ? (profiles.find((p) => p.id === pid)?.full_name ?? "Desconocido") : "Sistema";
  const isAdmin = profile.role === "admin";
  const corrected =
    ticket.model_category_id !== null && ticket.model_category_id !== ticket.category_id;

  return (
    <>
      <Header profile={profile} />
      <main className="detail">
        <Link href={isAdmin ? "/admin" : "/board"} className="btn ghost small back">
          Volver
        </Link>
        <div className="ticket-head">
          <h1>{ticket.subject}</h1>
          <div className="head-tags">
            {ticket.classification_status === "classified" ? (
              <CategoryTag id={ticket.category_id} name={catName(ticket.category_id)} />
            ) : (
              <span className="badge danger">Sin clasificar</span>
            )}
            <StatusChip status={ticket.status} />
          </div>
        </div>

        <div className="detail-grid">
          <div className="col-main">
            <section className="panel">
              <h2>Correo original</h2>
              <dl className="grid compact">
                <dt>De</dt>
                <dd>
                  {ticket.from_name} &lt;{ticket.from_email}&gt;
                </dd>
                <dt>Recibido</dt>
                <dd>{fmtDate(ticket.received_at)}</dd>
                <dt>Origen</dt>
                <dd>{ticket.source === "email" ? `Correo (${ticket.source_id})` : "Alta manual"}</dd>
              </dl>
              <pre className="email">{ticket.body}</pre>
            </section>

            <section className="panel">
              <h2>Historial</h2>
              <ul className="events">
                {events.map((e) => (
                  <li key={e.id}>
                    <div>
                      <strong>{EVENT_LABELS[e.event_type] ?? e.event_type}</strong>
                      {e.event_type === "status_change" &&
                        `: ${STATUS_LABELS[e.from_value as keyof typeof STATUS_LABELS] ?? e.from_value} a ${STATUS_LABELS[e.to_value as keyof typeof STATUS_LABELS] ?? e.to_value}`}
                      {e.event_type === "category_change" &&
                        `: ${catName(e.from_value)} a ${catName(e.to_value)}`}
                      {e.event_type === "classified" && `: ${catName(e.to_value)}`}
                    </div>
                    <span className="muted">
                      {personName(e.actor_id)}, {fmtDate(e.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <aside className="col-side">
            <section className="panel">
              <h2>Gestión</h2>
              <dl className="grid compact">
                <dt>Responsable</dt>
                <dd>{ticket.assignee_id ? personName(ticket.assignee_id) : "Sin asignar"}</dd>
              </dl>
              <form action={updateStatus} className="stack tight">
                <input type="hidden" name="ticket_id" value={ticket.id} />
                <label>
                  Estado
                  <select name="status" defaultValue={ticket.status}>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <SubmitButton pending="Guardando...">Guardar estado</SubmitButton>
                </div>
              </form>
            </section>

            <section className="panel">
              <h2>Clasificación</h2>
              {ticket.classification_status === "classified" ? (
                <>
                  <dl className="grid compact">
                    <dt>Propuesta del modelo</dt>
                    <dd>
                      <CategoryTag
                        id={ticket.model_category_id}
                        name={catName(ticket.model_category_id)}
                      />
                      {corrected && <span className="badge warn">Corregida</span>}
                    </dd>
                    <dt>Confianza</dt>
                    <dd>
                      <ConfidenceValue value={ticket.confidence} />
                      {needsReview(ticket.confidence) && <span className="badge warn">Revisar</span>}
                    </dd>
                  </dl>
                  <p className="reason">{ticket.reason}</p>
                  {ticket.injection_suspected && (
                    <p className="alert error">
                      El correo parece dar instrucciones al clasificador. Se ha ignorado y se ha
                      clasificado por su contenido.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p>
                    <span className="badge danger">Sin clasificar</span>
                  </p>
                  {ticket.classification_error && isAdmin && (
                    <p className="muted">Último error: {ticket.classification_error}</p>
                  )}
                </>
              )}

              {isAdmin && ticket.classification_status !== "classified" && (
                <form action={retryClassification} className="stack tight">
                  <input type="hidden" name="ticket_id" value={ticket.id} />
                  <div>
                    <SubmitButton pending="Clasificando...">Reintentar clasificación</SubmitButton>
                  </div>
                </form>
              )}

              {isAdmin && ticket.classification_status === "classified" && (
                <form action={changeCategory} className="stack tight">
                  <input type="hidden" name="ticket_id" value={ticket.id} />
                  <label>
                    Categoría del ticket
                    <select name="category_id" defaultValue={ticket.category_id ?? ""}>
                      {CATEGORY_IDS.map((c) => (
                        <option key={c} value={c}>
                          {catName(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div>
                    <SubmitButton pending="Guardando...">Guardar categoría</SubmitButton>
                  </div>
                </form>
              )}
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
