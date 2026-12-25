/**
 * SUPABASE PROVIDER
 * 
 * Complete implementation of IDataProvider for Supabase
 * Supports multi-tenant, pagination, filters, and relations
 */

import { supabase, isSupabaseConfigured } from '@/lib/supabase/client';
import type { IDataProvider } from '@/lib/providers/types';
import { normalizeUnavailablePeriods } from '@/lib/domain/rules/serviceAvailabilityRules';
import type {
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
    // Referrals
    ReferralSettings, Referral,
    // Audit
    InteractionHistory, SalonComment,
    PaginationParams, PaginatedResponse,
    // Payroll
    SalaryPayment, PaymentStatusHistory, PaymentStatus, PayrollFilters,
    WaitlistEntry, WaitlistEntryCreateData,
    WorkerTimeOff, WorkerTimeOffCreateData, TimeOffFilters
} from '@/types/index';

/** Row shapes of the add-on tables (snake_case, as returned by Supabase) */
interface ServiceAddonRow {
    id: number;
    salon_id: number;
    name: string;
    description: string | null;
    extra_price: number | string | null;
    extra_duration: number | null;
    display_order: number | null;
    is_active: boolean | null;
    created_at: string;
    updated_at: string;
    created_by: string;
    updated_by: string;
}

interface BookingAddonRow {
    booking_id: number;
    addon_id: number;
    name: string;
    price_snapshot: number | string | null;
    duration_snapshot: number | null;
}

interface BookingWorkerRow {
    worker_id: number;
    is_primary?: boolean | null;
    share_pct?: number | string | null;
}

/** Revenue split stored on the team rows; undefined unless every stylist of a shared booking has a share */
const workerSharesFromRows = (rows: BookingWorkerRow[] | null | undefined): BookingWorkerShare[] | undefined => {
    if (!rows || rows.length < 2) return undefined;
    if (rows.some(row => row.share_pct === null || row.share_pct === undefined)) return undefined;
    return rows.map(row => ({ workerId: row.worker_id, percentage: Number(row.share_pct) }));
};

interface TimeOffRow {
    id: number;
    salon_id: number;
    worker_id: number;
    start_date: string;
    end_date: string;
    reason: string | null;
    status: WorkerTimeOff['status'];
    decision_note: string | null;
    created_by: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

interface WaitlistRow {
    id: number;
    salon_id: number;
    client_id: number | null;
    client_name: string;
    client_phone: string;
    client_email: string | null;
    preferred_date: string;
    worker_id: number | null;
    service_ids: number[] | null;
    addon_ids: number[] | null;
    duration: number | null;
    total_price: number | string | null;
    notes: string | null;
    status: WaitlistEntry['status'];
    booking_id: number | null;
    created_by: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

export class SupabaseProvider implements IDataProvider {
    readonly mode = 'demo-supabase' as const;
    readonly isDemo = true;

    constructor() {
        if (!isSupabaseConfigured()) {
            console.warn('⚠️ Supabase not configured properly');
        }
    }

    // ============================================
    // USERS
    // ============================================

    async getUsers(): Promise<User[]> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch users: ${error.message}`);
        return (data || []).map(this.mapUserFromDB);
    }

    async getUser(id: number): Promise<User | null> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapUserFromDB(data) : null;
    }

    async getUserByEmail(email: string): Promise<User | null> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('email', email)
            .single();

        if (error) return null;
        return data ? this.mapUserFromDB(data) : null;
    }

    async getUserByCode(userCode: string): Promise<User | null> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('user_code', userCode)
            .single();

        if (error) return null;
        return data ? this.mapUserFromDB(data) : null;
    }

    async getUserByAuthId(authId: string): Promise<User | null> {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('auth_id', authId)
            .single();

        if (error) return null;
        return data ? this.mapUserFromDB(data) : null;
    }

    async createUser(data: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User> {
        const { data: created, error } = await supabase
            .from('users')
            .insert([this.mapUserToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create user: ${error.message}`);
        return this.mapUserFromDB(created);
    }

    async updateUser(id: number, data: Partial<User>): Promise<User> {
        const { data: updated, error } = await supabase
            .from('users')
            .update(this.mapUserToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update user: ${error.message}`);
        return this.mapUserFromDB(updated);
    }

    async deleteUser(id: number): Promise<void> {
        const { error } = await supabase
            .from('users')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete user: ${error.message}`);
    }

    // ============================================
    // SALONS
    // ============================================

