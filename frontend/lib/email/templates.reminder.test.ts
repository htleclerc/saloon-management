import { describe, it, expect } from 'vitest';
import { getTemplate } from './templates';

const params = {
    salonName: 'Adorable Braids',
    salonAddress: '123 Main St, Houston',
    salonPhone: '+1 555 0100',
    clientFirstName: 'Marie',
    date: '2026-12-21',
    time: '09:30',
    services: 'Knotless - Medium, + Lower back',
    stylist: 'Kevine',
    duration: '6 h 30',
    total: '$270.00',
    depositAmount: '$67.50',
    depositState: 'Paid',
    terms: 'My hair will be washed and blow dried.\nA $20 fee applies if <b>not</b> blown out.',
    manageUrl: 'https://app.example.com/book/adorable-braids/manage/tok-77',
    policyHours: 24,
};

describe('booking-reminder e-mail', () => {
    it('reminds the appointment with its details and the self-service link', () => {
        const { subject, htmlContent } = getTemplate('booking-reminder', params, 'en');

        expect(subject).toBe('Reminder: your appointment at Adorable Braids on 2026-12-21 at 09:30');
        expect(htmlContent).toContain('Appointment reminder');
        expect(htmlContent).toContain('Hi Marie');
        expect(htmlContent).toContain('Knotless - Medium, + Lower back');
        expect(htmlContent).toContain('$67.50 (paid)');
        expect(htmlContent).toContain('https://app.example.com/book/adorable-braids/manage/tok-77');
        expect(htmlContent).toContain('up to 24 hours before');
    });

    it('lists the salon booking terms, escaped', () => {
        const { htmlContent } = getTemplate('booking-reminder', params, 'en');

        expect(htmlContent).toContain('Before you come');
        expect(htmlContent).toContain('<li style="margin-bottom:4px;">My hair will be washed and blow dried.</li>');
        expect(htmlContent).toContain('A $20 fee applies if &lt;b&gt;not&lt;/b&gt; blown out.');
        expect(htmlContent).not.toContain('<b>not</b>');
    });

    it('leaves the terms block out when the salon has none', () => {
        const { htmlContent } = getTemplate('booking-reminder', { ...params, terms: '' }, 'en');
        expect(htmlContent).not.toContain('Before you come');
    });

    it('is written in the language of the booking', () => {
        expect(getTemplate('booking-reminder', params, 'fr').subject).toBe('Rappel : votre rendez-vous chez Adorable Braids le 2026-12-21 à 09:30');
        expect(getTemplate('booking-reminder', params, 'fr').htmlContent).toContain('Avant de venir');
        expect(getTemplate('booking-reminder', params, 'es').subject).toBe('Recordatorio: tu cita en Adorable Braids el 2026-12-21 a las 09:30');
    });

    it('keeps the terms out of the other booking e-mails', () => {
        expect(getTemplate('booking-confirmed', params, 'en').htmlContent).not.toContain('Before you come');
    });
});

describe('deposit line of the booking e-mails', () => {
    it('shows a formatted amount with its state', () => {
        expect(getTemplate('booking-confirmed', params, 'en').htmlContent).toContain('$67.50 (paid)');
        expect(getTemplate('booking-received', { ...params, depositState: 'Due' }, 'fr').htmlContent).toContain('$67.50 (à régler)');
    });

    it('is left out when there is no deposit', () => {
        expect(getTemplate('booking-confirmed', { ...params, depositAmount: '', depositState: '' }, 'en').htmlContent).not.toContain('Deposit');
        expect(getTemplate('booking-confirmed', { ...params, depositAmount: 0, depositState: '' }, 'en').htmlContent).not.toContain('Deposit');
    });
});
