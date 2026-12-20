/**
 * DATA PROVIDER ABSTRACTION LAYER
 * 
 * Complete interface for all data operations
 * Aligned with MCD V2 and SQL Schema V2
 */

import {
    // Core
    User, UserSalon, Salon, SalonSettings, SalonStats,
    // Workforce
    SalonWorker, WorkerStats,
    // Clients
    Client, ClientStats, ClientAnalytics,
    // Analytics
    DashboardAnalytics,
    // Services
    ServiceCategory, Service, ServiceAddon, Product,
    // Bookings
    Booking, BookingWithRelations, BookingCreateData, BookingFilters, BookingAddon, BookingWorkerShare,
    // Waitlist
    WaitlistEntry, WaitlistEntryCreateData,
    WorkerTimeOff, WorkerTimeOffCreateData, TimeOffFilters,
    // Incomes
    Income, IncomeWithRelations, IncomeCreateData, IncomeWorkerShare, IncomeFilters,
    // Expenses
    ExpenseCategory, Expense, ExpenseFilters,
    // Reviews
    Review, ReviewFilters,
    // Promo
    PromoCode,
    // Referrals
    ReferralSettings, Referral,
    // Payroll
    SalaryPayment, PaymentStatusHistory, PaymentStatus, PayrollFilters,
    // Audit
    InteractionHistory, SalonComment,
    // Filters
    PaginationParams, PaginatedResponse
} from '@/types';

// Re-export for sub-providers
export type {
    User, UserSalon, Salon, SalonSettings, SalonStats,
    SalonWorker, WorkerStats,
    Client, ClientStats, ClientAnalytics,
    DashboardAnalytics,
    ServiceCategory, Service, ServiceAddon, Product,
    Booking, BookingWithRelations, BookingCreateData, BookingFilters, BookingAddon, BookingWorkerShare,
    Income, IncomeWithRelations, IncomeCreateData, IncomeWorkerShare, IncomeFilters,
    ExpenseCategory, Expense, ExpenseFilters,
    Review, ReviewFilters,
    PromoCode,
    ReferralSettings, Referral,
    SalaryPayment, PaymentStatusHistory, PaymentStatus, PayrollFilters,
    InteractionHistory, SalonComment,
    PaginationParams, PaginatedResponse
};

// Aliases for backward compatibility if needed in old providers
// (Removed to avoid conflict with built-in DOM types)

import { SupabaseProvider } from './supabase/SupabaseProvider';

export type DataMode = 'demo-local' | 'demo-supabase' | 'normal';

/**
 * Complete Data Provider Interface
 * 
 * All providers (LocalStorage, Supabase, API) must implement this interface
 */
export interface IDataProvider {
    // ============================================
    // METADATA
    // ============================================
    readonly mode: DataMode;
    readonly isDemo: boolean;

    // ============================================
    // LIFECYCLE
    // ============================================
    initialize?(): Promise<void>;
    cleanup?(): Promise<void>;

