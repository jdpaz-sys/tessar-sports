import { normalizePeruPhone, validatePeruPhoneField } from "@/webapp/lib/peruPhone";
import type { CreateDuenoInput } from "@/webapp/types/admin";
import { EMAIL_SIMPLE_REGEX } from "./complejoHelpers";

export function validarDuenoNuevo(
  { nombre_completo, email, telefono, password }: CreateDuenoInput,
  confirmPassword: string,
  fieldErrs: Record<string, string>
): CreateDuenoInput {
  const cleanDuenoNombre = nombre_completo.trim();
  if (cleanDuenoNombre.length < 2 || cleanDuenoNombre.length > 150) {
    fieldErrs["dueno.nombre_completo"] =
      "Ingresa el nombre completo del dueño (2 a 150 caracteres).";
  }

  const cleanDuenoEmail = email.trim().toLowerCase();
  if (!EMAIL_SIMPLE_REGEX.test(cleanDuenoEmail)) {
    fieldErrs["dueno.email"] =
      "Ingresa un correo electrónico válido para el dueño.";
  }

  const cleanDuenoTel = normalizePeruPhone(telefono);
  const telError = validatePeruPhoneField(cleanDuenoTel, { required: true });
  if (telError) {
    fieldErrs["dueno.telefono"] = telError;
  }

  if (password.length < 8 || password.trim() === "") {
    fieldErrs["dueno.password"] =
      "La contraseña inicial debe tener al menos 8 caracteres.";
  } else if (password.length > 128) {
    fieldErrs["dueno.password"] =
      "La contraseña no debe exceder 128 caracteres.";
  }

  if (confirmPassword !== password) {
    fieldErrs.confirmPassword = "Las contraseñas no coinciden.";
  }

  return { nombre_completo: cleanDuenoNombre, email: cleanDuenoEmail, telefono: cleanDuenoTel, password };
}
