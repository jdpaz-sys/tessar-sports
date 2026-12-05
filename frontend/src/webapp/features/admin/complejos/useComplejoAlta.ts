import { toCentimos } from "@/webapp/lib/peruFormat";
import { normalizePeruPhone, validatePeruPhoneField } from "@/webapp/lib/peruPhone";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createAdminComplejo } from "@/webapp/api/admin";
import { useSubmitLock } from "@/webapp/hooks/useSubmitLock";
import type { CreateDuenoInput, Plan } from "@/webapp/types/admin";
import { ApiClientError, isAbortError } from "@/webapp/types/api";
import {
  type EphemeralCreatedCredentials,
  SLUG_FORMAT_REGEX,
  defaultSubscriptionAmount,
  requiresPriceReason,
  validateSubscriptionAmount,
  subscriptionFieldErrors,
  deriveSlugPreview,
  generateSecurePassword,
} from "./complejoHelpers";

import { esPlanPagado, leerDiasRegalo, subscriptionErrorMessage } from "./regaloSuscripcion";
import { validarDuenoNuevo } from "./validarDuenoNuevo";

interface ComplejoAltaOptions {
  planesActivos: Plan[];
  setSelectedComplejoId: Dispatch<SetStateAction<string | null>>;
  setCreateOpen: Dispatch<SetStateAction<boolean>>;
  onCreated: (credentials: EphemeralCreatedCredentials | null) => Promise<void>;
}

