/**
 * Crea los 5 usuarios demo, sus perfiles y asigna el responsable de cada categoria.
 * Idempotente. Uso: npm run seed
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD || "Nomadia2026!";
if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const USERS = [
  { email: "admin@nomadia.example", name: "Admin Nomadia", role: "admin", category: null },
  { email: "lucia.ferrer@nomadia.example", name: "Lucía Ferrer", role: "owner", category: "reservas" },
  { email: "marc.oliver@nomadia.example", name: "Marc Oliver", role: "owner", category: "facturacion" },
  { email: "irene.salas@nomadia.example", name: "Irene Salas", role: "owner", category: "incidencias" },
  { email: "dani.pons@nomadia.example", name: "Dani Pons", role: "owner", category: "acceso" },
] as const;

async function findUserId(email: string): Promise<string | undefined> {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  return data?.users.find((u) => u.email === email)?.id;
}

async function main() {
  for (const u of USERS) {
    let id: string | undefined;
    const created = await admin.auth.admin.createUser({
      email: u.email,
      password,
      email_confirm: true,
    });
    if (created.data?.user) {
      id = created.data.user.id;
    } else {
      id = await findUserId(u.email);
      if (!id) throw new Error(`No se pudo crear ni encontrar ${u.email}: ${created.error?.message}`);
      await admin.auth.admin.updateUserById(id, { password });
    }

    const { error: pErr } = await admin
      .from("profiles")
      .upsert({ id, full_name: u.name, role: u.role });
    if (pErr) throw new Error(pErr.message);

    if (u.category) {
      const { error: cErr } = await admin
        .from("categories")
        .update({ owner_id: id })
        .eq("id", u.category);
      if (cErr) throw new Error(cErr.message);
    }
    console.log(`OK ${u.email} (${u.role}${u.category ? ", " + u.category : ""})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
