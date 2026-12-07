import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import axios from 'axios';

export type MetaErrorInfo = { code?: number; subcode?: number; message?: string; status?: number };

/** Meta error codes that are worth retrying: throttling and temporary server failures. */
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 32, 341, 613, 80007, 130429, 133004, 133016]);

export function readMetaError(error: unknown): MetaErrorInfo {
  if (!axios.isAxiosError(error)) return {};
  const body = error.response?.data?.error;
  return { code: body?.code, subcode: body?.error_subcode, message: body?.message, status: error.response?.status };
}

export function isTransientMetaError(error: unknown) {
  if (!axios.isAxiosError(error)) return false;
  const info = readMetaError(error);
  if (!error.response) return true; // network failure or timeout
  return (info.code !== undefined && TRANSIENT_CODES.has(info.code))
    || info.status === 429 || (info.status !== undefined && info.status >= 500);
}

/** Friendly Spanish messages for the Meta errors a customer can fix. Provider text is never echoed (it can include PINs or ids). */
const MESSAGES: Record<number, string> = {
  190: 'La autorización de Meta venció. Vuelve a conectar el número.',
  10: 'Meta denegó el acceso. Usa un administrador del portafolio y comparte la cuenta y el número con Sabero Consulting.',
  200: 'Meta denegó el acceso. Usa un administrador del portafolio y comparte la cuenta y el número con Sabero Consulting.',
  133005: 'El PIN de verificación en dos pasos no coincide. Usa el PIN que tenías con tu proveedor anterior o desactiva esa verificación en su plataforma y vuelve a intentarlo.',
  133006: 'El número necesita verificarse por SMS o llamada antes de activarse. Complétalo en Meta y vuelve a comprobar.',
  133008: 'Hubo demasiados intentos de PIN. Espera un tiempo e inténtalo de nuevo.',
  133009: 'El PIN se envió demasiado rápido. Espera unos segundos e inténtalo de nuevo.',
  133010: 'El número todavía no está registrado en WhatsApp Cloud API. Actívalo con su PIN para continuar.',
  133015: 'Meta pide esperar unos minutos antes de volver a registrar este número. Inténtalo de nuevo más tarde.',
  131031: 'La cuenta de WhatsApp está bloqueada o restringida por Meta. Revisa el estado de la cuenta en el Administrador de WhatsApp.',
  131047: 'Meta indica que la conversación está fuera de la ventana de 24 horas. Usa una plantilla aprobada.',
  4: 'Meta limitó temporalmente las solicitudes. Inténtalo de nuevo en unos minutos.',
  17: 'Meta limitó temporalmente las solicitudes. Inténtalo de nuevo en unos minutos.',
  32: 'Meta limitó temporalmente las solicitudes. Inténtalo de nuevo en unos minutos.',
  613: 'Meta limitó temporalmente las solicitudes. Inténtalo de nuevo en unos minutos.',
};

/** Single place that converts any Graph failure into a customer-readable exception. */
export function translateMetaError(error: unknown, fallback: string): HttpException {
  if (error instanceof HttpException) return error;
  if (axios.isAxiosError(error)) {
    const { code } = readMetaError(error);
    if (code !== undefined && MESSAGES[code]) return new BadRequestException(MESSAGES[code]);
    if (isTransientMetaError(error)) {
      return new ServiceUnavailableException('Meta no respondió a tiempo. Tus datos están a salvo: vuelve a intentarlo en unos minutos.');
    }
  }
  return new BadRequestException(fallback);
}
