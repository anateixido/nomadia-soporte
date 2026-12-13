"use client";

import { useFormStatus } from "react-dom";

export default function SubmitButton({
  children,
  pending = "Procesando...",
  className = "btn",
}: {
  children: React.ReactNode;
  pending?: string;
  className?: string;
}) {
  const { pending: isPending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={isPending}>
      {isPending ? pending : children}
    </button>
  );
}
