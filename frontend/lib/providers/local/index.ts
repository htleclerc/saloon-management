/**
 * LocalStorage Data Provider
 * 
 * Wraps existing localStorage-based providers (BookingProvider, IncomeProvider, etc.)
 * to implement the IDataProvider interface.
 * 
 * This provider uses browser localStorage for data persistence and is the default
 * mode for the application (demo-local).
 */

import { IDataProvider, DataMode, PaginatedResponse, BookingFilters, IncomeFilters, ExpenseFilters, Review, ReviewFilters, PromoCode, InteractionHistory, SalonComment, BookingCreateData, IncomeCreateData, IncomeWorkerShare, WorkerStats, ClientStats, ClientAnalytics, DashboardAnalytics, Salon, User, UserSalon, SalonSettings, SalonStats, ServiceCategory, ServiceAddon, BookingAddon, BookingWorkerShare, Product, PaginationParams, BookingWithRelations, IncomeWithRelations, SalonWorker, SalaryPayment, PaymentStatusHistory, PaymentStatus, PayrollFilters, ReferralSettings, Referral } from '../types';
import { Client, Service, Booking, Income, Expense, ExpenseCategory,
    WaitlistEntry, WaitlistEntryCreateData, WorkerTimeOff, WorkerTimeOffCreateData, TimeOffFilters
} from '@/types';
import { INITIAL_SALONS, INITIAL_WORKERS, INITIAL_CLIENTS, INITIAL_SERVICES, INITIAL_SERVICE_CATEGORIES, INITIAL_SERVICE_ADDONS, INITIAL_SERVICE_ADDON_LINKS, INITIAL_EXPENSE_CATEGORIES, INITIAL_SALON_SETTINGS } from '../../constants/initialData';

const STORAGE_KEY = 'saloon-data';

interface LocalStorageData {
    salons: Salon[];
    workers: SalonWorker[];
    clients: Client[];
    services: Service[];
    bookings: Booking[];
    incomes: Income[];
    expenses: Expense[];
    products: Product[];
    reviews: Review[];
    promoCodes: PromoCode[];
    expenseCategories: ExpenseCategory[];
    serviceCategories: ServiceCategory[];
    serviceAddons: ServiceAddon[];
    serviceAddonLinks: { serviceId: number; addonId: number }[];
    waitlist: WaitlistEntry[];
    timeOffs: WorkerTimeOff[];
    salonSettings: SalonSettings[];
    tokens: any[];
    interactionHistory: InteractionHistory[];
    comments: SalonComment[];
    salaryPayments: SalaryPayment[];
    paymentStatusHistory: PaymentStatusHistory[];
}

export class LocalStorageProvider implements IDataProvider {
    readonly mode: DataMode = 'demo-local';
    readonly isDemo = true;

    private getData(): LocalStorageData {
        if (typeof window === 'undefined') {
            return this.getEmptyData();
        }

        const data = localStorage.getItem(STORAGE_KEY);
        if (!data) {
            const emptyData = this.getEmptyData();
            this.saveData(emptyData);
            return emptyData;
        }

        try {
            const parsed = JSON.parse(data);
            // Merge with default data to ensure all fields exist (handling schema updates)
            return {
                ...this.getEmptyData(),
                ...parsed
            };
        } catch (e) {
            console.error('Failed to parse localStorage data', e);
            return this.getEmptyData();
        }
    }

    private saveData(data: LocalStorageData): void {
        if (typeof window === 'undefined') return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }

    private getEmptyData(): LocalStorageData {
        const { INITIAL_BOOKINGS, INITIAL_INCOMES, INITIAL_EXPENSES, INITIAL_PRODUCTS, INITIAL_REVIEWS, INITIAL_PROMO_CODES } = require('../../constants/initialData');

        return {
            salons: INITIAL_SALONS,
            workers: INITIAL_WORKERS,
            clients: INITIAL_CLIENTS,
            services: INITIAL_SERVICES,
            bookings: INITIAL_BOOKINGS || [],
            incomes: INITIAL_INCOMES || [],
            expenses: INITIAL_EXPENSES || [],
            products: INITIAL_PRODUCTS || [],
            reviews: INITIAL_REVIEWS || [],
            promoCodes: INITIAL_PROMO_CODES || [],
            expenseCategories: INITIAL_EXPENSE_CATEGORIES,
            serviceCategories: INITIAL_SERVICE_CATEGORIES,
            serviceAddons: INITIAL_SERVICE_ADDONS,
            serviceAddonLinks: INITIAL_SERVICE_ADDON_LINKS,
            waitlist: [],
            timeOffs: [],
            salonSettings: INITIAL_SALON_SETTINGS,
            tokens: [],
            interactionHistory: [],
            comments: [],
            salaryPayments: [],
            paymentStatusHistory: []
        };
    }

    private generateId(items: { id: number }[]): number {
        if (items.length === 0) return 1;
        return Math.max(...items.map(item => item.id)) + 1;
    }

    // Workers
    async getWorkers(salonId: number): Promise<SalonWorker[]> {
        return this.getData().workers.filter(w => w.salonId === salonId);
    }

    async getWorker(id: number): Promise<SalonWorker | null> {
        const workers = this.getData().workers;
        return workers.find(w => w.id === id) || null;
    }

    async createWorker(data: Omit<SalonWorker, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalonWorker> {
        const allData = this.getData();
        const id = this.generateId(allData.workers);

        const newWorker: SalonWorker = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        allData.workers.push(newWorker);
        this.saveData(allData);
        return newWorker;
    }

    async updateWorker(id: number, updates: Partial<SalonWorker>): Promise<SalonWorker> {
        const allData = this.getData();
        const index = allData.workers.findIndex(w => w.id === id);

        if (index === -1) {
            throw new Error(`Worker with id ${id} not found`);
        }

        allData.workers[index] = { ...allData.workers[index], ...updates };
        this.saveData(allData);
        return allData.workers[index];
    }

    async deleteWorker(id: number): Promise<void> {
        const allData = this.getData();
        allData.workers = allData.workers.filter(w => w.id !== id);
        this.saveData(allData);
    }

    // Clients
    async getClients(salonId: number): Promise<Client[]> {
        return this.getData().clients.filter(c => c.salonId === salonId);
    }

    async getClient(id: number): Promise<Client | null> {
        const clients = this.getData().clients;
        return clients.find(c => c.id === id) || null;
    }

    async createClient(data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>): Promise<Client> {
        const allData = this.getData();
        const id = this.generateId(allData.clients);
        const newClient: Client = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };

        allData.clients.push(newClient);
        this.saveData(allData);
        return newClient;
    }