    // ============================================
    // USERS
    // ============================================
    getUsers(): Promise<User[]>;
    getUser(id: number): Promise<User | null>;
    getUserByEmail(email: string): Promise<User | null>;
    getUserByCode(userCode: string): Promise<User | null>;
    createUser(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
    updateUser(id: number, data: Partial<User>): Promise<User>;
    deleteUser(id: number): Promise<void>;

    // ============================================
    // SALONS
    // ============================================
    getSalons(): Promise<Salon[]>;
    getSalon(id: number): Promise<Salon | null>;
    getSalonBySlug(slug: string): Promise<Salon | null>;
    createSalon(data: Omit<Salon, 'id' | 'createdAt' | 'updatedAt'>): Promise<Salon>;
    updateSalon(id: number, data: Partial<Salon>): Promise<Salon>;
    deleteSalon(id: number): Promise<void>;

    // User-Salon Junction
    getUserSalons(userId: number): Promise<UserSalon[]>;
    getSalonUsers(salonId: number): Promise<UserSalon[]>;
    addUserToSalon(userId: number, salonId: number, roleInSalon: 'Manager' | 'Worker'): Promise<UserSalon>;
    removeUserFromSalon(userId: number, salonId: number): Promise<void>;

    // Salon Settings
    getSalonSettings(salonId: number): Promise<SalonSettings | null>;
    updateSalonSettings(salonId: number, data: Partial<SalonSettings>): Promise<SalonSettings>;

    // Salon Stats
    getSalonStats(salonId: number): Promise<SalonStats>;
    getDashboardAnalytics(salonId: number): Promise<DashboardAnalytics>;

    // ============================================
    // WORKERS
    // ============================================
    getWorkers(salonId: number): Promise<SalonWorker[]>;
    getWorker(id: number): Promise<SalonWorker | null>;
    getWorkerStats(id: number): Promise<WorkerStats | null>;
    createWorker(data: Omit<SalonWorker, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalonWorker>;
    updateWorker(id: number, data: Partial<SalonWorker>): Promise<SalonWorker>;
    deleteWorker(id: number): Promise<void>;

    // ============================================
    // CLIENTS
    // ============================================
    getClients(salonId: number): Promise<Client[]>;
    getClient(id: number): Promise<Client | null>;
    getClientByEmail(salonId: number, email: string): Promise<Client | null>;
    getClientByPhone(salonId: number, phone: string): Promise<Client | null>;
    getClientStats(id: number): Promise<ClientStats | null>;
    getClientAnalytics(salonId: number): Promise<ClientAnalytics>;
    createClient(data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>): Promise<Client>;
    updateClient(id: number, data: Partial<Client>): Promise<Client>;
    deleteClient(id: number): Promise<void>;

    // ============================================
    // SERVICE CATEGORIES
    // ============================================
    getServiceCategories(salonId: number): Promise<ServiceCategory[]>;
    getServiceCategory(id: number): Promise<ServiceCategory | null>;
    createServiceCategory(data: Omit<ServiceCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceCategory>;
    updateServiceCategory(id: number, data: Partial<ServiceCategory>): Promise<ServiceCategory>;
    deleteServiceCategory(id: number): Promise<void>;

    // ============================================
    // SERVICES
    // ============================================
    getServices(salonId: number): Promise<Service[]>;
    getService(id: number): Promise<Service | null>;
    getServicesByCategory(categoryId: number): Promise<Service[]>;
    createService(data: Omit<Service, 'id' | 'createdAt' | 'updatedAt'>): Promise<Service>;
    updateService(id: number, data: Partial<Service>): Promise<Service>;
    deleteService(id: number): Promise<void>;

    // ============================================
    // PRODUCTS
    // ============================================
    getProducts(salonId: number): Promise<Product[]>;
    getProduct(id: number): Promise<Product | null>;
    getProductBySku(salonId: number, sku: string): Promise<Product | null>;
    createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<Product>;
    updateProduct(id: number, data: Partial<Product>): Promise<Product>;
    deleteProduct(id: number): Promise<void>;
    updateProductStock(id: number, quantity: number): Promise<Product>;

    // ============================================
    // BOOKINGS
    // ============================================
    getBookings(salonId: number, filters?: BookingFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Booking>>;
    getBooking(id: number): Promise<Booking | null>;
    getBookingWithRelations(id: number): Promise<BookingWithRelations | null>;
    getBookingsByClient(clientId: number): Promise<Booking[]>;
    getBookingsByWorker(workerId: number): Promise<Booking[]>;
    getBookingsByDate(salonId: number, date: string): Promise<Booking[]>;
    createBooking(data: BookingCreateData): Promise<Booking>;
    updateBooking(id: number, data: Partial<Booking>): Promise<Booking>;
    deleteBooking(id: number): Promise<void>;

    // Booking-Worker Junction
    addWorkerToBooking(bookingId: number, workerId: number, isPrimary?: boolean): Promise<void>;
    removeWorkerFromBooking(bookingId: number, workerId: number): Promise<void>;
    getBookingWorkers(bookingId: number): Promise<SalonWorker[]>;
    /** Replace the whole team of a booking; the primary stylist defaults to the first id */
    setBookingWorkers(bookingId: number, workerIds: number[], primaryWorkerId?: number): Promise<void>;
    /** Store the revenue split of a shared booking; an empty list goes back to the default equal split */
    setBookingWorkerShares(bookingId: number, shares: BookingWorkerShare[]): Promise<void>;

    // Booking-Service Junction
    addServiceToBooking(bookingId: number, serviceId: number): Promise<void>;
    removeServiceFromBooking(bookingId: number, serviceId: number): Promise<void>;
    getBookingServices(bookingId: number): Promise<Service[]>;

    // Service Add-ons (catalog per salon)
    getServiceAddons(salonId: number): Promise<ServiceAddon[]>;
    getServiceAddon(id: number): Promise<ServiceAddon | null>;
    createServiceAddon(data: Omit<ServiceAddon, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceAddon>;
    updateServiceAddon(id: number, data: Partial<ServiceAddon>): Promise<ServiceAddon>;
    deleteServiceAddon(id: number): Promise<void>;

    // Service-Addon links (which add-ons are offered on a service)
    getAddonsForService(serviceId: number): Promise<ServiceAddon[]>;
    setAddonsForService(serviceId: number, addonIds: number[]): Promise<void>;

    // Booking-Addon junction (snapshots)
    getBookingAddons(bookingId: number): Promise<BookingAddon[]>;
    setBookingAddons(bookingId: number, addons: BookingAddon[]): Promise<void>;

    // ============================================
    // WAITLIST (clients waiting for a slot)
    // ============================================
    getWaitlistEntries(salonId: number, filters?: { status?: WaitlistEntry['status']; fromDate?: string }): Promise<WaitlistEntry[]>;
    getWaitlistEntry(id: number): Promise<WaitlistEntry | null>;
    createWaitlistEntry(data: WaitlistEntryCreateData & { createdBy: string; updatedBy: string }): Promise<WaitlistEntry>;
    updateWaitlistEntry(id: number, data: Partial<WaitlistEntry>): Promise<WaitlistEntry>;
    deleteWaitlistEntry(id: number): Promise<void>;

    // Stylist time off
    getWorkerTimeOffs(salonId: number, filters?: TimeOffFilters): Promise<WorkerTimeOff[]>;
    getWorkerTimeOff(id: number): Promise<WorkerTimeOff | null>;
    createWorkerTimeOff(data: WorkerTimeOffCreateData & { createdBy: string; updatedBy: string }): Promise<WorkerTimeOff>;
    updateWorkerTimeOff(id: number, data: Partial<WorkerTimeOff>): Promise<WorkerTimeOff>;
    deleteWorkerTimeOff(id: number): Promise<void>;

    // ============================================
    // INCOMES
    // ============================================
    getIncomes(salonId: number, filters?: IncomeFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Income>>;
    getIncome(id: number): Promise<Income | null>;
    getIncomeWithRelations(id: number): Promise<IncomeWithRelations | null>;
    getIncomesByClient(clientId: number): Promise<Income[]>;
    getIncomesByWorker(workerId: number): Promise<Income[]>;
    createIncome(data: IncomeCreateData): Promise<Income>;
    updateIncome(id: number, data: Partial<Income>): Promise<Income>;
    deleteIncome(id: number): Promise<void>;

    // Income-Worker Junction
    addWorkerToIncome(incomeId: number, workerId: number, amount: number, percentage: number, tips?: number): Promise<IncomeWorkerShare>;
    removeWorkerFromIncome(incomeId: number, workerId: number): Promise<void>;
    getIncomeWorkerShares(incomeId: number): Promise<IncomeWorkerShare[]>;

    // Income-Service Junction
    addServiceToIncome(incomeId: number, serviceId: number): Promise<void>;
    removeServiceFromIncome(incomeId: number, serviceId: number): Promise<void>;
    getIncomeServices(incomeId: number): Promise<Service[]>;

    // Income-Product Junction
    addProductToIncome(incomeId: number, productId: number, quantity: number): Promise<void>;
    removeProductFromIncome(incomeId: number, productId: number): Promise<void>;
    getIncomeProducts(incomeId: number): Promise<Array<{ product: Product; quantity: number }>>;
    clearIncomeJunctions(incomeId: number): Promise<void>;
    clearBookingJunctions(bookingId: number): Promise<void>;

    // ============================================
    // EXPENSE CATEGORIES
    // ============================================
    getExpenseCategories(salonId: number): Promise<ExpenseCategory[]>;
    getExpenseCategory(id: number): Promise<ExpenseCategory | null>;
    createExpenseCategory(data: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ExpenseCategory>;
    updateExpenseCategory(id: number, data: Partial<ExpenseCategory>): Promise<ExpenseCategory>;
    deleteExpenseCategory(id: number): Promise<void>;

    // ============================================
    // EXPENSES
    // ============================================
    getExpenses(salonId: number, filters?: ExpenseFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Expense>>;
    getExpense(id: number): Promise<Expense | null>;
    getExpensesByCategory(categoryId: number): Promise<Expense[]>;
    createExpense(data: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>): Promise<Expense>;
    updateExpense(id: number, data: Partial<Expense>): Promise<Expense>;
    deleteExpense(id: number): Promise<void>;

    // ============================================
    // REVIEWS
    // ============================================
    getReviews(salonId: number, filters?: ReviewFilters): Promise<Review[]>;
    getReview(id: number): Promise<Review | null>;
    getReviewsByWorker(workerId: number): Promise<Review[]>;
    getReviewsByClient(clientId: number): Promise<Review[]>;
    createReview(data: Omit<Review, 'id' | 'createdAt' | 'updatedAt'>): Promise<Review>;
    updateReview(id: number, data: Partial<Review>): Promise<Review>;
    deleteReview(id: number): Promise<void>;
    approveReview(id: number): Promise<Review>;

    // ============================================
    // PROMO CODES
    // ============================================
    getPromoCodes(salonId: number): Promise<PromoCode[]>;
    getPromoCode(id: number): Promise<PromoCode | null>;
    getPromoCodeByCode(salonId: number, code: string): Promise<PromoCode | null>;
    createPromoCode(data: Omit<PromoCode, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<PromoCode>;
    updatePromoCode(id: number, data: Partial<PromoCode>): Promise<PromoCode>;
    deletePromoCode(id: number): Promise<void>;
    incrementPromoCodeUsage(id: number): Promise<void>;

    // ============================================
    // REFERRALS
    // ============================================
    getReferralSettings(salonId: number): Promise<ReferralSettings | null>;
    upsertReferralSettings(salonId: number, data: Partial<ReferralSettings>): Promise<ReferralSettings>;
    getReferrals(salonId: number): Promise<Referral[]>;
    getReferral(id: number): Promise<Referral | null>;
    getReferralsByReferrer(clientId: number): Promise<Referral[]>;
    getReferralByReferred(clientId: number): Promise<Referral | null>;
    createReferral(data: Omit<Referral, 'id' | 'createdAt' | 'updatedAt'>): Promise<Referral>;
    updateReferral(id: number, data: Partial<Referral>): Promise<Referral>;
    getClientByReferralCode(salonId: number, code: string): Promise<Client | null>;

    // ============================================
    // AUDIT & HISTORY
    // ============================================
    getInteractionHistory(entityType: string, entityId: number): Promise<InteractionHistory[]>;
    createInteractionHistory(data: Omit<InteractionHistory, 'id' | 'timestamp'>): Promise<InteractionHistory>;

    getComments(entityType: string, entityId: number): Promise<SalonComment[]>;
    createComment(data: Omit<SalonComment, 'id' | 'timestamp'>): Promise<SalonComment>;
    deleteComment(id: number): Promise<void>;

    // ============================================
    // PAYROLL / SALARY PAYMENTS
    // ============================================
    getSalaryPayments(salonId: number, filters?: PayrollFilters): Promise<SalaryPayment[]>;
    getSalaryPayment(id: number): Promise<SalaryPayment | null>;
    getSalaryPaymentsByWorker(workerId: number, limit?: number): Promise<SalaryPayment[]>;
    getSalaryPaymentsByMonth(salonId: number, month: string): Promise<SalaryPayment[]>;
    getSalaryPaymentsByStatus(salonId: number, status: PaymentStatus): Promise<SalaryPayment[]>;
    createSalaryPayment(data: Omit<SalaryPayment, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalaryPayment>;
    updateSalaryPayment(id: number, data: Partial<SalaryPayment>): Promise<SalaryPayment>;
    updateSalaryPaymentStatus(id: number, status: PaymentStatus, userId: number, reason?: string): Promise<void>;
    deleteSalaryPayment(id: number): Promise<void>;

    // Payment Status History
    getPaymentStatusHistory(paymentId: number): Promise<PaymentStatusHistory[]>;
    getPaymentStatusHistoryBulk(paymentIds: number[]): Promise<PaymentStatusHistory[]>;
    createPaymentStatusHistory(data: Omit<PaymentStatusHistory, 'id'>): Promise<PaymentStatusHistory>;

    // ============================================
    // UTILS / TOKENS
    // ============================================
    createOneTimeToken(type: string, payload: unknown, expiresInMinutes?: number): Promise<string | null>;
    consumeOneTimeToken(tokenId: string): Promise<unknown | null>;
}

/**
 * Data Provider Factory
 */
export class DataProviderFactory {
    private static instance: IDataProvider | null = null;

    static create(mode: DataMode): IDataProvider {
        // Singleton pattern
        if (this.instance && this.instance.mode === mode) {
            return this.instance;
        }

        switch (mode) {
            case 'demo-local': {
                // Keep for backward compatibility
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const { LocalStorageProvider } = require('./local');
                this.instance = new LocalStorageProvider();
                return this.instance!;
            }

            case 'demo-supabase': {
                this.instance = new SupabaseProvider();
                return this.instance;
            }

            case 'normal': {
                // Production API provider placeholder
                throw new Error('APIProvider not yet implemented');
            }

            default:
                throw new Error(`Unknown data mode: ${mode}`);
        }
    }

    static reset(): void {
        this.instance = null;
    }
}

/**
 * Helper to get current provider instance
 */
export function getCurrentProvider(): IDataProvider {
    // Get mode from context/config
    const mode = (typeof window !== 'undefined'
        ? localStorage.getItem('saloon-data-mode')
        : 'demo-supabase') as DataMode || 'demo-supabase';

    return DataProviderFactory.create(mode);
}

/**
 * Helper type for provider method return types
 */
export type ProviderResult<T> = Promise<T>;
export type ProviderVoidResult = Promise<void>;
