import type { Status } from "./constants";

export type Role = "admin" | "owner";
export type ClassificationStatus = "pending" | "classified" | "failed";

export interface Profile {
  id: string;
  full_name: string;
  role: Role;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  owner_id: string | null;
}

export interface TicketListItem {
  id: string;
  source: "email" | "manual";
  source_id: string | null;
  from_name: string;
  from_email: string;
  subject: string;
  received_at: string;
  status: Status;
  classification_status: ClassificationStatus;
  category_id: string | null;
  assignee_id: string | null;
  model_category_id: string | null;
  confidence: number | null;
}

export interface Ticket extends TicketListItem {
  body: string;
  reason: string | null;
  injection_suspected: boolean;
  category_overridden: boolean;
  classification_error: string | null;
}

export interface TicketEvent {
  id: number;
  ticket_id: string;
  actor_id: string | null;
  event_type: string;
  from_value: string | null;
  to_value: string | null;
  created_at: string;
}

export const LIST_COLUMNS =
  "id,source,source_id,from_name,from_email,subject,received_at,status,classification_status,category_id,assignee_id,model_category_id,confidence";
