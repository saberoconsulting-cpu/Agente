import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthTokenPayload } from '../auth/token';
import { OAuthTokenCryptoService } from '../security/oauth-token-crypto.service';

const TICKET_TTL_MS = 15 * 60 * 1000;

/** Identifiers Embedded Signup reported to the page. They are only claims until Meta confirms them through the Graph API. */
export type ReportedIds = { business_id?: string; messaging_account_ids: string[]; waac_ids: string[] };

export type RecoveryTicket = {
  access_token: string;
  company_id: string;
  /** Accounts the customer authorized (from the session, or from the token's granular scopes). */
  waba_ids: string[];
  scopes: string[];
  /** Account ids named by the token's granular scopes. Empty when Meta did not include target_ids; then Graph reads are the only proof. */
  granted_ids?: string[];
  expires_at: number;
  reported?: ReportedIds;
};

/**
 * Short-lived, encrypted, company-bound envelope that carries the customer's Meta authorization between two requests
 * (e.g. "which number?" then "this one"), so the browser never sees the token and the code is never reused.
 */
@Injectable()
export class RecoveryTickets {
  readonly ttlSeconds = TICKET_TTL_MS / 1000;
  constructor(private readonly crypto: OAuthTokenCryptoService) {}

  issue(user: AuthTokenPayload, data: Omit<RecoveryTicket, 'company_id' | 'expires_at'>): string {
    return this.crypto.encryptJson({ ...data, company_id: user.company_id, expires_at: Date.now() + TICKET_TTL_MS } satisfies RecoveryTicket);
  }

  read(user: AuthTokenPayload, raw: unknown): RecoveryTicket {
    if (typeof raw !== 'string' || !raw) throw new BadRequestException('La sesión de recuperación no es válida. Empieza de nuevo.');
    let ticket: RecoveryTicket;
    try { ticket = this.crypto.decryptJson<RecoveryTicket>(raw); }
    catch { throw new BadRequestException('La sesión de recuperación no es válida. Empieza de nuevo.'); }
    if (ticket.company_id !== user.company_id) throw new UnauthorizedException('La sesión de recuperación pertenece a otra empresa.');
    if (!ticket.expires_at || ticket.expires_at < Date.now()) throw new BadRequestException('La sesión de recuperación venció. Autoriza de nuevo en Meta.');
    return ticket;
  }
}
