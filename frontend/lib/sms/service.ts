/**
 * SmsService - transactional text messages through Brevo
 *
 * Server side only. Same Brevo account as the e-mails (platform key, or the salon's own key).
 * Degrades gracefully: without an API key nothing is sent and the caller is told so.
 */

import { BrevoClient } from "@getbrevo/brevo";
import { needsUnicodeSms, smsSenderFromName } from "@/lib/domain/rules/reminderRules";

export interface SmsSendRequest {
    /** Recipient with country code, digits only (see toSmsRecipient) */
    to: string;
    content: string;
    /** Salon name, used to build the sender shown on the phone */
    senderName: string;
    /** Salon's own Brevo API key, when it has one */
    apiKey?: string;
}

export interface SmsSendResult {
    success: boolean;
    messageId?: string;
    error?: string;
}

/** Text messages are sent when a Brevo key exists and the platform did not switch them off */
export function isSmsConfigured(customApiKey?: string): boolean {
    if (process.env.SMS_REMINDERS_ENABLED === "false") return false;
    return !!(customApiKey || process.env.BREVO_API_KEY);
}

/**
 * Sender shown on the phone. Some countries (United States, Canada) do not allow a name:
 * set BREVO_SMS_SENDER to the number bought for that purpose.
 */
export function resolveSmsSender(salonName: string): string {
    const configured = (process.env.BREVO_SMS_SENDER || "").trim();
    return configured || smsSenderFromName(salonName);
}

export async function sendSms(request: SmsSendRequest): Promise<SmsSendResult> {
    if (!isSmsConfigured(request.apiKey)) {
        return { success: false, error: "SMS provider not configured" };
    }

    try {
        const client = new BrevoClient({ apiKey: request.apiKey || process.env.BREVO_API_KEY || "" });
        const response = await client.transactionalSms.sendAsyncTransactionalSms({
            recipient: request.to,
            sender: resolveSmsSender(request.senderName),
            content: request.content,
            type: "transactional",
            unicodeEnabled: needsUnicodeSms(request.content),
        });
        const messageId = response?.messageId !== undefined ? String(response.messageId) : undefined;
        // The phone number is personal data: log the outcome only
        console.log(`[SmsService] SMS sent: messageId=${messageId}`);
        return { success: true, messageId };
    } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : JSON.stringify(error);
        console.error("[SmsService] Send failed:", msg);
        return { success: false, error: msg };
    }
}
