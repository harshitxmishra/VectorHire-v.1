import crypto from 'crypto';
import { supabase } from '@/lib/supabase/client';
import { getAppUrl } from '@/lib/utils/url';
import { OfferLetter, OfferStatus } from '@/lib/types';
import { logTimelineEvent } from '@/lib/services/timeline-service';

export const OFFER_ISSUANCE_RESTRICTED = 'Offer issuance is paused until duplicate-safe issuance and delivery are available.';

function getSigningSecret(): string {
  const secret = process.env.OFFER_SIGNING_SECRET;
  if (!secret?.trim()) throw new Error('Offer signing is not configured.');
  return secret;
}

export interface OfferTokenPayload {
  candidateId: number;
  offerId?: number;
  exp: number; // Unix seconds
  iat: number;
}

/**
 * Generates an HMAC-SHA256 cryptographically signed token for shareable offer URLs.
 */
export function generateOfferToken(candidateId: number, offerId?: number, expiresInDays = 7): string {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + expiresInDays * 24 * 60 * 60;
  const payload: OfferTokenPayload = { candidateId, offerId, exp, iat };

  const payloadStr = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadStr)
    .digest('base64url');

  return `${payloadStr}.${signature}`;
}

/**
 * Cryptographically verifies an offer token and checks whether it has expired.
 */
export function verifyOfferToken(token: string): {
  valid: boolean;
  payload?: OfferTokenPayload;
  expired?: boolean;
  error?: string;
} {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return { valid: false, error: 'Malformed token structure' };
    }

    const [payloadStr, signature] = parts;
    const expectedSignature = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadStr)
      .digest('base64url');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
      return { valid: false, error: 'Invalid token signature' };
    }

    const payload: OfferTokenPayload = JSON.parse(
      Buffer.from(payloadStr, 'base64url').toString('utf-8')
    );

    const now = Math.floor(Date.now() / 1000);
    if (!Number.isSafeInteger(payload.candidateId) || payload.candidateId <= 0
      || !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)
      || (payload.offerId !== undefined && (!Number.isSafeInteger(payload.offerId) || payload.offerId <= 0))) {
      return { valid: false, error: 'Invalid offer token payload' };
    }
    if (payload.exp <= now) {
      return { valid: false, expired: true, payload, error: 'Offer link has expired' };
    }

    return { valid: true, payload };
  } catch (err) {
    return { valid: false, error: 'Failed to verify token' };
  }
}

/**
 * Renders HTML offer letter document content that can also be saved as PDF.
 */
