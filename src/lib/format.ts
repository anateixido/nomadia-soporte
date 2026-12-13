const TZ = "Europe/Madrid";

export function fmtDate(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(iso));
}

export const EVENT_LABELS: Record<string, string> = {
  created: "Ticket creado",
  classified: "Clasificado por el modelo",
  status_change: "Cambio de estado",
  category_change: "Cambio de categoría",
};
