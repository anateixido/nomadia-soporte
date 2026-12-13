import { login } from "@/app/actions";
import SubmitButton from "@/components/SubmitButton";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <div className="login-page">
      <main className="login">
        <div className="login-brand">
          <span className="brand-mark large">N</span>
          <div>
            <h1>Nomadia Soporte</h1>
            <p className="muted">Mesa de soporte para agencias de viajes</p>
          </div>
        </div>
        {error && <p className="alert error">Correo o contraseña incorrectos.</p>}
        <form action={login} className="stack">
          <label>
            Correo
            <input type="email" name="email" required autoComplete="username" />
          </label>
          <label>
            Contraseña
            <input type="password" name="password" required autoComplete="current-password" />
          </label>
          <SubmitButton pending="Entrando...">Iniciar sesión</SubmitButton>
        </form>
      </main>
    </div>
  );
}
