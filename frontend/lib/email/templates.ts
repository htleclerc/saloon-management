/**
 * Email Templates with i18n support
 *
 * Each template is a function that receives params and locale,
 * returning { subject, htmlContent }.
 * Templates are code-based (not in Brevo dashboard) for version control + i18n.
 */

import type { EmailTemplateId, EmailLocale } from "@/types/email";

interface TemplateOutput {
    subject: string;
    htmlContent: string;
}

type TemplateRenderer = (params: Record<string, string | number | boolean>, locale: EmailLocale) => TemplateOutput;

// ─── i18n Strings ───────────────────────────────────────────────────────────

const i18n: Record<EmailLocale, Record<string, string>> = {
    en: {
        teamInviteSubject: "You're invited to join {{salonName}}",
        teamInviteTitle: "Team Invitation",
        teamInviteBody: "Hi {{firstName}},<br><br>You've been invited to join <strong>{{salonName}}</strong> as a <strong>{{role}}</strong>.",
        teamInviteCta: "Accept Invitation",
        teamInviteFooter: "If you didn't expect this invitation, you can safely ignore this email.",

        digestSubject: "Your {{frequency}} notification digest",
        digestTitle: "Notification Digest",
        digestBody: "Here's your {{frequency}} summary for <strong>{{salonName}}</strong>:",
        digestFooter: "Manage your notification preferences in Settings.",

        testSubject: "Test email from Saloon Management",
        testTitle: "Email Configuration Test",
        testBody: "If you're reading this, your Brevo email integration is working correctly! 🎉",
        testCta: "Go to Dashboard",

        footer: "Sent by {{salonName}} via Saloon Management",
        bookingReceivedSubject: "Your booking request at {{salonName}} - {{date}} at {{time}}",
        bookingReceivedTitle: "Booking received",
        bookingReceivedBody: "Hi {{clientFirstName}},<br><br>Thank you! We have received your booking at <strong>{{salonName}}</strong>. The salon will confirm it shortly.",
        bookingConfirmedSubject: "Your appointment at {{salonName}} is confirmed - {{date}} at {{time}}",
        bookingConfirmedTitle: "Appointment confirmed",
        bookingConfirmedBody: "Hi {{clientFirstName}},<br><br>Your appointment at <strong>{{salonName}}</strong> is confirmed. We look forward to seeing you!",
        bookingCancelledSubject: "Your appointment at {{salonName}} on {{date}} is cancelled",
        bookingCancelledTitle: "Appointment cancelled",
        bookingCancelledBody: "Hi {{clientFirstName}},<br><br>Your appointment at <strong>{{salonName}}</strong> on {{date}} at {{time}} has been cancelled.",
        bookingRescheduledSubject: "Your appointment at {{salonName}} has been moved to {{date}} at {{time}}",
        bookingRescheduledTitle: "Appointment rescheduled",
        bookingRescheduledBody: "Hi {{clientFirstName}},<br><br>Your appointment at <strong>{{salonName}}</strong> has been moved. The salon will confirm the new time shortly.",
        bookingNewSalonSubject: "New online booking: {{clientName}} - {{date}} at {{time}}",
        bookingNewSalonTitle: "New online booking",
        bookingNewSalonBody: "<strong>{{clientName}}</strong> ({{clientPhone}}) booked online at <strong>{{salonName}}</strong>.",
        waitlistReceivedSubject: "You are on the waitlist at {{salonName}} for {{date}}",
        waitlistReceivedTitle: "Waitlist request received",
        waitlistReceivedBody: "Hi {{clientFirstName}},<br><br>No slot was left on {{date}} at <strong>{{salonName}}</strong>. We added you to the waitlist and will contact you if a slot opens up.",
        bookingReminderSubject: "Reminder: your appointment at {{salonName}} on {{date}} at {{time}}",
        bookingReminderTitle: "Appointment reminder",
        bookingReminderBody: "Hi {{clientFirstName}},<br><br>This is a reminder of your appointment at <strong>{{salonName}}</strong>. We look forward to seeing you!",
        bookingTermsTitle: "Before you come",
        bookingDetailDate: "Date",
        bookingDetailTime: "Time",
        bookingDetailServices: "Services",
        bookingDetailStylist: "Stylist",
        bookingDetailDuration: "Duration",
        bookingDetailTotal: "Total",
        bookingDetailDeposit: "Deposit",
        bookingDetailDepositPaid: "paid",
        bookingDetailDepositDue: "to be paid",
        bookingDetailDepositRefundable: "refundable",
        bookingDetailDepositKept: "kept (late cancellation)",
        bookingDetailAddress: "Address",
        bookingDetailPhone: "Phone",
        bookingManageCta: "Manage my appointment",
        bookingManageHint: "You can cancel or reschedule from this link up to {{policyHours}} hours before the appointment.",
        bookingOpenCta: "Open the appointment",
        bookingDepositCta: "Pay the deposit",
        unsubscribe: "Manage preferences",
    },
    fr: {
        teamInviteSubject: "Vous êtes invité(e) à rejoindre {{salonName}}",
        teamInviteTitle: "Invitation à l'équipe",
        teamInviteBody: "Bonjour {{firstName}},<br><br>Vous avez été invité(e) à rejoindre <strong>{{salonName}}</strong> en tant que <strong>{{role}}</strong>.",
        teamInviteCta: "Accepter l'invitation",
        teamInviteFooter: "Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet email.",

        digestSubject: "Votre résumé de notifications {{frequency}}",
        digestTitle: "Résumé des notifications",
        digestBody: "Voici votre résumé {{frequency}} pour <strong>{{salonName}}</strong> :",
        digestFooter: "Gérez vos préférences de notification dans les Paramètres.",

        testSubject: "Email de test — Saloon Management",
        testTitle: "Test de configuration email",
        testBody: "Si vous lisez ceci, votre intégration Brevo fonctionne correctement ! 🎉",
        testCta: "Aller au tableau de bord",

        footer: "Envoyé par {{salonName}} via Saloon Management",
        bookingReceivedSubject: "Votre demande de rendez-vous chez {{salonName}} - {{date}} à {{time}}",
        bookingReceivedTitle: "Réservation reçue",
        bookingReceivedBody: "Bonjour {{clientFirstName}},<br><br>Merci ! Nous avons bien reçu votre réservation chez <strong>{{salonName}}</strong>. Le salon la confirmera rapidement.",
        bookingConfirmedSubject: "Votre rendez-vous chez {{salonName}} est confirmé - {{date}} à {{time}}",
        bookingConfirmedTitle: "Rendez-vous confirmé",
        bookingConfirmedBody: "Bonjour {{clientFirstName}},<br><br>Votre rendez-vous chez <strong>{{salonName}}</strong> est confirmé. À très bientôt !",
        bookingCancelledSubject: "Votre rendez-vous chez {{salonName}} le {{date}} est annulé",
        bookingCancelledTitle: "Rendez-vous annulé",
        bookingCancelledBody: "Bonjour {{clientFirstName}},<br><br>Votre rendez-vous chez <strong>{{salonName}}</strong> le {{date}} à {{time}} a été annulé.",
        bookingRescheduledSubject: "Votre rendez-vous chez {{salonName}} est déplacé au {{date}} à {{time}}",
        bookingRescheduledTitle: "Rendez-vous déplacé",
        bookingRescheduledBody: "Bonjour {{clientFirstName}},<br><br>Votre rendez-vous chez <strong>{{salonName}}</strong> a été déplacé. Le salon confirmera le nouvel horaire rapidement.",
        bookingNewSalonSubject: "Nouvelle réservation en ligne : {{clientName}} - {{date}} à {{time}}",
        bookingNewSalonTitle: "Nouvelle réservation en ligne",
        bookingNewSalonBody: "<strong>{{clientName}}</strong> ({{clientPhone}}) a réservé en ligne chez <strong>{{salonName}}</strong>.",
        waitlistReceivedSubject: "Vous êtes sur la liste d'attente de {{salonName}} pour le {{date}}",
        waitlistReceivedTitle: "Demande de liste d'attente reçue",
        waitlistReceivedBody: "Bonjour {{clientFirstName}},<br><br>Aucun créneau n'était disponible le {{date}} chez <strong>{{salonName}}</strong>. Nous vous avons ajouté(e) à la liste d'attente et vous contacterons si une place se libère.",
        bookingReminderSubject: "Rappel : votre rendez-vous chez {{salonName}} le {{date}} à {{time}}",
        bookingReminderTitle: "Rappel de rendez-vous",
        bookingReminderBody: "Bonjour {{clientFirstName}},<br><br>Nous vous rappelons votre rendez-vous chez <strong>{{salonName}}</strong>. À très bientôt !",
        bookingTermsTitle: "Avant de venir",
        bookingDetailDate: "Date",
        bookingDetailTime: "Heure",
        bookingDetailServices: "Prestations",
        bookingDetailStylist: "Styliste",
        bookingDetailDuration: "Durée",
        bookingDetailTotal: "Total",
        bookingDetailDeposit: "Acompte",
        bookingDetailDepositPaid: "payé",
        bookingDetailDepositDue: "à régler",
        bookingDetailDepositRefundable: "remboursable",
        bookingDetailDepositKept: "conservé (annulation tardive)",
        bookingDetailAddress: "Adresse",
        bookingDetailPhone: "Téléphone",
        bookingManageCta: "Gérer mon rendez-vous",
        bookingManageHint: "Vous pouvez annuler ou déplacer votre rendez-vous depuis ce lien jusqu'à {{policyHours}} h avant l'heure prévue.",
        bookingOpenCta: "Ouvrir le rendez-vous",
        bookingDepositCta: "Payer l'acompte",
        unsubscribe: "Gérer les préférences",
    },
    es: {
        teamInviteSubject: "Estás invitado/a a unirte a {{salonName}}",
        teamInviteTitle: "Invitación al equipo",
        teamInviteBody: "Hola {{firstName}},<br><br>Has sido invitado/a a unirte a <strong>{{salonName}}</strong> como <strong>{{role}}</strong>.",
        teamInviteCta: "Aceptar invitación",
        teamInviteFooter: "Si no esperabas esta invitación, puedes ignorar este correo.",

        digestSubject: "Tu resumen de notificaciones {{frequency}}",
        digestTitle: "Resumen de notificaciones",
        digestBody: "Aquí tienes tu resumen {{frequency}} de <strong>{{salonName}}</strong>:",
        digestFooter: "Gestiona tus preferencias de notificación en Configuración.",

        testSubject: "Email de prueba — Saloon Management",
        testTitle: "Prueba de configuración de email",
        testBody: "Si estás leyendo esto, ¡tu integración con Brevo funciona correctamente! 🎉",
        testCta: "Ir al panel",

        footer: "Enviado por {{salonName}} via Saloon Management",
        bookingReceivedSubject: "Tu solicitud de cita en {{salonName}} - {{date}} a las {{time}}",
        bookingReceivedTitle: "Reserva recibida",
        bookingReceivedBody: "Hola {{clientFirstName}},<br><br>¡Gracias! Hemos recibido tu reserva en <strong>{{salonName}}</strong>. El salón la confirmará en breve.",
        bookingConfirmedSubject: "Tu cita en {{salonName}} está confirmada - {{date}} a las {{time}}",
        bookingConfirmedTitle: "Cita confirmada",
        bookingConfirmedBody: "Hola {{clientFirstName}},<br><br>Tu cita en <strong>{{salonName}}</strong> está confirmada. ¡Te esperamos!",
        bookingCancelledSubject: "Tu cita en {{salonName}} el {{date}} ha sido cancelada",
        bookingCancelledTitle: "Cita cancelada",
        bookingCancelledBody: "Hola {{clientFirstName}},<br><br>Tu cita en <strong>{{salonName}}</strong> el {{date}} a las {{time}} ha sido cancelada.",
        bookingRescheduledSubject: "Tu cita en {{salonName}} se ha movido al {{date}} a las {{time}}",
        bookingRescheduledTitle: "Cita reprogramada",
        bookingRescheduledBody: "Hola {{clientFirstName}},<br><br>Tu cita en <strong>{{salonName}}</strong> se ha movido. El salón confirmará el nuevo horario en breve.",
        bookingNewSalonSubject: "Nueva reserva en línea: {{clientName}} - {{date}} a las {{time}}",
        bookingNewSalonTitle: "Nueva reserva en línea",
        bookingNewSalonBody: "<strong>{{clientName}}</strong> ({{clientPhone}}) reservó en línea en <strong>{{salonName}}</strong>.",
        waitlistReceivedSubject: "Estás en la lista de espera de {{salonName}} para el {{date}}",
        waitlistReceivedTitle: "Solicitud de lista de espera recibida",
        waitlistReceivedBody: "Hola {{clientFirstName}},<br><br>No quedaba ningún hueco el {{date}} en <strong>{{salonName}}</strong>. Te hemos añadido a la lista de espera y te contactaremos si se libera un hueco.",
        bookingReminderSubject: "Recordatorio: tu cita en {{salonName}} el {{date}} a las {{time}}",
        bookingReminderTitle: "Recordatorio de cita",
        bookingReminderBody: "Hola {{clientFirstName}},<br><br>Te recordamos tu cita en <strong>{{salonName}}</strong>. ¡Te esperamos!",
        bookingTermsTitle: "Antes de venir",
        bookingDetailDate: "Fecha",
        bookingDetailTime: "Hora",
        bookingDetailServices: "Servicios",
        bookingDetailStylist: "Estilista",
        bookingDetailDuration: "Duración",
        bookingDetailTotal: "Total",
        bookingDetailDeposit: "Depósito",
        bookingDetailDepositPaid: "pagado",
        bookingDetailDepositDue: "por pagar",
        bookingDetailDepositRefundable: "reembolsable",
        bookingDetailDepositKept: "retenido (cancelación tardía)",
        bookingDetailAddress: "Dirección",
        bookingDetailPhone: "Teléfono",
        bookingManageCta: "Gestionar mi cita",
        bookingManageHint: "Puedes cancelar o mover tu cita desde este enlace hasta {{policyHours}} horas antes de la hora prevista.",
        bookingOpenCta: "Abrir la cita",
        bookingDepositCta: "Pagar el depósito",
        unsubscribe: "Gestionar preferencias",
    },
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function t(locale: EmailLocale, key: string, params: Record<string, string | number | boolean> = {}): string {
    let str = i18n[locale]?.[key] || i18n.en[key] || key;
    for (const [k, v] of Object.entries(params)) {
        str = str.replace(new RegExp(`{{${k}}}`, "g"), String(v));
    }
    return str;
}

function wrapInLayout(title: string, body: string, cta?: { text: string; url: string }, footerText?: string): string {
    const ctaHtml = cta
        ? `<div style="text-align:center;margin:32px 0;">
            <a href="${cta.url}" style="display:inline-block;padding:14px 32px;background:#7C3AED;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:16px;">${cta.text}</a>
           </div>`
        : "";

    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
    <div style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
      <!-- Header -->
      <div style="background:linear-gradient(135deg,#7C3AED,#9333EA);padding:32px;text-align:center;">
        <h1 style="color:#fff;margin:0;font-size:24px;font-weight:700;">${title}</h1>
      </div>
      <!-- Body -->
      <div style="padding:32px;color:#374151;font-size:15px;line-height:1.7;">
        ${body}
        ${ctaHtml}
      </div>
    </div>
    <!-- Footer -->
    <div style="text-align:center;padding:24px;color:#9CA3AF;font-size:12px;">
      ${footerText || ""}
    </div>
  </div>
</body>
</html>`;
}

// ─── Template Renderers ─────────────────────────────────────────────────────

function renderTeamInvitation(params: Record<string, string | number | boolean>, locale: EmailLocale): TemplateOutput {
    const subject = t(locale, "teamInviteSubject", params);
    const body = t(locale, "teamInviteBody", params);
    const footer = t(locale, "teamInviteFooter", params);
    const footerLine = t(locale, "footer", params);

    const htmlContent = wrapInLayout(
        t(locale, "teamInviteTitle"),
        `${body}<p style="color:#6B7280;font-size:13px;margin-top:24px;">${footer}</p>`,
        params.inviteUrl ? { text: t(locale, "teamInviteCta"), url: String(params.inviteUrl) } : undefined,
        footerLine,
    );

    return { subject, htmlContent };
}

function renderNotificationDigest(params: Record<string, string | number | boolean>, locale: EmailLocale): TemplateOutput {
    const subject = t(locale, "digestSubject", params);
    const body = t(locale, "digestBody", params);
    const summaryHtml = params.summaryHtml ? `<div style="margin-top:16px;padding:16px;background:#F9FAFB;border-radius:8px;">${String(params.summaryHtml)}</div>` : "";
    const footer = t(locale, "digestFooter", params);
    const footerLine = t(locale, "footer", params);

    const htmlContent = wrapInLayout(
        t(locale, "digestTitle"),
        `${body}${summaryHtml}<p style="color:#6B7280;font-size:13px;margin-top:24px;">${footer}</p>`,
        params.dashboardUrl ? { text: t(locale, "testCta"), url: String(params.dashboardUrl) } : undefined,
        footerLine,
    );

    return { subject, htmlContent };
}

function renderTestEmail(params: Record<string, string | number | boolean>, locale: EmailLocale): TemplateOutput {
    const subject = t(locale, "testSubject", params);
    const body = t(locale, "testBody", params);
    const footerLine = t(locale, "footer", params);

    const htmlContent = wrapInLayout(
        t(locale, "testTitle"),
        body,
        params.dashboardUrl ? { text: t(locale, "testCta"), url: String(params.dashboardUrl) } : undefined,
        footerLine,
    );

    return { subject, htmlContent };
}

function renderGenericEmail(params: Record<string, string | number | boolean>, locale: EmailLocale): TemplateOutput {
    const subject = String(params.subject || "Notification");
    const body = String(params.body || "");
    const footerLine = t(locale, "footer", params);

    const htmlContent = wrapInLayout(
        subject,
        body,
        params.ctaUrl ? { text: String(params.ctaText || "Open"), url: String(params.ctaUrl) } : undefined,
        footerLine,
    );

    return { subject, htmlContent };
}

// ─── Booking e-mails (public booking page) ───────────────────────────────────

type BookingTemplateKind = "received" | "confirmed" | "cancelled" | "rescheduled" | "reminder" | "newSalon" | "waitlist";

const BOOKING_KEYS: Record<BookingTemplateKind, { subject: string; title: string; body: string }> = {
    received: { subject: "bookingReceivedSubject", title: "bookingReceivedTitle", body: "bookingReceivedBody" },
    confirmed: { subject: "bookingConfirmedSubject", title: "bookingConfirmedTitle", body: "bookingConfirmedBody" },
    cancelled: { subject: "bookingCancelledSubject", title: "bookingCancelledTitle", body: "bookingCancelledBody" },
    rescheduled: { subject: "bookingRescheduledSubject", title: "bookingRescheduledTitle", body: "bookingRescheduledBody" },
    reminder: { subject: "bookingReminderSubject", title: "bookingReminderTitle", body: "bookingReminderBody" },
    newSalon: { subject: "bookingNewSalonSubject", title: "bookingNewSalonTitle", body: "bookingNewSalonBody" },
    waitlist: { subject: "waitlistReceivedSubject", title: "waitlistReceivedTitle", body: "waitlistReceivedBody" },
};

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/** Two-column details table; rows with an empty value are skipped */
function detailsTable(rows: Array<[label: string, value: string | number | boolean | undefined]>): string {
    const cells = rows
        .filter(([, value]) => value !== undefined && value !== "" && value !== false)
        .map(([label, value]) => `<tr><td style="padding:6px 12px 6px 0;color:#6B7280;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:6px 0;color:#111827;font-weight:600;">${escapeHtml(String(value))}</td></tr>`)
        .join("");
    return cells ? `<table style="margin-top:16px;border-collapse:collapse;font-size:14px;">${cells}</table>` : "";
}

function renderBookingEmail(kind: BookingTemplateKind): TemplateRenderer {
    return (params, locale) => {
        const keys = BOOKING_KEYS[kind];
        const safe: Record<string, string | number | boolean> = {};
        for (const [k, v] of Object.entries(params)) safe[k] = typeof v === "string" ? escapeHtml(v) : v;
        const subject = t(locale, keys.subject, safe);
        const body = t(locale, keys.body, safe);

        // The amount arrives already formatted ("$67.50"): empty or zero means no deposit
        const hasDeposit = params.depositAmount !== undefined && params.depositAmount !== "" && params.depositAmount !== false && Number(params.depositAmount) !== 0;
        const depositLine = hasDeposit
            ? `${params.depositAmount}${params.depositState ? ` (${t(locale, `bookingDetailDeposit${String(params.depositState)}`)})` : ""}`
            : undefined;

        const details = detailsTable([
            [t(locale, "bookingDetailDate"), params.date],
            [t(locale, "bookingDetailTime"), params.time],
            [t(locale, "bookingDetailServices"), params.services],
            [t(locale, "bookingDetailStylist"), params.stylist],
            [t(locale, "bookingDetailDuration"), params.duration],
            [t(locale, "bookingDetailTotal"), params.total],
            [t(locale, "bookingDetailDeposit"), depositLine],
            [t(locale, "bookingDetailAddress"), params.salonAddress],
            [t(locale, "bookingDetailPhone"), params.salonPhone],
        ]);

        const notes = params.notes ? `<p style="margin-top:16px;padding:12px;background:#F9FAFB;border-radius:8px;font-size:14px;">${escapeHtml(String(params.notes))}</p>` : "";
        // Salon booking terms (one per line), repeated in the reminder so the client arrives prepared
        const termLines = kind === "reminder" && params.terms ? String(params.terms).split("\n").map(line => line.trim()).filter(Boolean) : [];
        const terms = termLines.length > 0
            ? `<div style="margin-top:20px;"><p style="margin:0 0 8px;font-weight:600;color:#111827;font-size:14px;">${t(locale, "bookingTermsTitle")}</p><ul style="margin:0;padding-left:20px;color:#374151;font-size:14px;line-height:1.5;">${termLines.map(line => `<li style="margin-bottom:4px;">${escapeHtml(line)}</li>`).join("")}</ul></div>`
            : "";
        const hint = kind !== "newSalon" && kind !== "cancelled" && params.manageUrl && params.policyHours !== undefined
            ? `<p style="color:#6B7280;font-size:13px;margin-top:24px;">${t(locale, "bookingManageHint", safe)}</p>`
            : "";

        let cta: { text: string; url: string } | undefined;
        if (kind === "newSalon" && params.dashboardUrl) cta = { text: t(locale, "bookingOpenCta"), url: String(params.dashboardUrl) };
        else if (params.checkoutUrl) cta = { text: t(locale, "bookingDepositCta"), url: String(params.checkoutUrl) };
        else if (kind !== "cancelled" && kind !== "waitlist" && params.manageUrl) cta = { text: t(locale, "bookingManageCta"), url: String(params.manageUrl) };

        const htmlContent = wrapInLayout(t(locale, keys.title), `${body}${details}${notes}${terms}${hint}`, cta, t(locale, "footer", safe));
        return { subject, htmlContent };
    };
}

// ─── Registry ───────────────────────────────────────────────────────────────

const TEMPLATES: Record<string, TemplateRenderer> = {
    "team-invitation": renderTeamInvitation,
    "notification-digest": renderNotificationDigest,
    "test": renderTestEmail,
    "welcome-client": renderGenericEmail,
    "appointment-reminder": renderGenericEmail,
    "service-complete": renderGenericEmail,
    "invoice": renderGenericEmail,
    "booking-received": renderBookingEmail("received"),
    "booking-confirmed": renderBookingEmail("confirmed"),
    "booking-cancelled": renderBookingEmail("cancelled"),
    "booking-rescheduled": renderBookingEmail("rescheduled"),
    "booking-reminder": renderBookingEmail("reminder"),
    "booking-new-salon": renderBookingEmail("newSalon"),
    "waitlist-received": renderBookingEmail("waitlist"),
};

export function getTemplate(
    templateId: string,
    params: Record<string, string | number | boolean>,
    locale: EmailLocale = "en",
): TemplateOutput {
    const renderer = TEMPLATES[templateId] || renderGenericEmail;
    return renderer(params, locale);
}
