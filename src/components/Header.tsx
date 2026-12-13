import Link from "next/link";
import { logout } from "@/app/actions";
import type { Profile } from "@/lib/types";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export default function Header({ profile }: { profile: Profile }) {
  const home = profile.role === "admin" ? "/admin" : "/board";
  return (
    <header className="topbar">
      <Link href="/" className="brand">
        <span className="brand-mark">N</span>
        <span>
          Nomadia <b>Soporte</b>
        </span>
      </Link>
      <nav>
        <Link href={home} className="navlink">
          {profile.role === "admin" ? "Administración" : "Mi tablero"}
        </Link>
      </nav>
      <div className="user">
        <span className="avatar" aria-hidden="true">
          {initials(profile.full_name)}
        </span>
        <span className="who">
          <strong>{profile.full_name}</strong>
          <small>{profile.role === "admin" ? "Administrador" : "Responsable"}</small>
        </span>
        <form action={logout}>
          <button className="btn onDark small" type="submit">
            Salir
          </button>
        </form>
      </div>
    </header>
  );
}
