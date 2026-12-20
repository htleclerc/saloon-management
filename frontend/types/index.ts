/**
 * SALOON MANAGEMENT - TYPES
 * 
 * Aligned with MCD V2 and SQL Schema V2
 * Multi-tenant architecture with normalized relations
 */

// ============================================================
// CORE - USERS & AUTHENTICATION
// ============================================================

export type UserRole = 'super_admin' | 'owner' | 'manager' | 'worker' | 'client';

export interface User {
    id: number;
    authId?: string;    // UUID from Supabase Auth (auth.users.id)
    userCode: string;  // 12-char code with check digit
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    role: UserRole;
    isActive: boolean;
    emailVerifiedAt?: Date;
    lastLoginAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export interface UserSalon {
    id: number;
    userId: number;
    salonId: number;
    roleInSalon: 'Manager' | 'Worker';
    isActive: boolean;
    joinedAt: Date;
    createdAt: Date;
}

// ============================================================
// CORE - SALONS
// ============================================================

export interface Salon {
    id: number;
    name: string;
    slug: string;
    address?: string;
    city?: string;
    postalCode?: string;
    country: string;
    phone?: string;
    email?: string;
    website?: string;
    logoUrl?: string;
    timezone: string;
    currency: string;
    subscriptionPlan: string;
    subscriptionStatus: string;
    subscriptionEndsAt?: Date;
    isActive: boolean;
    mode?: 'demo' | 'prod';
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

/** How the online booking deposit is computed */
export type DepositType = 'none' | 'fixed' | 'percent';

export interface SalonSettings {
    id: number;
    salonId: number;
    allowOnlineBooking: boolean;
    bookingAdvanceDays: number;
    bookingSlotDuration: number;
    requireClientApproval: boolean;
    /** Deposit required to confirm an online booking */
    depositType?: DepositType;
    /** Fixed amount (salon currency) or percentage of the total depending on depositType */
    depositValue?: number;
    /** Statements the client must accept before booking (intake rules) */
    bookingTerms?: string[];
    /** When false, managers do not see income, expenses and reports (default true) */
    managersCanViewFinances?: boolean;
    /** Minimum notice (hours) for a client to cancel or reschedule from the public link (default 24) */
    cancellationHours?: number;
    sendEmailConfirmations: boolean;
    sendSmsReminders: boolean;
    /** Hours before the appointment at which the reminder is sent (default 24) */
    reminderHoursBefore?: number;
    tipsEnabled: boolean;
    tipsDistributionRule: TipsDistributionRule;
    tipsCustomPercentage?: number;  // For CUSTOM_PERCENTAGE distribution rule (0-100)
    defaultWorkerSharePct: number;
    vatRate?: number;  // VAT/Tax percentage for invoicing (0-100)
    openingHours: OpeningHours[];
    customPermissions?: Record<string, Record<string, boolean>> | null;
    emailConfig?: {
        brevoApiKey?: string;
        senderEmail?: string;
        senderName?: string;
    } | null;
    createdAt: Date;
    updatedAt: Date;
}

export type TipsDistributionRule = 'EQUAL_ALL' | 'EQUAL_WORKERS' | 'SALON_KEY' | 'POOL' | 'CUSTOM_PERCENTAGE';

export interface TipsConfiguration {
    rule: TipsDistributionRule;
    salonPercentage: number;
    isActive: boolean;
}

// ============================================================
// WORKFORCE - WORKERS
// ============================================================

/** Worker weekly schedule */
export interface ScheduleDay {
    active: boolean;
    start: string;
    end: string;
}

export type WeeklySchedule = Record<string, ScheduleDay>;

export interface SalonWorker {
    id: number;
    salonId: number;
    userId?: number;  // Link to users table
    name: string;
    email?: string;
    phone?: string;
    avatarUrl?: string;
    color: string;
    status: WorkerStatus;
    sharingKey: number;
    bio?: string;
    specialties?: string[];  // Array OK - small list, no stats

