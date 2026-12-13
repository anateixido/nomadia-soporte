"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { moveTicket } from "@/app/actions";
import { STATUSES, STATUS_LABELS, type Status } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import type { TicketListItem } from "@/lib/types";

export default function Board({ initial }: { initial: TicketListItem[] }) {
  const [tickets, setTickets] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  const [, startTransition] = useTransition();

  function move(id: string, status: Status) {
    const current = tickets.find((t) => t.id === id);
    if (!current || current.status === status) return;
    const previous = tickets;
    setError(null);
    setTickets((list) => list.map((t) => (t.id === id ? { ...t, status } : t)));
    startTransition(async () => {
      const r = await moveTicket(id, status);
      if (!r.ok) {
        setTickets(previous);
        setError("No se pudo mover el ticket. Se ha restaurado su posición.");
      }
    });
  }

  return (
    <>
      {error && <p className="alert error">{error}</p>}
      <div className="board">
        {STATUSES.map((status) => {
          const items = tickets.filter((t) => t.status === status);
          return (
            <section
              key={status}
              className={`column${over === status ? " over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (over !== status) setOver(status);
              }}
              onDragLeave={() => setOver((o) => (o === status ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id) move(id, status);
              }}
            >
              <h2>
                {STATUS_LABELS[status]} <span className="count">{items.length}</span>
              </h2>
              <div className="cards">
                {items.map((t) => (
                  <article
                    key={t.id}
                    className="card"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                    onDragEnd={() => setOver(null)}
                  >
                    <Link href={`/tickets/${t.id}`} className="card-title">
                      {t.subject}
                    </Link>
                    <div className="meta">{t.from_name}</div>
                    <div className="meta">{fmtDate(t.received_at)}</div>
                    <select
                      aria-label="Mover a"
                      value={t.status}
                      onChange={(e) => move(t.id, e.target.value as Status)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </article>
                ))}
                {items.length === 0 && (
                  <p className="empty">Arrastra aquí un ticket para moverlo a esta columna.</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
