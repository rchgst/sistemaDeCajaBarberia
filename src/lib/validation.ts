import { z } from "zod";

export const signInSchema = z.object({
  email: z.email("Ingresá un email válido."),
  password: z.string().min(1, "Ingresá tu contraseña."),
});

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresá tu nombre.").max(100),
  phone: z.string().trim().max(30, "El teléfono es demasiado largo.").optional(),
  email: z.email("Ingresá un email válido."),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres."),
});
