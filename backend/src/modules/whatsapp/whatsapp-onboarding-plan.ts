import type { MetaPhone } from './meta-graph.client';

export type RegistryEntry = {
  phone_number_id: string;
  waba_id: string;
  owner_company_id: string | null;
  status: 'active' | 'released' | 'orphaned';
};

export type ClaimDecision = 'free' | 'own' | 'recoverable' | 'conflict';

/**
 * Decides who may take a number. A phone-number match alone never moves a number: the caller must already hold a Meta
 * authorization for the WABA, and a number owned by a different live company is never taken over.
 */
export function evaluateClaim(entry: RegistryEntry | null | undefined, companyId: string, ownerAlive: boolean): ClaimDecision {
  if (!entry) return 'free';
  if (entry.status === 'active' && entry.owner_company_id === companyId) return 'own';
  if (entry.status === 'active' && entry.owner_company_id && ownerAlive) return 'conflict';
  return 'recoverable';
}

export type ConnectScenario = 'coexistence' | 'recovery' | 'existing_account' | 'new_number';

/**
 * Identifies which of the four situations a customer is in from facts Meta and our ledger confirm, so the customer
 * never has to say. Order matters: a number that lives in the WhatsApp Business app is always Coexistence.
 */
export function classifyScenario(phone: Pick<MetaPhone, 'status' | 'is_on_biz_app' | 'platform_type'>, decision: ClaimDecision): ConnectScenario {
  if (phone.is_on_biz_app === true) return 'coexistence';
  if (decision === 'own' || decision === 'recoverable') return 'recovery';
  if (isPhoneReady(phone)) return 'existing_account'; // already active in Meta (another provider, or a shared account): nothing to register
  return 'new_number';
}

export const SCENARIO_MODE = { coexistence: 'coexistence', recovery: 'reconnect', existing_account: 'wame', new_number: 'new' } as const;

export type NextActionCode = 'none' | 'subscribe' | 'register_pin' | 'confirm_on_phone' | 'complete_in_meta';

export type NextAction = {
  code: NextActionCode;
  /** True when Sabero fixes it automatically; false when the customer must act. */
  automatic: boolean;
  requires_pin: boolean;
  message: string;
};

export function isPhoneReady(phone: Pick<MetaPhone, 'status' | 'is_on_biz_app' | 'platform_type'>) {
  return phone.is_on_biz_app === true ? phone.platform_type === 'CLOUD_API' : phone.status === 'CONNECTED';
}

/** Asks the customer for the smallest possible action; everything else is done by the backend. */
export function planNextAction(phone: MetaPhone, subscribed: boolean): NextAction {
  if (isPhoneReady(phone)) {
    return subscribed
      ? { code: 'none', automatic: true, requires_pin: false, message: 'El número está listo.' }
      : { code: 'subscribe', automatic: true, requires_pin: false, message: 'Sabero activará la recepción de mensajes automáticamente.' };
  }
  if (phone.is_on_biz_app === true) {
    return { code: 'confirm_on_phone', automatic: false, requires_pin: false,
      message: 'Confirma la vinculación en la aplicación WhatsApp Business de tu teléfono y vuelve a comprobar.' };
  }
  if (phone.is_on_biz_app === false) {
    return { code: 'register_pin', automatic: false, requires_pin: true,
      message: 'Escribe el PIN de seis dígitos del número (el de tu proveedor anterior, o uno nuevo si no tenía) para activarlo.' };
  }
  return { code: 'complete_in_meta', automatic: false, requires_pin: false,
    message: 'Meta aún no confirma el tipo de número. Termina la vinculación en Meta y vuelve a comprobar.' };
}