    async getSalons(): Promise<Salon[]> {
        try {
            const { data, error } = await supabase
                .from('salons')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) {
                console.warn(`Supabase: Failed to fetch salons (${error.message}). Fallback to empty list.`);
                return [];
            }
            return (data || []).map(this.mapSalonFromDB);
        } catch (err) {
            console.error("Supabase connection error in getSalons:", err);
            return [];
        }
    }

    async getSalon(id: number): Promise<Salon | null> {
        const { data, error } = await supabase
            .from('salons')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapSalonFromDB(data) : null;
    }

    async getSalonBySlug(slug: string): Promise<Salon | null> {
        const { data, error } = await supabase
            .from('salons')
            .select('*')
            .eq('slug', slug)
            .single();

        if (error) return null;
        return data ? this.mapSalonFromDB(data) : null;
    }

    async createSalon(data: Omit<Salon, 'id' | 'createdAt' | 'updatedAt'>): Promise<Salon> {
        const { data: created, error } = await supabase
            .from('salons')
            .insert([this.mapSalonToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create salon: ${error.message}`);
        return this.mapSalonFromDB(created);
    }

    async updateSalon(id: number, data: Partial<Salon>): Promise<Salon> {
        const { data: updated, error } = await supabase
            .from('salons')
            .update(this.mapSalonToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update salon: ${error.message}`);
        return this.mapSalonFromDB(updated);
    }

    async deleteSalon(id: number): Promise<void> {
        const { error } = await supabase
            .from('salons')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete salon: ${error.message}`);
    }

    // User-Salon Junction
    async getUserSalons(userId: number): Promise<UserSalon[]> {
        const { data, error } = await supabase
            .from('user_salons')
            .select('*')
            .eq('user_id', userId)
            .eq('is_active', true);

        if (error) throw new Error(`Failed to fetch user salons: ${error.message}`);
        return (data || []).map(this.mapUserSalonFromDB);
    }

    async getSalonUsers(salonId: number): Promise<UserSalon[]> {
        const { data, error } = await supabase
            .from('user_salons')
            .select('*')
            .eq('salon_id', salonId)
            .eq('is_active', true);

        if (error) throw new Error(`Failed to fetch salon users: ${error.message}`);
        return (data || []).map(this.mapUserSalonFromDB);
    }

    async addUserToSalon(userId: number, salonId: number, roleInSalon: 'Manager' | 'Worker'): Promise<UserSalon> {
        const { data, error } = await supabase
            .from('user_salons')
            .insert([{
                user_id: userId,
                salon_id: salonId,
                role_in_salon: roleInSalon,
                is_active: true
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to add user to salon: ${error.message}`);
        return this.mapUserSalonFromDB(data);
    }

    async removeUserFromSalon(userId: number, salonId: number): Promise<void> {
        const { error } = await supabase
            .from('user_salons')
            .delete()
            .eq('user_id', userId)
            .eq('salon_id', salonId);

        if (error) throw new Error(`Failed to remove user from salon: ${error.message}`);
    }

    // Salon Settings
    async getSalonSettings(salonId: number): Promise<SalonSettings | null> {
        const { data, error } = await supabase
            .from('salon_settings')
            .select('*')
            .eq('salon_id', salonId)
            .single();

        if (error) return null;
        return data ? this.mapSalonSettingsFromDB(data) : null;
    }

    async updateSalonSettings(salonId: number, data: Partial<SalonSettings>): Promise<SalonSettings> {
        const { data: upserted, error } = await supabase
            .from('salon_settings')
            .upsert(
                { salon_id: salonId, ...this.mapSalonSettingsToDB(data) },
                { onConflict: 'salon_id' }
            )
            .select()
            .single();

        if (error) throw new Error(`Failed to update salon settings: ${error.message}`);
        return this.mapSalonSettingsFromDB(upserted);
    }

    // Salon Stats (from view)
    // Salon Stats (Manual Calculation from raw tables)
    async getSalonStats(salonId: number): Promise<SalonStats> {
        if (!salonId || isNaN(salonId)) {
            console.warn("getSalonStats called with invalid salonId:", salonId);
            return {
                salonId: 0, salonName: "N/A", totalWorkers: 0, totalClients: 0,
                totalBookings: 0, completedBookings: 0, totalRevenue: 0,
                monthRevenue: 0, totalExpenses: 0, monthExpenses: 0, newClients: 0
            };
        }

        try {
            const now = new Date();
            const startOfMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
            const startOfYearStr = `${now.getFullYear()}-01-01`;

            // Parallel queries for performance
            const [
                salonRes,
                workersCount,
                clientsCount,
                bookingsCount,
                completedBookingsCount,
                revenueData,
                monthRevenueData,
                expensesData,
                monthExpensesData,
                newClientsCount
            ] = await Promise.all([
                this.getSalon(salonId),
                supabase.from('workers').select('id', { count: 'exact', head: true }).eq('salon_id', salonId).eq('is_active', true),
                supabase.from('clients').select('id', { count: 'exact', head: true }).eq('salon_id', salonId).eq('is_active', true),
                supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('salon_id', salonId),
                supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('salon_id', salonId).eq('status', 'Finished'),
                supabase.from('incomes').select('final_amount').eq('salon_id', salonId).eq('status', 'Validated'),
                supabase.from('incomes').select('final_amount').eq('salon_id', salonId).eq('status', 'Validated').gte('date', startOfMonthStr),
                supabase.from('expenses').select('amount').eq('salon_id', salonId),
                supabase.from('expenses').select('amount').eq('salon_id', salonId).gte('date', startOfMonthStr),
                supabase.from('clients').select('id', { count: 'exact', head: true }).eq('salon_id', salonId).gte('created_at', startOfMonthStr)
            ]);

            // Calculate Sums
            const totalRevenue = (revenueData.data || []).reduce((sum: number, item: any) => sum + (item.final_amount || 0), 0);
            const monthRevenue = (monthRevenueData.data || []).reduce((sum: number, item: any) => sum + (item.final_amount || 0), 0);
            const totalExpenses = (expensesData.data || []).reduce((sum: number, item: any) => sum + (item.amount || 0), 0);
            const monthExpenses = (monthExpensesData.data || []).reduce((sum: number, item: any) => sum + (item.amount || 0), 0);

            return {
                salonId,
                salonName: salonRes?.name || "N/A",
                totalWorkers: workersCount.count || 0,
                totalClients: clientsCount.count || 0,
                totalBookings: bookingsCount.count || 0,
                completedBookings: completedBookingsCount.count || 0,
                totalRevenue,
                monthRevenue,
                totalExpenses,
                monthExpenses,
                newClients: newClientsCount.count || 0
            };
        } catch (err) {
            console.error("Supabase manual stats error:", err);
            return {
                salonId,
                salonName: "Error",
                totalWorkers: 0,
                totalClients: 0,
                totalBookings: 0,
                completedBookings: 0,
                totalRevenue: 0,
                monthRevenue: 0,
                totalExpenses: 0,
                monthExpenses: 0,
                newClients: 0
            };
        }
    }

    async getDashboardAnalytics(salonId: number): Promise<DashboardAnalytics> {
        try {
            // 1. Fetch Incomes for Revenue Trend (last 6 months)
            const now = new Date();
            const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
            const startDateStr = sixMonthsAgo.toISOString().split('T')[0];

            const { data: incomes, error: revError } = await supabase
                .from('incomes')
                .select('date, final_amount')
                .eq('salon_id', salonId)
                .in('status', ['Validated', 'Closed'])
                .gte('date', startDateStr);

            // 2. Fetch Expenses for distribution
            // We'll aggregate this in JS for flexibility
            const { data: expenses, error: expError } = await supabase
                .from('expenses')
                .select('amount, category_id, category:expense_categories(name, color)')
                .eq('salon_id', salonId);

            if (revError || expError) {
                console.warn("Analytics fetch error, returning empty trend");
                return { revenueTrend: [], expenseDistribution: [] };
            }

            // Aggregate incomes by month
            const monthMap = new Map<string, number>();
            for (let i = 5; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                const monthKey = d.toISOString().substring(0, 7); // YYYY-MM
                monthMap.set(monthKey, 0);
            }

            (incomes || []).forEach((inc: any) => {
                if (!inc.date) return;
                const monthKey = inc.date.substring(0, 7);
                if (monthMap.has(monthKey)) {
                    monthMap.set(monthKey, monthMap.get(monthKey)! + Number(inc.final_amount || 0));
                }
            });

            const revenueTrend = Array.from(monthMap.entries()).map(([monthKey, revenue]) => ({
                name: new Date(monthKey + '-01').toLocaleDateString('en-US', { month: 'short' }),
                value: revenue
            }));

            // Aggregate expenses by category
            const distributionMap = new Map<string, { key: string, value: number, color: string }>();

            (expenses || []).forEach((exp: any) => {
                const catName = exp.category?.name || 'Uncategorized';
                const catColor = exp.category?.color || '#cbd5e1';
                const current = distributionMap.get(catName) || { key: catName, value: 0, color: catColor };
                distributionMap.set(catName, {
                    ...current,
                    value: current.value + Number(exp.amount)
                });
            });

            return {
                revenueTrend,
                expenseDistribution: Array.from(distributionMap.values())
            };
        } catch (err) {
            console.error("Dashboard Analytics Error:", err);
            return {
                revenueTrend: [],
                expenseDistribution: []
            };
        }
    }

    // ============================================
    // WORKERS
    // ============================================

    async getWorkers(salonId: number): Promise<SalonWorker[]> {
        if (isNaN(salonId)) {
            console.warn("getWorkers called with NaN salonId");
            return [];
        }

        const { data, error } = await supabase
            .from('workers')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch workers: ${error.message}`);
        return (data || []).map(this.mapWorkerFromDB);
    }

    async getWorker(id: number): Promise<SalonWorker | null> {
        const { data, error } = await supabase
            .from('workers')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapWorkerFromDB(data) : null;
    }

    async getWorkerStats(id: number): Promise<WorkerStats | null> {
        if (isNaN(id) || id <= 0) return null;

        try {
            const worker = await this.getWorker(id);
            if (!worker) return null;

            const now = new Date();
            const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const startOfMonthStr = startOfMonth.toISOString().split('T')[0];
            const startOfYearStr = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0];

            // Bookings Counts
            const bookingsCount = await supabase.from('booking_workers').select('booking_id', { count: 'exact', head: true }).eq('worker_id', id);

            // Revenue from Shares (Gross CA vs Commission)
            // We look at income_worker_shares to get 'monthCommission'
            // AND we look at incomes to get total generated revenue ('monthRevenue')
            // NOTE: monthRevenue for a worker is the sum of (income.amount) where the worker participated,
            // divided by number of workers if multi-worker? OR sum of their specific share if they are linked to specific services.
            // Simplest for now: CA = Sum of the Income.amount they are part of.

            const { data: sharesData } = await supabase
                .from('income_worker_shares')
                .select(`
                amount,
                percentage,
                tips,
                created_at,
                incomes (
                    id,
                    amount,
                    final_amount,
                    tips,
                    status,
                    date
                )
            `)
                .eq('worker_id', id);

            const allShares = (sharesData || []).map((s: any) => ({
                ...s,
                income: s.incomes // Compatibility with previous mapping
            }));
            const validatedShares = allShares.filter((s: any) => s.income?.status === 'Validated');

            // CA generated by the worker (Portion of final_amount)
            const totalRevenue = validatedShares.reduce((sum: number, s: any) => sum + (s.amount || 0), 0);
            const monthRevenue = validatedShares
                .filter((s: any) => s.income?.date && s.income.date >= startOfMonthStr)
                .reduce((sum: number, s: any) => sum + (s.amount || 0), 0);
            const yearRevenue = validatedShares
                .filter((s: any) => s.income?.date && s.income.date >= startOfYearStr)
                .reduce((sum: number, s: any) => sum + (s.amount || 0), 0);

            // Commission based on worker's sharingKey
            const sharingRate = (worker.sharingKey || 50) / 100;
            const monthCommission = monthRevenue * sharingRate;

            const monthTips = validatedShares
                .filter((s: any) => s.income?.date && s.income.date >= startOfMonthStr)
                .reduce((sum: number, s: any) => sum + (s.tips || 0), 0);

            // Reviews
            const { data: reviews } = await supabase
                .from('reviews')
                .select('rating')
                .eq('worker_id', id);

            const totalReviews = reviews?.length || 0;
            const avgRating = totalReviews > 0
                ? (reviews!.reduce((sum: number, r: any) => sum + r.rating, 0) / totalReviews)
                : 0;

            return {
                workerId: id,
                salonId: worker.salonId,
                name: worker.name,
                totalBookings: bookingsCount.count || 0,
                totalClients: 0, // Requires complex join
                completedBookings: 0, // Requires complex join
                totalRevenue,
                monthRevenue,
                yearRevenue,
                monthCommission,
                monthTips,
                avgRating,
                totalReviews
            };
        } catch (err) {
            console.error("Worker stats manual calc error:", err);
            return null;
        }
    }

    async createWorker(data: Omit<SalonWorker, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalonWorker> {
        const dbWorker = {
            salon_id: data.salonId,
            user_id: data.userId,
            name: data.name,
            email: data.email,
            phone: data.phone,
            avatar_url: data.avatarUrl,
            color: data.color,
            status: data.status,
            sharing_key: data.sharingKey,
            bio: data.bio,
            specialties: data.specialties,
            first_name: data.firstName,
            last_name: data.lastName,
            address: data.address,
            city: data.city,
            postal_code: data.postalCode,
            birth_date: data.birthDate,
            gender: data.gender,
            employee_role: data.employeeRole,
            contract_type: data.contractType,
            hire_date: data.hireDate,
            contract_end_date: data.contractEndDate,
            base_salary: data.baseSalary,
            experience_level: data.experienceLevel,
            weekly_schedule: data.weeklySchedule,
            is_active: data.isActive ?? true
        };

        const { data: created, error } = await supabase
            .from('workers')
            .insert([dbWorker])
            .select()
            .single();

        if (error) throw new Error(`Failed to create worker: ${error.message}`);
        return this.mapWorkerFromDB(created);
    }

    async updateWorker(id: number, data: Partial<SalonWorker>): Promise<SalonWorker> {
        const dbWorker: any = {};
        if (data.salonId !== undefined) dbWorker.salon_id = data.salonId;
        if (data.userId !== undefined) dbWorker.user_id = data.userId;
        if (data.name !== undefined) dbWorker.name = data.name;
        if (data.email !== undefined) dbWorker.email = data.email;
        if (data.phone !== undefined) dbWorker.phone = data.phone;
        if (data.avatarUrl !== undefined) dbWorker.avatar_url = data.avatarUrl;
        if (data.color !== undefined) dbWorker.color = data.color;
        if (data.status !== undefined) dbWorker.status = data.status;
        if (data.sharingKey !== undefined) dbWorker.sharing_key = data.sharingKey;
        if (data.bio !== undefined) dbWorker.bio = data.bio;
        if (data.specialties !== undefined) dbWorker.specialties = data.specialties;
        if (data.firstName !== undefined) dbWorker.first_name = data.firstName;
        if (data.lastName !== undefined) dbWorker.last_name = data.lastName;
        if (data.address !== undefined) dbWorker.address = data.address;
        if (data.city !== undefined) dbWorker.city = data.city;
        if (data.postalCode !== undefined) dbWorker.postal_code = data.postalCode;
        if (data.birthDate !== undefined) dbWorker.birth_date = data.birthDate;
        if (data.gender !== undefined) dbWorker.gender = data.gender;
        if (data.employeeRole !== undefined) dbWorker.employee_role = data.employeeRole;
        if (data.contractType !== undefined) dbWorker.contract_type = data.contractType;
        if (data.hireDate !== undefined) dbWorker.hire_date = data.hireDate;
        if (data.contractEndDate !== undefined) dbWorker.contract_end_date = data.contractEndDate;
        if (data.baseSalary !== undefined) dbWorker.base_salary = data.baseSalary;
        if (data.experienceLevel !== undefined) dbWorker.experience_level = data.experienceLevel;
        if (data.weeklySchedule !== undefined) dbWorker.weekly_schedule = data.weeklySchedule;
        if (data.isActive !== undefined) dbWorker.is_active = data.isActive;

        const { data: updated, error } = await supabase
            .from('workers')
            .update(dbWorker)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update worker: ${error.message}`);
        return this.mapWorkerFromDB(updated);
    }

    async deleteWorker(id: number): Promise<void> {
        const { error } = await supabase
            .from('workers')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete worker: ${error.message}`);
    }

    // ============================================
    // CLIENTS
    // ============================================

    async getClients(salonId: number): Promise<Client[]> {
        if (isNaN(salonId)) {
            console.warn("getClients called with NaN salonId");
            return [];
        }

        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch clients: ${error.message}`);
        return (data || []).map(this.mapClientFromDB);
    }

    async getClient(id: number): Promise<Client | null> {
        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapClientFromDB(data) : null;
    }

    async getClientByEmail(salonId: number, email: string): Promise<Client | null> {
        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .eq('salon_id', salonId)
            .eq('email', email)
            .single();

        if (error) return null;
        return data ? this.mapClientFromDB(data) : null;
    }

    async getClientByPhone(salonId: number, phone: string): Promise<Client | null> {
        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .eq('salon_id', salonId)
            .eq('phone', phone)
            .single();

        if (error) return null;
        return data ? this.mapClientFromDB(data) : null;
    }

    async getClientStats(id: number): Promise<ClientStats | null> {
        const { data, error } = await supabase
            .from('client_stats')
            .select('*')
            .eq('client_id', id)
            .single();

        if (error) return null;
        return data ? this.mapClientStatsFromDB(data) : null;
    }

    async getClientAnalytics(salonId: number): Promise<ClientAnalytics> {
        // For demo-supabase mode, we provide consistent mock stats
        // In a real production mode (not demo), we would call a RPC or aggregate
        if (this.isDemo) {
            const { clientTrendData, clientDistributionData, recentClientActivity } = require('../../mock/datas/clientData');
            return {
                trend: clientTrendData,
                distribution: clientDistributionData,
                recentActivity: recentClientActivity
            };
        }

        // Production implementation (fallback)
        return {
            trend: [],
            distribution: [],
            recentActivity: []
        };
    }

    async createClient(data: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>): Promise<Client> {
        const dbClient = {
            salon_id: data.salonId,
            user_id: data.userId,
            name: data.name,
            email: data.email,
            phone: data.phone,
            address: data.address,
            city: data.city,
            postal_code: data.postalCode,
            birth_date: data.birthDate,
            notes: data.notes,
            is_active: data.isActive ?? true
        };

        const { data: created, error } = await supabase
            .from('clients')
            .insert([dbClient])
            .select()
            .single();

        if (error) throw new Error(`Failed to create client: ${error.message}`);
        return this.mapClientFromDB(created);
    }

    async updateClient(id: number, data: Partial<Client>): Promise<Client> {
        const dbClient: any = {};
        if (data.salonId !== undefined) dbClient.salon_id = data.salonId;
        if (data.userId !== undefined) dbClient.user_id = data.userId;
        if (data.name !== undefined) dbClient.name = data.name;
        if (data.email !== undefined) dbClient.email = data.email;
        if (data.phone !== undefined) dbClient.phone = data.phone;
        if (data.address !== undefined) dbClient.address = data.address;
        if (data.city !== undefined) dbClient.city = data.city;
        if (data.postalCode !== undefined) dbClient.postal_code = data.postalCode;
        if (data.birthDate !== undefined) dbClient.birth_date = data.birthDate;
        if (data.notes !== undefined) dbClient.notes = data.notes;
        if (data.isActive !== undefined) dbClient.is_active = data.isActive;

        const { data: updated, error } = await supabase
            .from('clients')
            .update(dbClient)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update client: ${error.message}`);
        return this.mapClientFromDB(updated);
    }

    async deleteClient(id: number): Promise<void> {
        const { error } = await supabase
            .from('clients')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete client: ${error.message}`);
    }

    // ============================================
    // MAPPERS
    // ============================================

    private mapUserFromDB(db: any): User {
        return {
            id: db.id,
            authId: db.auth_id || undefined,
            userCode: db.user_code,
            email: db.email,
            firstName: db.first_name,
            lastName: db.last_name,
            phone: db.phone,
            role: db.role,
            isActive: db.is_active,
            emailVerifiedAt: db.email_verified_at ? new Date(db.email_verified_at) : undefined,
            lastLoginAt: db.last_login_at ? new Date(db.last_login_at) : undefined,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at)
        };
    }

    private mapUserToDB(user: Partial<User>): any {
        const db: any = {};
        if (user.authId !== undefined) db.auth_id = user.authId;
        if (user.userCode !== undefined) db.user_code = user.userCode;
        if (user.email !== undefined) db.email = user.email;
        if (user.firstName !== undefined) db.first_name = user.firstName;
        if (user.lastName !== undefined) db.last_name = user.lastName;
        if (user.phone !== undefined) db.phone = user.phone;
        if (user.role !== undefined) db.role = user.role;
        if (user.isActive !== undefined) db.is_active = user.isActive;
        return db;
    }

    private mapUserSalonFromDB(db: any): UserSalon {
        return {
            id: db.id,
            userId: db.user_id,
            salonId: db.salon_id,
            roleInSalon: db.role_in_salon,
            isActive: db.is_active,
            joinedAt: new Date(db.joined_at),
            createdAt: new Date(db.created_at)
        };
    }

    private mapSalonFromDB(db: any): Salon {
        return {
            id: db.id,
            name: db.name,
            slug: db.slug,
            address: db.address,
            city: db.city,
            postalCode: db.postal_code,
            country: db.country,
            phone: db.phone,
            email: db.email,
            website: db.website,
            logoUrl: db.logo_url,
            timezone: db.timezone,
            currency: db.currency,
            subscriptionPlan: db.subscription_plan,
            subscriptionStatus: db.subscription_status,
            subscriptionEndsAt: db.subscription_ends_at ? new Date(db.subscription_ends_at) : undefined,
            isActive: db.is_active,
            mode: db.mode,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapSalonToDB(salon: Partial<Salon>): any {
        const db: any = {};
        if (salon.name !== undefined) db.name = salon.name;
        if (salon.slug !== undefined) db.slug = salon.slug;
        if (salon.address !== undefined) db.address = salon.address;
        if (salon.city !== undefined) db.city = salon.city;
        if (salon.postalCode !== undefined) db.postal_code = salon.postalCode;
        if (salon.country !== undefined) db.country = salon.country;
        if (salon.phone !== undefined) db.phone = salon.phone;
        if (salon.email !== undefined) db.email = salon.email;
        if (salon.website !== undefined) db.website = salon.website;
        if (salon.logoUrl !== undefined) db.logo_url = salon.logoUrl;
        if (salon.timezone !== undefined) db.timezone = salon.timezone;
        if (salon.currency !== undefined) db.currency = salon.currency;
        if (salon.subscriptionPlan !== undefined) db.subscription_plan = salon.subscriptionPlan;
        if (salon.subscriptionStatus !== undefined) db.subscription_status = salon.subscriptionStatus;
        if (salon.isActive !== undefined) db.is_active = salon.isActive;
        if (salon.mode !== undefined) db.mode = salon.mode;
        if (salon.createdBy !== undefined) db.created_by = salon.createdBy;
        if (salon.updatedBy !== undefined) db.updated_by = salon.updatedBy;
        return db;
    }

    private mapSalonSettingsFromDB(db: any): SalonSettings {
        return {
            id: db.id,
            salonId: db.salon_id,
            allowOnlineBooking: db.allow_online_booking,
            bookingAdvanceDays: db.booking_advance_days,
            bookingSlotDuration: db.booking_slot_duration,
            requireClientApproval: db.require_client_approval,
            sendEmailConfirmations: db.send_email_confirmations,
            sendSmsReminders: db.send_sms_reminders,
            tipsEnabled: db.tips_enabled,
            tipsDistributionRule: db.tips_distribution_rule,
            tipsCustomPercentage: db.tips_custom_percentage,
            defaultWorkerSharePct: db.default_worker_share_pct,
            vatRate: db.vat_rate,
            openingHours: db.opening_hours || [],
            customPermissions: db.custom_permissions || null,
            emailConfig: db.email_config || null,
            depositType: db.deposit_type || 'none',
            depositValue: Number(db.deposit_value) || 0,
            bookingTerms: Array.isArray(db.booking_terms) ? db.booking_terms : [],
            managersCanViewFinances: db.managers_can_view_finances !== false,
            cancellationHours: db.cancellation_hours === null || db.cancellation_hours === undefined ? 24 : Number(db.cancellation_hours),
            reminderHoursBefore: db.reminder_hours_before === null || db.reminder_hours_before === undefined ? 24 : Number(db.reminder_hours_before),
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at)
        };
    }

    private mapSalonSettingsToDB(settings: Partial<SalonSettings>): any {
        const db: any = {};
        if (settings.allowOnlineBooking !== undefined) db.allow_online_booking = settings.allowOnlineBooking;
        if (settings.bookingAdvanceDays !== undefined) db.booking_advance_days = settings.bookingAdvanceDays;
        if (settings.bookingSlotDuration !== undefined) db.booking_slot_duration = settings.bookingSlotDuration;
        if (settings.requireClientApproval !== undefined) db.require_client_approval = settings.requireClientApproval;
        if (settings.sendEmailConfirmations !== undefined) db.send_email_confirmations = settings.sendEmailConfirmations;
        if (settings.sendSmsReminders !== undefined) db.send_sms_reminders = settings.sendSmsReminders;
        if (settings.tipsEnabled !== undefined) db.tips_enabled = settings.tipsEnabled;
        if (settings.tipsDistributionRule !== undefined) db.tips_distribution_rule = settings.tipsDistributionRule;
        if (settings.tipsCustomPercentage !== undefined) db.tips_custom_percentage = settings.tipsCustomPercentage;
        if (settings.defaultWorkerSharePct !== undefined) db.default_worker_share_pct = settings.defaultWorkerSharePct;
        if (settings.vatRate !== undefined) db.vat_rate = settings.vatRate;
        if (settings.openingHours !== undefined) db.opening_hours = settings.openingHours;
        if (settings.customPermissions !== undefined) db.custom_permissions = settings.customPermissions;
        if (settings.emailConfig !== undefined) db.email_config = settings.emailConfig;
        if (settings.depositType !== undefined) db.deposit_type = settings.depositType;
        if (settings.depositValue !== undefined) db.deposit_value = settings.depositValue;
        if (settings.bookingTerms !== undefined) db.booking_terms = settings.bookingTerms;
        if (settings.managersCanViewFinances !== undefined) db.managers_can_view_finances = settings.managersCanViewFinances;
        if (settings.cancellationHours !== undefined) db.cancellation_hours = settings.cancellationHours;
        if (settings.reminderHoursBefore !== undefined) db.reminder_hours_before = settings.reminderHoursBefore;
        return db;
    }

    private mapSalonStatsFromDB(db: any): SalonStats {
        return {
            salonId: db.salon_id,
            salonName: db.salon_name,
            totalWorkers: db.total_workers || 0,
            totalClients: db.total_clients || 0,
            totalBookings: db.total_bookings || 0,
            completedBookings: db.completed_bookings || 0,
            totalRevenue: db.total_revenue || 0,
            monthRevenue: db.month_revenue || 0,
            totalExpenses: db.total_expenses || 0,
            monthExpenses: db.month_expenses || 0,
            newClients: 0 // Will be populated separately
        };
    }

    private mapWorkerFromDB(db: any): SalonWorker {
        return {
            id: db.id,
            salonId: db.salon_id,
            userId: db.user_id,
            name: db.name,
            email: db.email,
            phone: db.phone,
            avatarUrl: db.avatar_url,
            color: db.color,
            status: db.status,
            sharingKey: db.sharing_key,
            bio: db.bio,
            specialties: db.specialties || [],
            firstName: db.first_name,
            lastName: db.last_name,
            address: db.address,
            city: db.city,
            postalCode: db.postal_code,
            birthDate: db.birth_date,
            gender: db.gender,
            employeeRole: db.employee_role,
            contractType: db.contract_type,
            hireDate: db.hire_date,
            contractEndDate: db.contract_end_date,
            baseSalary: db.base_salary ? parseFloat(db.base_salary) : undefined,
            experienceLevel: db.experience_level,
            weeklySchedule: db.weekly_schedule,
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapWorkerToDB(worker: Partial<SalonWorker>): any {
        const db: any = {};
        if (worker.salonId !== undefined) db.salon_id = worker.salonId;
        if (worker.userId !== undefined) db.user_id = worker.userId;
        if (worker.name !== undefined) db.name = worker.name;
        if (worker.email !== undefined) db.email = worker.email;
        if (worker.phone !== undefined) db.phone = worker.phone;
        if (worker.avatarUrl !== undefined) db.avatar_url = worker.avatarUrl;
        if (worker.color !== undefined) db.color = worker.color;
        if (worker.status !== undefined) db.status = worker.status;
        if (worker.sharingKey !== undefined) db.sharing_key = worker.sharingKey;
        if (worker.bio !== undefined) db.bio = worker.bio;
        if (worker.specialties !== undefined) db.specialties = worker.specialties;
        if (worker.firstName !== undefined) db.first_name = worker.firstName;
        if (worker.lastName !== undefined) db.last_name = worker.lastName;
        if (worker.address !== undefined) db.address = worker.address;
        if (worker.city !== undefined) db.city = worker.city;
        if (worker.postalCode !== undefined) db.postal_code = worker.postalCode;
        if (worker.birthDate !== undefined) db.birth_date = worker.birthDate;
        if (worker.gender !== undefined) db.gender = worker.gender;
        if (worker.employeeRole !== undefined) db.employee_role = worker.employeeRole;
        if (worker.contractType !== undefined) db.contract_type = worker.contractType;
        if (worker.hireDate !== undefined) db.hire_date = worker.hireDate;
        if (worker.contractEndDate !== undefined) db.contract_end_date = worker.contractEndDate;
        if (worker.baseSalary !== undefined) db.base_salary = worker.baseSalary;
        if (worker.experienceLevel !== undefined) db.experience_level = worker.experienceLevel;
        if (worker.weeklySchedule !== undefined) db.weekly_schedule = worker.weeklySchedule;
        if (worker.isActive !== undefined) db.is_active = worker.isActive;
        if (worker.createdBy !== undefined) db.created_by = worker.createdBy;
        if (worker.updatedBy !== undefined) db.updated_by = worker.updatedBy;
        return db;
    }

    private mapWorkerStatsFromDB(db: any): WorkerStats {
        return {
            workerId: db.worker_id,
            salonId: db.salon_id,
            name: db.name,
            totalBookings: db.total_bookings || 0,
            totalClients: db.total_clients || 0,
            completedBookings: db.completed_bookings || 0,
            totalRevenue: db.total_revenue || 0,
            monthRevenue: db.month_revenue || 0,
            yearRevenue: db.year_revenue || 0,
            monthCommission: db.month_commission || 0,
            monthTips: db.month_tips || 0,
            avgRating: db.avg_rating || 0,
            totalReviews: db.total_reviews || 0
        };
    }

    private mapClientFromDB(db: any): Client {
        return {
            id: db.id,
            salonId: db.salon_id,
            userId: db.user_id,
            name: db.name,
            email: db.email,
            phone: db.phone,
            address: db.address,
            city: db.city,
            postalCode: db.postal_code,
            birthDate: db.birth_date,
            notes: db.notes,
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by,
            referralCode: db.referral_code,
            referredByClientId: db.referred_by_client_id
        };
    }

    private mapClientToDB(client: Partial<Client>): any {
        const db: any = {};
        if (client.salonId !== undefined) db.salon_id = client.salonId;
        if (client.userId !== undefined) db.user_id = client.userId;
        if (client.name !== undefined) db.name = client.name;
        if (client.email !== undefined) db.email = client.email;
        if (client.phone !== undefined) db.phone = client.phone;
        if (client.address !== undefined) db.address = client.address;
        if (client.city !== undefined) db.city = client.city;
        if (client.postalCode !== undefined) db.postal_code = client.postalCode;
        if (client.birthDate !== undefined) db.birth_date = client.birthDate;
        if (client.notes !== undefined) db.notes = client.notes;
        if (client.isActive !== undefined) db.is_active = client.isActive;
        if (client.createdBy !== undefined) db.created_by = client.createdBy;
        if (client.updatedBy !== undefined) db.updated_by = client.updatedBy;
        if (client.referralCode !== undefined) db.referral_code = client.referralCode;
        if (client.referredByClientId !== undefined) db.referred_by_client_id = client.referredByClientId;
        return db;
    }

    private mapClientStatsFromDB(db: any): ClientStats {
        return {
            clientId: db.client_id,
            salonId: db.salon_id,
            name: db.name,
            totalBookings: db.total_bookings || 0,
            completedBookings: db.completed_bookings || 0,
            totalSpent: db.total_spent || 0,
            lastBookingDate: db.last_booking_date ? new Date(db.last_booking_date) : undefined,
            avgRatingGiven: db.avg_rating_given || 0
        };
    }

    // ============================================
    // SERVICE CATEGORIES
    // ============================================

    async getServiceCategories(salonId: number): Promise<ServiceCategory[]> {
        if (isNaN(salonId)) {
            console.warn("getServiceCategories called with NaN salonId");
            return [];
        }

        const { data, error } = await supabase
            .from('service_categories')
            .select('*')
            .eq('salon_id', salonId)
            .order('display_order', { ascending: true });

        if (error) throw new Error(`Failed to fetch service categories: ${error.message}`);
        return (data || []).map(this.mapServiceCategoryFromDB);
    }

    async getServiceCategory(id: number): Promise<ServiceCategory | null> {
        const { data, error } = await supabase
            .from('service_categories')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapServiceCategoryFromDB(data) : null;
    }

    async createServiceCategory(data: Omit<ServiceCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceCategory> {
        const { data: created, error } = await supabase
            .from('service_categories')
            .insert([this.mapServiceCategoryToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create service category: ${error.message}`);
        return this.mapServiceCategoryFromDB(created);
    }

    async updateServiceCategory(id: number, data: Partial<ServiceCategory>): Promise<ServiceCategory> {
        const { data: updated, error } = await supabase
            .from('service_categories')
            .update(this.mapServiceCategoryToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update service category: ${error.message}`);
        return this.mapServiceCategoryFromDB(updated);
    }

    async deleteServiceCategory(id: number): Promise<void> {
        const { error } = await supabase
            .from('service_categories')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete service category: ${error.message}`);
    }

    // ============================================
    // SERVICES
    // ============================================

    async getServices(salonId: number): Promise<Service[]> {
        if (isNaN(salonId)) {
            console.warn("getServices called with NaN salonId");
            return [];
        }

        const { data, error } = await supabase
            .from('services')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch services: ${error.message}`);
        return (data || []).map(this.mapServiceFromDB);
    }

    async getService(id: number): Promise<Service | null> {
        const { data, error } = await supabase
            .from('services')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapServiceFromDB(data) : null;
    }

    async getServicesByCategory(categoryId: number): Promise<Service[]> {
        const { data, error } = await supabase
            .from('services')
            .select('*')
            .eq('category_id', categoryId);

        if (error) throw new Error(`Failed to fetch services by category: ${error.message}`);
        return (data || []).map(this.mapServiceFromDB);
    }

    async createService(data: Omit<Service, 'id' | 'createdAt' | 'updatedAt'>): Promise<Service> {
        const dbService = {
            salon_id: data.salonId,
            category_id: data.categoryId,
            name: data.name,
            description: data.description,
            price: data.price,
            duration: data.duration,
            icon: data.icon,
            image_url: data.imageUrl || null,
            unavailable_periods: normalizeUnavailablePeriods(data.unavailablePeriods),
            is_active: data.isActive ?? true
        };

        const { data: created, error } = await supabase
            .from('services')
            .insert([dbService])
            .select()
            .single();

        if (error) throw new Error(`Failed to create service: ${error.message}`);
        return this.mapServiceFromDB(created);
    }

    async updateService(id: number, data: Partial<Service>): Promise<Service> {
        const dbService: any = {};
        if (data.salonId !== undefined) dbService.salon_id = data.salonId;
        if (data.categoryId !== undefined) dbService.category_id = data.categoryId;
        if (data.name !== undefined) dbService.name = data.name;
        if (data.description !== undefined) dbService.description = data.description;
        if (data.price !== undefined) dbService.price = data.price;
        if (data.duration !== undefined) dbService.duration = data.duration;
        if (data.icon !== undefined) dbService.icon = data.icon;
        if (data.imageUrl !== undefined) dbService.image_url = data.imageUrl || null;
        if (data.unavailablePeriods !== undefined) dbService.unavailable_periods = normalizeUnavailablePeriods(data.unavailablePeriods);
        if (data.isActive !== undefined) dbService.is_active = data.isActive;

        const { data: updated, error } = await supabase
            .from('services')
            .update(dbService)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update service: ${error.message}`);
        return this.mapServiceFromDB(updated);
    }

    async deleteService(id: number): Promise<void> {
        const { error } = await supabase
            .from('services')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete service: ${error.message}`);
    }

    // ============================================
    // PRODUCTS
    // ============================================

    async getProducts(salonId: number): Promise<Product[]> {
        if (isNaN(salonId)) {
            console.warn("getProducts called with NaN salonId");
            return [];
        }

        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch products: ${error.message}`);
        return (data || []).map(this.mapProductFromDB);
    }

    async getProduct(id: number): Promise<Product | null> {
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapProductFromDB(data) : null;
    }

    async getProductBySku(salonId: number, sku: string): Promise<Product | null> {
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('salon_id', salonId)
            .eq('sku', sku)
            .single();

        if (error) return null;
        return data ? this.mapProductFromDB(data) : null;
    }

    async createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<Product> {
        const dbProduct = {
            salon_id: data.salonId,
            name: data.name,
            description: data.description,
            price: data.price,
            stock: data.stock,
            category: data.category,
            image_url: data.imageUrl,
            sku: data.sku,
            is_linked_to_service: data.isLinkedToService,
            linked_service_id: data.linkedServiceId,
            is_active: data.isActive ?? true
        };

        const { data: created, error } = await supabase
            .from('products')
            .insert([dbProduct])
            .select()
            .single();

        if (error) throw new Error(`Failed to create product: ${error.message}`);
        return this.mapProductFromDB(created);
    }

    async updateProduct(id: number, data: Partial<Product>): Promise<Product> {
        const dbProduct: any = {};
        if (data.salonId !== undefined) dbProduct.salon_id = data.salonId;
        if (data.name !== undefined) dbProduct.name = data.name;
        if (data.description !== undefined) dbProduct.description = data.description;
        if (data.price !== undefined) dbProduct.price = data.price;
        if (data.stock !== undefined) dbProduct.stock = data.stock;
        if (data.category !== undefined) dbProduct.category = data.category;
        if (data.imageUrl !== undefined) dbProduct.image_url = data.imageUrl;
        if (data.sku !== undefined) dbProduct.sku = data.sku;
        if (data.isLinkedToService !== undefined) dbProduct.is_linked_to_service = data.isLinkedToService;
        if (data.linkedServiceId !== undefined) dbProduct.linked_service_id = data.linkedServiceId;
        if (data.isActive !== undefined) dbProduct.is_active = data.isActive;

        const { data: updated, error } = await supabase
            .from('products')
            .update(dbProduct)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update product: ${error.message}`);
        return this.mapProductFromDB(updated);
    }

    async deleteProduct(id: number): Promise<void> {
        const { error } = await supabase
            .from('products')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete product: ${error.message}`);
    }

    async updateProductStock(id: number, quantity: number): Promise<Product> {
        const product = await this.getProduct(id);
        if (!product) throw new Error('Product not found');

        const newStock = product.stock + quantity;
        return this.updateProduct(id, { stock: newStock });
    }

    // ============================================
    // BOOKINGS
    // ============================================

    async getBookings(
        salonId: number,
        filters?: BookingFilters,
        pagination?: PaginationParams
    ): Promise<PaginatedResponse<Booking>> {
        if (isNaN(salonId)) {
            console.warn("getBookings called with NaN salonId");
            return { data: [], total: 0, page: 1, perPage: 50, totalPages: 0 };
        }

        let query = supabase
            .from('bookings')
            .select(`
            *,
            client:clients(name),
            booking_services(service_id),
            booking_workers(*),
            booking_addons(addon_id, name, price_snapshot, duration_snapshot)
        `, { count: 'exact' })
            .eq('salon_id', salonId);

        // Apply filters
        if (filters?.clientId) query = query.eq('client_id', filters.clientId);
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.startDate) query = query.gte('date', filters.startDate);
        if (filters?.endDate) query = query.lte('date', filters.endDate);
        if (filters?.isSensitive !== undefined) query = query.eq('is_sensitive', filters.isSensitive);

        // Default to is_active: true if not specified
        if (filters?.isActive !== undefined) {
            query = query.eq('is_active', filters.isActive);
        } else {
            query = query.or('is_active.eq.true,is_active.is.null');
        }

        // Apply pagination
        const page = pagination?.page || 1;
        const perPage = pagination?.perPage || 50;
        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        query = query.range(from, to).order('date', { ascending: false });

        const { data, error, count } = await query;

        if (error) {
            console.warn(`Supabase: Failed to fetch bookings (${error.message}).`);
            return {
                data: [],
                total: 0,
                totalPages: 0,
                page: pagination?.page || 1,
                perPage: pagination?.perPage || 50
            };
        }

        const total = count || 0;
        const totalPages = Math.ceil(total / perPage);

        return {
            data: (data || []).map(this.mapBookingFromDB),
            total,
            page,
            perPage,
            totalPages
        };
    }

    async getBooking(id: number): Promise<Booking | null> {
        const { data, error } = await supabase
            .from('bookings')
            .select(`
            *,
            client:clients(name),
            booking_services(service_id),
            booking_workers(*),
            booking_addons(addon_id, name, price_snapshot, duration_snapshot)
        `)
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapBookingFromDB(data) : null;
    }

    async getBookingWithRelations(id: number): Promise<BookingWithRelations | null> {
        const booking = await this.getBooking(id);
        if (!booking) return null;

        const [client, workers, services] = await Promise.all([
            (booking.clientId && typeof booking.clientId === 'number') ? this.getClient(booking.clientId) : Promise.resolve(undefined),
            this.getBookingWorkers(id),
            this.getBookingServices(id)
        ]);

        if (!client) return null;

        return {
            ...booking,
            client,
            workers,
            services
        };
    }

    async getBookingsByClient(clientId: number): Promise<Booking[]> {
        const { data, error } = await supabase
            .from('bookings')
            .select(`
                *,
                client:clients(name)
            `)
            .eq('client_id', clientId)
            .order('date', { ascending: false });

        if (error) throw new Error(`Failed to fetch bookings by client: ${error.message}`);
        return (data || []).map(this.mapBookingFromDB);
    }

    async getBookingsByWorker(workerId: number): Promise<Booking[]> {
        const { data, error } = await supabase
            .from('booking_workers')
            .select('booking_id')
            .eq('worker_id', workerId);

        if (error) throw new Error(`Failed to fetch bookings by worker: ${error.message}`);

        const bookingIds = (data || []).map((row: any) => row.booking_id).filter(Boolean);
        if (bookingIds.length === 0) return [];

        const { data: bookings, error: bookingsError } = await supabase
            .from('bookings')
            .select(`
                *,
                client:clients(name)
            `)
            .in('id', bookingIds)
            .order('date', { ascending: false });

        if (bookingsError) throw new Error(`Failed to fetch bookings: ${bookingsError.message}`);
        return (bookings || []).map(this.mapBookingFromDB);
    }

    async getBookingsByDate(salonId: number, date: string): Promise<Booking[]> {
        const { data, error } = await supabase
            .from('bookings')
            .select(`
                *,
                client:clients(name)
            `)
            .eq('salon_id', salonId)
            .eq('date', date)
            .order('time', { ascending: true });

        if (error) throw new Error(`Failed to fetch bookings by date: ${error.message}`);
        return (data || []).map(this.mapBookingFromDB);
    }

    async createBooking(data: BookingCreateData): Promise<Booking> {

        const [hours, minutes] = data.time.split(':').map(Number);
        const endMinutes = hours * 60 + minutes + data.duration;
        const endHours = Math.floor(endMinutes / 60);
        const endMins = endMinutes % 60;
        const endTimeStr = `${endHours.toString().padStart(2, '0')}:${endMins.toString().padStart(2, '0')}`;

        const { data: created, error } = await supabase
            .from('bookings')
            .insert([{
                salon_id: data.salonId,
                client_id: data.clientId,
                date: data.date,
                time: data.time,
                end_time: endTimeStr,
                duration: data.duration,
                status: data.status || 'Pending',
                notes: data.notes,
                is_sensitive: data.isSensitive ?? false,
                total_price: data.totalPrice ?? null,
                deposit_amount: data.depositAmount ?? 0,
                deposit_status: data.depositStatus ?? 'none',
                terms_accepted_at: data.termsAccepted ? new Date().toISOString() : null
            }])
            .select(`
                *,
                client:clients(name)
            `)
            .single();

        if (error) throw new Error(`Failed to create booking: ${error.message}`);

        return this.mapBookingFromDB(created);
    }

    async updateBooking(id: number, data: Partial<Booking>): Promise<Booking> {
        const { data: updated, error } = await supabase
            .from('bookings')
            .update(this.mapBookingToDB(data as any))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update booking: ${error.message}`);
        return this.mapBookingFromDB(updated);
    }

    async clearBookingJunctions(bookingId: number): Promise<void> {
        const { error: sError } = await supabase.from('booking_services').delete().eq('booking_id', bookingId);
        const { error: wError } = await supabase.from('booking_workers').delete().eq('booking_id', bookingId);
        const { error: aError } = await supabase.from('booking_addons').delete().eq('booking_id', bookingId);

        if (sError || wError || aError) {
            throw new Error(`Failed to clear booking junctions: ${sError?.message || ''} ${wError?.message || ''} ${aError?.message || ''}`);
        }
    }

    async deleteBooking(id: number): Promise<void> {
        const { error } = await supabase
            .from('bookings')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete booking: ${error.message}`);
    }

    // Booking-Worker Junction
    async addWorkerToBooking(bookingId: number, workerId: number, isPrimary = false): Promise<void> {
        const { error } = await supabase
            .from('booking_workers')
            .insert([{ booking_id: bookingId, worker_id: workerId, is_primary: isPrimary }]);

        if (error) throw new Error(`Failed to add worker to booking: ${error.message}`);
    }

    async setBookingWorkers(bookingId: number, workerIds: number[], primaryWorkerId?: number): Promise<void> {
        const unique = Array.from(new Set(workerIds));
        const primary = primaryWorkerId && unique.includes(primaryWorkerId) ? primaryWorkerId : unique[0];

        const { error: delError } = await supabase
            .from('booking_workers')
            .delete()
            .eq('booking_id', bookingId);
        if (delError) throw new Error(`Failed to reset booking workers: ${delError.message}`);

        if (unique.length === 0) return;

        const { error } = await supabase
            .from('booking_workers')
            .insert(unique.map(workerId => ({ booking_id: bookingId, worker_id: workerId, is_primary: workerId === primary })));
        if (error) throw new Error(`Failed to assign booking workers: ${error.message}`);
    }

    async setBookingWorkerShares(bookingId: number, shares: BookingWorkerShare[]): Promise<void> {
        if (shares.length === 0) {
            const { error } = await supabase
                .from('booking_workers')
                .update({ share_pct: null })
                .eq('booking_id', bookingId);
            if (error) throw new Error(`Failed to reset the revenue split: ${error.message}`);
            return;
        }

        for (const share of shares) {
            const { error } = await supabase
                .from('booking_workers')
                .update({ share_pct: share.percentage })
                .eq('booking_id', bookingId)
                .eq('worker_id', share.workerId);
            if (error) throw new Error(`Failed to save the revenue split: ${error.message}`);
        }
    }

    async removeWorkerFromBooking(bookingId: number, workerId: number): Promise<void> {
        const { error } = await supabase
            .from('booking_workers')
            .delete()
            .eq('booking_id', bookingId)
            .eq('worker_id', workerId);

        if (error) throw new Error(`Failed to remove worker from booking: ${error.message}`);

        // The remaining shares no longer add up to 100: back to the default split
        const { error: resetError } = await supabase
            .from('booking_workers')
            .update({ share_pct: null })
            .eq('booking_id', bookingId);
        if (resetError) throw new Error(`Failed to reset the revenue split: ${resetError.message}`);
    }

    async getBookingWorkers(bookingId: number): Promise<SalonWorker[]> {
        const { data, error } = await supabase
            .from('booking_workers')
            .select('worker_id')
            .eq('booking_id', bookingId);

        if (error) throw new Error(`Failed to fetch booking workers: ${error.message}`);

        const workerIds = (data || []).map((row: any) => row.worker_id);
        if (workerIds.length === 0) return [];

        const workers: SalonWorker[] = [];
        for (const id of workerIds) {
            const worker = await this.getWorker(id);
            if (worker) workers.push(worker);
        }

        return workers;
    }

    // Booking-Service Junction
    async addServiceToBooking(bookingId: number, serviceId: number): Promise<void> {
        const { error } = await supabase
            .from('booking_services')
            .insert([{ booking_id: bookingId, service_id: serviceId }]);

        if (error) throw new Error(`Failed to add service to booking: ${error.message}`);
    }

    async removeServiceFromBooking(bookingId: number, serviceId: number): Promise<void> {
        const { error } = await supabase
            .from('booking_services')
            .delete()
            .eq('booking_id', bookingId)
            .eq('service_id', serviceId);

        if (error) throw new Error(`Failed to remove service from booking: ${error.message}`);
    }

    async getBookingServices(bookingId: number): Promise<Service[]> {
        const { data, error } = await supabase
            .from('booking_services')
            .select('service_id')
            .eq('booking_id', bookingId);

        if (error) throw new Error(`Failed to fetch booking services: ${error.message}`);

        const serviceIds = (data || []).map((row: any) => row.service_id);
        if (serviceIds.length === 0) return [];

        const services: Service[] = [];
        for (const id of serviceIds) {
            const service = await this.getService(id);
            if (service) services.push(service);
        }

        return services;
    }

    // ============================================
    // SERVICE ADD-ONS
    // ============================================

    async getServiceAddons(salonId: number): Promise<ServiceAddon[]> {
        if (isNaN(salonId)) return [];

        const { data, error } = await supabase
            .from('service_addons')
            .select('*')
            .eq('salon_id', salonId)
            .order('display_order', { ascending: true })
            .order('id', { ascending: true });

        if (error) throw new Error(`Failed to fetch service add-ons: ${error.message}`);
        return (data || []).map(this.mapServiceAddonFromDB);
    }

    async getServiceAddon(id: number): Promise<ServiceAddon | null> {
        const { data, error } = await supabase
            .from('service_addons')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapServiceAddonFromDB(data) : null;
    }

    async createServiceAddon(data: Omit<ServiceAddon, 'id' | 'createdAt' | 'updatedAt'>): Promise<ServiceAddon> {
        const { data: created, error } = await supabase
            .from('service_addons')
            .insert([this.mapServiceAddonToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create service add-on: ${error.message}`);
        return this.mapServiceAddonFromDB(created);
    }

    async updateServiceAddon(id: number, data: Partial<ServiceAddon>): Promise<ServiceAddon> {
        const { data: updated, error } = await supabase
            .from('service_addons')
            .update(this.mapServiceAddonToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update service add-on: ${error.message}`);
        return this.mapServiceAddonFromDB(updated);
    }

    async deleteServiceAddon(id: number): Promise<void> {
        const { error } = await supabase
            .from('service_addons')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete service add-on: ${error.message}`);
    }

    // ============================================
    // WAITLIST
    // ============================================

    async getWaitlistEntries(salonId: number, filters?: { status?: WaitlistEntry['status']; fromDate?: string }): Promise<WaitlistEntry[]> {
        if (isNaN(salonId)) return [];
        let query = supabase
            .from('booking_waitlist')
            .select('*')
            .eq('salon_id', salonId)
            .order('preferred_date', { ascending: true })
            .order('id', { ascending: true });
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.fromDate) query = query.gte('preferred_date', filters.fromDate);

        const { data, error } = await query;
        if (error) throw new Error(`Failed to fetch waitlist: ${error.message}`);
        return ((data || []) as WaitlistRow[]).map(this.mapWaitlistFromDB);
    }

    async getWaitlistEntry(id: number): Promise<WaitlistEntry | null> {
        const { data, error } = await supabase.from('booking_waitlist').select('*').eq('id', id).single();
        if (error || !data) return null;
        return this.mapWaitlistFromDB(data as WaitlistRow);
    }

    async createWaitlistEntry(data: WaitlistEntryCreateData & { createdBy: string; updatedBy: string }): Promise<WaitlistEntry> {
        const { data: created, error } = await supabase
            .from('booking_waitlist')
            .insert([this.mapWaitlistToDB({ ...data, status: data.status || 'waiting' })])
            .select()
            .single();
        if (error) throw new Error(`Failed to create waitlist entry: ${error.message}`);
        return this.mapWaitlistFromDB(created as WaitlistRow);
    }

    async updateWaitlistEntry(id: number, data: Partial<WaitlistEntry>): Promise<WaitlistEntry> {
        const { data: updated, error } = await supabase
            .from('booking_waitlist')
            .update({ ...this.mapWaitlistToDB(data), updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw new Error(`Failed to update waitlist entry: ${error.message}`);
        return this.mapWaitlistFromDB(updated as WaitlistRow);
    }

    async deleteWaitlistEntry(id: number): Promise<void> {
        const { error } = await supabase.from('booking_waitlist').delete().eq('id', id);
        if (error) throw new Error(`Failed to delete waitlist entry: ${error.message}`);
    }

    // ============================================
    // STYLIST TIME OFF
    // ============================================

    async getWorkerTimeOffs(salonId: number, filters?: TimeOffFilters): Promise<WorkerTimeOff[]> {
        if (isNaN(salonId)) return [];
        let query = supabase
            .from('worker_time_off')
            .select('*')
            .eq('salon_id', salonId)
            .order('start_date', { ascending: true })
            .order('id', { ascending: true });
        if (filters?.workerId) query = query.eq('worker_id', filters.workerId);
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.from) query = query.gte('end_date', filters.from);
        if (filters?.to) query = query.lte('start_date', filters.to);

        const { data, error } = await query;
        if (error) throw new Error(`Failed to fetch time off: ${error.message}`);
        return ((data || []) as TimeOffRow[]).map(this.mapTimeOffFromDB);
    }

    async getWorkerTimeOff(id: number): Promise<WorkerTimeOff | null> {
        const { data, error } = await supabase.from('worker_time_off').select('*').eq('id', id).single();
        if (error || !data) return null;
        return this.mapTimeOffFromDB(data as TimeOffRow);
    }

    async createWorkerTimeOff(data: WorkerTimeOffCreateData & { createdBy: string; updatedBy: string }): Promise<WorkerTimeOff> {
        const { data: created, error } = await supabase
            .from('worker_time_off')
            .insert([this.mapTimeOffToDB({ ...data, status: data.status || 'approved' })])
            .select()
            .single();
        if (error) throw new Error(`Failed to create time off: ${error.message}`);
        return this.mapTimeOffFromDB(created as TimeOffRow);
    }

    async updateWorkerTimeOff(id: number, data: Partial<WorkerTimeOff>): Promise<WorkerTimeOff> {
        const { data: updated, error } = await supabase
            .from('worker_time_off')
            .update({ ...this.mapTimeOffToDB(data), updated_at: new Date().toISOString() })
            .eq('id', id)
            .select()
            .single();
        if (error) throw new Error(`Failed to update time off: ${error.message}`);
        return this.mapTimeOffFromDB(updated as TimeOffRow);
    }

    async deleteWorkerTimeOff(id: number): Promise<void> {
        const { error } = await supabase.from('worker_time_off').delete().eq('id', id);
        if (error) throw new Error(`Failed to delete time off: ${error.message}`);
    }

    private mapTimeOffFromDB(db: TimeOffRow): WorkerTimeOff {
        return {
            id: db.id,
            salonId: db.salon_id,
            workerId: db.worker_id,
            startDate: db.start_date,
            endDate: db.end_date,
            reason: db.reason ?? undefined,
            status: db.status || 'approved',
            decisionNote: db.decision_note ?? undefined,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by || 'SYSTEM',
            updatedBy: db.updated_by || 'SYSTEM',
        };
    }

    private mapTimeOffToDB(entry: Partial<WorkerTimeOff>): Partial<TimeOffRow> {
        const db: Partial<TimeOffRow> = {};
        if (entry.salonId !== undefined) db.salon_id = entry.salonId;
        if (entry.workerId !== undefined) db.worker_id = entry.workerId;
        if (entry.startDate !== undefined) db.start_date = entry.startDate;
        if (entry.endDate !== undefined) db.end_date = entry.endDate;
        if (entry.reason !== undefined) db.reason = entry.reason || null;
        if (entry.status !== undefined) db.status = entry.status;
        if (entry.decisionNote !== undefined) db.decision_note = entry.decisionNote || null;
        if (entry.createdBy !== undefined) db.created_by = entry.createdBy;
        if (entry.updatedBy !== undefined) db.updated_by = entry.updatedBy;
        return db;
    }

    private mapWaitlistFromDB(db: WaitlistRow): WaitlistEntry {
        return {
            id: db.id,
            salonId: db.salon_id,
            clientId: db.client_id ?? undefined,
            clientName: db.client_name,
            clientPhone: db.client_phone,
            clientEmail: db.client_email ?? undefined,
            preferredDate: db.preferred_date,
            workerId: db.worker_id ?? undefined,
            serviceIds: Array.isArray(db.service_ids) ? db.service_ids : [],
            addonIds: Array.isArray(db.addon_ids) ? db.addon_ids : [],
            duration: Number(db.duration) || 0,
            totalPrice: Number(db.total_price) || 0,
            notes: db.notes ?? undefined,
            status: db.status || 'waiting',
            bookingId: db.booking_id ?? undefined,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by || 'SYSTEM',
            updatedBy: db.updated_by || 'SYSTEM',
        };
    }

    private mapWaitlistToDB(entry: Partial<WaitlistEntry>): Partial<WaitlistRow> {
        const db: Partial<WaitlistRow> = {};
        if (entry.salonId !== undefined) db.salon_id = entry.salonId;
        if (entry.clientId !== undefined) db.client_id = entry.clientId;
        if (entry.clientName !== undefined) db.client_name = entry.clientName;
        if (entry.clientPhone !== undefined) db.client_phone = entry.clientPhone;
        if (entry.clientEmail !== undefined) db.client_email = entry.clientEmail || null;
        if (entry.preferredDate !== undefined) db.preferred_date = entry.preferredDate;
        if (entry.workerId !== undefined) db.worker_id = entry.workerId;
        if (entry.serviceIds !== undefined) db.service_ids = entry.serviceIds;
        if (entry.addonIds !== undefined) db.addon_ids = entry.addonIds;
        if (entry.duration !== undefined) db.duration = entry.duration;
        if (entry.totalPrice !== undefined) db.total_price = entry.totalPrice;
        if (entry.notes !== undefined) db.notes = entry.notes || null;
        if (entry.status !== undefined) db.status = entry.status;
        if (entry.bookingId !== undefined) db.booking_id = entry.bookingId;
        if (entry.createdBy !== undefined) db.created_by = entry.createdBy;
        if (entry.updatedBy !== undefined) db.updated_by = entry.updatedBy;
        return db;
    }

    async getAddonsForService(serviceId: number): Promise<ServiceAddon[]> {
        const { data, error } = await supabase
            .from('service_addon_links')
            .select('addon:service_addons(*)')
            .eq('service_id', serviceId);

        if (error) throw new Error(`Failed to fetch service add-on links: ${error.message}`);

        const rows = (data || []) as unknown as { addon: ServiceAddonRow | ServiceAddonRow[] | null }[];
        return rows
            .flatMap(row => Array.isArray(row.addon) ? row.addon : (row.addon ? [row.addon] : []))
            .map(this.mapServiceAddonFromDB)
            .sort((a: ServiceAddon, b: ServiceAddon) => a.displayOrder - b.displayOrder || a.id - b.id);
    }

    async setAddonsForService(serviceId: number, addonIds: number[]): Promise<void> {
        const { error: delError } = await supabase
            .from('service_addon_links')
            .delete()
            .eq('service_id', serviceId);

        if (delError) throw new Error(`Failed to reset service add-on links: ${delError.message}`);

        const unique = Array.from(new Set(addonIds));
        if (unique.length === 0) return;

        const { error } = await supabase
            .from('service_addon_links')
            .insert(unique.map(addonId => ({ service_id: serviceId, addon_id: addonId })));

        if (error) throw new Error(`Failed to link add-ons to service: ${error.message}`);
    }

    async getBookingAddons(bookingId: number): Promise<BookingAddon[]> {
        const { data, error } = await supabase
            .from('booking_addons')
            .select('*')
            .eq('booking_id', bookingId);

        if (error) throw new Error(`Failed to fetch booking add-ons: ${error.message}`);

        return ((data || []) as BookingAddonRow[]).map((row) => ({
            bookingId: row.booking_id,
            addonId: row.addon_id,
            name: row.name,
            priceSnapshot: Number(row.price_snapshot) || 0,
            durationSnapshot: Number(row.duration_snapshot) || 0
        }));
    }

    async setBookingAddons(bookingId: number, addons: BookingAddon[]): Promise<void> {
        const { error: delError } = await supabase
            .from('booking_addons')
            .delete()
            .eq('booking_id', bookingId);

        if (delError) throw new Error(`Failed to reset booking add-ons: ${delError.message}`);
        if (addons.length === 0) return;

        const { error } = await supabase
            .from('booking_addons')
            .insert(addons.map(a => ({
                booking_id: bookingId,
                addon_id: a.addonId,
                name: a.name,
                price_snapshot: a.priceSnapshot,
                duration_snapshot: a.durationSnapshot
            })));

        if (error) throw new Error(`Failed to save booking add-ons: ${error.message}`);
    }

    private mapServiceAddonFromDB(db: ServiceAddonRow): ServiceAddon {
        return {
            id: db.id,
            salonId: db.salon_id,
            name: db.name,
            description: db.description ?? undefined,
            extraPrice: Number(db.extra_price) || 0,
            extraDuration: Number(db.extra_duration) || 0,
            displayOrder: db.display_order ?? 0,
            isActive: db.is_active !== false,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapServiceAddonToDB(addon: Partial<ServiceAddon>): Partial<ServiceAddonRow> {
        const db: Partial<ServiceAddonRow> = {};
        if (addon.salonId !== undefined) db.salon_id = addon.salonId;
        if (addon.name !== undefined) db.name = addon.name;
        if (addon.description !== undefined) db.description = addon.description;
        if (addon.extraPrice !== undefined) db.extra_price = addon.extraPrice;
        if (addon.extraDuration !== undefined) db.extra_duration = addon.extraDuration;
        if (addon.displayOrder !== undefined) db.display_order = addon.displayOrder;
        if (addon.isActive !== undefined) db.is_active = addon.isActive;
        if (addon.createdBy !== undefined) db.created_by = addon.createdBy;
        if (addon.updatedBy !== undefined) db.updated_by = addon.updatedBy;
        return db;
    }

    private mapServiceCategoryFromDB(db: any): ServiceCategory {
        return {
            id: db.id,
            salonId: db.salon_id,
            name: db.name,
            description: db.description,
            color: db.color,
            icon: db.icon,
            displayOrder: db.display_order,
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapServiceCategoryToDB(cat: Partial<ServiceCategory>): any {
        const db: any = {};
        if (cat.salonId !== undefined) db.salon_id = cat.salonId;
        if (cat.name !== undefined) db.name = cat.name;
        if (cat.description !== undefined) db.description = cat.description;
        if (cat.color !== undefined) db.color = cat.color;
        if (cat.icon !== undefined) db.icon = cat.icon;
        if (cat.displayOrder !== undefined) db.display_order = cat.displayOrder;
        if (cat.isActive !== undefined) db.is_active = cat.isActive;
        if (cat.createdBy !== undefined) db.created_by = cat.createdBy;
        if (cat.updatedBy !== undefined) db.updated_by = cat.updatedBy;
        return db;
    }

    private mapServiceFromDB(db: any): Service {
        return {
            id: db.id,
            salonId: db.salon_id,
            categoryId: db.category_id,
            name: db.name,
            description: db.description,
            price: db.price,
            duration: db.duration,
            icon: db.icon,
            imageUrl: db.image_url || undefined,
            unavailablePeriods: normalizeUnavailablePeriods(db.unavailable_periods),
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapServiceToDB(service: Partial<Service>): any {
        const db: any = {};
        if (service.salonId !== undefined) db.salon_id = service.salonId;
        if (service.categoryId !== undefined) db.category_id = service.categoryId;
        if (service.name !== undefined) db.name = service.name;
        if (service.description !== undefined) db.description = service.description;
        if (service.price !== undefined) db.price = service.price;
        if (service.duration !== undefined) db.duration = service.duration;
        if (service.icon !== undefined) db.icon = service.icon;
        if (service.imageUrl !== undefined) db.image_url = service.imageUrl || null;
        if (service.unavailablePeriods !== undefined) db.unavailable_periods = normalizeUnavailablePeriods(service.unavailablePeriods);
        if (service.isActive !== undefined) db.is_active = service.isActive;
        if (service.createdBy !== undefined) db.created_by = service.createdBy;
        if (service.updatedBy !== undefined) db.updated_by = service.updatedBy;
        return db;
    }

    private mapProductFromDB(db: any): Product {
        return {
            id: db.id,
            salonId: db.salon_id,
            name: db.name,
            description: db.description,
            price: db.price,
            stock: db.stock,
            category: db.category,
            imageUrl: db.image_url,
            sku: db.sku,
            isLinkedToService: db.is_linked_to_service,
            linkedServiceId: db.linked_service_id,
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapProductToDB(product: Partial<Product>): any {
        const db: any = {};
        if (product.salonId !== undefined) db.salon_id = product.salonId;
        if (product.name !== undefined) db.name = product.name;
        if (product.description !== undefined) db.description = product.description;
        if (product.price !== undefined) db.price = product.price;
        if (product.stock !== undefined) db.stock = product.stock;
        if (product.category !== undefined) db.category = product.category;
        if (product.imageUrl !== undefined) db.image_url = product.imageUrl;
        if (product.sku !== undefined) db.sku = product.sku;
        if (product.isLinkedToService !== undefined) db.is_linked_to_service = product.isLinkedToService;
        if (product.linkedServiceId !== undefined) db.linked_service_id = product.linkedServiceId;
        if (product.isActive !== undefined) db.is_active = product.isActive;
        if (product.createdBy !== undefined) db.created_by = product.createdBy;
        if (product.updatedBy !== undefined) db.updated_by = product.updatedBy;
        return db;
    }

    private mapBookingFromDB(db: any): Booking {
        return {
            id: db.id,
            salonId: db.salon_id,
            clientId: db.client_id,
            clientName: db.client?.name || 'Unknown',
            date: db.date,
            time: db.time?.slice(0, 5),
            endTime: db.end_time?.slice(0, 5) || '',
            duration: db.duration || 0,
            status: db.status,
            notes: db.notes,
            incomeId: db.incomes && db.incomes.length > 0 ? db.incomes[0].id : undefined,
            isSensitive: db.is_sensitive || false,
            totalPrice: db.total_price !== null && db.total_price !== undefined ? Number(db.total_price) : undefined,
            depositAmount: Number(db.deposit_amount) || 0,
            depositStatus: db.deposit_status || 'none',
            depositReference: db.deposit_reference || undefined,
            termsAcceptedAt: db.terms_accepted_at ? new Date(db.terms_accepted_at) : undefined,
            locale: db.locale || undefined,
            smsOptIn: db.sms_opt_in === true,
            reminderSentAt: db.reminder_sent_at ? new Date(db.reminder_sent_at) : undefined,
            // These come from joined queries
            serviceIds: db.booking_services?.map((bs: any) => bs.service_id) || [],
            workerIds: db.booking_workers?.map((bw: BookingWorkerRow) => bw.worker_id) || [],
            primaryWorkerId: db.booking_workers?.find((bw: BookingWorkerRow) => bw.is_primary)?.worker_id
                ?? db.booking_workers?.[0]?.worker_id
                ?? undefined,
            workerShares: workerSharesFromRows(db.booking_workers),
            addonIds: db.booking_addons?.map((ba: BookingAddonRow) => ba.addon_id) || [],
            addons: db.booking_addons?.map((ba: BookingAddonRow) => ({
                bookingId: db.id,
                addonId: ba.addon_id,
                name: ba.name,
                priceSnapshot: Number(ba.price_snapshot) || 0,
                durationSnapshot: Number(ba.duration_snapshot) || 0
            })) || [],
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            isActive: db.is_active !== false,
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapBookingToDB(booking: Partial<Booking>): any {
        const db: any = {};
        if (booking.clientId !== undefined) db.client_id = booking.clientId;
        if (booking.date !== undefined) db.date = booking.date;
        if (booking.time !== undefined) db.time = booking.time;
        if (booking.endTime !== undefined) db.end_time = booking.endTime;
        if (booking.duration !== undefined) db.duration = booking.duration;
        if (booking.status !== undefined) db.status = booking.status;
        if (booking.notes !== undefined) db.notes = booking.notes;
        if (booking.isSensitive !== undefined) db.is_sensitive = booking.isSensitive;
        if (booking.totalPrice !== undefined) db.total_price = booking.totalPrice;
        if (booking.depositAmount !== undefined) db.deposit_amount = booking.depositAmount;
        if (booking.depositStatus !== undefined) db.deposit_status = booking.depositStatus;
        if (booking.depositReference !== undefined) db.deposit_reference = booking.depositReference;
        if (booking.termsAcceptedAt !== undefined) db.terms_accepted_at = booking.termsAcceptedAt;
        if (booking.isActive !== undefined) db.is_active = booking.isActive;
        if (booking.createdBy !== undefined) db.created_by = booking.createdBy;
        if (booking.updatedBy !== undefined) db.updated_by = booking.updatedBy;
        return db;
    }

    // ============================================
    // INCOME
    // ============================================

    private async fetchAndAttachComments(incomes: Income[]): Promise<Income[]> {
        if (!incomes || incomes.length === 0) return incomes;

        const incomeIds = incomes.map(i => i.id);

        // Fetch comments for these incomes
        const { data: comments } = await supabase
            .from('salon_comments')
            .select('*')
            .eq('entity_type', 'income')
            .in('entity_id', incomeIds)
            .order('timestamp', { ascending: true });

        const commentsMap = new Map<number, any[]>();

        if (comments) {
            comments.forEach((c: any) => {
                if (!commentsMap.has(c.entity_id)) {
                    commentsMap.set(c.entity_id, []);
                }
                commentsMap.get(c.entity_id)!.push(this.mapCommentFromDB(c));
            });
        }

        return incomes.map(income => {
            if (commentsMap.has(income.id)) {
                // Ensure comments are properly typed as BookingComment[] (compatible structure)
                income.comments = commentsMap.get(income.id);
            }
            return income;
        });
    }

    async getIncomes(
        salonId: number,
        filters?: IncomeFilters,
        pagination?: PaginationParams
    ): Promise<PaginatedResponse<Income>> {
        if (!salonId || isNaN(salonId)) {
            console.warn("getIncomes called with invalid salonId:", salonId);
            return {
                data: [],
                total: 0,
                page: pagination?.page || 1,
                perPage: pagination?.perPage || 50,
                totalPages: 0
            };
        }

        let query = supabase
            .from('incomes')
            .select(`
            *,
            client:clients(name),
            income_services(service_id, services(name)),
                        income_worker_shares(worker_id, amount, tips, percentage)

        `, { count: 'exact' })
            .eq('salon_id', salonId);

        // Default to is_active: true if not specified
        if (filters?.isActive !== undefined) {
            query = query.eq('is_active', filters.isActive);
        } else {
            // Treat NULL as true for existing records to avoid regression
            query = query.or('is_active.eq.true,is_active.is.null');
        }

        // Apply filters
        if (filters?.clientId) query = query.eq('client_id', filters.clientId);
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.startDate) query = query.gte('date', filters.startDate);
        if (filters?.endDate) query = query.lte('date', filters.endDate);
        if (filters?.hasInvoice !== undefined) query = query.eq('has_invoice', filters.hasInvoice);

        // Apply pagination
        const page = pagination?.page || 1;
        const perPage = pagination?.perPage || 50;
        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        query = query.range(from, to).order('date', { ascending: false });

        const { data, error, count } = await query;

        if (error) throw new Error(`Failed to fetch incomes: ${error.message}`);

        const validData = (data || []).map((row: any) => this.mapIncomeFromDB(row));
        const incomesWithComments = await this.fetchAndAttachComments(validData);

        return {
            data: incomesWithComments,
            total: count || 0,
            page,
            perPage,
            totalPages: Math.ceil((count || 0) / perPage)
        };
    }

    async getIncome(id: number): Promise<Income | null> {
        const { data, error } = await supabase
            .from('incomes')
            .select(`
            *,
            client:clients(name),
            income_services(service_id, services(name)),
            income_worker_shares(worker_id)
        `)
            .eq('id', id)
            .single();

        if (error) return null;
        if (!data) return null;

        const income = this.mapIncomeFromDB(data);
        const [incomeWithComments] = await this.fetchAndAttachComments([income]);

        return incomeWithComments;
    }

    async getIncomeWithRelations(id: number): Promise<IncomeWithRelations | null> {
        const income = await this.getIncome(id);
        if (!income) return null;

        const [client, booking, promoCode, workerShares, services, products] = await Promise.all([
            (income.clientId && typeof income.clientId === 'number') ? this.getClient(income.clientId) : Promise.resolve(undefined),
            income.bookingId ? this.getBooking(income.bookingId) : Promise.resolve(undefined),
            income.promoCodeId ? this.getPromoCode(income.promoCodeId) : Promise.resolve(undefined),
            this.getIncomeWorkerShares(id),
            this.getIncomeServices(id),
            this.getIncomeProducts(id)
        ]);

        // Get workers for shares
        const workers = await Promise.all(
            workerShares.map(async (share) => {
                const worker = await this.getWorker(share.workerId);
                return { worker: worker!, share };
            })
        );

        return {
            ...income,
            client: client || undefined,
            booking: booking || undefined,
            promoCode: promoCode || undefined,
            workers,
            services,
            products
        };
    }

    async getIncomesByClient(clientId: number): Promise<Income[]> {
        const { data, error } = await supabase
            .from('incomes')
            .select('*')
            .eq('client_id', clientId)
            .order('date', { ascending: false });

        if (error) throw new Error(`Failed to fetch incomes by client: ${error.message}`);
        const incomes = (data || []).map(this.mapIncomeFromDB);
        return this.fetchAndAttachComments(incomes);
    }

    async getIncomesByWorker(workerId: number): Promise<Income[]> {
        if (isNaN(workerId)) {
            console.warn("getIncomesByWorker called with NaN workerId");
            return [];
        }

        // Fetch incomes through worker shares junction with all necessary joins for mapping
        const { data, error } = await supabase
            .from('income_worker_shares')
            .select(`
                incomes (
                    *,
                    client:clients(name),
                    income_services(service_id, services(name)),
                    income_worker_shares(worker_id, amount, tips, percentage)
                )
            `)
            .eq('worker_id', workerId)
            // PostgREST ordering on joined table
            .order('date', { foreignTable: 'incomes', ascending: false });

        if (error) throw new Error(`Failed to fetch incomes by worker: ${error.message}`);

        // Extract and map incomes, filtering out any possible nulls from failed joins
        const incomes = (data || [])
            .map((row: any) => row.incomes)
            .filter((inc: any) => !!inc)
            .map((inc: any) => this.mapIncomeFromDB(inc));

        return this.fetchAndAttachComments(incomes);
    }

    async createIncome(data: IncomeCreateData): Promise<Income> {
        const finalAmount = data.amount - (data.discountAmount || 0);

        const { data: created, error } = await supabase
            .from('incomes')
            .insert([{
                salon_id: data.salonId,
                booking_id: data.bookingId,
                client_id: data.clientId,
                amount: data.amount,
                discount_amount: data.discountAmount || 0,
                final_amount: finalAmount,
                date: data.date,
                payment_method: data.paymentMethod,
                status: data.status || 'Draft',
                promo_code_id: data.promoCodeId,
                has_invoice: false,
                notes: data.notes,
                tips: data.tips || 0
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to create income: ${error.message}`);

        return this.mapIncomeFromDB(created);
    }

    async updateIncome(id: number, data: Partial<Income>): Promise<Income> {
        const { data: updated, error } = await supabase
            .from('incomes')
            .update(this.mapIncomeToDB(data as any))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update income: ${error.message}`);
        return this.mapIncomeFromDB(updated);
    }

    async clearIncomeJunctions(incomeId: number): Promise<void> {
        const { error: sError } = await supabase.from('income_services').delete().eq('income_id', incomeId);
        const { error: wError } = await supabase.from('income_worker_shares').delete().eq('income_id', incomeId);
        const { error: pError } = await supabase.from('income_products').delete().eq('income_id', incomeId);

        if (sError || wError || pError) {
            throw new Error(`Failed to clear income junctions: ${sError?.message || ''} ${wError?.message || ''} ${pError?.message || ''}`);
        }
    }

    async deleteIncome(id: number): Promise<void> {
        const { error } = await supabase
            .from('incomes')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete income: ${error.message}`);
    }

    // Income-Worker Junction
    async addWorkerToIncome(incomeId: number, workerId: number, amount: number, percentage: number, tips: number = 0): Promise<IncomeWorkerShare> {
        const { data, error } = await supabase
            .from('income_worker_shares')
            .insert([{
                income_id: incomeId,
                worker_id: workerId,
                amount,
                percentage,
                tips
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to add worker to income: ${error.message}`);
        return this.mapIncomeWorkerShareFromDB(data);
    }

    async removeWorkerFromIncome(incomeId: number, workerId: number): Promise<void> {
        const { error } = await supabase
            .from('income_worker_shares')
            .delete()
            .eq('income_id', incomeId)
            .eq('worker_id', workerId);

        if (error) throw new Error(`Failed to remove worker from income: ${error.message}`);
    }

    async getIncomeWorkerShares(incomeId: number): Promise<IncomeWorkerShare[]> {
        const { data, error } = await supabase
            .from('income_worker_shares')
            .select('*')
            .eq('income_id', incomeId);

        if (error) throw new Error(`Failed to fetch income worker shares: ${error.message}`);
        return (data || []).map(this.mapIncomeWorkerShareFromDB);
    }

    // Income-Service Junction
    async addServiceToIncome(incomeId: number, serviceId: number): Promise<void> {
        const { error } = await supabase
            .from('income_services')
            .insert([{ income_id: incomeId, service_id: serviceId }]);

        if (error) throw new Error(`Failed to add service to income: ${error.message}`);
    }

    async removeServiceFromIncome(incomeId: number, serviceId: number): Promise<void> {
        const { error } = await supabase
            .from('income_services')
            .delete()
            .eq('income_id', incomeId)
            .eq('service_id', serviceId);

        if (error) throw new Error(`Failed to remove service from income: ${error.message}`);
    }

    async getIncomeServices(incomeId: number): Promise<Service[]> {
        const { data, error } = await supabase
            .from('income_services')
            .select('service_id')
            .eq('income_id', incomeId);

        if (error) throw new Error(`Failed to fetch income services: ${error.message}`);

        const serviceIds = (data || []).map((row: any) => row.service_id);
        if (serviceIds.length === 0) return [];

        const services: Service[] = [];
        for (const id of serviceIds) {
            const service = await this.getService(id);
            if (service) services.push(service);
        }

        return services;
    }

    // Income-Product Junction
    async addProductToIncome(incomeId: number, productId: number, quantity: number): Promise<void> {
        // Fetch product to get price
        const product = await this.getProduct(productId);
        if (!product) throw new Error(`Product not found: ${productId}`);

        const amount = product.price * quantity;

        const { error } = await supabase
            .from('income_products')
            .insert([{
                income_id: incomeId,
                product_id: productId,
                quantity,
                amount
            }]);

        if (error) throw new Error(`Failed to add product to income: ${error.message}`);
    }

    async removeProductFromIncome(incomeId: number, productId: number): Promise<void> {
        const { error } = await supabase
            .from('income_products')
            .delete()
            .eq('income_id', incomeId)
            .eq('product_id', productId);

        if (error) throw new Error(`Failed to remove product from income: ${error.message}`);
    }

    async getIncomeProducts(incomeId: number): Promise<Array<{ product: Product; quantity: number }>> {
        const { data, error } = await supabase
            .from('income_products')
            .select('*')
            .eq('income_id', incomeId);

        if (error) throw new Error(`Failed to fetch income products: ${error.message}`);

        const result: Array<{ product: Product; quantity: number }> = [];

        for (const row of data || []) {
            const product = await this.getProduct(row.product_id);
            if (product) {
                result.push({ product, quantity: row.quantity });
            }
        }

        return result;
    }

    // ============================================
    // EXPENSES
    // ============================================

    async getExpenseCategories(salonId: number): Promise<ExpenseCategory[]> {
        const { data, error } = await supabase
            .from('expense_categories')
            .select('*')
            .eq('salon_id', salonId)
            .eq('is_active', true);

        if (error) throw new Error(`Failed to fetch expense categories: ${error.message}`);
        return (data || []).map(this.mapExpenseCategoryFromDB);
    }

    async getExpenseCategory(id: number): Promise<ExpenseCategory | null> {
        const { data, error } = await supabase
            .from('expense_categories')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapExpenseCategoryFromDB(data) : null;
    }

    async createExpenseCategory(data: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>): Promise<ExpenseCategory> {
        const { data: created, error } = await supabase
            .from('expense_categories')
            .insert([this.mapExpenseCategoryToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create expense category: ${error.message}`);
        return this.mapExpenseCategoryFromDB(created);
    }

    async updateExpenseCategory(id: number, data: Partial<ExpenseCategory>): Promise<ExpenseCategory> {
        const { data: updated, error } = await supabase
            .from('expense_categories')
            .update(this.mapExpenseCategoryToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update expense category: ${error.message}`);
        return this.mapExpenseCategoryFromDB(updated);
    }

    async deleteExpenseCategory(id: number): Promise<void> {
        const { error } = await supabase
            .from('expense_categories')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete expense category: ${error.message}`);
    }

    async getExpenses(
        salonId: number,
        filters?: ExpenseFilters,
        pagination?: PaginationParams
    ): Promise<PaginatedResponse<Expense>> {
        let query = supabase
            .from('expenses')
            .select('*', { count: 'exact' })
            .eq('salon_id', salonId);

        // isActive filter: default to true (only active), pass false for archived
        if (filters?.isActive === false) {
            query = query.eq('is_active', false);
        } else {
            query = query.eq('is_active', true);
        }

        // Apply filters
        if (filters?.categoryId) query = query.eq('category_id', filters.categoryId);
        // Note: status column may not exist in all DB setups — filter client-side via ExpenseService
        if (filters?.startDate) query = query.gte('date', filters.startDate);
        if (filters?.endDate) query = query.lte('date', filters.endDate);

        // Apply pagination
        const page = pagination?.page || 1;
        const perPage = pagination?.perPage || 50;
        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        query = query.range(from, to).order('date', { ascending: false });

        const { data, error, count } = await query;

        if (error) throw new Error(`Failed to fetch expenses: ${error.message}`);

        return {
            data: (data || []).map(this.mapExpenseFromDB),
            total: count || 0,
            page,
            perPage,
            totalPages: Math.ceil((count || 0) / perPage)
        };
    }

    async getExpense(id: number): Promise<Expense | null> {
        const { data, error } = await supabase
            .from('expenses')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapExpenseFromDB(data) : null;
    }

    async getExpensesByCategory(categoryId: number): Promise<Expense[]> {
        const { data, error } = await supabase
            .from('expenses')
            .select('*')
            .eq('category_id', categoryId)
            .eq('is_active', true)
            .order('date', { ascending: false });

        if (error) throw new Error(`Failed to fetch expenses by category: ${error.message}`);
        return (data || []).map(this.mapExpenseFromDB);
    }

    async createExpense(data: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>): Promise<Expense> {
        const dbExpense = {
            salon_id: data.salonId,
            category_id: data.categoryId,
            amount: data.amount,
            date: data.date,
            description: data.description,
            receipt_url: data.receiptUrl,
            is_active: data.isActive ?? true
        };

        const { data: created, error } = await supabase
            .from('expenses')
            .insert([dbExpense])
            .select()
            .single();

        if (error) throw new Error(`Failed to create expense: ${error.message}`);
        return this.mapExpenseFromDB(created);
    }

    async updateExpense(id: number, data: Partial<Expense>): Promise<Expense> {
        const dbExpense: any = {};
        if (data.salonId !== undefined) dbExpense.salon_id = data.salonId;
        if (data.categoryId !== undefined) dbExpense.category_id = data.categoryId;
        if (data.amount !== undefined) dbExpense.amount = data.amount;
        if (data.date !== undefined) dbExpense.date = data.date;
        if (data.description !== undefined) dbExpense.description = data.description;
        if (data.receiptUrl !== undefined) dbExpense.receipt_url = data.receiptUrl;
        if (data.isActive !== undefined) dbExpense.is_active = data.isActive;
        if (data.updatedBy !== undefined) dbExpense.updated_by = data.updatedBy;

        const { data: updated, error } = await supabase
            .from('expenses')
            .update(dbExpense)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update expense: ${error.message}`);
        return this.mapExpenseFromDB(updated);
    }

    async deleteExpense(id: number): Promise<void> {
        const { error } = await supabase
            .from('expenses')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete expense: ${error.message}`);
    }

    // ============================================
    // REVIEWS
    // ============================================

    async getReviews(salonId: number, filters?: ReviewFilters): Promise<Review[]> {
        let query = supabase
            .from('reviews')
            .select('*')
            .eq('salon_id', salonId);

        if (filters?.workerId) query = query.eq('worker_id', filters.workerId);
        if (filters?.clientId) query = query.eq('client_id', filters.clientId);
        if (filters?.bookingId) query = query.eq('booking_id', filters.bookingId);
        if (filters?.isApproved !== undefined) query = query.eq('is_approved', filters.isApproved);
        if (filters?.isPublic !== undefined) query = query.eq('is_public', filters.isPublic);
        if (filters?.minRating) query = query.gte('rating', filters.minRating);
        if (filters?.maxRating) query = query.lte('rating', filters.maxRating);

        const { data, error } = await query.order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch reviews: ${error.message}`);
        return (data || []).map(this.mapReviewFromDB);
    }

    async getReview(id: number): Promise<Review | null> {
        const { data, error } = await supabase
            .from('reviews')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapReviewFromDB(data) : null;
    }

    async getReviewsByWorker(workerId: number): Promise<Review[]> {
        const { data, error } = await supabase
            .from('reviews')
            .select('*')
            .eq('worker_id', workerId)
            .eq('is_approved', true)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch reviews by worker: ${error.message}`);
        return (data || []).map(this.mapReviewFromDB);
    }

    async getReviewsByClient(clientId: number): Promise<Review[]> {
        const { data, error } = await supabase
            .from('reviews')
            .select('*')
            .eq('client_id', clientId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch reviews by client: ${error.message}`);
        return (data || []).map(this.mapReviewFromDB);
    }

    async createReview(data: Omit<Review, 'id' | 'createdAt' | 'updatedAt'>): Promise<Review> {
        const { data: created, error } = await supabase
            .from('reviews')
            .insert([this.mapReviewToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create review: ${error.message}`);
        return this.mapReviewFromDB(created);
    }

    async updateReview(id: number, data: Partial<Review>): Promise<Review> {
        const { data: updated, error } = await supabase
            .from('reviews')
            .update(this.mapReviewToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update review: ${error.message}`);
        return this.mapReviewFromDB(updated);
    }

    async deleteReview(id: number): Promise<void> {
        const { error } = await supabase
            .from('reviews')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete review: ${error.message}`);
    }

    async approveReview(id: number): Promise<Review> {
        return this.updateReview(id, { isApproved: true });
    }

    // ============================================
    // PROMO CODES
    // ============================================

    async getPromoCodes(salonId: number): Promise<PromoCode[]> {
        const { data, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch promo codes: ${error.message}`);
        return (data || []).map(this.mapPromoCodeFromDB);
    }

    async getPromoCode(id: number): Promise<PromoCode | null> {
        const { data, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('id', id)
            .single();

        if (error) return null;
        return data ? this.mapPromoCodeFromDB(data) : null;
    }

    async getPromoCodeByCode(salonId: number, code: string): Promise<PromoCode | null> {
        const { data, error } = await supabase
            .from('promo_codes')
            .select('*')
            .eq('salon_id', salonId)
            .eq('code', code)
            .single();

        if (error) return null;
        return data ? this.mapPromoCodeFromDB(data) : null;
    }

    async createPromoCode(data: Omit<PromoCode, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>): Promise<PromoCode> {
        const { data: created, error } = await supabase
            .from('promo_codes')
            .insert([this.mapPromoCodeToDB(data)])
            .select()
            .single();

        if (error) throw new Error(`Failed to create promo code: ${error.message}`);
        return this.mapPromoCodeFromDB(created);
    }

    async updatePromoCode(id: number, data: Partial<PromoCode>): Promise<PromoCode> {
        const { data: updated, error } = await supabase
            .from('promo_codes')
            .update(this.mapPromoCodeToDB(data))
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update promo code: ${error.message}`);
        return this.mapPromoCodeFromDB(updated);
    }

    async deletePromoCode(id: number): Promise<void> {
        const { error } = await supabase
            .from('promo_codes')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete promo code: ${error.message}`);
    }

    async incrementPromoCodeUsage(id: number): Promise<void> {
        const promoCode = await this.getPromoCode(id);
        if (!promoCode) return;

        await this.updatePromoCode(id, { usageCount: promoCode.usageCount + 1 });
    }

    // ============================================
    // REFERRALS
    // ============================================

    private mapReferralSettingsFromDB(db: any): ReferralSettings {
        return {
            id: db.id,
            salonId: db.salon_id,
            isActive: db.is_active ?? false,
            referrerRewardType: db.referrer_reward_type || 'percentage',
            referrerRewardValue: Number(db.referrer_reward_value) || 10,
            referredRewardType: db.referred_reward_type || 'percentage',
            referredRewardValue: Number(db.referred_reward_value) || 10,
            maxReferralsPerClient: db.max_referrals_per_client,
            rewardExpiryDays: db.reward_expiry_days || 90,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
        };
    }

    private mapReferralFromDB(db: any): Referral {
        return {
            id: db.id,
            salonId: db.salon_id,
            referrerClientId: db.referrer_client_id,
            referredClientId: db.referred_client_id,
            referralCode: db.referral_code,
            status: db.status,
            referrerPromoCodeId: db.referrer_promo_code_id,
            referredPromoCodeId: db.referred_promo_code_id,
            referrerRewardUsed: db.referrer_reward_used ?? false,
            referredRewardUsed: db.referred_reward_used ?? false,
            completedAt: db.completed_at ? new Date(db.completed_at) : null,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
        };
    }

    async getReferralSettings(salonId: number): Promise<ReferralSettings | null> {
        const { data, error } = await supabase
            .from('referral_settings')
            .select('*')
            .eq('salon_id', salonId)
            .single();

        if (error || !data) return null;
        return this.mapReferralSettingsFromDB(data);
    }

    async upsertReferralSettings(salonId: number, data: Partial<ReferralSettings>): Promise<ReferralSettings> {
        const dbData: Record<string, unknown> = { salon_id: salonId };
        if (data.isActive !== undefined) dbData.is_active = data.isActive;
        if (data.referrerRewardType !== undefined) dbData.referrer_reward_type = data.referrerRewardType;
        if (data.referrerRewardValue !== undefined) dbData.referrer_reward_value = data.referrerRewardValue;
        if (data.referredRewardType !== undefined) dbData.referred_reward_type = data.referredRewardType;
        if (data.referredRewardValue !== undefined) dbData.referred_reward_value = data.referredRewardValue;
        if (data.maxReferralsPerClient !== undefined) dbData.max_referrals_per_client = data.maxReferralsPerClient;
        if (data.rewardExpiryDays !== undefined) dbData.reward_expiry_days = data.rewardExpiryDays;
        dbData.updated_at = new Date().toISOString();

        const { data: upserted, error } = await supabase
            .from('referral_settings')
            .upsert(dbData, { onConflict: 'salon_id' })
            .select()
            .single();

        if (error) throw new Error(`Failed to upsert referral settings: ${error.message}`);
        return this.mapReferralSettingsFromDB(upserted);
    }

    async getReferrals(salonId: number): Promise<Referral[]> {
        const { data, error } = await supabase
            .from('referrals')
            .select('*')
            .eq('salon_id', salonId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch referrals: ${error.message}`);
        return (data || []).map(this.mapReferralFromDB);
    }

    async getReferral(id: number): Promise<Referral | null> {
        const { data, error } = await supabase
            .from('referrals')
            .select('*')
            .eq('id', id)
            .single();

        if (error || !data) return null;
        return this.mapReferralFromDB(data);
    }

    async getReferralsByReferrer(clientId: number): Promise<Referral[]> {
        const { data, error } = await supabase
            .from('referrals')
            .select('*')
            .eq('referrer_client_id', clientId)
            .order('created_at', { ascending: false });

        if (error) throw new Error(`Failed to fetch referrals by referrer: ${error.message}`);
        return (data || []).map(this.mapReferralFromDB);
    }

    async getReferralByReferred(clientId: number): Promise<Referral | null> {
        const { data, error } = await supabase
            .from('referrals')
            .select('*')
            .eq('referred_client_id', clientId)
            .maybeSingle();

        if (error) throw new Error(`Failed to fetch referral by referred: ${error.message}`);
        return data ? this.mapReferralFromDB(data) : null;
    }

    async createReferral(data: Omit<Referral, 'id' | 'createdAt' | 'updatedAt'>): Promise<Referral> {
        const { data: created, error } = await supabase
            .from('referrals')
            .insert([{
                salon_id: data.salonId,
                referrer_client_id: data.referrerClientId,
                referred_client_id: data.referredClientId,
                referral_code: data.referralCode,
                status: data.status,
                referrer_promo_code_id: data.referrerPromoCodeId,
                referred_promo_code_id: data.referredPromoCodeId,
                referrer_reward_used: data.referrerRewardUsed,
                referred_reward_used: data.referredRewardUsed,
                completed_at: data.completedAt?.toISOString() || null,
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to create referral: ${error.message}`);
        return this.mapReferralFromDB(created);
    }

    async updateReferral(id: number, data: Partial<Referral>): Promise<Referral> {
        const dbData: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (data.status !== undefined) dbData.status = data.status;
        if (data.referrerPromoCodeId !== undefined) dbData.referrer_promo_code_id = data.referrerPromoCodeId;
        if (data.referredPromoCodeId !== undefined) dbData.referred_promo_code_id = data.referredPromoCodeId;
        if (data.referrerRewardUsed !== undefined) dbData.referrer_reward_used = data.referrerRewardUsed;
        if (data.referredRewardUsed !== undefined) dbData.referred_reward_used = data.referredRewardUsed;
        if (data.completedAt !== undefined) dbData.completed_at = data.completedAt?.toISOString() || null;

        const { data: updated, error } = await supabase
            .from('referrals')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();

        if (error) throw new Error(`Failed to update referral: ${error.message}`);
        return this.mapReferralFromDB(updated);
    }

    async getClientByReferralCode(salonId: number, code: string): Promise<Client | null> {
        const { data, error } = await supabase
            .from('clients')
            .select('*')
            .eq('salon_id', salonId)
            .eq('referral_code', code)
            .single();

        if (error || !data) return null;
        return this.mapClientFromDB(data);
    }

    // ============================================
    // AUDIT & HISTORY
    // ============================================

    async getInteractionHistory(entityType: string, entityId: number): Promise<InteractionHistory[]> {
        const { data, error } = await supabase
            .from('interaction_history')
            .select('*')
            .eq('entity_type', entityType)
            .eq('entity_id', entityId)
            .order('timestamp', { ascending: false });

        if (error) throw new Error(`Failed to fetch interaction history: ${error.message}`);
        return (data || []).map(this.mapInteractionHistoryFromDB);
    }

    async createInteractionHistory(data: Omit<InteractionHistory, 'id' | 'timestamp'>): Promise<InteractionHistory> {
        const { data: created, error } = await supabase
            .from('interaction_history')
            .insert([{
                entity_type: data.entityType,
                entity_id: data.entityId,
                user_code: data.userCode,
                action: data.action,
                comment: data.comment
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to create interaction history: ${error.message}`);
        return this.mapInteractionHistoryFromDB(created);
    }

    async getComments(entityType: string, entityId: number): Promise<SalonComment[]> {
        const { data, error } = await supabase
            .from('salon_comments')
            .select('*')
            .eq('entity_type', entityType)
            .eq('entity_id', entityId)
            .order('timestamp', { ascending: false });

        if (error) throw new Error(`Failed to fetch comments: ${error.message}`);
        return (data || []).map(this.mapCommentFromDB);
    }

    async createComment(data: Omit<SalonComment, 'id' | 'timestamp'>): Promise<SalonComment> {
        const { data: created, error } = await supabase
            .from('salon_comments')
            .insert([{
                entity_type: data.entityType,
                entity_id: data.entityId,
                user_code: data.userCode,
                text: data.text
            }])
            .select()
            .single();

        if (error) throw new Error(`Failed to create comment: ${error.message}`);
        return this.mapCommentFromDB(created);
    }

    async deleteComment(id: number): Promise<void> {
        const { error } = await supabase
            .from('salon_comments')
            .delete()
            .eq('id', id);

        if (error) throw new Error(`Failed to delete comment: ${error.message}`);
    }

    // ============================================
    // MAPPERS - Part 3
    // ============================================

    private mapIncomeFromDB(db: any): Income {
        return {
            id: db.id,
            salonId: db.salon_id,
            bookingId: db.booking_id,
            bookingIds: db.booking_id ? [db.booking_id] : [],
            clientId: db.client_id,
            clientName: db.client?.name || 'Unknown',
            amount: db.amount || 0,
            discountAmount: db.discount_amount || 0,
            finalAmount: db.final_amount || db.amount || 0,
            date: db.date,
            paymentMethod: db.payment_method || 'Card',
            status: db.status,
            hasInvoice: db.has_invoice || false,
            invoiceUrl: db.invoice_url,
            promoCodeId: db.promo_code_id,
            notes: db.notes,
            tips: db.tips || 0,
            serviceIds: db.income_services?.map((is: any) => is.service_id) || [],
            serviceNames: db.income_services?.map((is: any) => is.services?.name).filter((n: any) => !!n) || [],
            workerIds: db.income_worker_shares?.map((iw: any) => iw.worker_id) || [],
            workerShares: db.income_worker_shares?.map((iw: any) => ({
                workerId: iw.worker_id,
                amount: iw.amount || 0,
                percentage: iw.percentage || 0,
                tips: iw.tips || 0
            })) || [],
            isActive: db.is_active !== false, // Default to true if null
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapIncomeToDB(income: Partial<Income>): any {
        const db: any = {};
        if (income.bookingId !== undefined) db.booking_id = income.bookingId;
        if (income.clientId !== undefined) db.client_id = income.clientId;
        if (income.amount !== undefined) db.amount = income.amount;
        if (income.discountAmount !== undefined) db.discount_amount = income.discountAmount;
        if (income.finalAmount !== undefined) db.final_amount = income.finalAmount;
        if (income.date !== undefined) db.date = income.date;
        if (income.paymentMethod !== undefined) db.payment_method = income.paymentMethod;
        if (income.status !== undefined) db.status = income.status;
        if (income.hasInvoice !== undefined) db.has_invoice = income.hasInvoice;
        if (income.invoiceUrl !== undefined) db.invoice_url = income.invoiceUrl;
        if (income.promoCodeId !== undefined) db.promo_code_id = income.promoCodeId;
        if (income.notes !== undefined) db.notes = income.notes;
        if (income.tips !== undefined) db.tips = income.tips;
        if (income.isActive !== undefined) db.is_active = income.isActive;
        if (income.createdBy !== undefined) db.created_by = income.createdBy;
        if (income.updatedBy !== undefined) db.updated_by = income.updatedBy;
        return db;
    }

    private mapIncomeWorkerShareFromDB(db: any): IncomeWorkerShare {
        return {
            id: db.id,
            incomeId: db.income_id,
            workerId: db.worker_id,
            amount: db.amount,
            percentage: db.percentage,
            tips: db.tips || 0,
            createdAt: new Date(db.created_at)
        };
    }

    private mapExpenseCategoryFromDB(db: any): ExpenseCategory {
        return {
            id: db.id,
            salonId: db.salon_id,
            name: db.name,
            description: db.description,
            color: db.color,
            icon: db.icon,
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapExpenseCategoryToDB(cat: Partial<ExpenseCategory>): any {
        const db: any = {};
        if (cat.name !== undefined) db.name = cat.name;
        if (cat.description !== undefined) db.description = cat.description;
        if (cat.color !== undefined) db.color = cat.color;
        if (cat.icon !== undefined) db.icon = cat.icon;
        if (cat.isActive !== undefined) db.is_active = cat.isActive;
        if (cat.createdBy !== undefined) db.created_by = cat.createdBy;
        if (cat.updatedBy !== undefined) db.updated_by = cat.updatedBy;
        return db;
    }

    private mapExpenseFromDB(db: any): Expense {
        return {
            id: db.id,
            salonId: db.salon_id,
            categoryId: db.category_id,
            amount: db.amount || 0,
            date: db.date,
            description: db.description,
            receiptUrl: db.receipt_url,
            status: db.status || 'Pending',
            isActive: db.is_active,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapExpenseToDB(expense: Partial<Expense>): any {
        const db: any = {};
        if (expense.categoryId !== undefined) db.category_id = expense.categoryId;
        if (expense.amount !== undefined) db.amount = expense.amount;
        if (expense.date !== undefined) db.date = expense.date;
        if (expense.description !== undefined) db.description = expense.description;
        if (expense.receiptUrl !== undefined) db.receipt_url = expense.receiptUrl;
        if (expense.isActive !== undefined) db.is_active = expense.isActive;
        if (expense.createdBy !== undefined) db.created_by = expense.createdBy;
        if (expense.updatedBy !== undefined) db.updated_by = expense.updatedBy;
        return db;
    }

    private mapReviewFromDB(db: any): Review {
        return {
            id: db.id,
            salonId: db.salon_id,
            clientId: db.client_id,
            workerId: db.worker_id,
            bookingId: db.booking_id,
            rating: db.rating,
            comment: db.comment,
            isPublic: db.is_public,
            isApproved: db.is_approved,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at)
        };
    }

    private mapReviewToDB(review: Partial<Review>): any {
        const db: any = {};
        if (review.clientId !== undefined) db.client_id = review.clientId;
        if (review.workerId !== undefined) db.worker_id = review.workerId;
        if (review.bookingId !== undefined) db.booking_id = review.bookingId;
        if (review.rating !== undefined) db.rating = review.rating;
        if (review.comment !== undefined) db.comment = review.comment;
        if (review.isPublic !== undefined) db.is_public = review.isPublic;
        if (review.isApproved !== undefined) db.is_approved = review.isApproved;
        return db;
    }

    private mapPromoCodeFromDB(db: any): PromoCode {
        return {
            id: db.id,
            salonId: db.salon_id,
            code: db.code,
            description: db.description,
            type: db.type,
            value: db.value,
            startDate: db.start_date,
            endDate: db.end_date,
            maxUsage: db.max_usage,
            usageCount: db.usage_count || 0,
            isActive: db.is_active || false,
            affectWorkerShare: db.affect_worker_share || false,
            createdAt: new Date(db.created_at),
            updatedAt: new Date(db.updated_at),
            createdBy: db.created_by,
            updatedBy: db.updated_by
        };
    }

    private mapPromoCodeToDB(code: Partial<PromoCode>): any {
        const db: any = {};
        if (code.salonId !== undefined) db.salon_id = code.salonId;
        if (code.code !== undefined) db.code = code.code;
        if (code.description !== undefined) db.description = code.description;
        if (code.type !== undefined) db.type = code.type;
        if (code.value !== undefined) db.value = code.value;
        if (code.startDate !== undefined) db.start_date = code.startDate;
        if (code.endDate !== undefined) db.end_date = code.endDate;
        if (code.maxUsage !== undefined) db.max_usage = code.maxUsage;
        if (code.usageCount !== undefined) db.usage_count = code.usageCount;
        if (code.isActive !== undefined) db.is_active = code.isActive;
        if (code.affectWorkerShare !== undefined) db.affect_worker_share = code.affectWorkerShare;
        if (code.createdBy !== undefined) db.created_by = code.createdBy;
        if (code.updatedBy !== undefined) db.updated_by = code.updatedBy;
        return db;
    }

    private mapInteractionHistoryFromDB(db: any): InteractionHistory {
        return {
            id: db.id,
            entityType: db.entity_type,
            entityId: db.entity_id,
            userCode: db.user_code,
            action: db.action,
            comment: db.comment,
            timestamp: new Date(db.timestamp)
        };
    }

    private mapCommentFromDB(db: any): any { // Return any or extended type to support 'user' prop
        return {
            id: db.id,
            entityType: db.entity_type,
            entityId: db.entity_id,
            userCode: db.user_code,
            user: db.user_code, // Map code to 'user' for frontend compatibility
            text: db.text,
            timestamp: new Date(db.timestamp)
        };
    }

    // ============================================
    // UTILS / TOKENS
    // ============================================
    async createOneTimeToken(type: string, payload: any, expiresInMinutes: number = 60): Promise<string | null> {
        try {
            const expiresAt = new Date(Date.now() + expiresInMinutes * 60000).toISOString();

            const { data, error } = await supabase
                .from('one_time_tokens')
                .insert({
                    type,
                    payload,
                    expires_at: expiresAt
                })
                .select('id')
                .single();

            if (error) {
                console.error('Supabase: Error creating token (using fallback):', error.message || error.details || JSON.stringify(error));
                throw error;
            }
            return data?.id || null;
        } catch (error) {
            console.warn('Supabase: Token creation failed, using local fallback.');
            // Fallback: Create a local token using localStorage to unblock the user
            try {
                const id = crypto.randomUUID();
                const expiresAt = new Date(Date.now() + expiresInMinutes * 60000).toISOString();
                const token = {
                    id,
                    type,
                    payload,
                    expires_at: expiresAt,
                    used_at: null,
                    created_at: new Date().toISOString()
                };

                // Save to localStorage under specific key for tokens
                const localTokens = JSON.parse(localStorage.getItem('saloon-one-time-tokens') || '[]');
                localTokens.push(token);
                localStorage.setItem('saloon-one-time-tokens', JSON.stringify(localTokens));

                return id;
            } catch (localError) {
                console.error('Local fallback also failed:', localError);
                return null;
            }
        }
    }

    async consumeOneTimeToken(tokenId: string): Promise<any | null> {
        try {
            // First check validity
            const { data: token, error: fetchError } = await supabase
                .from('one_time_tokens')
                .select('*')
                .eq('id', tokenId)
                .single();

            if (fetchError || !token) {
                console.error('Token not found in DB', fetchError);
                // Try looking in local fallback storage
                const localTokens = JSON.parse(localStorage.getItem('saloon-one-time-tokens') || '[]');
                const localTokenIndex = localTokens.findIndex((t: any) => t.id === tokenId);
                const localToken = localTokens[localTokenIndex];

                if (!localToken) return null;

                // Validate local token
                if (new Date(localToken.expires_at) < new Date()) {
                    console.warn('Local Token expired');
                    return null;
                }
                if (localToken.used_at) {
                    console.warn('Local Token already used');
                    return null;
                }

                // Mark as used locally
                localTokens[localTokenIndex].used_at = new Date().toISOString();
                localStorage.setItem('saloon-one-time-tokens', JSON.stringify(localTokens));

                return localToken.payload;
            }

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
            const { error: updateError } = await supabase
                .from('one_time_tokens')
                .update({ used_at: new Date().toISOString() })
                .eq('id', tokenId);

            if (updateError) throw updateError;

            return token.payload;
        } catch (error) {
            console.error('Error consuming token:', error);
            return null;
        }
    }

    // ============================================
    // PAYROLL / SALARY PAYMENTS
    // ============================================

    private mapPaymentFromDB(db: Record<string, unknown>): SalaryPayment {
        return {
            id: db.id as number,
            workerId: db.worker_id as number,
            salonId: db.salon_id as number,
            paymentMonth: db.payment_month as string,
            baseSalary: (db.base_salary as number) || 0,
            commission: (db.commission as number) || 0,
            tips: (db.tips as number) || 0,
            totalAmount: db.total_amount as number,
            paidAmount: db.paid_amount as number,
            paidDate: db.paid_date as string,
            paidBy: db.paid_by as number | undefined,
            notes: db.notes as string | undefined,
            status: db.status as PaymentStatus | undefined,
            workerApprovedAt: db.worker_approved_at as string | undefined,
            workerRejectedAt: db.worker_rejected_at as string | undefined,
            rejectionReason: db.rejection_reason as string | undefined,
            lastStatusChangeAt: db.last_status_change_at as string | undefined,
            lastStatusChangedBy: db.last_status_changed_by as number | undefined,
            createdAt: db.created_at as string | undefined,
            updatedAt: db.updated_at as string | undefined,
        };
    }

    private mapPaymentToDB(payment: Partial<SalaryPayment>): Record<string, unknown> {
        const db: Record<string, unknown> = {};
        if (payment.workerId !== undefined) db.worker_id = payment.workerId;
        if (payment.salonId !== undefined) db.salon_id = payment.salonId;
        if (payment.paymentMonth !== undefined) db.payment_month = payment.paymentMonth;
        if (payment.baseSalary !== undefined) db.base_salary = payment.baseSalary;
        if (payment.commission !== undefined) db.commission = payment.commission;
        if (payment.tips !== undefined) db.tips = payment.tips;
        if (payment.totalAmount !== undefined) db.total_amount = payment.totalAmount;
        if (payment.paidAmount !== undefined) db.paid_amount = payment.paidAmount;
        if (payment.paidDate !== undefined) db.paid_date = payment.paidDate;
        if (payment.paidBy !== undefined) db.paid_by = payment.paidBy;
        if (payment.notes !== undefined) db.notes = payment.notes;
        if (payment.status !== undefined) db.status = payment.status;
        if (payment.lastStatusChangedBy !== undefined) db.last_status_changed_by = payment.lastStatusChangedBy;
        if (payment.lastStatusChangeAt !== undefined) db.last_status_change_at = payment.lastStatusChangeAt;
        return db;
    }

    private mapHistoryFromDB(db: Record<string, unknown>): PaymentStatusHistory {
        return {
            id: db.id as number,
            paymentId: db.payment_id as number,
            previousStatus: db.previous_status as PaymentStatus | undefined,
            newStatus: db.new_status as PaymentStatus,
            changedBy: db.changed_by as number | undefined,
            changedByName: db.changed_by_name as string | undefined,
            changedByRole: db.changed_by_role as string | undefined,
            changedAt: db.changed_at as string,
            reason: db.reason as string | undefined,
            metadata: db.metadata as Record<string, unknown> | undefined,
        };
    }

    async getSalaryPayments(salonId: number, filters?: PayrollFilters): Promise<SalaryPayment[]> {
        let query = supabase.from('salary_payments').select('*').eq('salon_id', salonId);
        if (filters?.workerId) query = query.eq('worker_id', filters.workerId);
        if (filters?.status) query = query.eq('status', filters.status);
        if (filters?.month) query = query.eq('payment_month', filters.month);
        if (filters?.startDate) query = query.gte('paid_date', filters.startDate);
        if (filters?.endDate) query = query.lte('paid_date', filters.endDate);
        query = query.order('paid_date', { ascending: false });
        const { data, error } = await query;
        if (error) throw new Error(`Failed to fetch salary payments: ${error.message}`);
        return (data || []).map((item: Record<string, unknown>) => this.mapPaymentFromDB(item));
    }

    async getSalaryPayment(id: number): Promise<SalaryPayment | null> {
        const { data, error } = await supabase
            .from('salary_payments')
            .select('*')
            .eq('id', id)
            .single();
        if (error) return null;
        return data ? this.mapPaymentFromDB(data as Record<string, unknown>) : null;
    }

    async getSalaryPaymentsByWorker(workerId: number, limit: number = 20): Promise<SalaryPayment[]> {
        const { data, error } = await supabase
            .from('salary_payments')
            .select('*')
            .eq('worker_id', workerId)
            .order('paid_date', { ascending: false })
            .limit(limit);
        if (error) throw new Error(`Failed to fetch worker payments: ${error.message}`);
        return (data || []).map((item: Record<string, unknown>) => this.mapPaymentFromDB(item));
    }

    async getSalaryPaymentsByMonth(salonId: number, month: string): Promise<SalaryPayment[]> {
        const { data, error } = await supabase
            .from('salary_payments')
            .select('*')
            .eq('salon_id', salonId)
            .eq('payment_month', month)
            .order('paid_date', { ascending: false });
        if (error) throw new Error(`Failed to fetch payments by month: ${error.message}`);
        return (data || []).map((item: Record<string, unknown>) => this.mapPaymentFromDB(item));
    }

    async getSalaryPaymentsByStatus(salonId: number, status: PaymentStatus): Promise<SalaryPayment[]> {
        const { data, error } = await supabase
            .from('salary_payments')
            .select('*')
            .eq('salon_id', salonId)
            .eq('status', status)
            .order('paid_date', { ascending: false });
        if (error) throw new Error(`Failed to fetch payments by status: ${error.message}`);
        return (data || []).map((item: Record<string, unknown>) => this.mapPaymentFromDB(item));
    }

    async createSalaryPayment(data: Omit<SalaryPayment, 'id' | 'createdAt' | 'updatedAt'>): Promise<SalaryPayment> {
        const dbData = this.mapPaymentToDB(data);
        dbData.last_status_change_at = new Date().toISOString();
        const { data: created, error } = await supabase
            .from('salary_payments')
            .insert([dbData])
            .select()
            .single();
        if (error) throw new Error(`Failed to create salary payment: ${error.message}`);
        return this.mapPaymentFromDB(created as Record<string, unknown>);
    }

    async updateSalaryPayment(id: number, data: Partial<SalaryPayment>): Promise<SalaryPayment> {
        const dbData = this.mapPaymentToDB(data);
        dbData.updated_at = new Date().toISOString();
        const { data: updated, error } = await supabase
            .from('salary_payments')
            .update(dbData)
            .eq('id', id)
            .select()
            .single();
        if (error) throw new Error(`Failed to update salary payment: ${error.message}`);
        return this.mapPaymentFromDB(updated as Record<string, unknown>);
    }

    async updateSalaryPaymentStatus(id: number, status: PaymentStatus, userId: number, reason?: string): Promise<void> {
        // Try RPC first
        const { error: rpcError } = await supabase.rpc('update_payment_status', {
            p_payment_id: id,
            p_new_status: status,
            p_reason: reason,
            p_changed_by: userId
        });
        if (rpcError) {
            // Fallback to direct update
            const updates: Record<string, unknown> = {
                status,
                last_status_changed_by: userId,
                last_status_change_at: new Date().toISOString(),
            };
            if (reason) updates.notes = reason;
            const { error: updateError } = await supabase
                .from('salary_payments')
                .update(updates)
                .eq('id', id);
            if (updateError) throw new Error(`Failed to update payment status: ${updateError.message}`);
        }
    }

    async deleteSalaryPayment(id: number): Promise<void> {
        const { error } = await supabase
            .from('salary_payments')
            .delete()
            .eq('id', id);
        if (error) throw new Error(`Failed to delete salary payment: ${error.message}`);
    }

    async getPaymentStatusHistory(paymentId: number): Promise<PaymentStatusHistory[]> {
        // Use RPC to bypass permission issues
        const { data, error } = await supabase.rpc('get_payment_history_secure', { p_payment_id: paymentId });
        if (error) {
            // Fallback to direct query
            const { data: directData, error: directError } = await supabase
                .from('payment_status_history')
                .select('*')
                .eq('payment_id', paymentId)
                .order('changed_at', { ascending: false });
            if (directError) throw new Error(`Failed to fetch payment history: ${directError.message}`);
            return (directData || []).map((item: Record<string, unknown>) => this.mapHistoryFromDB(item));
        }
        return (data || []).map((item: Record<string, unknown>) => this.mapHistoryFromDB(item));
    }

    async getPaymentStatusHistoryBulk(paymentIds: number[]): Promise<PaymentStatusHistory[]> {
        if (paymentIds.length === 0) return [];
        // Try RPC for bulk
        const { data, error } = await supabase.rpc('get_payment_history_secure_bulk', { p_payment_ids: paymentIds });
        if (error) {
            // Fallback
            const { data: directData, error: directError } = await supabase
                .from('payment_status_history')
                .select('*')
                .in('payment_id', paymentIds)
                .order('changed_at', { ascending: false });
            if (directError) throw new Error(`Failed to fetch bulk payment history: ${directError.message}`);
            return (directData || []).map((item: Record<string, unknown>) => this.mapHistoryFromDB(item));
        }
        return (data || []).map((item: Record<string, unknown>) => this.mapHistoryFromDB(item));
    }

    async createPaymentStatusHistory(data: Omit<PaymentStatusHistory, 'id'>): Promise<PaymentStatusHistory> {
        const { data: created, error } = await supabase
            .from('payment_status_history')
            .insert([{
                payment_id: data.paymentId,
                previous_status: data.previousStatus,
                new_status: data.newStatus,
                changed_by: data.changedBy,
                changed_at: data.changedAt || new Date().toISOString(),
                reason: data.reason,
                metadata: data.metadata,
            }])
            .select()
            .single();
        if (error) throw new Error(`Failed to create payment status history: ${error.message}`);
        return this.mapHistoryFromDB(created as Record<string, unknown>);
    }
}
