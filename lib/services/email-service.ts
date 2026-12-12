import { EmailLogRepository, EmailLogType } from '@/lib/repositories/email-log-repository';
import { SupabaseEmailLogRepository } from '@/lib/repositories/supabase-email-log-repository';

export type EmailType = EmailLogType;

const defaultEmailLogRepository = new SupabaseEmailLogRepository();

export interface EmailExtra {
  assessmentUrl?: string;
  assessmentTitle?: string;
  assessmentDeadline?: string;
  recruiterName?: string;
  interviewDate?: string;
  meetLink?: string;
  roleTitle?: string;
  salary?: string;
  offerUrl?: string;
}

function buildTemplate(
  type: EmailType,
  candidateName: string,
  extra?: EmailExtra
): { subject: string; html: string } {
  switch (type) {
    case 'assessment': {
      const title = extra?.assessmentTitle ?? 'Technical Assessment';
      const recruiter = extra?.recruiterName ?? 'VectorHire Recruiting Team';
      return {
        subject: `Next Step: Complete Your ${title}`,
        html: `
          <div style="font-family: -apple-system, Segoe UI, Roboto, sans-serif; max-width: 560px; margin: 0 auto;">
            <h2 style="color:#1f2937;">Hi ${candidateName},</h2>
            <p style="color:#374151;">Congratulations on advancing in our hiring process! Please complete the following assessment to move forward:</p>
            <table style="width:100%; border-collapse: collapse; margin: 16px 0;">
              <tr><td style="padding:8px 0; color:#6b7280;">Assessment</td><td style="padding:8px 0; font-weight:600; color:#111827;">${title}</td></tr>
              ${extra?.assessmentDeadline ? `<tr><td style="padding:8px 0; color:#6b7280;">Deadline</td><td style="padding:8px 0; font-weight:600; color:#111827;">${extra.assessmentDeadline}</td></tr>` : ''}
            </table>
            ${extra?.assessmentUrl ? `<p><a href="${extra.assessmentUrl}" style="display:inline-block; background:#2563eb; color:#fff; padding:10px 20px; border-radius:6px; text-decoration:none;">Start Assessment</a></p>` : ''}
            <p style="color:#374151;">Best of luck,<br/>${recruiter}</p>
          </div>`,
      };
    }
    case 'interview':
      return {
        subject: 'Interview Scheduled',
        html: `<p>Hi ${candidateName},</p><p>Your interview has been scheduled${
          extra?.interviewDate ? ` for ${extra.interviewDate}` : ''
        }.${extra?.meetLink ? ` Join here: <a href="${extra.meetLink}">${extra.meetLink}</a>` : ''}</p><p>Best,<br/>VectorHire Recruiting Team</p>`,
      };
    case 'offer':
      return {
        subject: extra?.roleTitle ? `Offer of Employment: ${extra.roleTitle}` : 'Offer of Employment',
        html: `<div style="font-family: -apple-system, Segoe UI, Roboto, sans-serif; max-width: 560px; margin: 0 auto;">
          <h2 style="color:#1f2937;">Hi ${candidateName},</h2>
          <p style="color:#374151;">Congratulations! We are thrilled to extend an offer of employment${extra?.roleTitle ? ` for the position of <strong>${extra.roleTitle}</strong>` : ''}${extra?.salary ? ` at <strong>${extra.salary}</strong>` : ''}.</p>
          ${extra?.offerUrl ? `<p style="margin: 20px 0;"><a href="${extra.offerUrl}" style="display:inline-block; background:#10b981; color:#fff; font-weight:600; padding:12px 24px; border-radius:6px; text-decoration:none;">Review & Sign Offer Letter</a></p>` : ''}
          <p style="color:#374151;">Please review the formal offer details and respond before the expiration date.<br/><br/>Warm regards,<br/>VectorHire Recruiting Team</p>
        </div>`,
      };
  }
}

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

export interface EmailSendResult {
  messageId?: string;
  success: boolean;
  error?: string;
}

export interface EmailProvider {
  sendEmail(payload: EmailPayload): Promise<EmailSendResult>;
}

export const EMAIL_DISPATCH_RESTRICTED = 'Email dispatch is paused until duplicate-safe execution and reconciliation are available.';

export async function sendCandidateEmail(
  candidateId: number,
  type: EmailType,
  recipient: string,
  candidateName: string,
  extra?: EmailExtra,
  repo: EmailLogRepository = defaultEmailLogRepository,
  provider?: EmailProvider
): Promise<{ status: 'accepted' | 'failed' | 'ambiguous'; error?: string }> {
  // No production caller has a durable per-action claim yet. Do not contact SMTP.
  if (!provider) return { status: 'failed', error: EMAIL_DISPATCH_RESTRICTED };

  let logId: number;
  try {
    const log = await repo.create({ candidate_id: candidateId, email_type: type, recipient, status: 'pending' });
    if (!Number.isSafeInteger(log?.id) || log.id <= 0) throw new Error('Unconfirmed email attempt.');
    logId = log.id;
  } catch {
    return { status: 'failed', error: 'Could not record an email attempt. No message was submitted.' };
  }

  const { subject, html } = buildTemplate(type, candidateName, extra);
  let result: EmailSendResult;
  try {
    result = await provider.sendEmail({ to: recipient, subject, html });
  } catch {
    // Leave the attempt pending for reconciliation. A timeout may follow acceptance.
    return { status: 'ambiguous', error: 'Provider outcome is unknown. Reconcile before retrying.' };
  }
  if (!result || typeof result.success !== 'boolean') {
    return { status: 'ambiguous', error: 'Provider outcome is unknown. Reconcile before retrying.' };
  }
  if (!result.success) {
    const error = result.error ?? 'Provider rejected the message.';
    try {
      await repo.markAsFailed(logId, error);
    } catch {
      return { status: 'failed', error: 'Provider rejected the message. The attempt record needs reconciliation.' };
    }
    return { status: 'failed', error };
  }
  try {
    await repo.markAsSent(logId);
  } catch {
    return { status: 'ambiguous', error: 'Provider accepted the message, but the attempt update was not confirmed. Do not resend.' };
  }

  // The legacy database status "sent" represents provider acceptance only.
  return { status: 'accepted' };
}

export async function getCandidateEmailLogs(
  candidateId: number,
  repo: EmailLogRepository = defaultEmailLogRepository
) {
  return repo.findByCandidateId(candidateId);
}
