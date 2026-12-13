/**
 * Importa y clasifica los correos de src/data/emails.json. Idempotente.
 * Uso: npm run import
 */
import { importEmails } from "../src/lib/tickets";

importEmails()
  .then((r) => {
    console.log(r);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