export function useComplejoAlta({
  planesActivos,
  setSelectedComplejoId,
  setCreateOpen,
  onCreated,
}: ComplejoAltaOptions) {
  const acquireCreateSubmit = useSubmitLock();
  const [esSedeAdicional, setEsSedeAdicional] = useState(false);
  const [duenoId, setDuenoId] = useState("");
  const [createNombre, setCreateNombre] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createDescripcion, setCreateDescripcion] = useState("");
  const [createTelefonoContacto, setCreateTelefonoContacto] = useState("");
  const [createDepartamento, setCreateDepartamento] = useState("Lima");
  const [createProvincia, setCreateProvincia] = useState("Huaura");
  const [createDistrito, setCreateDistrito] = useState("Huacho");
  const [createPlanId, setCreatePlanId] = useState("");
  const [createMontoCobrado, setCreateMontoCobrado] = useState("");
  const [createMontoTouched, setCreateMontoTouched] = useState(false);
  const [createMetodoPago, setCreateMetodoPago] = useState("");
  const [createReferenciaPago, setCreateReferenciaPago] = useState("");
  const [createObservaciones, setCreateObservaciones] = useState("");

  // Datos del Dueño en alta atómica
  const [duenoNombre, setDuenoNombre] = useState("");
  const [duenoEmail, setDuenoEmail] = useState("");
  const [duenoTelefono, setDuenoTelefono] = useState("");
  const [duenoPassword, setDuenoPassword] = useState("");
  const [duenoConfirmPassword, setDuenoConfirmPassword] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(false);

  const [createFieldErrors, setCreateFieldErrors] = useState<
    Record<string, string>
  >({});
  const [createGeneralError, setCreateGeneralError] = useState<string | null>(
    null
  );
  const [creating, setCreating] = useState(false);
  const createAbortRef = useRef<AbortController | null>(null);
  const createFormScrollRef = useRef<HTMLFormElement | null>(null);
  const selectedCreatePlan = planesActivos.find((plan) => plan.id === createPlanId) ?? planesActivos[0] ?? null;
  const effectiveCreateMonto = createMontoTouched ? createMontoCobrado : defaultSubscriptionAmount(selectedCreatePlan);
  const createReasonRequired = requiresPriceReason(effectiveCreateMonto, selectedCreatePlan);
  useEffect(() => () => createAbortRef.current?.abort(), []);

  const openCreateDrawer = useCallback(() => {
    setSelectedComplejoId(null);
    setEsSedeAdicional(false);
    setDuenoId("");
    setCreateNombre("");
    setCreateSlug("");
    setCreateDescripcion("");
    setCreateTelefonoContacto("");
    setCreateDepartamento("Lima");
    setCreateProvincia("Huaura");
    setCreateDistrito("Huacho");
    setCreatePlanId("");
    setCreateMontoCobrado("");
    setCreateMontoTouched(false);
    setCreateMetodoPago("");
    setCreateReferenciaPago("");
    setCreateObservaciones("");
    setDuenoNombre("");
    setDuenoEmail("");
    setDuenoTelefono("");
    setDuenoPassword("");
    setDuenoConfirmPassword("");
    setShowCreatePassword(false);
    setCreateFieldErrors({});
    setCreateGeneralError(null);
    setCreateOpen(true);
  }, [setCreateOpen, setSelectedComplejoId]);

  const closeCreateDrawer = useCallback(() => {
    if (creating) {
      return;
    }
    createAbortRef.current?.abort();
    setCreateOpen(false);
  }, [creating, setCreateOpen]);

  const handleGeneratePassword = () => {
    const generated = generateSecurePassword();
    setDuenoPassword(generated);
    setDuenoConfirmPassword(generated);
    setShowCreatePassword(true);
    setCreateFieldErrors((prev) => {
      if (!prev["dueno.password"] && !prev.confirmPassword) {
        return prev;
      }
      const next = { ...prev };
      delete next["dueno.password"];
      delete next.confirmPassword;
      return next;
    });
  };
  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const fieldErrs: Record<string, string> = {};
    const cleanNombre = createNombre.trim();
    if (cleanNombre.length < 2 || cleanNombre.length > 150) {
      fieldErrs.nombre = "El nombre del complejo debe tener entre 2 y 150 caracteres.";
    }

    const rawSlug = createSlug.trim();
    const normalizedSlug = rawSlug ? deriveSlugPreview(rawSlug) : "";
    if (
      rawSlug &&
      (normalizedSlug.length < 2 ||
        normalizedSlug.length > 120 ||
        !SLUG_FORMAT_REGEX.test(normalizedSlug))
    ) {
      fieldErrs.slug =
        "El slug debe tener entre 2 y 120 caracteres alfanuméricos separados por guiones.";
    }

    const cleanTelContacto = normalizePeruPhone(createTelefonoContacto);
    const telContactoErr = validatePeruPhoneField(cleanTelContacto);
    if (telContactoErr) {
      fieldErrs.telefono_contacto = telContactoErr;
    }

    const cleanDep = createDepartamento.trim() || "Lima";
    const cleanProv = createProvincia.trim() || "Huaura";
    const cleanDist = createDistrito.trim() || "Huacho";
    if (cleanDep.length > 60) {
      fieldErrs.departamento = "Máximo 60 caracteres.";
    }
    if (cleanProv.length > 60) {
      fieldErrs.provincia = "Máximo 60 caracteres.";
    }
    if (cleanDist.length > 80) {
      fieldErrs.distrito = "Máximo 80 caracteres.";
    }

    let duenoNuevo: CreateDuenoInput | null = null;
    let monto = 0;
    let diasRegalo = 0;
    const targetPlanId = selectedCreatePlan?.id ?? "";
    if (esSedeAdicional) {
      if (!duenoId) fieldErrs.dueno_id = "Selecciona el dueño de la nueva sede.";
    } else {
      if (!targetPlanId) fieldErrs.plan_id = "Selecciona un plan activo para el complejo.";
      monto = validateSubscriptionAmount(fieldErrs, effectiveCreateMonto, createReasonRequired, createObservaciones);
      if (esPlanPagado(selectedCreatePlan)) diasRegalo = leerDiasRegalo(event.currentTarget, fieldErrs);
      duenoNuevo = validarDuenoNuevo({
        email: duenoEmail,
        password: duenoPassword,
        nombre_completo: duenoNombre,
        telefono: duenoTelefono,
      }, duenoConfirmPassword, fieldErrs);
    }

    if (Object.keys(fieldErrs).length > 0) {
      setCreateFieldErrors(fieldErrs);
      setCreateGeneralError(
        "Revisa los campos marcados antes de registrar el complejo."
      );
      createFormScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const releaseSubmit = acquireCreateSubmit();
    if (!releaseSubmit) {
      return;
    }
    const controller = new AbortController();
    createAbortRef.current = controller;

    setCreating(true);
    setCreateFieldErrors({});
    setCreateGeneralError(null);

    try {
      const created = await createAdminComplejo(
        {
          nombre: cleanNombre,
          slug: normalizedSlug || undefined,
          descripcion: createDescripcion.trim() || undefined,
          telefono_contacto: cleanTelContacto || undefined,
          departamento: cleanDep,
          provincia: cleanProv,
          distrito: cleanDist,
          ...(duenoNuevo ? {
            plan_id: targetPlanId,
            dias_regalo: diasRegalo,
            monto_cobrado: toCentimos(monto) / 100,
            metodo_pago_saas: createMetodoPago.trim() || undefined,
            referencia_pago: createReferenciaPago.trim() || undefined,
            observaciones: createObservaciones.trim() || undefined,
            dueno: duenoNuevo,
          } : { dueno_id: duenoId }),
        },
        controller.signal
      );

      if (controller.signal.aborted) {
        return;
      }

      setCreateOpen(false);
      await onCreated(duenoNuevo ? {
        complejoNombre: created.nombre,
        slug: created.slug,
        duenoNombre: created.dueno.nombre_completo,
        email: created.dueno.email,
        password: duenoNuevo.password,
      } : null);
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      if (err instanceof ApiClientError) {
        const mappedErrors = subscriptionFieldErrors(err);
        if (err.code === "SLUG_ALREADY_EXISTS") {
          mappedErrors.slug =
            "Este slug ya está en uso por otro complejo. Ingresa uno distinto.";
        } else if (err.code === "EMAIL_ALREADY_EXISTS") {
          mappedErrors["dueno.email"] =
            "Este correo electrónico ya está registrado en la plataforma.";
        } else if (err.code === "PLAN_NOT_FOUND") {
          mappedErrors.plan_id =
            "El plan seleccionado ya no se encuentra disponible.";
        }
        if (Object.keys(mappedErrors).length > 0) {
          setCreateFieldErrors(mappedErrors);
        }
        setCreateGeneralError(subscriptionErrorMessage(err));
      } else {
        setCreateGeneralError(
          "No se pudo registrar el complejo. Verifica tu conexión e inténtalo de nuevo."
        );
      }
      createFormScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      releaseSubmit();
      if (!controller.signal.aborted) {
        setCreating(false);
      }
    }
  };

  return {
    creating,
    openCreateDrawer,
    closeCreateDrawer,
    complejoFields: {
      createNombre,
      setCreateNombre,
      createFieldErrors,
      createTelefonoContacto,
      setCreateTelefonoContacto,
      createSlug,
      setCreateSlug,
      createDepartamento,
      setCreateDepartamento,
      createProvincia,
      setCreateProvincia,
      createDistrito,
      setCreateDistrito,
      createDescripcion,
      setCreateDescripcion,
    },
    suscripcionFields: {
      createFieldErrors,
      selectedCreatePlan,
      setCreatePlanId,
      setCreateMontoTouched,
      effectiveCreateMonto,
      setCreateMontoCobrado,
      createMetodoPago,
      setCreateMetodoPago,
      createReferenciaPago,
      setCreateReferenciaPago,
      createReasonRequired,
      createObservaciones,
      setCreateObservaciones,
    },
    duenoFields: {
      handleGeneratePassword,
      duenoNombre,
      setDuenoNombre,
      createFieldErrors,
      duenoEmail,
      setDuenoEmail,
      duenoTelefono,
      setDuenoTelefono,
      showCreatePassword,
      duenoPassword,
      setDuenoPassword,
      setShowCreatePassword,
      duenoConfirmPassword,
      setDuenoConfirmPassword,
    },
    modoAlta: {
      esSedeAdicional,
      cambiarModo: (esAdicional: boolean) => {
        setEsSedeAdicional(esAdicional);
        setCreateFieldErrors({});
        setCreateGeneralError(null);
      },
      duenoId,
      setDuenoId,
      errorDueno: createFieldErrors.dueno_id,
    },
    altaDrawer: {
      createFormScrollRef,
      handleCreateSubmit,
      createGeneralError,
    },
  };
}
