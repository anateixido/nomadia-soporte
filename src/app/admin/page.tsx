import Link from "next/link";
import { redirect } from "next/navigation";
import Header from "@/components/Header";
import SubmitButton from "@/components/SubmitButton";
import { CategoryTag, ConfidenceValue, StatusChip } from "@/components/Tags";
import { createTicket, importEmailsAction, retryClassification } from "@/app/actions";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY_IDS, STATUSES, STATUS_LABELS } from "@/lib/constants";
import { needsReview } from "@/lib/classifier-core";
import { fmtDate } from "@/lib/format";
import { LIST_COLUMNS, type Category, type Profile, type TicketListItem } from "@/lib/types";

export const dynamic = "force-dynamic";
// Las acciones (importar, alta manual, reintentar) llaman al LLM.
export const maxDuration = 60;

type SP = Promise<Record<string, string | string[] | undefined>>;

function Bars({ rows, total }: { rows: { label: string; n: number }[]; total: number }) {
  return (
    <ul className="bars">
      {rows.map((x) => (
        <li key={x.label}>
          <span className="bar-label">{x.label}</span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${total ? (x.n / total) * 100 : 0}%` }} />
          </span>
          <strong>{x.n}</strong>
        </li>
      ))}
    </ul>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: SP }) {
  const profile = await requireProfile();
  if (profile.role !== "admin") redirect("/board");

  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const fStatus = get("status");
  const fCategory = get("category");
  const fAssignee = get("assignee");
  const message = get("msg");

  const supabase = await createClient();
  const [{ data: t }, { data: c }, { data: p }] = await Promise.all([
    supabase.from("tickets").select(LIST_COLUMNS).order("received_at", { ascending: false }),
    supabase.from("categories").select("id,name,description,owner_id"),
    supabase.from("profiles").select("id,full_name,role"),
  ]);
  const all = (t ?? []) as TicketListItem[];
  const categories = (c ?? []) as Category[];
  const profiles = (p ?? []) as Profile[];
  const owners = profiles.filter((x) => x.role === "owner");

  const catName = (id: string | null) =>
    id ? (categories.find((x) => x.id === id)?.name ?? id) : "Sin clasificar";
  const personName = (id: string | null) =>
    id ? (profiles.find((x) => x.id === id)?.full_name ?? "Desconocido") : "Sin asignar";

  const tickets = all.filter(
    (x) =>
      (!fStatus || x.status === fStatus) &&
      (!fCategory ||
        (fCategory === "sin_clasificar" ? x.category_id === null : x.category_id === fCategory)) &&
      (!fAssignee ||
        (fAssignee === "sin_asignar" ? x.assignee_id === null : x.assignee_id === fAssignee)),
  );

  const byStatus = STATUSES.map((s) => ({
    label: STATUS_LABELS[s],
    n: all.filter((x) => x.status === s).length,
  }));
  const byOwner = [
    ...owners.map((o) => ({ label: o.full_name, n: all.filter((x) => x.assignee_id === o.id).length })),
    { label: "Sin asignar", n: all.filter((x) => x.assignee_id === null).length },
  ];
  const unclassified = all.filter((x) => x.classification_status !== "classified").length;
  const lowConfidence = all.filter(
    (x) => x.classification_status === "classified" && needsReview(x.confidence),
  ).length;
  const corrected = all.filter(
    (x) => x.model_category_id !== null && x.model_category_id !== x.category_id,
  ).length;
  const classifiedCount = all.filter((x) => x.classification_status === "classified").length;
  const hasFilters = Boolean(fStatus || fCategory || fAssignee);

  return (
    <>
      <Header profile={profile} />
      <main className="wide">
        <div className="page-head">
          <h1>Administración</h1>
        </div>
        {message && <p className="alert">{message}</p>}

        <section className="kpis">
          <div className="kpi">
            <span>Tickets</span>
            <strong>{all.length}</strong>
          </div>
          <div className={`kpi${unclassified > 0 ? " alert-kpi" : ""}`}>
            <span>Sin clasificar</span>
            <strong>{unclassified}</strong>
          </div>
          <div className={`kpi${lowConfidence > 0 ? " warn-kpi" : ""}`}>
            <span>Por revisar</span>
            <strong>{lowConfidence}</strong>
          </div>
          <div className="kpi">
            <span>Corregidas por el admin</span>
            <strong>
              {corrected}
              <small> de {classifiedCount}</small>
            </strong>
          </div>
        </section>

        <section className="summary">
          <div className="panel">
            <h2>Por estado</h2>
            <Bars rows={byStatus} total={all.length} />
          </div>
          <div className="panel">
            <h2>Por responsable</h2>
            <Bars rows={byOwner} total={all.length} />
          </div>
        </section>

        <section className="panel">
          <h2>Entrada de tickets</h2>
          <div className="actions">
            <form action={importEmailsAction}>
              <SubmitButton className="btn accent" pending="Importando y clasificando...">
                Importar y clasificar correos
              </SubmitButton>
            </form>
            <span className="muted">Repetirlo no duplica tickets y reintenta los fallidos.</span>
          </div>
          <details>
            <summary>Crear un ticket a mano</summary>
            <form action={createTicket} className="stack">
              <div className="two">
                <label>
                  Nombre del remitente
                  <input name="from_name" required />
                </label>
                <label>
                  Correo del remitente
                  <input type="email" name="from_email" required />
                </label>
              </div>
              <label>
                Asunto
                <input name="subject" required />
              </label>
              <label>
                Mensaje
                <textarea name="body" rows={6} required />
              </label>
              <div>
                <SubmitButton pending="Creando y clasificando...">Crear y clasificar</SubmitButton>
              </div>
            </form>
          </details>
        </section>

        <section className="panel">
          <h2>
            Tickets <span className="count">{tickets.length}</span>
          </h2>
          <form method="get" className="filters">
            <select name="status" defaultValue={fStatus} aria-label="Estado">
              <option value="">Todos los estados</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <select name="category" defaultValue={fCategory} aria-label="Categoría">
              <option value="">Todas las categorías</option>
              {CATEGORY_IDS.map((id) => (
                <option key={id} value={id}>
                  {catName(id)}
                </option>
              ))}
              <option value="sin_clasificar">Sin clasificar</option>
            </select>
            <select name="assignee" defaultValue={fAssignee} aria-label="Responsable">
              <option value="">Todos los responsables</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name}
                </option>
              ))}
              <option value="sin_asignar">Sin asignar</option>
            </select>
            <button className="btn" type="submit">
              Filtrar
            </button>
            {hasFilters && (
              <Link href="/admin" className="btn ghost">
                Quitar filtros
              </Link>
            )}
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Asunto</th>
                  <th>Remitente</th>
                  <th>Categoría</th>
                  <th>Confianza</th>
                  <th>Estado</th>
                  <th>Responsable</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((x) => (
                  <tr key={x.id}>
                    <td className="nowrap">{fmtDate(x.received_at)}</td>
                    <td className="subject">
                      <Link href={`/tickets/${x.id}`}>{x.subject}</Link>
                    </td>
                    <td>{x.from_name}</td>
                    <td>
                      {x.classification_status === "classified" ? (
                        <CategoryTag id={x.category_id} name={catName(x.category_id)} />
                      ) : (
                        <span className="badge danger">Sin clasificar</span>
                      )}
                      {x.model_category_id !== null && x.model_category_id !== x.category_id && (
                        <span className="badge warn">Corregida</span>
                      )}
                    </td>
                    <td className="nowrap">
                      <ConfidenceValue value={x.confidence} />
                      {x.classification_status === "classified" && needsReview(x.confidence) && (
                        <span className="badge warn">Revisar</span>
                      )}
                    </td>
                    <td>
                      <StatusChip status={x.status} />
                    </td>
                    <td className="nowrap">{personName(x.assignee_id)}</td>
                    <td>
                      {x.classification_status !== "classified" && (
                        <form action={retryClassification}>
                          <input type="hidden" name="ticket_id" value={x.id} />
                          <SubmitButton className="btn small" pending="...">
                            Reintentar
                          </SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
                {tickets.length === 0 && (
                  <tr>
                    <td colSpan={8} className="empty">
                      Ningún ticket coincide con los filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
