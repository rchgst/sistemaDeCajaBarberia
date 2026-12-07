import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Barbería | Gestión",
  description: "Gestión de turnos y caja de la barbería.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR">
      <body>{children}</body>
    </html>
  );
}