    async updateClient(id: number, updates: Partial<Client>): Promise<Client> {
        const allData = this.getData();
        const index = allData.clients.findIndex(c => c.id === id);

        if (index === -1) {
            throw new Error(`Client with id ${id} not found`);
        }

        allData.clients[index] = { ...allData.clients[index], ...updates };
        this.saveData(allData);
        return allData.clients[index];
    }

    async deleteClient(id: number): Promise<void> {
        const allData = this.getData();
        allData.clients = allData.clients.filter(c => c.id !== id);
        this.saveData(allData);
    }

    // Services
    async getServices(salonId: number): Promise<Service[]> {
        return this.getData().services.filter(s => s.salonId === salonId);
    }

    async getService(id: number): Promise<Service | null> {
        const services = this.getData().services;
        return services.find(s => s.id === id) || null;
    }

    async createService(data: Omit<Service, 'id' | 'createdAt' | 'updatedAt'>): Promise<Service> {
        const allData = this.getData();
        const id = this.generateId(allData.services);
        const newService: Service = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };

        allData.services.push(newService);
        this.saveData(allData);
        return newService;
    }

    async updateService(id: number, updates: Partial<Service>): Promise<Service> {
        const allData = this.getData();
        const index = allData.services.findIndex(s => s.id === id);

        if (index === -1) {
            throw new Error(`Service with id ${id} not found`);
        }

        allData.services[index] = { ...allData.services[index], ...updates };
        this.saveData(allData);
        return allData.services[index];
    }

    async deleteService(id: number): Promise<void> {
        const allData = this.getData();
        allData.services = allData.services.filter(s => s.id !== id);
        this.saveData(allData);
    }

    // Bookings
    async getBookings(salonId: number, filters?: BookingFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Booking>> {
        const bookings = this.getData().bookings.filter(b => b.salonId === salonId);
        return {
            data: bookings,
            total: bookings.length,
            page: pagination?.page || 1,
            perPage: pagination?.perPage || 10,
            totalPages: 1
        };
    }

    async getBooking(id: number): Promise<Booking | null> {
        const bookings = this.getData().bookings;
        return bookings.find(b => b.id === id) || null;
    }

    async createBooking(data: BookingCreateData): Promise<Booking> {
        const allData = this.getData();
        const id = this.generateId(allData.bookings);

        const newBooking: Booking = {
            ...data as any,
            id,
            createdAt: new Date(),
            updatedAt: new Date(),
            isSensitive: (data as any).isSensitive || false,
            createdBy: (data as any).createdBy || 'SYSTEM',
            updatedBy: (data as any).updatedBy || 'SYSTEM'
        };

        allData.bookings.push(newBooking);
        this.saveData(allData);
        return newBooking;
    }

    async clearBookingJunctions(bookingId: number): Promise<void> {
        const allData = this.getData();
        const booking = allData.bookings.find(b => b.id === bookingId);
        if (booking) {
            booking.serviceIds = [];
            booking.workerIds = [];
            booking.addonIds = [];
            booking.addons = [];
            this.saveData(allData);
        }
    }

    async updateBooking(id: number, updates: Partial<Booking>): Promise<Booking> {
        const allData = this.getData();
        const index = allData.bookings.findIndex(b => b.id === id);

        if (index === -1) {
            throw new Error(`Booking with id ${id} not found`);
        }

        allData.bookings[index] = {
            ...allData.bookings[index],
            ...updates,
            updatedAt: new Date()
        };
        this.saveData(allData);
        return allData.bookings[index];
    }

    async deleteBooking(id: number): Promise<void> {
        const allData = this.getData();
        allData.bookings = allData.bookings.filter(b => b.id !== id);
        this.saveData(allData);
    }

    // Incomes
    async getIncomes(salonId: number, filters?: IncomeFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Income>> {
        const incomes = this.getData().incomes.filter(i => {
            if (i.salonId !== salonId) return false;

            // Handle isActive filter
            if (filters?.isActive !== undefined) {
                if (i.isActive !== filters.isActive) return false;
            } else {
                // Default: show active ones (treat undefined/null as true)
                if (i.isActive === false) return false;
            }

            if (filters?.clientId && i.clientId !== filters.clientId) return false;
            if (filters?.status && i.status !== filters.status) return false;
            if (filters?.startDate && i.date < filters.startDate) return false;
            if (filters?.endDate && i.date > filters.endDate) return false;

            return true;
        });

        const allData = this.getData();
        const page = pagination?.page || 1;
        const perPage = pagination?.perPage || 10;
        const total = incomes.length;
        const sliced = incomes.slice((page - 1) * perPage, page * perPage);

        // Enhance incomes with joined data for consistency with SupabaseProvider
        const data = sliced.map(income => {
            const serviceNames = (income.serviceIds || []).map(id =>
                allData.services.find(s => s.id === id)?.name
            ).filter(Boolean) as string[];

            // Estimate worker shares if not present (simple equal split for demo)
            const workerShares: IncomeWorkerShare[] = (income.workerIds || []).map((workerId, idx) => ({
                id: (income.id * 1000) + idx, // Synthetic ID
                incomeId: income.id,
                workerId,
                amount: income.amount / (income.workerIds?.length || 1),
                percentage: 100 / (income.workerIds?.length || 1),
                tips: 0,
                createdAt: income.createdAt || new Date()
            }));

            return {
                ...income,
                serviceNames,
                workerShares: income.workerShares || workerShares
            };
        });

        return {
            data,
            total,
            page,
            perPage,
            totalPages: Math.ceil(total / perPage)
        };
    }

    async getIncome(id: number): Promise<Income | null> {
        const incomes = this.getData().incomes;
        return incomes.find(i => i.id === id) || null;
    }

    async createIncome(data: IncomeCreateData): Promise<Income> {
        const allData = this.getData();
        const id = this.generateId(allData.incomes);

        const finalAmount = data.amount - (data.discountAmount || 0);
        const newIncome: Income = {
            ...data as any,
            id,
            finalAmount,
            hasInvoice: false,
            invoiceUrl: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            createdBy: (data as any).createdBy || 'SYSTEM',
            updatedBy: (data as any).updatedBy || 'SYSTEM'
        };

        allData.incomes.push(newIncome);
        this.saveData(allData);
        return newIncome;
    }

    async clearIncomeJunctions(incomeId: number): Promise<void> {
        const allData = this.getData();
        const income = allData.incomes.find(i => i.id === incomeId);
        if (income) {
            income.serviceIds = [];
            income.workerIds = [];
            this.saveData(allData);
        }
    }

    async updateIncome(id: number, updates: Partial<Income>): Promise<Income> {
        const allData = this.getData();
        const index = allData.incomes.findIndex(i => i.id === id);

        if (index === -1) {
            throw new Error(`Income with id ${id} not found`);
        }

        allData.incomes[index] = { ...allData.incomes[index], ...updates };
        this.saveData(allData);
        return allData.incomes[index];
    }

    async deleteIncome(id: number): Promise<void> {
        const allData = this.getData();
        allData.incomes = allData.incomes.filter(i => i.id !== id);
        this.saveData(allData);
    }

    // Expenses
    async getExpenses(salonId: number, filters?: ExpenseFilters, pagination?: PaginationParams): Promise<PaginatedResponse<Expense>> {
        const expenses = this.getData().expenses.filter(e => e.salonId === salonId);
        return {
            data: expenses,
            total: expenses.length,
            page: pagination?.page || 1,
            perPage: pagination?.perPage || 10,
            totalPages: 1
        };
    }

    async getExpense(id: number): Promise<Expense | null> {
        const expenses = this.getData().expenses;
        return expenses.find(e => e.id === id) || null;
    }

    async createExpense(data: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>): Promise<Expense> {
        const allData = this.getData();
        const id = this.generateId(allData.expenses);

        const newExpense: Expense = {
            ...data as any,
            id,
            createdAt: new Date(),
            updatedAt: new Date(),
            createdBy: (data as any).createdBy || 'SYSTEM',
            updatedBy: (data as any).updatedBy || 'SYSTEM'
        };

        allData.expenses.push(newExpense);
        this.saveData(allData);
        return newExpense;
    }

    async updateExpense(id: number, updates: Partial<Expense>): Promise<Expense> {
        const allData = this.getData();
        const index = allData.expenses.findIndex(e => e.id === id);

        if (index === -1) {
            throw new Error(`Expense with id ${id} not found`);
        }

        allData.expenses[index] = { ...allData.expenses[index], ...updates };
        this.saveData(allData);
        return allData.expenses[index];
    }

    async deleteExpense(id: number): Promise<void> {
        const allData = this.getData();
        allData.expenses = allData.expenses.filter(e => e.id !== id);
        this.saveData(allData);
    }

    // Expense Categories
    async getExpenseCategories(salonId: number): Promise<ExpenseCategory[]> {
        return this.getData().expenseCategories.filter(ec => ec.salonId === salonId);
    }

    async getExpenseCategory(id: number): Promise<ExpenseCategory | null> {
        const categories = this.getData().expenseCategories;
        return categories.find(c => c.id === id) || null;
    }

    async createExpenseCategory(data: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ExpenseCategory> {
        const allData = this.getData();
        const id = this.generateId(allData.expenseCategories);
        const newCategory: ExpenseCategory = {
            ...data as any,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };

        allData.expenseCategories.push(newCategory);
        this.saveData(allData);
        return newCategory;
    }

    async updateExpenseCategory(id: number, updates: Partial<ExpenseCategory>): Promise<ExpenseCategory> {
        const allData = this.getData();
        const index = allData.expenseCategories.findIndex(c => c.id === id);

        if (index === -1) {
            throw new Error(`ExpenseCategory with id ${id} not found`);
        }

        allData.expenseCategories[index] = { ...allData.expenseCategories[index], ...updates };
        this.saveData(allData);
        return allData.expenseCategories[index];
    }

    async deleteExpenseCategory(id: number): Promise<void> {
        const allData = this.getData();
        allData.expenseCategories = allData.expenseCategories.filter(c => c.id !== id);
        this.saveData(allData);
    }

    /** Stub implementations to satisfy IDataProvider interface */
    async getUsers(): Promise<User[]> { throw new Error('Not implemented'); }
    async getUser(id: number): Promise<User | null> { throw new Error('Not implemented'); }
    async getUserByEmail(email: string): Promise<User | null> { throw new Error('Not implemented'); }
    async getUserByCode(userCode: string): Promise<User | null> { throw new Error('Not implemented'); }
    async createUser(data: any): Promise<User> { throw new Error('Not implemented'); }
    async updateUser(id: number, data: any): Promise<User> { throw new Error('Not implemented'); }
    async deleteUser(id: number): Promise<void> { throw new Error('Not implemented'); }
    // Salons
    async getSalons(): Promise<Salon[]> {
        return this.getData().salons;
    }

    async getSalon(id: number): Promise<Salon | null> {
        const salons = this.getData().salons;
        return salons.find(s => s.id === id) || null;
    }

    async getSalonBySlug(slug: string): Promise<Salon | null> {
        const salons = this.getData().salons;
        return salons.find(s => s.slug === slug) || null;
    }

    async createSalon(data: Omit<Salon, 'id' | 'createdAt' | 'updatedAt'>): Promise<Salon> {
        const allData = this.getData();
        const id = this.generateId(allData.salons);
        const newSalon: Salon = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };
        allData.salons.push(newSalon);
        this.saveData(allData);
        return newSalon;
    }

    async updateSalon(id: number, data: Partial<Salon>): Promise<Salon> {
        const allData = this.getData();
        const index = allData.salons.findIndex(s => s.id === id);
        if (index === -1) throw new Error(`Salon ${id} not found`);
        allData.salons[index] = { ...allData.salons[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.salons[index];
    }

    async deleteSalon(id: number): Promise<void> {
        const allData = this.getData();
        allData.salons = allData.salons.filter(s => s.id !== id);
        this.saveData(allData);
    }
    async getUserSalons(userId: number): Promise<UserSalon[]> { throw new Error('Not implemented'); }
    async getSalonUsers(salonId: number): Promise<UserSalon[]> { throw new Error('Not implemented'); }
    async addUserToSalon(userId: number, salonId: number, role: any): Promise<UserSalon> { throw new Error('Not implemented'); }
    async removeUserFromSalon(userId: number, salonId: number): Promise<void> { throw new Error('Not implemented'); }
    async getSalonSettings(salonId: number): Promise<SalonSettings | null> {
        const settings = this.getData().salonSettings;
        return settings.find(s => s.salonId === salonId) || null;
    }
    async updateSalonSettings(salonId: number, data: any): Promise<SalonSettings> {
        const allData = this.getData();
        const index = allData.salonSettings.findIndex(s => s.salonId === salonId);

        if (index === -1) {
            // Create if not exists
            const id = this.generateId(allData.salonSettings);
            const newSettings: SalonSettings = {
                ...data,
                id,
                salonId,
                createdAt: new Date(),
                updatedAt: new Date()
            };
            allData.salonSettings.push(newSettings);
            this.saveData(allData);
            return newSettings;
        }

        allData.salonSettings[index] = { ...allData.salonSettings[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.salonSettings[index];
    }
    async getSalonStats(salonId: number): Promise<SalonStats> {
        const allData = this.getData();
        const salon = allData.salons.find(s => s.id === salonId);
        const salonName = salon?.name || 'Unknown Salon';

        const salonBookings = allData.bookings.filter(b => b.salonId === salonId);
        const salonIncomes = allData.incomes.filter(i => i.salonId === salonId);
        const salonExpenses = allData.expenses.filter(e => e.salonId === salonId);
        const salonWorkers = allData.workers.filter(w => w.salonId === salonId);
        const salonClients = allData.clients.filter(c => c.salonId === salonId);

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const monthIncomes = salonIncomes.filter(i => new Date(i.date) >= startOfMonth);
        const monthExpenses = salonExpenses.filter(e => new Date(e.date) >= startOfMonth);

        return {
            salonId,
            salonName,
            totalWorkers: salonWorkers.length,
            totalClients: salonClients.length,
            newClients: salonClients.filter(c => new Date(c.createdAt) >= startOfMonth).length,
            totalBookings: salonBookings.length,
            completedBookings: salonBookings.filter(b => b.status === 'Finished' || b.status === 'Closed').length,
            totalRevenue: salonIncomes.filter(i => i.status === 'Validated' || i.status === 'Closed').reduce((sum, i) => sum + i.finalAmount, 0),
            monthRevenue: monthIncomes.filter(i => i.status === 'Validated' || i.status === 'Closed').reduce((sum, i) => sum + i.finalAmount, 0),
            totalExpenses: salonExpenses.reduce((sum, e) => sum + e.amount, 0),
            monthExpenses: monthExpenses.reduce((sum, e) => sum + e.amount, 0),
        };
    }

    async getDashboardAnalytics(salonId: number): Promise<DashboardAnalytics> {
        const { revenueTrendData, expenseDistributionData, topPerformersData } = require('../../mock/datas/dashboardData');
        return {
            revenueTrend: revenueTrendData,
            expenseDistribution: expenseDistributionData,
            topPerformers: topPerformersData
        };
    }

    async getWorkerStats(id: number): Promise<WorkerStats | null> {
        const allData = this.getData();
        const worker = allData.workers.find(w => w.id === id);
        if (!worker) return null;

        const workerBookings = allData.bookings.filter(b => (b.workerIds || []).includes(id));
        const workerIncomes = allData.incomes.filter(i => (i.workerIds || []).includes(id));

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const startOfYear = new Date(now.getFullYear(), 0, 1);

        return {
            workerId: id,
            salonId: worker.salonId,
            name: worker.name,
            totalBookings: workerBookings.length,
            totalClients: new Set(workerBookings.map(b => b.clientId)).size,
            completedBookings: workerBookings.filter(b => b.status === 'Finished' || b.status === 'Closed').length,
            totalRevenue: workerIncomes.filter(i => i.status === 'Validated' || i.status === 'Closed').reduce((sum, i) => sum + i.finalAmount, 0),
            monthRevenue: workerIncomes.filter(i => (i.status === 'Validated' || i.status === 'Closed') && new Date(i.date) >= startOfMonth).reduce((sum, i) => sum + i.finalAmount, 0),
            yearRevenue: workerIncomes.filter(i => (i.status === 'Validated' || i.status === 'Closed') && new Date(i.date) >= startOfYear).reduce((sum, i) => sum + i.finalAmount, 0),
            monthCommission: 0, // Mock
            monthTips: 0, // Mock
            avgRating: 0, // Mock
            totalReviews: 0 // Mock
        };
    }

    async getClientByEmail(salonId: number, email: string): Promise<Client | null> {
        return this.getData().clients.find(c => c.salonId === salonId && c.email === email) || null;
    }

    async getClientByPhone(salonId: number, phone: string): Promise<Client | null> {
        return this.getData().clients.find(c => c.salonId === salonId && c.phone === phone) || null;
    }

    async getClientStats(id: number): Promise<ClientStats | null> {
        const allData = this.getData();
        const client = allData.clients.find(c => c.id === id);
        if (!client) return null;

        const clientBookings = allData.bookings.filter(b => b.clientId === id);
        const clientIncomes = allData.incomes.filter(i => i.clientId === id);

        return {
            clientId: id,
            salonId: client.salonId,
            name: client.name,
            totalBookings: clientBookings.length,
            completedBookings: clientBookings.filter(b => b.status === 'Finished' || b.status === 'Closed').length,
            totalSpent: clientIncomes.filter(i => i.status === 'Validated' || i.status === 'Closed').reduce((sum, i) => sum + i.finalAmount, 0),
            lastBookingDate: clientBookings.length > 0 ? new Date(Math.max(...clientBookings.map(b => new Date(b.date + 'T' + b.time).getTime()))) : undefined,
            avgRatingGiven: 0 // Mock
        };
    }

    async getClientAnalytics(salonId: number): Promise<ClientAnalytics> {
        // In local demo mode, we use the predefined mock data
        const { clientTrendData, clientDistributionData, recentClientActivity } = require('../../mock/datas/clientData');

        return {
            trend: clientTrendData,
            distribution: clientDistributionData,
            recentActivity: recentClientActivity
        };
    }
    // Service Categories
    async getServiceCategories(salonId: number): Promise<ServiceCategory[]> {
        return this.getData().serviceCategories.filter(sc => sc.salonId === salonId);
    }

    async getServiceCategory(id: number): Promise<ServiceCategory | null> {
        const categories = this.getData().serviceCategories;
        return categories.find(c => c.id === id) || null;
    }

    async createServiceCategory(data: Omit<ServiceCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceCategory> {
        const allData = this.getData();
        const id = this.generateId(allData.serviceCategories);
        const newCategory: ServiceCategory = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };
        allData.serviceCategories.push(newCategory);
        this.saveData(allData);
        return newCategory;
    }

    async updateServiceCategory(id: number, data: Partial<ServiceCategory>): Promise<ServiceCategory> {
        const allData = this.getData();
        const index = allData.serviceCategories.findIndex(c => c.id === id);
        if (index === -1) throw new Error(`ServiceCategory ${id} not found`);
        allData.serviceCategories[index] = { ...allData.serviceCategories[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.serviceCategories[index];
    }

    async deleteServiceCategory(id: number): Promise<void> {
        const allData = this.getData();
        allData.serviceCategories = allData.serviceCategories.filter(c => c.id !== id);
        this.saveData(allData);
    }
    async getServicesByCategory(categoryId: number): Promise<Service[]> {
        return this.getData().services.filter(s => s.categoryId === categoryId);
    }

    async getProducts(salonId: number): Promise<Product[]> {
        return this.getData().products.filter(p => p.salonId === salonId);
    }

    async getProduct(id: number): Promise<Product | null> {
        return this.getData().products.find(p => p.id === id) || null;
    }

    async getProductBySku(salonId: number, sku: string): Promise<Product | null> {
        return this.getData().products.find(p => p.salonId === salonId && p.sku === sku) || null;
    }

    async createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<Product> {
        const allData = this.getData();
        const id = this.generateId(allData.products);
        const newProduct: Product = {
            ...data,
            id,
            createdBy: 'local',
            updatedBy: 'local',
            createdAt: new Date(),
            updatedAt: new Date()
        };
        allData.products.push(newProduct);
        this.saveData(allData);
        return newProduct;
    }

    async updateProduct(id: number, data: Partial<Product>): Promise<Product> {
        const allData = this.getData();
        const index = allData.products.findIndex(p => p.id === id);
        if (index === -1) throw new Error(`Product ${id} not found`);
        allData.products[index] = { ...allData.products[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.products[index];
    }

    async deleteProduct(id: number): Promise<void> {
        const allData = this.getData();
        allData.products = allData.products.filter(p => p.id !== id);
        this.saveData(allData);
    }

    async updateProductStock(id: number, quantity: number): Promise<Product> {
        const product = await this.getProduct(id);
        if (!product) throw new Error(`Product ${id} not found`);
        return this.updateProduct(id, { stock: product.stock + quantity });
    }

    async getBookingWithRelations(id: number): Promise<BookingWithRelations | null> {
        const allData = this.getData();
        const booking = allData.bookings.find(b => b.id === id);
        if (!booking) return null;

        const client = allData.clients.find(c => c.id === booking.clientId);
        if (!client) throw new Error(`Client ${booking.clientId} for booking ${id} not found`);

        const workers = allData.workers.filter(w => (booking.workerIds || []).includes(w.id));
        const services = allData.services.filter(s => (booking.serviceIds || []).includes(s.id));

        return {
            ...booking,
            client,
            workers,
            services
        };
    }

    async getBookingsByClient(clientId: number): Promise<Booking[]> {
        return this.getData().bookings.filter(b => b.clientId === clientId);
    }

    async getBookingsByWorker(workerId: number): Promise<Booking[]> {
        return this.getData().bookings.filter(b => (b.workerIds || []).includes(workerId));
    }

    async getBookingsByDate(salonId: number, date: string): Promise<Booking[]> {
        return this.getData().bookings.filter(b => b.salonId === salonId && b.date === date);
    }

    async addWorkerToBooking(bookingId: number, workerId: number, isPrimary?: boolean): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        const workerIds = Array.from(new Set([...(booking.workerIds || []), workerId]));
        const primaryWorkerId = isPrimary || !booking.primaryWorkerId ? (isPrimary ? workerId : workerIds[0]) : booking.primaryWorkerId;
        // A stored revenue split no longer matches a changed team
        await this.updateBooking(bookingId, { workerIds, primaryWorkerId, workerShares: undefined });
    }

    async removeWorkerFromBooking(bookingId: number, workerId: number): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        const workerIds = (booking.workerIds || []).filter(id => id !== workerId);
        const primaryWorkerId = booking.primaryWorkerId === workerId ? workerIds[0] : booking.primaryWorkerId;
        await this.updateBooking(bookingId, { workerIds, primaryWorkerId, workerShares: undefined });
    }

    async setBookingWorkers(bookingId: number, workerIds: number[], primaryWorkerId?: number): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        const unique = Array.from(new Set(workerIds));
        const primary = primaryWorkerId && unique.includes(primaryWorkerId) ? primaryWorkerId : unique[0];
        // Same behaviour as the database: replacing the team drops the stored revenue split
        await this.updateBooking(bookingId, { workerIds: unique, primaryWorkerId: primary, workerShares: undefined });
    }

    async setBookingWorkerShares(bookingId: number, shares: BookingWorkerShare[]): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        await this.updateBooking(bookingId, { workerShares: shares.length > 0 ? shares.map(s => ({ workerId: s.workerId, percentage: s.percentage })) : undefined });
    }

    async getBookingWorkers(bookingId: number): Promise<SalonWorker[]> {
        const booking = await this.getBooking(bookingId);
        if (!booking) return [];
        return this.getData().workers.filter(w => (booking.workerIds || []).includes(w.id));
    }

    async addServiceToBooking(bookingId: number, serviceId: number): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        const serviceIds = Array.from(new Set([...(booking.serviceIds || []), serviceId]));
        await this.updateBooking(bookingId, { serviceIds });
    }

    async removeServiceFromBooking(bookingId: number, serviceId: number): Promise<void> {
        const booking = await this.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        const serviceIds = (booking.serviceIds || []).filter(id => id !== serviceId);
        await this.updateBooking(bookingId, { serviceIds });
    }

    async getBookingServices(bookingId: number): Promise<Service[]> {
        const booking = await this.getBooking(bookingId);
        if (!booking) return [];
        return this.getData().services.filter(s => (booking.serviceIds || []).includes(s.id));
    }

    // Service Add-ons
    async getServiceAddons(salonId: number): Promise<ServiceAddon[]> {
        return this.getData().serviceAddons
            .filter(a => a.salonId === salonId)
            .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
    }

    async getServiceAddon(id: number): Promise<ServiceAddon | null> {
        return this.getData().serviceAddons.find(a => a.id === id) || null;
    }

    async createServiceAddon(data: Omit<ServiceAddon, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceAddon> {
        const allData = this.getData();
        const id = this.generateId(allData.serviceAddons);
        const addon: ServiceAddon = { ...data, id, createdAt: new Date(), updatedAt: new Date() };
        allData.serviceAddons.push(addon);
        this.saveData(allData);
        return addon;
    }

    async updateServiceAddon(id: number, updates: Partial<ServiceAddon>): Promise<ServiceAddon> {
        const allData = this.getData();
        const index = allData.serviceAddons.findIndex(a => a.id === id);
        if (index === -1) throw new Error(`Service add-on with id ${id} not found`);
        allData.serviceAddons[index] = { ...allData.serviceAddons[index], ...updates, updatedAt: new Date() };
        this.saveData(allData);
        return allData.serviceAddons[index];
    }

    async deleteServiceAddon(id: number): Promise<void> {
        const allData = this.getData();
        allData.serviceAddons = allData.serviceAddons.filter(a => a.id !== id);
        allData.serviceAddonLinks = allData.serviceAddonLinks.filter(l => l.addonId !== id);
        this.saveData(allData);
    }

    // Waitlist
    async getWaitlistEntries(salonId: number, filters?: { status?: WaitlistEntry['status']; fromDate?: string }): Promise<WaitlistEntry[]> {
        return this.getData().waitlist
            .filter(w => w.salonId === salonId)
            .filter(w => !filters?.status || w.status === filters.status)
            .filter(w => !filters?.fromDate || w.preferredDate >= filters.fromDate)
            .sort((a, b) => a.preferredDate.localeCompare(b.preferredDate) || a.id - b.id);
    }

    async getWaitlistEntry(id: number): Promise<WaitlistEntry | null> {
        return this.getData().waitlist.find(w => w.id === id) || null;
    }

    async createWaitlistEntry(data: WaitlistEntryCreateData & { createdBy: string; updatedBy: string }): Promise<WaitlistEntry> {
        const allData = this.getData();
        const id = this.generateId(allData.waitlist);
        const entry: WaitlistEntry = { ...data, id, status: data.status || 'waiting', createdAt: new Date(), updatedAt: new Date() };
        allData.waitlist.push(entry);
        this.saveData(allData);
        return entry;
    }

    async updateWaitlistEntry(id: number, updates: Partial<WaitlistEntry>): Promise<WaitlistEntry> {
        const allData = this.getData();
        const index = allData.waitlist.findIndex(w => w.id === id);
        if (index === -1) throw new Error(`Waitlist entry with id ${id} not found`);
        allData.waitlist[index] = { ...allData.waitlist[index], ...updates, updatedAt: new Date() };
        this.saveData(allData);
        return allData.waitlist[index];
    }

    async deleteWaitlistEntry(id: number): Promise<void> {
        const allData = this.getData();
        allData.waitlist = allData.waitlist.filter(w => w.id !== id);
        this.saveData(allData);
    }

    // Stylist time off
    async getWorkerTimeOffs(salonId: number, filters?: TimeOffFilters): Promise<WorkerTimeOff[]> {
        return this.getData().timeOffs
            .filter(t => t.salonId === salonId)
            .filter(t => !filters?.workerId || t.workerId === filters.workerId)
            .filter(t => !filters?.status || t.status === filters.status)
            .filter(t => !filters?.from || t.endDate >= filters.from)
            .filter(t => !filters?.to || t.startDate <= filters.to)
            .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id);
    }

    async getWorkerTimeOff(id: number): Promise<WorkerTimeOff | null> {
        return this.getData().timeOffs.find(t => t.id === id) || null;
    }

    async createWorkerTimeOff(data: WorkerTimeOffCreateData & { createdBy: string; updatedBy: string }): Promise<WorkerTimeOff> {
        const allData = this.getData();
        const id = this.generateId(allData.timeOffs);
        const entry: WorkerTimeOff = { ...data, id, status: data.status || 'approved', createdAt: new Date(), updatedAt: new Date() };
        allData.timeOffs.push(entry);
        this.saveData(allData);
        return entry;
    }

    async updateWorkerTimeOff(id: number, updates: Partial<WorkerTimeOff>): Promise<WorkerTimeOff> {
        const allData = this.getData();
        const index = allData.timeOffs.findIndex(t => t.id === id);
        if (index === -1) throw new Error(`Time off with id ${id} not found`);
        allData.timeOffs[index] = { ...allData.timeOffs[index], ...updates, updatedAt: new Date() };
        this.saveData(allData);
        return allData.timeOffs[index];
    }

    async deleteWorkerTimeOff(id: number): Promise<void> {
        const allData = this.getData();
        allData.timeOffs = allData.timeOffs.filter(t => t.id !== id);
        this.saveData(allData);
    }

    async getAddonsForService(serviceId: number): Promise<ServiceAddon[]> {
        const allData = this.getData();
        const addonIds = allData.serviceAddonLinks.filter(l => l.serviceId === serviceId).map(l => l.addonId);
        return allData.serviceAddons
            .filter(a => addonIds.includes(a.id))
            .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
    }

    async setAddonsForService(serviceId: number, addonIds: number[]): Promise<void> {
        const allData = this.getData();
        const unique = Array.from(new Set(addonIds));
        allData.serviceAddonLinks = [
            ...allData.serviceAddonLinks.filter(l => l.serviceId !== serviceId),
            ...unique.map(addonId => ({ serviceId, addonId }))
        ];
        this.saveData(allData);
    }

    async getBookingAddons(bookingId: number): Promise<BookingAddon[]> {
        const booking = await this.getBooking(bookingId);
        return booking?.addons || [];
    }

    async setBookingAddons(bookingId: number, addons: BookingAddon[]): Promise<void> {
        await this.updateBooking(bookingId, {
            addons,
            addonIds: addons.map(a => a.addonId)
        });
    }

    async getIncomeWithRelations(id: number): Promise<IncomeWithRelations | null> {
        const allData = this.getData();
        const income = allData.incomes.find(i => i.id === id);
        if (!income) return null;

        const client = income.clientId ? allData.clients.find(c => c.id === income.clientId) : undefined;
        const booking = income.bookingId ? allData.bookings.find(b => b.id === income.bookingId) : undefined;
        const services = allData.services.filter(s => (income.serviceIds || []).includes(s.id));

        // Note: Real implementation would join with income_worker_shares
        return {
            ...income,
            client,
            booking,
            workers: [], // Simplified for now
            services,
            products: [] // Simplified for now
        };
    }

    async getIncomesByClient(clientId: number): Promise<Income[]> {
        const incomes = this.getData().incomes.filter(i => i.clientId === clientId);
        return this.enhanceIncomesForConsistency(incomes);
    }

    async getIncomesByWorker(workerId: number): Promise<Income[]> {
        const incomes = this.getData().incomes.filter(i => (i.workerIds || []).includes(workerId));
        return this.enhanceIncomesForConsistency(incomes);
    }

    private enhanceIncomesForConsistency(incomes: Income[]): Income[] {
        const allData = this.getData();
        return incomes.map(income => {
            const serviceNames = (income.serviceIds || []).map(id =>
                allData.services.find(s => s.id === id)?.name
            ).filter(Boolean) as string[];

            const workerShares: IncomeWorkerShare[] = (income.workerIds || []).map((workerId, idx) => ({
                id: (income.id * 1000) + idx,
                incomeId: income.id,
                workerId,
                amount: income.amount / (income.workerIds?.length || 1),
                percentage: 100 / (income.workerIds?.length || 1),
                tips: 0,
                createdAt: income.createdAt || new Date()
            }));

            return {
                ...income,
                serviceNames,
                workerShares: income.workerShares || workerShares
            };
        });
    }

    async addWorkerToIncome(incomeId: number, workerId: number, amount: number, percentage: number, tips?: number): Promise<IncomeWorkerShare> {
        throw new Error('IncomeWorkerShare table not implemented in local data yet');
    }

    async removeWorkerFromIncome(incomeId: number, workerId: number): Promise<void> {
        throw new Error('IncomeWorkerShare table not implemented in local data yet');
    }

    async getIncomeWorkerShares(incomeId: number): Promise<IncomeWorkerShare[]> {
        return []; // Not implemented
    }

    async addServiceToIncome(incomeId: number, serviceId: number): Promise<void> {
        const income = await this.getIncome(incomeId);
        if (!income) throw new Error(`Income ${incomeId} not found`);
        const serviceIds = Array.from(new Set([...(income.serviceIds || []), serviceId]));
        await this.updateIncome(incomeId, { serviceIds });
    }

    async removeServiceFromIncome(incomeId: number, serviceId: number): Promise<void> {
        const income = await this.getIncome(incomeId);
        if (!income) throw new Error(`Income ${incomeId} not found`);
        const serviceIds = (income.serviceIds || []).filter(id => id !== serviceId);
        await this.updateIncome(incomeId, { serviceIds });
    }

    async getIncomeServices(incomeId: number): Promise<Service[]> {
        const income = await this.getIncome(incomeId);
        if (!income) return [];
        return this.getData().services.filter(s => (income.serviceIds || []).includes(s.id));
    }

    async addProductToIncome(incomeId: number, productId: number, quantity: number): Promise<void> {
        throw new Error('IncomeProduct table not implemented in local data yet');
    }

    async removeProductFromIncome(incomeId: number, productId: number): Promise<void> {
        throw new Error('IncomeProduct table not implemented in local data yet');
    }

    async getIncomeProducts(incomeId: number): Promise<any[]> {
        return [];
    }

    async getExpensesByCategory(categoryId: number): Promise<Expense[]> {
        return this.getData().expenses.filter(e => e.categoryId === categoryId);
    }
    async getReviews(salonId: number, filters?: ReviewFilters): Promise<Review[]> {
        let reviews = this.getData().reviews.filter(r => r.salonId === salonId);
        if (filters?.workerId) reviews = reviews.filter(r => r.workerId === filters.workerId);
        if (filters?.clientId) reviews = reviews.filter(r => r.clientId === filters.clientId);
        if (filters?.isApproved !== undefined) reviews = reviews.filter(r => r.isApproved === filters.isApproved);
        return reviews;
    }

    async getReview(id: number): Promise<Review | null> {
        return this.getData().reviews.find(r => r.id === id) || null;
    }

    async getReviewsByWorker(workerId: number): Promise<Review[]> {
        return this.getData().reviews.filter(r => r.workerId === workerId);
    }

    async getReviewsByClient(clientId: number): Promise<Review[]> {
        return this.getData().reviews.filter(r => r.clientId === clientId);
    }

    async createReview(data: Omit<Review, 'id' | 'createdAt' | 'updatedAt'>): Promise<Review> {
        const allData = this.getData();
        const id = this.generateId(allData.reviews);
        const newReview: Review = {
            ...data,
            id,
            createdAt: new Date(),
            updatedAt: new Date()
        };
        allData.reviews.push(newReview);
        this.saveData(allData);
        return newReview;
    }

    async updateReview(id: number, data: Partial<Review>): Promise<Review> {
        const allData = this.getData();
        const index = allData.reviews.findIndex(r => r.id === id);
        if (index === -1) throw new Error(`Review ${id} not found`);
        allData.reviews[index] = { ...allData.reviews[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.reviews[index];
    }

    async deleteReview(id: number): Promise<void> {
        const allData = this.getData();
        allData.reviews = allData.reviews.filter(r => r.id !== id);
        this.saveData(allData);
    }

    async approveReview(id: number): Promise<Review> {
        return this.updateReview(id, { isApproved: true });
    }

    async getPromoCodes(salonId: number): Promise<PromoCode[]> {
        return this.getData().promoCodes.filter(p => p.salonId === salonId);
    }

    async getPromoCode(id: number): Promise<PromoCode | null> {
        return this.getData().promoCodes.find(p => p.id === id) || null;
    }

    async getPromoCodeByCode(salonId: number, code: string): Promise<PromoCode | null> {
        return this.getData().promoCodes.find(p => p.salonId === salonId && p.code === code) || null;
    }

    async createPromoCode(data: Omit<PromoCode, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<PromoCode> {
        const allData = this.getData();
        const id = this.generateId(allData.promoCodes);
        const newCode: PromoCode = {
            ...data,
            id,
            createdBy: 'local',
            updatedBy: 'local',
            createdAt: new Date(),
            updatedAt: new Date()
        };
        allData.promoCodes.push(newCode);
        this.saveData(allData);
        return newCode;
    }

    async updatePromoCode(id: number, data: Partial<PromoCode>): Promise<PromoCode> {
        const allData = this.getData();
        const index = allData.promoCodes.findIndex(p => p.id === id);
        if (index === -1) throw new Error(`PromoCode ${id} not found`);
        allData.promoCodes[index] = { ...allData.promoCodes[index], ...data, updatedAt: new Date() };
        this.saveData(allData);
        return allData.promoCodes[index];
    }

    async deletePromoCode(id: number): Promise<void> {
        const allData = this.getData();
        allData.promoCodes = allData.promoCodes.filter(p => p.id !== id);
        this.saveData(allData);
    }

    async incrementPromoCodeUsage(id: number): Promise<void> {
        const code = await this.getPromoCode(id);
        if (code) await this.updatePromoCode(id, { usageCount: (code.usageCount || 0) + 1 });
    }

    async getInteractionHistory(entityType: string, entityId: number): Promise<InteractionHistory[]> {
        return this.getData().interactionHistory
            .filter(h => h.entityType === entityType && h.entityId === entityId)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    async createInteractionHistory(data: any): Promise<InteractionHistory> {
        const allData = this.getData();
        const history: InteractionHistory = {
            ...data,
            id: Date.now(),
            timestamp: new Date()
        };
        allData.interactionHistory.push(history);
        this.saveData(allData);
        return history;
    }

    async getComments(entityType: string, entityId: number): Promise<SalonComment[]> {
        return this.getData().comments
            .filter(c => c.entityType === entityType && c.entityId === entityId)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    async createComment(data: any): Promise<SalonComment> {
        const allData = this.getData();
        const comment: SalonComment = {
            ...data,
            id: Date.now(),
            timestamp: new Date()
        };
        allData.comments.push(comment);
        this.saveData(allData);
        return comment;
    }

    async deleteComment(id: number): Promise<void> {
        const allData = this.getData();
        allData.comments = allData.comments.filter(c => c.id !== id);
        this.saveData(allData);
    }

    // ============================================
    // PAYROLL / SALARY PAYMENTS
    // ============================================

    async getSalaryPayments(salonId: number, filters?: PayrollFilters): Promise<SalaryPayment[]> {
        const data = this.getData();
        let payments = (data.salaryPayments || []).filter(p => p.salonId === salonId);
        if (filters?.workerId) payments = payments.filter(p => p.workerId === filters.workerId);
        if (filters?.status) payments = payments.filter(p => p.status === filters.status);
        if (filters?.month) payments = payments.filter(p => p.paymentMonth === filters.month);
        return payments.sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || ''));
    }

    async getSalaryPayment(id: number): Promise<SalaryPayment | null> {
        const data = this.getData();
        return (data.salaryPayments || []).find(p => p.id === id) || null;
    }

    async getSalaryPaymentsByWorker(workerId: number, limit: number = 20): Promise<SalaryPayment[]> {
        const data = this.getData();
        return (data.salaryPayments || [])
            .filter(p => p.workerId === workerId)
            .sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || ''))
            .slice(0, limit);
    }

    async getSalaryPaymentsByMonth(salonId: number, month: string): Promise<SalaryPayment[]> {
        const data = this.getData();
        return (data.salaryPayments || []).filter(p => p.salonId === salonId && p.paymentMonth === month);
    }

    async getSalaryPaymentsByStatus(salonId: number, status: string): Promise<SalaryPayment[]> {
        const data = this.getData();
        return (data.salaryPayments || []).filter(p => p.salonId === salonId && p.status === status);
    }

    async createSalaryPayment(paymentData: Omit<SalaryPayment, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalaryPayment> {
        const data = this.getData();
        if (!data.salaryPayments) data.salaryPayments = [];
        const newPayment: SalaryPayment = {
            ...paymentData,
            id: Date.now(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        data.salaryPayments.push(newPayment);
        this.saveData(data);
        return newPayment;
    }

    async updateSalaryPayment(id: number, updates: Partial<SalaryPayment>): Promise<SalaryPayment> {
        const data = this.getData();
        const index = (data.salaryPayments || []).findIndex(p => p.id === id);
        if (index === -1) throw new Error('Payment not found');
        data.salaryPayments[index] = { ...data.salaryPayments[index], ...updates, updatedAt: new Date().toISOString() };
        this.saveData(data);
        return data.salaryPayments[index];
    }

    async updateSalaryPaymentStatus(id: number, status: string, userId: number, reason?: string): Promise<void> {
        const data = this.getData();
        const index = (data.salaryPayments || []).findIndex(p => p.id === id);
        if (index === -1) throw new Error('Payment not found');
        const prevStatus = data.salaryPayments[index].status;
        data.salaryPayments[index].status = status as SalaryPayment['status'];
        data.salaryPayments[index].lastStatusChangedBy = userId;
        data.salaryPayments[index].lastStatusChangeAt = new Date().toISOString();
        if (reason) data.salaryPayments[index].notes = reason;
        // Add history entry
        if (!data.paymentStatusHistory) data.paymentStatusHistory = [];
        data.paymentStatusHistory.push({
            id: Date.now(),
            paymentId: id,
            previousStatus: prevStatus,
            newStatus: status,
            changedBy: userId,
            changedAt: new Date().toISOString(),
            reason: reason,
        } as PaymentStatusHistory);
        this.saveData(data);
    }

    async deleteSalaryPayment(id: number): Promise<void> {
        const data = this.getData();
        data.salaryPayments = (data.salaryPayments || []).filter(p => p.id !== id);
        this.saveData(data);
    }

    async getPaymentStatusHistory(paymentId: number): Promise<PaymentStatusHistory[]> {
        const data = this.getData();
        return (data.paymentStatusHistory || [])
            .filter(h => h.paymentId === paymentId)
            .sort((a, b) => (b.changedAt || '').localeCompare(a.changedAt || ''));
    }

    async getPaymentStatusHistoryBulk(paymentIds: number[]): Promise<PaymentStatusHistory[]> {
        const data = this.getData();
        return (data.paymentStatusHistory || [])
            .filter(h => paymentIds.includes(h.paymentId))
            .sort((a, b) => (b.changedAt || '').localeCompare(a.changedAt || ''));
    }

    async createPaymentStatusHistory(historyData: Omit<PaymentStatusHistory, 'id'>): Promise<PaymentStatusHistory> {
        const data = this.getData();
        if (!data.paymentStatusHistory) data.paymentStatusHistory = [];
        const newHistory: PaymentStatusHistory = {
            ...historyData,
            id: Date.now(),
        };
        data.paymentStatusHistory.push(newHistory);
        this.saveData(data);
        return newHistory;
    }

    async initialize(): Promise<void> {
        // Ensure storage exists
        this.getData();
    }

    async cleanup(): Promise<void> {
        if (typeof window === 'undefined') return;
        localStorage.removeItem(STORAGE_KEY);
    }

    // ============================================
    // UTILS / TOKENS
    // ============================================
    async createOneTimeToken(type: string, payload: any, expiresInMinutes: number = 60): Promise<string | null> {
        const allData = this.getData();
        const id = crypto.randomUUID(); // Use native crypto UUID
        const expiresAt = new Date(Date.now() + expiresInMinutes * 60000).toISOString();

        const token = {
            id,
            type,
            payload,
            expires_at: expiresAt,
            used_at: null,
            created_at: new Date().toISOString()
        };

        allData.tokens.push(token);
        this.saveData(allData);
        return id;
    }

    async consumeOneTimeToken(tokenId: string): Promise<any | null> {
        const allData = this.getData();
        const tokenIndex = allData.tokens.findIndex(t => t.id === tokenId);

        if (tokenIndex === -1) return null;

        const token = allData.tokens[tokenIndex];

        // Check expiration
        if (new Date(token.expires_at) < new Date()) {
            console.warn('Token expired');
            return null;
        }

        // Check if used
        if (token.used_at) {
            console.warn('Token already used');
            return null;
        }

        // Mark as used
        allData.tokens[tokenIndex].used_at = new Date().toISOString();
        this.saveData(allData);

        return token.payload;
    }

    // ============================================
    // REFERRALS (stubs for local provider)
    // ============================================
    async getReferralSettings(): Promise<ReferralSettings | null> { return null; }
    async upsertReferralSettings(salonId: number, data: Partial<ReferralSettings>): Promise<ReferralSettings> {
        return { id: 1, salonId, isActive: false, referrerRewardType: 'percentage', referrerRewardValue: 10, referredRewardType: 'percentage', referredRewardValue: 10, maxReferralsPerClient: null, rewardExpiryDays: 90, createdAt: new Date(), updatedAt: new Date(), ...data } as ReferralSettings;
    }
    async getReferrals(): Promise<Referral[]> { return []; }
    async getReferral(): Promise<Referral | null> { return null; }
    async getReferralsByReferrer(): Promise<Referral[]> { return []; }
    async getReferralByReferred(): Promise<Referral | null> { return null; }
    async createReferral(data: Omit<Referral, 'id' | 'createdAt' | 'updatedAt'>): Promise<Referral> {
        return { id: Date.now(), ...data, createdAt: new Date(), updatedAt: new Date() } as Referral;
    }
    async updateReferral(id: number, data: Partial<Referral>): Promise<Referral> {
        return { id, salonId: 0, referrerClientId: 0, referredClientId: 0, referralCode: '', status: 'pending', referrerPromoCodeId: null, referredPromoCodeId: null, referrerRewardUsed: false, referredRewardUsed: false, completedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data } as Referral;
    }
    async getClientByReferralCode(): Promise<Client | null> { return null; }
}