export function renderOfferDocumentHtml(offer: {
  candidateName: string;
  roleTitle: string;
  annualSalary: number;
  currency: string;
  startDate: string;
  expirationDate: string;
  canRespond?: boolean;
}): string {
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Offer Letter - ${escapeHtml(offer.candidateName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; padding: 40px; max-width: 800px; margin: 0 auto; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; }
    .logo { font-size: 24px; font-weight: 800; color: #2563eb; letter-spacing: -0.03em; }
    .title { font-size: 20px; font-weight: 700; margin-top: 10px; }
    .section { margin: 20px 0; }
    .highlight-box { background: #f8fafc; border-left: 4px solid #2563eb; padding: 16px; margin: 20px 0; border-radius: 4px; }
    .salary { font-size: 24px; font-weight: 700; color: #059669; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 14px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div class="logo">VectorHire</div>
    <div>Date: ${new Date().toLocaleDateString()}</div>
  </div>

  <h2>Formal Offer of Employment</h2>
  <p>Dear <strong>${escapeHtml(offer.candidateName)}</strong>,</p>
  <p>We are delighted to extend this formal offer of employment for the position of <strong>${escapeHtml(offer.roleTitle)}</strong> at VectorHire.</p>

  <div class="highlight-box">
    <div><strong>Position:</strong> ${escapeHtml(offer.roleTitle)}</div>
    <div><strong>Annual Compensation:</strong> <span class="salary">${escapeHtml(offer.currency)} ${offer.annualSalary.toLocaleString('en-US')}</span> / year</div>
    <div><strong>Anticipated Start Date:</strong> ${new Date(offer.startDate).toLocaleDateString()}</div>
    <div><strong>Offer Expiration Date:</strong> ${new Date(offer.expirationDate).toLocaleDateString()}</div>
  </div>

  <div class="section">
    <h3>Key Terms & Conditions</h3>
    <p>See the separately agreed employment terms for any additional details.</p>
  </div>

  <p>${offer.canRespond === false
    ? 'Please contact the hiring team to respond to this offer.'
    : 'To accept this offer, please submit your electronic acceptance via your private VectorHire offer portal prior to the expiration date noted above.'}</p>

  <div class="footer">
    <p>Sincerely,</p>
    <p><strong>VectorHire Talent Operations</strong><br>talent@vectorhire.ai | https://vectorhire.ai</p>
  </div>
</body>
</html>`;
}

export interface CreateOfferLetterInput {
  candidateId: number;
  roleTitle: string;
  annualSalary: number;
  currency?: string;
  startDate: string;
  expirationDays?: number;
}

export async function createOfferLetter(_input: CreateOfferLetterInput): Promise<OfferLetter> {
  throw new Error(OFFER_ISSUANCE_RESTRICTED);
}

/**
 * Retrieves offer letter details by verification token.
 */
export async function getOfferByToken(token: string): Promise<{
  offer: OfferLetter;
  isExpired: boolean;
  downloadUrl: string;
}> {
  const verification = verifyOfferToken(token);
  const { payload } = verification;
  if (!payload || (!verification.valid && !verification.expired)) {
    throw new Error(verification.error || 'Invalid offer token');
  }

  // Query database for offer
  const { data: offer, error } = await supabase
    .from('offer_letters')
    .select('id, created_at, candidate_id, token, role_title, annual_salary, currency, start_date, expiration_date, status, candidates(full_name)')
    .eq('token', token)
    .single();

  if (error || !offer || offer.candidate_id !== payload.candidateId
    || (payload.offerId !== undefined && offer.id !== payload.offerId)) {
    throw new Error('Offer letter not found');
  }
  const expiresAt = Date.parse(offer.expiration_date);
  if (!Number.isFinite(expiresAt)) throw new Error('Offer expiration is unavailable.');
  const isExpired = offer.status === 'expired' || !!verification.expired || expiresAt <= Date.now();

  return {
    offer: {
      ...offer,
      candidates: Array.isArray(offer.candidates) ? offer.candidates[0] ?? null : offer.candidates,
      shareable_url: `${getAppUrl()}/offer/${token}`,
    },
    isExpired,
    downloadUrl: isExpired ? '' : `${getAppUrl()}/api/offers/${token}/pdf`,
  };
}

/**
 * Handles candidate accept or decline actions from the public offer portal.
 */
export async function respondToOffer(
  token: string,
  action: 'accept' | 'decline',
  reason?: string
): Promise<{ status: OfferStatus }> {
  const { offer, isExpired } = await getOfferByToken(token);
  if (isExpired || offer.status !== 'sent') throw new Error('This offer is no longer open for a response.');

  const now = new Date().toISOString();
  const status = action === 'accept' ? 'accepted' : 'declined';
  const { error, data } = await supabase
    .from('offer_letters')
    .update({
      status,
      responded_at: now,
      ...(action === 'decline' ? { decline_reason: reason ?? null } : {}),
    })
    .eq('id', offer.id)
    .eq('token', token)
    .eq('status', 'sent')
    .gt('expiration_date', now)
    .select('id, status')
    .single();

  if (error || !data || data.id !== offer.id || data.status !== status) {
    throw new Error('Offer response could not be confirmed. Reload the offer before trying again.');
  }

  // Candidate workflow changes require a separate confirmed recruiter action.
  await logTimelineEvent(offer.candidate_id, `offer_${status}`, `Offer response recorded: ${status}.`);
  return { status };
}