    // Advanced fields
    firstName?: string;
    lastName?: string;
    address?: string;
    city?: string;
    postalCode?: string;
    birthDate?: string;
    gender?: string;
    employeeRole?: string;
    contractType?: string;
    hireDate?: string;
    contractEndDate?: string;
    baseSalary?: number;
    experienceLevel?: string;
    weeklySchedule?: WeeklySchedule; // Stores the full schedule object

    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

export type WorkerStatus = 'Active' | 'Inactive' | 'OnLeave';

// Calculated stats (from worker_stats view)
export interface WorkerStats {
    workerId: number;
    salonId: number;
    name: string;
    totalBookings: number;
    totalClients: number;
    completedBookings: number;
    totalRevenue: number;
    monthRevenue: number;
    yearRevenue: number;
    monthCommission: number; // Added for correct earnings display
    monthTips: number;       // Added for correct tips display
    avgRating: number;
    totalReviews: number;
}

// ============================================================
// CLIENTS
// ============================================================

export interface Client {
    id: number;
    salonId: number;
    userId?: number;  // If client has account
    name: string;
    email?: string;
    phone: string;
    address?: string;
    city?: string;
    postalCode?: string;
    birthDate?: string;  // ISO date
    notes?: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
    referralCode?: string;
    referredByClientId?: number;
}

// Calculated stats (from client_stats view)
export interface ClientStats {
    clientId: number;
    salonId: number;
    name: string;
    totalBookings: number;
    completedBookings: number;
    totalSpent: number;
    lastBookingDate?: Date;
    avgRatingGiven: number;
}

// ============================================================
// SERVICES & PRODUCTS
// ============================================================

export interface ServiceCategory {
    id: number;
    salonId: number;
    name: string;
    description?: string;
    color?: string;
    icon?: string;
    displayOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

export interface Service {
    id: number;
    salonId: number;
    categoryId?: number;
    name: string;
    description?: string;
    price: number;
    duration: number;  // minutes
    icon?: string;
    /** Cover photo shown in the booking catalog */
    imageUrl?: string;
    /** Periods during which the service cannot be booked */
    unavailablePeriods?: ServiceUnavailability[];
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

/** Period during which a service is closed to booking (season, training, supplies...) */
export interface ServiceUnavailability {
    startDate: string;  // YYYY-MM-DD, inclusive
    endDate: string;    // YYYY-MM-DD, inclusive
    reason?: string;    // Shown to the team, not to clients
}

/**
 * Service add-on (option): an extra the client can add to a service
 * (e.g. "Lower back length", "Wash + blow dry").
 * Defined once per salon, then attached to one or more services.
 */
export interface ServiceAddon {
    id: number;
    salonId: number;
    name: string;
    description?: string;
    extraPrice: number;      // Added to the service price
    extraDuration: number;   // Added to the service duration (minutes)
    displayOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

/** Add-on selected on a booking, with price/duration frozen at booking time */
export interface BookingAddon {
    bookingId: number;
    addonId: number;
    name: string;
    priceSnapshot: number;
    durationSnapshot: number;
}

/** A single line of a booking quote (service or add-on) */
export interface BookingQuoteLine {
    kind: 'service' | 'addon';
    id: number;
    name: string;
    price: number;
    duration: number;
}

/** Totals computed for a set of services and add-ons */
export interface BookingTotals {
    lines: BookingQuoteLine[];
    basePrice: number;
    addonPrice: number;
    totalPrice: number;
    baseDuration: number;
    addonDuration: number;
    totalDuration: number;
}

export interface Product {
    id: number;
    salonId: number;
    name: string;
    description?: string;
    price: number;
    stock: number;
    category?: string;
    imageUrl?: string;
    sku?: string;
    isLinkedToService: boolean;
    linkedServiceId?: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

// ============================================================
// BOOKINGS
// ============================================================

export type BookingStatus =
    | 'Created'
    | 'Pending'
    | 'Confirmed'
    | 'Started'
    | 'Finished'
    | 'Cancelled'
    | 'PendingApproval'
    | 'Rescheduled'
    | 'Closed';

/** Deposit lifecycle on a booking */
export type DepositStatus = 'none' | 'pending' | 'paid' | 'refunded' | 'failed';

// ============================================================
// WAITLIST
// ============================================================

export type WaitlistStatus = 'waiting' | 'contacted' | 'booked' | 'cancelled';

/** A client who wanted a day with no free slot and asked to be called back */
export interface WaitlistEntry {
    id: number;
    salonId: number;
    clientId?: number;
    clientName: string;
    clientPhone: string;
    clientEmail?: string;
    preferredDate: string;   // YYYY-MM-DD
    workerId?: number;       // Requested stylist, if any
    serviceIds: number[];
    addonIds: number[];
    duration: number;        // minutes, services + add-ons
    totalPrice: number;
    notes?: string;
    status: WaitlistStatus;
    bookingId?: number;      // Booking created when the client got a slot
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

export type WaitlistEntryCreateData = Omit<WaitlistEntry, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'createdBy' | 'updatedBy'> & {
    status?: WaitlistStatus;
    createdBy?: string;
};

/** Time off of a stylist (holiday, sick leave, training...) */
export type TimeOffStatus = 'pending' | 'approved' | 'rejected';

export interface WorkerTimeOff {
    id: number;
    salonId: number;
    workerId: number;
    startDate: string;       // YYYY-MM-DD, inclusive
    endDate: string;         // YYYY-MM-DD, inclusive
    reason?: string;
    status: TimeOffStatus;
    /** Note left by the manager when deciding */
    decisionNote?: string;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

export type WorkerTimeOffCreateData = Omit<WorkerTimeOff, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'createdBy' | 'updatedBy' | 'decisionNote'> & {
    status?: TimeOffStatus;
    createdBy?: string;
};

export interface TimeOffFilters {
    workerId?: number;
    status?: TimeOffStatus;
    /** Keep entries ending on or after this date */
    from?: string;
    /** Keep entries starting on or before this date */
    to?: string;
}

export interface Booking {
    id: number;
    salonId: number;
    clientId: number;
    date: string;  // YYYY-MM-DD
    time: string;  // HH:mm
    endTime: string;  // HH:mm
    duration: number;  // minutes
    status: BookingStatus;
    notes?: string;
    incomeId?: number;
    isSensitive: boolean;  // Conflict warning
    totalPrice?: number;        // Services + add-ons at booking time
    depositAmount?: number;     // Deposit required (0 when none)
    depositStatus?: DepositStatus;
    depositReference?: string;  // Payment provider reference (checkout session, intent...)
    termsAcceptedAt?: Date;     // When the client accepted the salon booking terms
    manageToken?: string;       // Secret token of the client self-service link
    locale?: string;            // Language of the client when booking online (en, fr, es)
    smsOptIn?: boolean;         // Client agreed to a reminder by text message
    reminderSentAt?: Date;      // When the appointment reminder was sent
    cancelledAt?: Date;
    cancellationReason?: string;
    clientName?: string;   // Joined field
    clientPhone?: string;  // Joined field from Client
    clientEmail?: string;  // Joined field from Client
    serviceIds?: number[]; // Junction field ids
    workerIds?: number[];  // Junction field ids
    primaryWorkerId?: number; // Stylist booked first; others are assistants added by the manager
    workerShares?: BookingWorkerShare[]; // Revenue split set by the manager; absent = equal split
    addonIds?: number[];   // Selected add-on ids
    addons?: BookingAddon[]; // Add-on snapshots (name, price, duration at booking time)
    interactionHistory?: BookingInteraction[];  // Audit trail
    comments?: BookingComment[];  // Internal staff comments
    createdAt: Date;
    updatedAt: Date;
    isActive: boolean;
    createdBy: string;
    updatedBy: string;
}

/** Share of a shared booking's revenue attributed to one stylist (percentages add up to 100) */
export interface BookingWorkerShare {
    workerId: number;
    percentage: number;
}

// Supporting types for Booking
export interface BookingInteraction {
    id: number;
    timestamp: Date;
    action: string;
    user: string;
}

export interface BookingComment {
    id: number;
    timestamp: Date;
    user: string;
    text: string;
}

// Booking with full relations loaded
export interface BookingWithRelations extends Booking {
    client: Client;
    workers: SalonWorker[];
    services: Service[];
}

// For creating bookings
export interface BookingCreateData {
    salonId: number;
    clientId: number;
    date: string;
    time: string;
    duration: number;
    status?: BookingStatus;
    notes?: string;
    workerIds: number[];  // Will create junction records
    serviceIds: number[];  // Will create junction records
    addonIds?: number[];  // Selected add-ons (snapshots created from the catalog)
    collectDeposit?: boolean;  // Online booking by a client: apply the salon deposit rule
    termsAccepted?: boolean;   // Client accepted the salon booking terms
    totalPrice?: number;       // Filled by BookingService from services + add-ons
    depositAmount?: number;    // Filled by BookingService from the salon rule
    depositStatus?: DepositStatus;
    clientName?: string;  // For new clients
    isSensitive?: boolean;  // Flag for conflicting bookings
    clientPhone?: string; // For new clients
    clientEmail?: string; // For new clients
}

export interface DayCapacity {
    date: string;
    maxSlots: number;
    closedSlots: string[];
    isClosed: boolean;
    allowOverbooking: boolean;
}

// ============================================================
// INCOMES & PAYMENTS
// ============================================================

export type IncomeStatus = 'Draft' | 'Pending' | 'Validated' | 'Refused' | 'Closed' | 'Cancelled';

export interface Income {
    id: number;
    salonId: number;
    bookingId?: number;
    clientId?: number;
    amount: number;
    discountAmount: number;
    finalAmount: number;  // Auto-calculated
    date: string;  // YYYY-MM-DD
    paymentMethod?: string;
    status: IncomeStatus;
    hasInvoice: boolean;
    invoiceUrl?: string;
    promoCodeId?: number;
    clientName?: string;   // Joined field
    bookingIds?: number[]; // Support for multiple bookings (from Junction)
    serviceIds?: number[]; // From Junction
    serviceNames?: string[]; // Joined field
    workerIds?: number[];  // From Junction
    workerShares?: IncomeWorkerShare[];
    comments?: BookingComment[];
    notes?: string;
    tips?: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

// Worker share in income
export interface IncomeWorkerShare {
    id: number;
    incomeId: number;
    workerId: number;
    amount: number;
    percentage: number;
    tips: number; // Explicit tips for this worker
    createdAt: Date;
}

// Income with full relations
export interface IncomeWithRelations extends Income {
    client?: Client;
    booking?: Booking;
    promoCode?: PromoCode;
    workers: Array<{
        worker: SalonWorker;
        share: IncomeWorkerShare;
    }>;
    services: Service[];
    products: Array<{
        product: Product;
        quantity: number;
    }>;
}

// For creating incomes
export interface IncomeCreateData {
    salonId: number;
    bookingId?: number;
    bookingIds?: number[]; // Support for multiple bookings
    clientId?: number;
    clientName?: string; // For anonymous or new clients
    amount: number;
    discountAmount?: number;
    date: string;
    paymentMethod?: string;
    status?: IncomeStatus;
    promoCodeId?: number;
    workerShares: Array<{
        workerId: number;
        percentage: number;
        amount?: number;
        tips?: number;
    }>;
    serviceIds: number[];
    products?: Array<{
        productId: number;
        quantity: number;
    }>;
    notes?: string;
    tips?: number;
}

// ============================================================
// EXPENSES
// ============================================================

export type ExpenseStatus = 'Pending' | 'Approved' | 'Rejected';

export interface ExpenseCategory {
    id: number;
    salonId: number;
    name: string;
    description?: string;
    color?: string;
    icon?: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

export interface Expense {
    id: number;
    salonId: number;
    categoryId: number;
    amount: number;
    date: string;  // YYYY-MM-DD
    description?: string;
    paymentMethod?: string;
    receiptUrl?: string;
    status: ExpenseStatus;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

// ============================================================
// REVIEWS & RATINGS
// ============================================================

export interface Review {
    id: number;
    salonId: number;
    bookingId?: number;
    clientId?: number;
    workerId?: number;
    rating: number;  // 1-5
    comment?: string;
    isApproved: boolean;
    isPublic: boolean;
    createdAt: Date;
    updatedAt: Date;
}

// ============================================================
// PROMO CODES
// ============================================================

export interface PromoCode {
    id: number;
    salonId: number;
    code: string;
    description?: string;
    type: 'percentage' | 'fixed';
    value: number;
    isActive: boolean;
    usageCount: number;
    maxUsage?: number;
    startDate?: string;
    endDate?: string;
    affectWorkerShare: boolean;
    createdAt: Date;
    updatedAt: Date;
    createdBy: string;
    updatedBy: string;
}

// ============================================================
// REFERRALS
// ============================================================

export interface ReferralSettings {
    id: number;
    salonId: number;
    isActive: boolean;
    referrerRewardType: 'percentage' | 'fixed';
    referrerRewardValue: number;
    referredRewardType: 'percentage' | 'fixed';
    referredRewardValue: number;
    maxReferralsPerClient: number | null;
    rewardExpiryDays: number;
    createdAt: Date;
    updatedAt: Date;
}

export type ReferralStatus = 'pending' | 'completed' | 'expired' | 'cancelled';

export interface Referral {
    id: number;
    salonId: number;
    referrerClientId: number;
    referredClientId: number;
    referralCode: string;
    status: ReferralStatus;
    referrerPromoCodeId: number | null;
    referredPromoCodeId: number | null;
    referrerRewardUsed: boolean;
    referredRewardUsed: boolean;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface ReferralWithRelations extends Referral {
    referrerClient?: Client;
    referredClient?: Client;
    referrerPromoCode?: PromoCode;
    referredPromoCode?: PromoCode;
}

export interface ReferralStats {
    totalReferrals: number;
    completedReferrals: number;
    pendingReferrals: number;
    totalRewardsGiven: number;
    topReferrers: Array<{
        clientId: number;
        clientName: string;
        referralCount: number;
    }>;
}

// ============================================================
// AUDIT & HISTORY
// ============================================================

export interface InteractionHistory {
    id: number;
    entityType: string;  // 'booking', 'income', 'worker', etc.
    entityId: number;
    userCode: string;
    action: string;
    comment?: string;
    timestamp: Date;
}

export interface SalonComment {
    id: number;
    salonId?: number;
    entityType: string;
    entityId: number;
    userCode: string;
    text: string;
    timestamp: Date;
}

// ============================================================
// STATISTICS & ANALYTICS
// ============================================================

export interface SalonStats {
    salonId: number;
    salonName: string;
    totalWorkers: number;
    totalClients: number;
    totalBookings: number;
    completedBookings: number;
    totalRevenue: number;
    monthRevenue: number;
    totalExpenses: number;
    monthExpenses: number;
    newClients: number;
}

export interface ClientRegistrationTrend {
    name?: string;
    clients: number;
    key: string;
}

export interface ClientDistribution {
    name?: string;
    value: number;
    color: string;
    key: string;
}

export interface ClientActivity {
    id: number;
    type: string;
    titleKey: string;
    descKey: string;
    params?: Record<string, string | number>;
    timeKey: string;
    icon: string;
    color: string;
}

export interface ClientAnalytics {
    trend: ClientRegistrationTrend[];
    distribution: ClientDistribution[];
    recentActivity: ClientActivity[];
}

export interface RevenueTrendPoint {
    name: string;
    value: number;
}

export interface ExpenseDistributionPoint {
    name?: string;
    key: string;
    value: number;
    color: string;
}

export interface TopPerformer {
    name: string;
    role: string;
    revenue: number;
    clients: number;
    rating: number;
    avatar: string;
    bg: string;
    text: string;
}

export interface DashboardAnalytics {
    revenueTrend: RevenueTrendPoint[];
    expenseDistribution: ExpenseDistributionPoint[];
    topPerformers?: TopPerformer[];
}

// ============================================================
// FILTERS & QUERY PARAMS
// ============================================================

export interface BookingFilters {
    salonId?: number;
    clientId?: number;
    workerId?: number;
    status?: BookingStatus;
    startDate?: string;
    endDate?: string;
    isSensitive?: boolean;
    isActive?: boolean;
    limit?: number;
}

export interface IncomeFilters {
    salonId?: number;
    clientId?: number;
    workerId?: number;
    status?: IncomeStatus;
    startDate?: string;
    endDate?: string;
    hasInvoice?: boolean;
    isActive?: boolean;
    limit?: number;
}

export interface ExpenseFilters {
    salonId?: number;
    categoryId?: number;
    startDate?: string;
    endDate?: string;
    status?: ExpenseStatus;
    isActive?: boolean;
    limit?: number;
}

export interface ReviewFilters {
    salonId?: number;
    workerId?: number;
    clientId?: number;
    bookingId?: number;
    isApproved?: boolean;
    isPublic?: boolean;
    minRating?: number;
    maxRating?: number;
    limit?: number;
}

// ============================================================
// UTILITY TYPES
// ============================================================

export type SortDirection = 'asc' | 'desc' | null;

export interface SortConfig {
    key: string;
    direction: SortDirection;
}

export interface PaginationParams {
    page: number;
    perPage: number;
}

export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
}

// ============================================================
// ONBOARDING (Keep existing for compatibility)
// ============================================================

export interface OnboardingConfig {
    salonType: string | null;
    salonDetails: SalonDetails | null;
    services: Service[];
    products: Product[];
    expenseCategories: ExpenseCategory[];
    clients: Client[];
    workers: Omit<SalonWorker, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>[];
    currentStep: number;
    isComplete: boolean;
}

export interface SalonDetails {
    name: string;
    address: string;
    phone: string;
    email: string;
    website?: string;
    logo?: string;
    openingHours: OpeningHours[];
    timezone: string;
    currency?: string;
}

export interface OpeningHours {
    day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
    isOpen: boolean;
    openTime: string;
    closeTime: string;
}

export type OnboardingStep =
    | 'salon-type'
    | 'salon-details'
    | 'services'
    | 'products'
    | 'clients'
    | 'team'
    | 'review'
    | 'success';

// ============================================================
// SUBSCRIPTION & PLANS
// ============================================================

export type SubscriptionPlan = 'free' | 'starter' | 'pro' | 'enterprise' | 'custom';

export interface SubscriptionLimits {
    maxSalons: number;
    maxWorkers: number;
    maxBookingsPerMonth: number;
    hasAdvancedReports: boolean;
    hasAPIAccess: boolean;
}

export interface PlanConfig {
    id: string;
    name: string;
    price: number;
    currency: string;
    limits: SubscriptionLimits;
    features: string[];
    isActive: boolean;
    isDefault: boolean;
    displayOrder: number;
}

// ============================================================
// NOTIFICATIONS (Keep existing)
// ============================================================

export type NotificationType = 'validation' | 'booking' | 'success' | 'warning' | 'error' | 'info';

export interface Notification {
    id: string;
    type: NotificationType;
    title: string;
    message: string;
    timestamp: Date;
    isRead: boolean;
    actions?: {
        onView?: () => void;
        onApprove?: () => void;
        onReject?: () => void;
    };
}

export type NotificationChannel = 'email' | 'push' | 'sms';
export type NotificationCategory = 'revenue' | 'expense' | 'validation' | 'client' | 'worker' | 'report';
export type DigestFrequency = 'off' | 'daily' | 'weekly' | 'monthly';

export interface NotificationChannelPref {
    id: NotificationCategory;
    email: boolean;
    push: boolean;
    sms: boolean;
}

export interface NotificationPreferences {
    id?: number;
    salonId: number;
    userCode: string;
    channelPreferences: NotificationChannelPref[];
    digestFrequency: DigestFrequency;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    createdAt?: Date;
    updatedAt?: Date;
}

// ============================================================
// PAYROLL & SALARY
// ============================================================

export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'disputed' | 'auto_approved' | 'cancelled' | 'refunded';

export interface SalaryPayment {
    id?: number;
    workerId: number;
    salonId: number;
    paymentMonth: string;
    baseSalary: number;
    commission: number;
    tips: number;
    totalAmount: number;
    paidAmount: number;
    paidDate: string;
    paidBy?: number;
    notes?: string;
    status?: PaymentStatus;
    workerApprovedAt?: string;
    workerRejectedAt?: string;
    rejectionReason?: string;
    lastStatusChangeAt?: string;
    lastStatusChangedBy?: number;
    createdAt?: string;
    updatedAt?: string;
}

export interface PaymentStatusHistory {
    id: number;
    paymentId: number;
    previousStatus?: PaymentStatus;
    newStatus: PaymentStatus;
    changedBy?: number;
    changedByName?: string;
    changedByRole?: string;
    changedAt: string;
    reason?: string;
    metadata?: Record<string, unknown>;
}

export interface PaymentWithHistory extends SalaryPayment {
    history: PaymentStatusHistory[];
}

export interface PayrollSummary {
    workerId: number;
    workerName: string;
    baseSalary: number;
    commission: number;
    tips: number;
    total: number;
    paidAmount: number;
    remainingAmount: number;
    status: 'paid' | 'partial' | 'pending' | 'auto-paid';
    lastPaymentDate?: string;
}

export interface PayrollFilters {
    salonId?: number;
    workerId?: number;
    status?: PaymentStatus;
    month?: string;
    startDate?: string;
    endDate?: string;
}

// ============================================================
// CSV IMPORT (Keep existing)
// ============================================================

export interface CSVImportResult<T> {
    data: T[];
    errors: CSVImportError[];
    validCount: number;
    errorCount: number;
}

export interface CSVImportError {
    row: number;
    field: string;
    error: string;
    value: unknown;
}

export interface ExportColumn<TData = unknown> {
    key: string;
    header: string;
    formatter?: (value: TData) => string;
}
