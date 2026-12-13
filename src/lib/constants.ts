export const CATEGORY_IDS = ["reservas", "facturacion", "incidencias", "acceso"] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const STATUSES = ["nuevo", "en_curso", "esperando_cliente", "resuelto"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<Status, string> = {
  nuevo: "Nuevo",
  en_curso: "En curso",
  esperando_cliente: "Esperando al cliente",
  resuelto: "Resuelto",
};

/** Por debajo de este valor el ticket se marca "Revisar" en la vista de admin. */
export const LOW_CONFIDENCE_THRESHOLD = 0.9;

export const isCategoryId = (v: unknown): v is CategoryId =>
  typeof v === "string" && (CATEGORY_IDS as readonly string[]).includes(v);

export const isStatus = (v: unknown): v is Status =>
  typeof v === "string" && (STATUSES as readonly string[]).includes(v);
