export type PickerConfig = {
  company_id: string;
  client_id: string | null;
  developer_key: string | null;
  app_id: string | null;
  scopes: string[];
  enabled: boolean;
};

export type TokenClient = {
  requestAccessToken: (options: { prompt: string }) => void;
};

export type PickerDocument = {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
};

declare global {
  interface Window {
    FB?: {
      init: (options: {
        appId: string;
        autoLogAppEvents?: boolean;
        xfbml?: boolean;
        version: string;
      }) => void;
      login: (
        callback: (response: FacebookLoginResponse) => void,
        options: Record<string, unknown>,
      ) => void;
    };
    fbAsyncInit?: () => void;
    google?: any;
    gapi?: any;
  }
}

export type FacebookLoginResponse = {
  authResponse?: {
    code?: string;
  };
  status?: string;
};

export type WhatsAppEmbeddedSignupConfig = {
  app_id: string;
  config_id: string | null;
  /** Version of the Facebook JavaScript SDK to load. Independent from the backend's Graph API version. */
  sdk_version: string;
  enabled: boolean;
  server_configured?: boolean;
  missing: string[];
};

export type WhatsAppConnection = {
  signup_mode?: WhatsAppSignupMode | null;
  id: string;
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  status: string;
  /** Account-level facts Meta reported by webhook (restrictions, ban, violation, limits). Absent until Meta sends one. */
  account_state?: Record<string, { event_time?: number; [key: string]: unknown }> | null;
};

export type WhatsAppSignupMode = 'new' | 'coexistence' | 'wame' | 'legacy_migration' | 'reconnect';

export type WhatsAppNextAction = {
  code: 'none' | 'subscribe' | 'register_pin' | 'confirm_on_phone' | 'complete_in_meta';
  automatic: boolean;
  requires_pin: boolean;
  message: string;
};

export type WhatsAppRecoveryCandidate = {
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  availability: 'available' | 'yours' | 'recoverable' | 'in_use';
  subscribed: boolean;
  ready: boolean;
  next_action: WhatsAppNextAction;
};

export type WhatsAppScenario = 'new_number' | 'coexistence' | 'recovery' | 'existing_account';

/** Answer of POST /whatsapp/connections/connect (and /recovery/claim). */
export type WhatsAppConnectResult =
  | { status: 'connected' | 'pending'; scenario: WhatsAppScenario; connection: WhatsAppConnection; next_action: WhatsAppNextAction; registered: boolean }
  | { status: 'choose_number'; ticket: string; candidates: WhatsAppRecoveryCandidate[] };
