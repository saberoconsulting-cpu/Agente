import { LockKeyhole } from 'lucide-react';

const pill = 'h-7 w-11 shrink-0 rounded-md border border-slate-200 bg-white';

/** Small marks of the cards Izipay accepts, so people see before typing that theirs works. */
export function CardBrands({ className = '' }: { className?: string }) {
  return (
    <ul aria-label="Tarjetas aceptadas: Visa, Mastercard, American Express y Diners Club" className={`flex flex-wrap items-center justify-center gap-2 ${className}`}>
      <li><svg viewBox="0 0 44 28" className={pill} role="img" aria-label="Visa"><text x="22" y="19" textAnchor="middle" fontSize="13" fontWeight="800" fontStyle="italic" fill="#1A1F71" fontFamily="Arial, sans-serif" letterSpacing="-.5">VISA</text></svg></li>
      <li><svg viewBox="0 0 44 28" className={pill} role="img" aria-label="Mastercard"><circle cx="17" cy="14" r="7.5" fill="#EB001B" /><circle cx="27" cy="14" r="7.5" fill="#F79E1B" /><path d="M22 8.3a7.5 7.5 0 0 1 0 11.4 7.5 7.5 0 0 1 0-11.4Z" fill="#FF5F00" /></svg></li>
      <li><svg viewBox="0 0 44 28" className={pill} role="img" aria-label="American Express"><rect x="4" y="5" width="36" height="18" rx="3" fill="#2E77BC" /><text x="22" y="17.6" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" fontFamily="Arial, sans-serif">AMEX</text></svg></li>
      <li><svg viewBox="0 0 44 28" className={pill} role="img" aria-label="Diners Club"><circle cx="22" cy="14" r="8.5" fill="#0079BE" /><circle cx="22" cy="14" r="6" fill="#fff" /><path d="M19.4 14a2.6 2.6 0 0 1 1.7-2.4v4.8a2.6 2.6 0 0 1-1.7-2.4Zm3.5 2.4v-4.8a2.6 2.6 0 0 1 0 4.8Z" fill="#0079BE" /></svg></li>
    </ul>
  );
}

export function SecureNote({ className = '' }: { className?: string }) {
  return <p className={`flex items-center justify-center gap-1.5 text-xs text-slate-500 ${className}`}><LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />Pago seguro con Izipay · tus datos van cifrados</p>;
}
