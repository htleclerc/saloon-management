"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { ArrowLeft, ArrowRight, Calendar, Clock, User, Check, X, Plus, Search, Scissors, Heart, AlertCircle, HelpCircle, ChevronRight, Layers, Loader2 } from "lucide-react";

// Local services array removed in favor of ServiceProvider
import { serviceService, salonService, workerService, clientService, availabilityService } from "@/lib/services";
import type { AvailabilitySlot } from "@/lib/domain/rules/availabilityRules";
import type { WorkerDayHours } from "@/lib/domain/rules/scheduleRules";
import type { Salon, SalonWorker, Client, ServiceAddon, SalonSettings, Booking } from "@/types";
import { calculateBookingTotals, calculateDeposit, formatDurationMinutes } from "@/lib/domain/rules/pricingRules";
import ServiceAddonPicker from "@/components/services/ServiceAddonPicker";
import { bookingService } from "@/lib/services";
import { useDataMode } from "@/context/DataModeProvider";
import { requestDepositCheckout } from "@/lib/payment/depositClient";

/** Grid shown when the availability service cannot answer */
const FALLBACK_TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30"];

interface DisplayWorker extends SalonWorker {
    rating: number;
    clients: number;
    available: boolean;
    specialty: string;
    avatar: string;
}

import { useAuth } from "@/context/AuthProvider";
import { useBooking } from "@/context/BookingProvider";
import { BookingStatus } from "@/types";
import { useReadOnlyGuard } from "@/components/guards/ReadOnlyGuard";
import { useToast } from "@/context/ToastProvider";
import { useConfirm } from "@/context/ConfirmProvider";
import { useTranslation } from "@/i18n";
import { useCurrency } from "@/hooks/useCurrency";
import { format } from "date-fns";
import { fr, enUS, es } from "date-fns/locale";

function BookAppointmentContent() {
    const { t, language } = useTranslation();
    const { user, isClient, isSuperAdmin, isOwner, isManager, isWorker } = useAuth();
    const isAdmin = isSuperAdmin || isOwner || isManager;
    const { addBooking, updateBooking, bookings } = useBooking();
    const { handleReadOnlyClick } = useReadOnlyGuard();
    const { format: formatCurrency } = useCurrency();
    const router = useRouter();
    const searchParams = useSearchParams();
    const urlSalonId = searchParams.get("salonId");

    const [isEditMode, setIsEditMode] = useState(false);
    const [step, setStep] = useState<number>(isClient ? 1 : 0); // Admins start at Step 0: Client Selection, Clients at 1: Salon
    const [selectedSalon, setSelectedSalon] = useState<any>(null);
    const [selectedServices, setSelectedServices] = useState<any[]>([]);
    const [selectedWorkers, setSelectedWorkers] = useState<any[]>([]);
    const [availableAddons, setAvailableAddons] = useState<ServiceAddon[]>([]);
    const [selectedAddonIds, setSelectedAddonIds] = useState<number[]>([]);
    const [salonSettings, setSalonSettings] = useState<SalonSettings | null>(null);
    const [acceptedTerms, setAcceptedTerms] = useState<boolean[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { mode: dataMode } = useDataMode();
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
    const [selectedTime, setSelectedTime] = useState("");
    const [anyProfessional, setAnyProfessional] = useState(true); // Default: any professional is selected
    const [initialBooking, setInitialBooking] = useState<any>(null);
    const [serviceDetails, setServiceDetails] = useState("");
    const [bookingComment, setBookingComment] = useState("");
    const [salonSearch, setSalonSearch] = useState("");
    const [clientSearch, setClientSearch] = useState("");
    const [showMobileHelp, setShowMobileHelp] = useState(false);

    const [clientInfo, setClientInfo] = useState({
        name: user?.name || "",
        phone: "",
        email: user?.email || "",
        isAnonymous: false,
        isAddingNewClient: false,
        selectedClientId: user?.id ? Number(user.id) : null as number | null
    });

    // Service & Admin State
    // Service & Admin State
    const [services, setServices] = useState<any[]>([]);
    const [salons, setSalons] = useState<Salon[]>([]);
    const [workers, setWorkers] = useState<DisplayWorker[]>([]);

    // Function to load workers and their stats
    const loadWorkers = async (salonId: number) => {
        try {
            const [workersList, statsList] = await Promise.all([
                workerService.getAll(salonId),
                workerService.getStatsBySalon(salonId)
            ]);

            const mergedWorkers: DisplayWorker[] = workersList.map(w => {
                const stat = statsList.find(s => s.workerId === w.id);
                return {
                    ...w,
                    rating: stat?.avgRating || 5.0,
                    clients: stat?.totalClients || 0,
                    available: w.status === 'Active',
                    specialty: w.specialties?.[0] || 'General',
                    avatar: w.avatarUrl || w.name.charAt(0)
                };
            });
            setWorkers(mergedWorkers);
        } catch (error) {
            console.error("Failed to load workers", error);
            setWorkers([]);
        }
    };

    // Load initial data
    useEffect(() => {
        const loadInitialData = async () => {
            try {
                const fetchedSalons = await salonService.getAll();
                setSalons(fetchedSalons);

                // If urlSalonId is present, we might want to load its services/workers immediately
                if (urlSalonId) {
                    loadWorkers(Number(urlSalonId));
                }
            } catch (error) {
                console.error("Failed to load salons", error);
            }
        };
        loadInitialData();
    }, []);

    // Effect to reload services when salon changes
    useEffect(() => {
        if (selectedSalon?.id) {
            const salonId = Number(selectedSalon.id);
            serviceService.getAll(salonId).then(setServices);
            loadWorkers(salonId);
        } else {
            // Reset
            setServices([]);
            setWorkers([]);
        }
    }, [selectedSalon]);

    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
    const [serviceSearch, setServiceSearch] = useState("");
    const [newServiceName, setNewServiceName] = useState("");
    const [newServicePrice, setNewServicePrice] = useState("");
    const [newServiceDuration, setNewServiceDuration] = useState("");

    // Pagination for Clients
    const [visibleClientsCount, setVisibleClientsCount] = useState(10);

    const filteredServices = services.filter(s => s.name.toLowerCase().includes(serviceSearch.toLowerCase()));

    // Logic: Show first 12, then "View All" button
    const SERVICES_LIMIT = 12;
    const showModalTrigger = services.length > SERVICES_LIMIT;
    const visibleServices = services.slice(0, SERVICES_LIMIT);

    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const handleSaveNewService = async () => {
        if (handleReadOnlyClick()) return;
        if (!newServiceName || !newServicePrice) {
            showToast(t("common.error"), t("services.namePriceRequired"), "warning");
            return;
        }
        try {
            await serviceService.create({
                salonId: selectedSalon?.id || 1,
                name: newServiceName,
                price: Number(newServicePrice),
                duration: parseInt(newServiceDuration) || 60,
                categoryId: undefined,
                description: "Added via Admin Interface",
                isActive: true
            });
            showToast(t("common.success"), t("services.addedToCatalog"), "success");
            setNewServiceName("");
            setNewServicePrice("");
            setNewServiceDuration("");
            // Reload
            if (selectedSalon?.id) serviceService.getAll(Number(selectedSalon.id)).then(setServices);
        } catch (e) {
            console.error(e);
            showToast(t("common.error"), t("services.addFailed"), "error");
        }
    };

    // Virtual "Other" Service ID for UI handling
    const OTHER_SERVICE_ID = 9999;

    // Load the extras offered on the selected services; drop selections that are no longer offered
    const selectedServiceKey = selectedServices
        .map(s => s.id)
        .filter(id => typeof id === 'number' && id !== OTHER_SERVICE_ID)
        .sort((a, b) => a - b)
        .join(',');

    useEffect(() => {
        const ids = selectedServiceKey ? selectedServiceKey.split(',').map(Number) : [];
        let cancelled = false;
        const load = ids.length === 0
            ? Promise.resolve([] as ServiceAddon[])
            : serviceService.getAddonsForServices(ids, true);
        load
            .then(addons => {
                if (cancelled) return;
                setAvailableAddons(addons);
                setSelectedAddonIds(prev => prev.filter(id => addons.some(a => a.id === id)));
            })
            .catch(err => {
                console.error("Failed to load service add-ons", err);
                if (!cancelled) setAvailableAddons([]);
            });
        return () => { cancelled = true; };
    }, [selectedServiceKey]);

    const selectedAddons = useMemo(
        () => availableAddons.filter(a => selectedAddonIds.includes(a.id)),
        [availableAddons, selectedAddonIds]
    );

    // Live totals (services + extras). Custom "Other" service has no price/duration yet.
    const totals = useMemo(() => calculateBookingTotals(
        selectedServices.filter(s => typeof s.id === 'number' && s.id !== OTHER_SERVICE_ID),
        selectedAddons
    ), [selectedServices, selectedAddons]);
    const hasCustomService = selectedServices.some(s => s.id === OTHER_SERVICE_ID);
    const bookingDuration = totals.totalDuration > 0 ? totals.totalDuration : 60;

    // Salon booking rules (deposit, terms) for the selected salon
    const selectedSalonId = selectedSalon?.id ? Number(selectedSalon.id) : 0;

    // Free start times of the chosen date: salon hours, stylist hours and time off, existing bookings
    const editingId = searchParams.get("edit");
    const selectedWorkerKey = selectedWorkers.map(w => w.id).join(',');
    const [daySlots, setDaySlots] = useState<AvailabilitySlot[]>([]);
    const [dayWorkerHours, setDayWorkerHours] = useState<Record<number, WorkerDayHours>>({});
    const [dayClosed, setDayClosed] = useState(false);
    const [slotsLoading, setSlotsLoading] = useState(false);
    useEffect(() => {
        if (step !== 4 || !selectedDate) return;
        const salonId = Number(selectedSalon?.id || urlSalonId || 1);
        let cancelled = false;
        setSlotsLoading(true);
        availabilityService.getDaySlots(salonId, {
            date: selectedDate,
            duration: bookingDuration,
            workerIds: selectedWorkerKey ? selectedWorkerKey.split(',').map(Number) : [],
            excludeBookingId: editingId ? parseInt(editingId) : undefined,
            now: new Date(),
        }).then(result => {
            if (cancelled) return;
            setDaySlots(result.slots);
            setDayWorkerHours(result.workerHours);
            setDayClosed(result.closed);
        }).catch(err => {
            console.error("Failed to load availability", err);
            if (cancelled) return;
            // Degraded mode: the classic grid, every time open
            setDaySlots(FALLBACK_TIMES.map(time => ({ time, available: true, freeWorkerIds: [] })));
            setDayWorkerHours({});
            setDayClosed(false);
        }).finally(() => {
            if (!cancelled) setSlotsLoading(false);
        });
        return () => { cancelled = true; };
    }, [step, selectedDate, bookingDuration, selectedWorkerKey, selectedSalon?.id, urlSalonId, editingId]);

    // A time picked earlier that is no longer free is dropped (the slot of the booking being edited stays)
    useEffect(() => {
        if (slotsLoading || !selectedTime || daySlots.length === 0) return;
        const keepsOwnSlot = isEditMode && initialBooking && initialBooking.date === selectedDate && initialBooking.time === selectedTime;
        if (!keepsOwnSlot && !daySlots.some(s => s.time === selectedTime && s.available)) setSelectedTime("");
    }, [daySlots, slotsLoading, selectedTime, selectedDate, isEditMode, initialBooking]);

    const stylistHoursNotes = useMemo(() => selectedWorkers.flatMap((w: DisplayWorker) => {
        const hours = dayWorkerHours[w.id];
        if (!hours) return [];
        if (!hours.active) {
            const reason = hours.timeOff?.reason;
            const text = reason
                ? t('booking.scheduleSelection.stylistOffReason', { name: w.name, reason })
                : t('booking.scheduleSelection.stylistOff', { name: w.name });
            return [{ id: w.id, off: true, text }];
        }
        return [{ id: w.id, off: false, text: t('booking.scheduleSelection.stylistHours', { name: w.name, start: hours.start, end: hours.end }) }];
    }), [selectedWorkers, dayWorkerHours, t]);

    const slotGroups = useMemo(() => {
        const hourOf = (time: string) => Number(time.split(':')[0]);
        return [
            { key: 'morning', icon: '🌅', label: t('booking.scheduleSelection.morning'), slots: daySlots.filter(s => hourOf(s.time) < 12) },
            { key: 'afternoon', icon: '☀️', label: t('booking.scheduleSelection.afternoon'), slots: daySlots.filter(s => hourOf(s.time) >= 12 && hourOf(s.time) < 18) },
            { key: 'evening', icon: '🌙', label: t('booking.scheduleSelection.evening'), slots: daySlots.filter(s => hourOf(s.time) >= 18) },
        ].filter(g => g.slots.length > 0);
    }, [daySlots, t]);
    const hasFreeSlot = daySlots.some(s => s.available);
    useEffect(() => {
        let cancelled = false;
        const load = selectedSalonId
            ? salonService.getSettings(selectedSalonId)
            : Promise.resolve(null as SalonSettings | null);
        load
            .then(settings => {
                if (cancelled) return;
                setSalonSettings(settings);
                setAcceptedTerms((settings?.bookingTerms || []).map(() => false));
            })
            .catch(err => {
                console.error("Failed to load salon settings", err);
                if (!cancelled) setSalonSettings(null);
            });
        return () => { cancelled = true; };
    }, [selectedSalonId]);

    const bookingTerms = useMemo(() => salonSettings?.bookingTerms || [], [salonSettings]);
    const allTermsAccepted = bookingTerms.length === 0 || bookingTerms.every((_, i) => acceptedTerms[i]);
    // Deposit applies to online bookings made by the client
    const depositAmount = isClient && !isEditMode ? calculateDeposit(totals.totalPrice, salonSettings) : 0;

    /**
     * Start the deposit payment for a freshly created booking.
     * Demo data mode (localStorage) simulates a paid deposit; otherwise a checkout session is requested.
     */
    const startDepositPayment = async (booking: Booking) => {
        if (dataMode === 'demo-local') {
            await bookingService.markDeposit(booking.id, 'paid', 'DEMO');
            showToast(t("common.success"), t("booking.deposit.demoPaid", { amount: formatCurrency(depositAmount) }), "success");
            router.push("/appointments");
            return;
        }
        const result = await requestDepositCheckout(booking.id);
        if (result.kind === 'redirect') {
            window.location.href = result.url;
            return;
        }
        if (result.kind === 'demo') {
            await bookingService.markDeposit(booking.id, 'paid', 'DEMO');
            showToast(t("common.success"), t("booking.deposit.demoPaid", { amount: formatCurrency(depositAmount) }), "success");
            router.push("/appointments");
            return;
        }
        showToast(t("common.warning"), result.message || t("booking.deposit.paymentUnavailable"), "warning");
        router.push("/appointments");
    };

    // Derive favorites from booking history
    const favoriteSalonIds = useMemo(() => {
        return Array.from(new Set(bookings
            .filter(b => b.clientId === (user?.id ? Number(user.id) : 0))
            .map(b => b.salonId)));
    }, [bookings, user]);

    const favoriteServiceIds = useMemo(() => {
        const ids = bookings
            .filter(b => b.clientId === (user?.id ? Number(user.id) : 0))
            .flatMap(b => b.serviceIds);
        return Array.from(new Set(ids));
    }, [bookings, user]);

    const filteredAndSortedSalons = useMemo(() => {
        return salons
            .filter(s => {
                const matchesName = s.name.toLowerCase().includes(salonSearch.toLowerCase());
                // service check might be harder with dynamic services fetching. 
                // We'd need to fetch services for all salons to filter by service name.
                // For now, let's filter by salon name only or rely on pre-fetched services if we fetch all.
                // But we only fetch services for selected salon usually.
                // Let's assume matchesName is primary.
                return matchesName;
            })
            .sort((a, b) => {
                const aFav = favoriteSalonIds.includes(Number(a.id));
                const bFav = favoriteSalonIds.includes(Number(b.id));
                if (aFav && !bFav) return -1;
                if (!aFav && bFav) return 1;
                return 0;
            });
    }, [salonSearch, favoriteSalonIds]); // Re-run if search/favorites change

    const [dbClients, setDbClients] = useState<Client[]>([]);

    useEffect(() => {
        if ((isAdmin || isWorker) && selectedSalon?.id) {
            clientService.getAll(Number(selectedSalon.id)).then(setDbClients).catch(console.error);
        } else if (isAdmin || isWorker) {
            // Fallback or load all? Usually by salon.
            // If no salon selected yet, maybe wait?
        }
    }, [isAdmin, isWorker, selectedSalon]);

    // Extract unique clients from bookings and merge with DB clients
    const existingClients = useMemo(() => {
        const clientMap = new Map();

        // 1. Add DB Clients first
        dbClients.forEach(c => {
            clientMap.set(c.id, {
                id: c.id,
                name: c.name,
                email: c.email,
                phone: c.phone
            });
        });

        // 2. Add Booking Clients (overriding or adding new ones if not in DB)
        bookings.forEach(b => {
            if (b.clientId && b.clientId > 0 && b.clientName) {
                // Only add if not already present or to enrich?
                // Booking might have ephemeral data, but DB is source of truth.
                // If ID matches, prefer DB data usually, but booking might have specific contact info used at that time.
                // Let's ensure we don't duplicate.
                if (!clientMap.has(b.clientId)) {
                    clientMap.set(b.clientId, {
                        id: typeof b.clientId === 'number' ? b.clientId : 0,
                        name: b.clientName,
                        email: b.notes || "",
                        phone: ""
                    });
                }
            }
        });
        return Array.from(clientMap.values());
    }, [bookings, dbClients]);

    const filteredClients = useMemo(() => {
        if (!clientSearch) return existingClients;
        return existingClients.filter(c =>
            c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
            (c.email && c.email.toLowerCase().includes(clientSearch.toLowerCase())) ||
            (c.phone && c.phone.includes(clientSearch))
        );
    }, [clientSearch, existingClients]);

    // Automatic salon selection for admins, and for clients when the owner has a single salon
    useEffect(() => {
        if (!selectedSalon && salons.length > 0 && (isAdmin || (isClient && salons.length === 1))) {
            setSelectedSalon(salons[0]);
        }
    }, [isAdmin, isClient, selectedSalon, salons]);

    const handleNext = () => {
        if (step === 0 && !isClient) {
            setStep(2); // Skip Salon for Admin/Workers
        } else if (step < 5) {
            setStep(step + 1);
        }
    };

    const handleBack = () => {
        if (step === 2 && !isClient) {
            setStep(0); // Skip Salon back to Client for Admin
        } else if (step > (isClient ? 1 : 0)) {
            setStep(step - 1);
        }
    };

    // Handle deep linking and pre-selection
    useEffect(() => {
        if (urlSalonId) {
            const salon = salons.find(s => s.id === Number(urlSalonId));
            if (salon) {
                setSelectedSalon(salon);
                if (isClient && step === 1) {
                    setStep(2); // Jump to Services if salon is already known
                }
            }
        }
    }, [urlSalonId, isClient]);

    // Handle Edit Mode pre-filling
    useEffect(() => {
        const editId = searchParams.get("edit");
        if (editId && bookings.length > 0) {
            const bookingToEdit = bookings.find(b => b.id === parseInt(editId));
            if (bookingToEdit && !isEditMode) {
                setIsEditMode(true);
                // Try to find client details if available
                const client = existingClients.find(c => c.id === bookingToEdit.clientId);

                setClientInfo({
                    name: bookingToEdit.clientName || "",
                    email: client?.email || "",
                    phone: client?.phone || "",
                    isAnonymous: bookingToEdit.clientId === 0,
                    isAddingNewClient: false,
                    selectedClientId: bookingToEdit.clientId || null
                });

                const salon = salons.find(s => s.id === Number(bookingToEdit.salonId));
                if (salon) setSelectedSalon(salon);

                const selectedSrvs = services.filter(s => (bookingToEdit.serviceIds || []).includes(s.id));
                setSelectedServices(selectedSrvs);

                const selectedWrks = workers.filter(w => (bookingToEdit.workerIds || []).includes(w.id));
                setSelectedWorkers(selectedWrks);
                setSelectedAddonIds(bookingToEdit.addonIds || []);

                setSelectedDate(bookingToEdit.date);
                setSelectedTime(bookingToEdit.time);
                setServiceDetails(bookingToEdit.notes || "");
                setInitialBooking(bookingToEdit);

                // Check for jump step
                const jumpStep = searchParams.get("step");
                if (jumpStep !== null) {
                    setStep(parseInt(jumpStep));
                } else {
                    setStep(5);
                }
            }
        }
    }, [searchParams, bookings, isEditMode]);

    // Edit mode: the team and the services load after the salon is known; pick them once they arrive
    useEffect(() => {
        if (!isEditMode || !initialBooking) return;
        const teamIds: number[] = initialBooking.workerIds || [];
        if (selectedWorkers.length === 0 && workers.length > 0 && teamIds.length > 0) {
            const team = workers.filter(w => teamIds.includes(w.id));
            if (team.length > 0) {
                setSelectedWorkers(team);
                setAnyProfessional(false);
            }
        }
        const serviceIds: number[] = initialBooking.serviceIds || [];
        if (selectedServices.length === 0 && services.length > 0 && serviceIds.length > 0) {
            const picked = services.filter(s => serviceIds.includes(s.id));
            if (picked.length > 0) setSelectedServices(picked);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isEditMode, initialBooking, workers, services]);

    // Update client info if user changes
    useEffect(() => {
        if (user) {
            setClientInfo(prev => ({
                ...prev,
                name: user.name,
                email: user.email || ""
            }));
        }
    }, [user]);

    const toggleService = (service: any) => {
        setSelectedServices(prev =>
            prev.find(s => s.id === service.id)
                ? prev.filter(s => s.id !== service.id)
                : [...prev, service]
        );
    };

    const toggleWorker = (worker: any) => {
        setAnyProfessional(false); // Selecting a specific worker deselects "Any Professional"
        setSelectedWorkers(prev =>
            prev.find(w => w.id === worker.id)
                ? prev.filter(w => w.id !== worker.id)
                : [...prev, worker]
        );
    };

    const canProceed = () => {
        switch (step) {
            case 0: return clientInfo.isAnonymous || clientInfo.name; // For Admin
            case 1: return selectedSalon !== null;
            case 2: return selectedServices.length > 0 && (selectedServices.find(s => s.id === 7) ? serviceDetails.trim() !== "" : true);
            case 3: return anyProfessional || selectedWorkers.length > 0; // "Any Professional" is a valid choice
            case 4: return selectedDate !== "" && selectedTime !== "";
            case 5: return !isSubmitting && (!isClient || isEditMode || allTermsAccepted);
            default: return false;
        }
    };

    const handleSubmit = () => {
        if (handleReadOnlyClick()) return;
        const totalDuration = bookingDuration;

        if (isEditMode) {
            const editId = searchParams.get("edit");
            if (editId) {
                setIsSubmitting(true);
                updateBooking(parseInt(editId), {
                    salonId: Number(selectedSalon?.id || urlSalonId || 1),
                    clientId: clientInfo.selectedClientId !== null ? clientInfo.selectedClientId : undefined,
                    clientName: clientInfo.name,
                    serviceIds: selectedServices.map(s => s.id),
                    workerIds: selectedWorkers.map(w => w.id),
                    addonIds: selectedAddonIds,
                    date: selectedDate,
                    time: selectedTime,
                    duration: totalDuration,
                }).then(result => {
                    if (result.ok) {
                        showToast(t("common.success"), t("booking.updateSuccess"), "success");
                        router.push("/appointments");
                    } else {
                        showToast(t("common.error"), result.error || t("common.updateError"), "error");
                    }
                }).finally(() => setIsSubmitting(false));
            }
            return;
        } else {
            const processBooking = async () => {
                let clientId = clientInfo.selectedClientId !== null
                    ? clientInfo.selectedClientId
                    : (clientInfo.isAnonymous ? 0 : (user?.id ? Number(user.id) : 0));
                let clientName = clientInfo.name;

                // Create a new client if requested
                if (clientInfo.isAddingNewClient && !clientInfo.isAnonymous) {
                    try {
                        const newClient = await clientService.create({
                            salonId: Number(selectedSalon?.id || urlSalonId || 1),
                            name: clientInfo.name,
                            phone: clientInfo.phone,
                            email: clientInfo.email,
                            isActive: true
                        });
                        clientId = newClient.id;
                        clientName = newClient.name;
                    } catch (err: any) {
                        console.error("Failed to create client", err);
                        showToast(t("common.error"), err.message || t("booking.clientCreateFailed"), "error");
                        return;
                    }
                }

                try {
                    setIsSubmitting(true);
                    const created = await addBooking({
                        salonId: Number(selectedSalon?.id || urlSalonId || 1),
                        clientId: clientId,
                        clientName: clientName,
                        serviceIds: selectedServices.map(s => s.id),
                        workerIds: selectedWorkers.map(w => w.id),
                        addonIds: selectedAddonIds,
                        date: selectedDate,
                        time: selectedTime,
                        duration: totalDuration,
                        status: (isClient ? 'Pending' : 'Confirmed') as BookingStatus,
                        notes: bookingComment || undefined,
                        totalPrice: hasCustomService ? undefined : totals.totalPrice,
                        collectDeposit: isClient,
                        termsAccepted: isClient && bookingTerms.length > 0
                    });
                    showToast(t("common.success"), t("booking.createSuccess"), "success");
                    if (isClient && (created.depositAmount || 0) > 0) {
                        await startDepositPayment(created);
                        return;
                    }
                    router.push("/appointments");
                } catch (err: any) {
                    console.error("Failed to create booking:", err);
                    showToast(t("common.error"), err.message || t("booking.clientCreateFailed"), "error");
                } finally {
                    setIsSubmitting(false);
                }
            };

            processBooking();
            return; // Exit as processBooking handles router.push
        }

        router.push("/appointments");
    };

    const handleUpdateCurrentStep = () => {
        if (handleReadOnlyClick()) return;
        const editId = searchParams.get("edit");
        if (!editId || !isEditMode) return;

        const totalDuration = bookingDuration;

        updateBooking(parseInt(editId), {
            salonId: selectedSalon?.id || urlSalonId || "tenant_1",
            clientId: clientInfo.selectedClientId !== null ? clientInfo.selectedClientId : undefined,
            clientName: clientInfo.name,
            // Client email/phone are not stored on booking directly in this schema, assumed handled by backend or separate update
            serviceIds: selectedServices.map(s => s.id),
            addonIds: selectedAddonIds,
            notes: serviceDetails, // Mapped custom details to notes
            workerIds: selectedWorkers.map(w => w.id),
            date: selectedDate,
            time: selectedTime,
            duration: totalDuration,
        }).then(result => {
            if (!result.ok) showToast(t("common.error"), result.error || t("common.updateError"), "error");
        });

        // After individual update, go back to summary
        setStep(5);
    };

    const handleStepJump = (targetStep: number) => {
        if (isEditMode) {
            setStep(targetStep);
        }
    };

    // Helper for locale
    const getLocale = () => {
        switch (language) {
            case 'fr': return fr;
            case 'es': return es;
            default: return enUS;
        }
    };

    return (
        <div
            className="min-h-screen"
            style={{
                background: "linear-gradient(135deg, var(--color-primary-light) 0%, #ffffff 50%, #f9fafb 100%)"
            }}
        >
            <div className="max-w-6xl mx-auto px-4 py-8">
                {/* Header */}
                <div className="mb-8">
                    <Link href="/appointments" className="inline-flex items-center text-[var(--color-primary)] hover:opacity-80 mb-4 transition-opacity">
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        {t('booking.backToAppointments')}
                    </Link>
                    <h1 className="text-4xl font-bold text-gray-900 mb-2">
                        {t('booking.title')} {selectedSalon ? `${t('booking.at')} ${selectedSalon.name}` : ""}
                    </h1>
                    <p className="text-gray-600">{t('booking.subtitle')}</p>
                </div>

                {/* Progress Steps */}
                <div className="mb-8">
                    <div className="flex items-center justify-between max-w-4xl mx-auto overflow-hidden">
                        {[
                            { num: 0, label: t('booking.steps.client'), roles: ['super_admin', 'manager', 'worker'] },
                            { num: 1, label: t('booking.steps.salon'), roles: ['client'] }, // Admin skips salon selection
                            { num: 2, label: t('booking.steps.services') },
                            { num: 3, label: t('booking.steps.workers') },
                            { num: 4, label: t('booking.steps.schedule') },
                            { num: 5, label: t('booking.steps.summary') }
                        ].filter(s => !s.roles || s.roles.includes(user?.role || '')).map((s, idx, arr) => (
                            <div key={s.num} className="flex items-center flex-1 last:flex-none">
                                <button
                                    onClick={() => handleStepJump(s.num)}
                                    disabled={!isEditMode}
                                    className={`flex flex-col items-center flex-1 transition-all ${isEditMode ? 'hover:scale-110 cursor-pointer' : 'cursor-default'}`}
                                >
                                    <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm transition-all ${step >= s.num ? 'bg-[var(--color-primary)] text-white shadow-md shadow-[var(--color-primary-light)]' : 'bg-gray-200 text-gray-500'}`}>
                                        {step > s.num ? <Check className="w-4 h-4 sm:w-5 sm:h-5" /> : idx + 1}
                                    </div>
                                    <span className={`text-[8px] sm:text-[10px] mt-2 font-bold uppercase tracking-wider text-center line-clamp-1 ${step >= s.num ? 'text-[var(--color-primary)]' : 'text-gray-500'}`}>
                                        <span className="hidden xs:inline">{s.label}</span>
                                        {step === s.num && <span className="xs:hidden">{s.label}</span>}
                                    </span>
                                </button>
                                {idx < arr.length - 1 && (
                                    <div className={`flex-1 h-0.5 mx-1 sm:mx-2 rounded transition-all ${step > s.num ? 'bg-[var(--color-primary)]' : 'bg-gray-200'}`} />
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Step 0: Select Client (Admin/Worker only) */}
                {(step === 0) && !isClient && (
                    <Card className="p-8">
                        <h2 className="text-2xl font-bold text-gray-900 mb-6 font-primary">{t('booking.clientSelection.title')}</h2>
                        <div className="space-y-6">
                            {/* Two Buttons Side-by-Side */}
                            <div className="flex flex-col gap-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => setClientInfo({ ...clientInfo, isAnonymous: true, isAddingNewClient: false, name: "Anonymous Client", selectedClientId: 0 })}
                                        className={`p-4 rounded-xl border-2 transition-all flex items-center justify-center gap-3 ${clientInfo.isAnonymous ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]' : 'border-gray-100 hover:border-[var(--color-primary-light)]'}`}
                                    >
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${clientInfo.isAnonymous ? 'bg-[var(--color-primary)] text-white' : 'bg-gray-100 text-gray-400 group-hover:bg-[var(--color-primary-light)] group-hover:text-[var(--color-primary)]'}`}>
                                            <X className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <span className="font-bold text-sm block">{t('booking.clientSelection.anonymous')}</span>
                                        </div>
                                        {clientInfo.isAnonymous && <Check className="w-5 h-5 text-[var(--color-primary)] ml-auto" />}
                                    </button>

                                    <button
                                        onClick={() => setClientInfo({ ...clientInfo, isAnonymous: false, isAddingNewClient: true, name: "", selectedClientId: null })}
                                        className={`p-4 rounded-xl border-2 transition-all flex items-center justify-center gap-3 ${clientInfo.isAddingNewClient ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]' : 'border-gray-100 hover:border-[var(--color-primary-light)]'}`}
                                    >
                                        <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${clientInfo.isAddingNewClient ? 'bg-[var(--color-primary)] text-white' : 'bg-[var(--color-primary-light)] text-[var(--color-primary)]'}`}>
                                            <Plus className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <span className="font-bold text-sm block">{t('booking.clientSelection.newClient')}</span>
                                        </div>
                                        {clientInfo.isAddingNewClient && <Check className="w-5 h-5 text-[var(--color-primary)] ml-auto" />}
                                    </button>
                                </div>

                                {/* Dynamic Content Area (Full Width) */}
                                <div>
                                    {/* Anonymous Warning */}
                                    {clientInfo.isAnonymous && (
                                        <div className="p-4 bg-orange-50 text-orange-700 rounded-xl border border-orange-100 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                                            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                                            <div className="flex-1">
                                                <p className="font-bold text-sm">{t('booking.clientSelection.warningTitle')}</p>
                                                <p className="text-xs mt-1 opacity-90">{t('booking.clientSelection.warningMessage')}</p>
                                            </div>
                                            <Button size="sm" onClick={() => setStep(1)} className="bg-orange-600 hover:bg-orange-700 text-white border-none shadow-none">
                                                {t('booking.clientSelection.continue')}
                                            </Button>
                                        </div>
                                    )}

                                    {/* New Client Form */}
                                    {clientInfo.isAddingNewClient && (
                                        <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 animate-in fade-in slide-in-from-top-2">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <label className="text-sm font-bold text-gray-700">{t('booking.clientSelection.fullName')} <span className="text-red-500">*</span></label>
                                                    <input
                                                        type="text"
                                                        value={clientInfo.name}
                                                        onChange={(e) => setClientInfo({ ...clientInfo, name: e.target.value })}
                                                        className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none bg-white"
                                                        placeholder="e.g. Marie Dubois"
                                                        autoFocus
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="text-sm font-bold text-gray-700">{t('booking.clientSelection.phone')}</label>
                                                    <input
                                                        type="tel"
                                                        value={clientInfo.phone}
                                                        onChange={(e) => setClientInfo({ ...clientInfo, phone: e.target.value })}
                                                        className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none bg-white"
                                                        placeholder="06 00 00 00 00"
                                                    />
                                                </div>
                                                <div className="col-span-full flex justify-end">
                                                    <Button
                                                        onClick={() => setStep(1)}
                                                        disabled={!clientInfo.name}
                                                        className="w-full sm:w-auto"
                                                    >
                                                        {t('booking.clientSelection.continue')}
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Divider with Text */}
                            <div className="relative py-2">
                                <div className="absolute inset-0 flex items-center">
                                    <span className="w-full border-t border-gray-200" />
                                </div>
                                <div className="relative flex justify-center text-xs uppercase">
                                    <span className="bg-white px-2 text-gray-500 font-bold tracking-wider">{t('booking.clientSelection.orExisting')}</span>
                                </div>
                            </div>

                            {/* Inline Search and List */}
                            <div className="space-y-4">
                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                    <input
                                        type="text"
                                        placeholder={t('booking.clientSelection.searchPlaceholder')}
                                        className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none transition-shadow"
                                        value={clientSearch}
                                        onChange={(e) => {
                                            setClientSearch(e.target.value);
                                            setVisibleClientsCount(10); // Reset pagination
                                        }}
                                    />
                                </div>

                                <div className="space-y-2">
                                    {filteredClients.length === 0 ? (
                                        <div className="text-center py-8 text-gray-500 border-2 border-dashed border-gray-100 rounded-xl">
                                            <p className="text-sm font-medium">{t('booking.clientSelection.noClientFound')}</p>
                                            <p className="text-xs mt-1">{t('booking.clientSelection.tryDifferent')}</p>
                                        </div>
                                    ) : (
                                        <>
                                            {filteredClients.slice(0, visibleClientsCount).map(c => (
                                                <button
                                                    key={c.id}
                                                    onClick={() => {
                                                        setClientInfo({
                                                            name: c.name,
                                                            email: c.email || "",
                                                            phone: c.phone || "",
                                                            isAnonymous: false,
                                                            isAddingNewClient: false,
                                                            selectedClientId: c.id
                                                        });
                                                        setStep(1);
                                                    }}
                                                    className="w-full flex items-center justify-between p-3 hover:bg-[var(--color-primary-light)] rounded-xl border border-gray-100 transition-all group text-left"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-full bg-primary-light text-[var(--color-primary)] flex items-center justify-center font-bold text-sm">
                                                            {c.name.charAt(0)}
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-gray-900 group-hover:text-[var(--color-primary)] transition-colors">{c.name}</p>
                                                            <p className="text-[10px] text-gray-500 uppercase tracking-wider">{c.email || c.phone || "No contact info"}</p>
                                                        </div>
                                                    </div>
                                                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-[var(--color-primary)] transition-colors" />
                                                </button>
                                            ))}

                                            {/* Show More Button */}
                                            {filteredClients.length > visibleClientsCount && (
                                                <button
                                                    onClick={() => setVisibleClientsCount(prev => prev + 10)}
                                                    className="w-full py-3 text-sm font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] rounded-xl transition-colors border border-transparent hover:border-[var(--color-primary-light)]"
                                                >
                                                    {t('booking.clientSelection.showMore')} ({filteredClients.length - visibleClientsCount} remaining)
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    </Card>
                )}
                {/* Simplified remaining steps for brevity in replacement, but ensuring proper i18n usage */}
                {/* Step 1: Select Salon */}
                {step === 1 && (
                    <Card className="p-4 sm:p-8">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-900">{t('booking.salonSelection.title')}</h2>
                            <div className="relative w-full sm:w-80 md:w-96">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder={t('booking.salonSelection.searchPlaceholder')}
                                    value={salonSearch}
                                    onChange={(e) => setSalonSearch(e.target.value)}
                                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-base focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none shadow-sm"
                                />
                            </div>
                        </div>

                        {filteredAndSortedSalons.length === 0 ? (
                            <div className="text-center py-12">
                                <Search className="w-12 h-12 text-gray-200 mx-auto mb-4" />
                                <p className="text-gray-500 font-medium">{t('booking.salonSelection.noSalonsFound')} "{salonSearch}"</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                                {filteredAndSortedSalons.map((salon) => {
                                    const isSelected = selectedSalon?.id === salon.id;
                                    const isFavorite = favoriteSalonIds.includes(salon.id);
                                    return (
                                        <div
                                            key={salon.id}
                                            onClick={() => setSelectedSalon(salon)}
                                            className={`p-6 rounded-xl border-2 cursor-pointer transition-all relative ${isSelected
                                                ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] shadow-lg'
                                                : 'border-gray-100 hover:border-[var(--color-primary-light)] hover:shadow-md'
                                                }`}
                                        >
                                            {isSelected && (
                                                <div className="absolute top-4 right-4 bg-[var(--color-primary)] text-white rounded-full p-1 animate-in zoom-in">
                                                    <Check className="w-4 h-4" />
                                                </div>
                                            )}
                                            {!isSelected && isFavorite && (
                                                <div className="absolute top-4 right-4 text-[var(--color-error)] animate-pulse">
                                                    <Heart className="w-5 h-5 fill-current" />
                                                </div>
                                            )}
                                            <div className="w-12 h-12 bg-[var(--color-primary-light)] rounded-lg flex items-center justify-center text-[var(--color-primary)] mb-4">
                                                <Scissors className="w-6 h-6" />
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <h3 className="font-bold text-gray-900">{salon.name}</h3>
                                                {isFavorite && <span className="text-[10px] bg-secondary-light text-color-secondary px-1.5 py-0.5 rounded-full font-bold uppercase tracking-tighter">Fav</span>}
                                            </div>
                                            {(salon.city || salon.address) && (
                                                <p className="text-sm text-gray-700 mt-1 font-medium">
                                                    {salon.city}{salon.city && salon.address ? ' · ' : ''}{salon.address}
                                                </p>
                                            )}
                                            <p className="text-xs text-gray-500 mt-1">{isFavorite ? t('booking.salonSelection.yourFavorite') : t('booking.salonSelection.clickToSelect')}</p>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Card>
                )}

                {/* Step 2: Select Services */}
                {step === 2 && (
                    <Card className="p-4 sm:p-8">
                        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-6">{t('booking.serviceSelection.title')}</h2>
                        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                            {(showModalTrigger ? visibleServices : services).map((service) => {
                                const isSelected = selectedServices.find(s => s.id === service.id);
                                const isFavorite = favoriteServiceIds.includes(service.id);
                                return (
                                    <div
                                        key={service.id}
                                        onClick={() => {
                                            if (isSelected) {
                                                setSelectedServices(selectedServices.filter(s => s.id !== service.id));
                                            } else {
                                                setSelectedServices([...selectedServices, service]);
                                            }
                                        }}
                                        className={`p-6 rounded-xl border-2 cursor-pointer transition-all relative ${isSelected
                                            ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] shadow-lg'
                                            : 'border-gray-100 hover:border-[var(--color-primary-light)] hover:shadow-md'
                                            }`}
                                    >
                                        {isSelected && (
                                            <div className="absolute top-4 right-4 bg-[var(--color-primary)] text-white rounded-full p-1 animate-in zoom-in">
                                                <Check className="w-4 h-4" />
                                            </div>
                                        )}
                                        {!isSelected && isFavorite && (
                                            <div className="absolute top-4 right-4 text-[var(--color-error)]">
                                                <Heart className="w-5 h-5 fill-current" />
                                            </div>
                                        )}
                                        {service.imageUrl
                                            ? <img src={service.imageUrl} alt="" loading="lazy" className="w-full h-28 object-cover rounded-lg mb-4" />
                                            : <div className="text-3xl mb-4">{service.image || "✂️"}</div>}
                                        <div className="flex items-center gap-2 mb-2">
                                            <h3 className="text-lg font-bold text-gray-900 line-clamp-1">{service.name}</h3>
                                            {isFavorite && <span className="text-[10px] bg-secondary-light text-color-secondary px-1.5 py-0.5 rounded-full font-bold uppercase">Fav</span>}
                                        </div>
                                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">{service.category || "General"}</p>
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-[var(--color-primary)] font-semibold flex items-center gap-1">
                                                <Clock className="w-4 h-4" /> {service.duration}
                                            </span>
                                            <span className="text-gray-900 font-bold text-lg">{formatCurrency(Number(service.price))}</span>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Modal Trigger Card */}
                            {showModalTrigger && (
                                <button
                                    onClick={() => setIsServiceModalOpen(true)}
                                    className="p-6 rounded-xl border-2 border-dashed border-color-primary/30 bg-primary-light/50 text-color-primary flex flex-col items-center justify-center gap-2 hover:bg-primary-light transition-all font-bold group"
                                >
                                    <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                                        <Search className="w-6 h-6 text-color-primary" />
                                    </div>
                                    <span>{t('booking.serviceSelection.viewAll', { count: services.length })}</span>
                                </button>
                            )}

                            {/* Custom "Other" Service Card */}
                            <div
                                onClick={() => {
                                    const isSelected = selectedServices.find(s => s.id === OTHER_SERVICE_ID);
                                    if (isSelected) {
                                        setSelectedServices(selectedServices.filter(s => s.id !== OTHER_SERVICE_ID));
                                    } else {
                                        setSelectedServices([...selectedServices, { id: OTHER_SERVICE_ID, name: t('booking.serviceSelection.customService'), price: t('booking.serviceSelection.pending'), duration: t('booking.serviceSelection.variable') }]);
                                    }
                                }}
                                className={`p-6 rounded-xl border-2 cursor-pointer transition-all relative ${selectedServices.find(s => s.id === OTHER_SERVICE_ID)
                                    ? 'border-orange-500 bg-orange-50 shadow-lg'
                                    : 'border-dashed border-gray-300 hover:border-orange-300 hover:bg-orange-50/30'
                                    }`}
                            >
                                {selectedServices.find(s => s.id === OTHER_SERVICE_ID) && (
                                    <div className="absolute top-4 right-4 bg-orange-500 text-white rounded-full p-1 animate-in zoom-in">
                                        <Check className="w-4 h-4" />
                                    </div>
                                )}
                                <div className="text-3xl mb-4">✨</div>
                                <h3 className="text-lg font-bold text-gray-900 mb-2">{t('booking.serviceSelection.customService')}</h3>
                                <p className="text-sm text-gray-600 mb-3">Service not listed?</p>
                            </div>
                        </div>

                        {/* Extras (add-ons) offered on the selected services */}
                        {selectedServices.length > 0 && (
                            <div className="mt-8 pt-6 border-t border-gray-100 space-y-4">
                                <div className="flex items-start gap-3">
                                    <div className="p-2 rounded-xl bg-[var(--color-primary-light)] text-[var(--color-primary)]">
                                        <Layers className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-bold text-gray-900">{t('booking.extrasSelection.title')}</h3>
                                        <p className="text-sm text-gray-500">{t('booking.extrasSelection.subtitle')}</p>
                                    </div>
                                </div>
                                {availableAddons.length === 0 ? (
                                    <p className="text-sm text-gray-400 pl-1">{t('booking.extrasSelection.none')}</p>
                                ) : (
                                    <ServiceAddonPicker
                                        addons={availableAddons}
                                        selectedIds={selectedAddonIds}
                                        onChange={setSelectedAddonIds}
                                    />
                                )}

                                {/* Live total */}
                                <div className="flex items-center justify-between p-4 rounded-2xl bg-gray-50 border border-gray-100">
                                    <div className="text-sm text-gray-600">
                                        <p className="font-bold text-gray-900">{t('booking.summary.liveTotal')}</p>
                                        <p className="flex items-center gap-1"><Clock className="w-4 h-4" /> {formatDurationMinutes(bookingDuration)}{hasCustomService && ' +'}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-2xl font-black text-[var(--color-primary)]">{formatCurrency(totals.totalPrice)}{hasCustomService && ' +'}</p>
                                        {totals.addonPrice > 0 && (
                                            <p className="text-xs text-gray-500">{t('booking.summary.basePrice')} {formatCurrency(totals.basePrice)} · {t('booking.summary.extrasPrice')} +{formatCurrency(totals.addonPrice)}</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </Card>
                )}

                {/* Step 3: Select Workers */}
                {step === 3 && (
                    <Card className="p-4 sm:p-8">
                        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-6">{t('booking.workerSelection.title')}</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                            {/* Any Professional Option */}
                            <div
                                onClick={() => {
                                    setAnyProfessional(true);
                                    setSelectedWorkers([]);
                                }}
                                className={`p-6 rounded-xl border-2 cursor-pointer transition-all relative ${anyProfessional
                                    ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] shadow-lg'
                                    : 'border-gray-100 hover:border-[var(--color-primary-light)] hover:shadow-md'
                                    }`}
                            >
                                {anyProfessional && (
                                    <div className="absolute top-4 right-4 bg-[var(--color-primary)] text-white rounded-full p-1 animate-in zoom-in">
                                        <Check className="w-4 h-4" />
                                    </div>
                                )}
                                <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center text-3xl mb-4 mx-auto">
                                    🏢
                                </div>
                                <div className="text-center">
                                    <h3 className="font-bold text-gray-900">{t('booking.workerSelection.anyProfessional')}</h3>
                                    <p className="text-xs text-gray-500 mt-1">{t('booking.workerSelection.anyProfessionalDesc')}</p>
                                </div>
                            </div>

                            {workers.map((worker) => {
                                const isSelected = selectedWorkers.find(w => w.id === worker.id);
                                return (
                                    <div
                                        key={worker.id}
                                        onClick={() => worker.available && toggleWorker(worker)}
                                        className={`p-6 rounded-xl border-2 transition-all relative ${isSelected
                                            ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] shadow-lg cursor-pointer'
                                            : worker.available
                                                ? 'border-gray-100 hover:border-[var(--color-primary-light)] hover:shadow-md cursor-pointer'
                                                : 'border-gray-100 opacity-60 cursor-not-allowed bg-gray-50'
                                            }`}
                                    >
                                        {isSelected && (
                                            <div className="absolute top-4 right-4 bg-[var(--color-primary)] text-white rounded-full p-1 animate-in zoom-in">
                                                <Check className="w-4 h-4" />
                                            </div>
                                        )}
                                        <img
                                            src={worker.avatar}
                                            alt={worker.name}
                                            className="w-16 h-16 rounded-full mx-auto mb-4 object-cover border-2 border-white shadow-sm"
                                        />
                                        <div className="text-center">
                                            <h3 className="font-bold text-gray-900">{worker.name}</h3>
                                            <p className="text-xs text-[var(--color-primary)] font-medium mb-2">{worker.specialty}</p>
                                            <div className="flex items-center justify-center gap-3 text-xs text-gray-500">
                                                <span className="flex items-center gap-1">
                                                    ⭐ {worker.rating}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    👥 {worker.clients} {t('booking.workerSelection.clients')}
                                                </span>
                                            </div>
                                            {!worker.available && (
                                                <div className="mt-3 text-xs bg-red-100 text-red-600 py-1 px-2 rounded-full inline-block font-bold">
                                                    {t('booking.workerSelection.unavailable')}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Card>
                )}

                {/* Step 4: Schedule */}
                {step === 4 && (
                    <Card className="p-4 sm:p-8">
                        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-6">{t('booking.scheduleSelection.title')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            {/* Date Selection */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-4 flex items-center gap-2">
                                    <Calendar className="w-5 h-5 text-[var(--color-primary)]" />
                                    {t('booking.scheduleSelection.selectDate')}
                                </label>
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="w-full p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none bg-gray-50 font-medium"
                                />
                            </div>

                            {/* Time Slots */}
                            <div>
                                {stylistHoursNotes.length > 0 && (
                                    <ul className="mb-4 space-y-1 text-sm" data-testid="stylist-hours">
                                        {stylistHoursNotes.map(note => (
                                            <li
                                                key={note.id}
                                                className={note.off
                                                    ? 'text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-medium'
                                                    : 'text-gray-600'}
                                            >
                                                {note.text}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {slotsLoading ? (
                                    <p className="flex items-center gap-2 text-sm text-gray-500" role="status">
                                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t('common.loading')}
                                    </p>
                                ) : dayClosed ? (
                                    <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3" role="status" data-testid="salon-closed">
                                        {t('booking.scheduleSelection.closed')}
                                    </p>
                                ) : !hasFreeSlot ? (
                                    <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3" role="status" data-testid="no-slots">
                                        {t('booking.scheduleSelection.noSlots')}
                                    </p>
                                ) : (
                                    <div className="space-y-6">
                                        {slotGroups.map(group => (
                                            <div key={group.key}>
                                                <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                    <span aria-hidden="true">{group.icon}</span> {group.label}
                                                </h3>
                                                <div className="grid grid-cols-4 gap-2">
                                                    {group.slots.map(slot => (
                                                        <button
                                                            key={slot.time}
                                                            type="button"
                                                            disabled={!slot.available}
                                                            aria-pressed={selectedTime === slot.time}
                                                            title={slot.available ? undefined : t('booking.scheduleSelection.slotUnavailable')}
                                                            onClick={() => setSelectedTime(slot.time)}
                                                            className={`py-2 px-1 rounded-lg text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 ${selectedTime === slot.time
                                                                ? 'bg-[var(--color-primary)] text-white shadow-md'
                                                                : slot.available
                                                                    ? 'bg-white border border-gray-200 hover:border-[var(--color-primary)] text-gray-700'
                                                                    : 'bg-gray-100 border border-dashed border-gray-300 text-gray-500 line-through cursor-not-allowed'
                                                                }`}
                                                        >
                                                            {slot.time}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </Card>
                )}

                {/* Step 5: Summary */}
                {step === 5 && (
                    <Card className="p-8">
                        <h2 className="text-2xl font-bold text-gray-900 mb-6">{t('booking.summary.title')}</h2>
                        <div className="space-y-6">
                            {/* Recap Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">{t('booking.summary.salon')}</p>
                                    <p className="font-bold text-gray-900">{selectedSalon?.name}</p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">{t('booking.summary.client')}</p>
                                    <p className="font-bold text-gray-900">{clientInfo.isAnonymous ? t('booking.clientSelection.anonymous') : clientInfo.name}</p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 md:col-span-2">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">{t('booking.summary.services')}</p>
                                    <ul className="space-y-1">
                                        {selectedServices.map(s => (
                                            <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
                                                <span className="font-medium text-gray-900">{s.name}</span>
                                                <span className="text-gray-600 shrink-0">
                                                    {typeof s.duration === 'number' ? formatDurationMinutes(s.duration) : s.duration} · {typeof s.price === 'number' ? formatCurrency(s.price) : s.price}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 md:col-span-2">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">{t('booking.summary.extras')}</p>
                                    {selectedAddons.length === 0 ? (
                                        <p className="text-sm text-gray-400">{t('booking.summary.noExtras')}</p>
                                    ) : (
                                        <ul className="space-y-1">
                                            {selectedAddons.map(a => (
                                                <li key={a.id} className="flex items-center justify-between gap-3 text-sm">
                                                    <span className="font-medium text-gray-900">{a.name}</span>
                                                    <span className="text-gray-600 shrink-0">+{formatDurationMinutes(a.extraDuration)} · +{formatCurrency(a.extraPrice)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">{t('booking.summary.professional')}</p>
                                    <p className="font-bold text-gray-900">
                                        {selectedWorkers.length > 0
                                            ? selectedWorkers.map(w => w.name).join(", ")
                                            : t('booking.summary.any')}
                                    </p>
                                </div>
                                <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">{t('booking.summary.date')}</p>
                                    <p className="font-bold text-gray-900">
                                        {selectedDate && format(new Date(selectedDate), 'dd MMM yyyy', { locale: getLocale() })} {t('booking.at')} {selectedTime}
                                    </p>
                                </div>
                            </div>

                            {/* Totals */}
                            <div className="flex items-center justify-between p-6 bg-[var(--color-primary-light)] rounded-xl border border-[var(--color-primary)]/20">
                                <div>
                                    <p className="text-sm font-medium text-[var(--color-primary)]">{t('booking.summary.totalDuration')}</p>
                                    <p className="text-2xl font-bold text-[var(--color-primary)]">
                                        {formatDurationMinutes(bookingDuration)}{hasCustomService && ' +'}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="text-sm font-medium text-[var(--color-primary)]">{t('booking.summary.totalPrice')}</p>
                                    <p className="text-3xl font-bold text-[var(--color-primary)]">
                                        {formatCurrency(totals.totalPrice)}{hasCustomService && ' +'}
                                    </p>
                                    {totals.addonPrice > 0 && (
                                        <p className="text-xs text-[var(--color-primary)]/80">{t('booking.summary.basePrice')} {formatCurrency(totals.basePrice)} · {t('booking.summary.extrasPrice')} +{formatCurrency(totals.addonPrice)}</p>
                                    )}
                                </div>
                            </div>

                            {/* Deposit required for online bookings */}
                            {isClient && !isEditMode && depositAmount > 0 && (
                                <div className="p-5 rounded-xl border border-amber-200 bg-amber-50 flex items-start gap-3">
                                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                                    <div className="text-sm text-amber-900">
                                        <p className="font-bold">{t('booking.deposit.title', { amount: formatCurrency(depositAmount) })}</p>
                                        <p className="mt-1">
                                            {salonSettings?.depositType === 'percent'
                                                ? t('booking.deposit.percentDesc', { percent: salonSettings.depositValue ?? 0, total: formatCurrency(totals.totalPrice) })
                                                : t('booking.deposit.fixedDesc', { total: formatCurrency(totals.totalPrice) })}
                                        </p>
                                        <p className="mt-1 text-amber-800/80">{t('booking.deposit.balanceNote', { balance: formatCurrency(Math.max(0, totals.totalPrice - depositAmount)) })}</p>
                                    </div>
                                </div>
                            )}

                            {/* Salon terms to accept */}
                            {isClient && !isEditMode && bookingTerms.length > 0 && (
                                <div className="space-y-3">
                                    <p className="text-sm font-bold text-gray-700">{t('booking.terms.title')}</p>
                                    {bookingTerms.map((term, idx) => (
                                        <label key={idx} className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${acceptedTerms[idx] ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]' : 'border-gray-200 bg-white hover:bg-gray-50'}`}>
                                            <input
                                                type="checkbox"
                                                checked={!!acceptedTerms[idx]}
                                                onChange={(e) => setAcceptedTerms(prev => prev.map((v, i) => (i === idx ? e.target.checked : v)))}
                                                required
                                                className="mt-0.5 w-5 h-5 rounded border-gray-300 text-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)] focus:ring-offset-1"
                                            />
                                            <span className="text-sm text-gray-800">{term} <span className="text-red-500" aria-hidden="true">*</span></span>
                                        </label>
                                    ))}
                                    {!allTermsAccepted && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3" role="status">{t('booking.terms.required')}</p>}
                                </div>
                            )}

                            {/* Notes */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-2">{t('booking.summary.comments')}</label>
                                <textarea
                                    value={bookingComment}
                                    onChange={(e) => setBookingComment(e.target.value)}
                                    placeholder={t('booking.summary.addComment')}
                                    className="w-full p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--color-primary-light)] outline-none min-h-[100px]"
                                />
                            </div>
                        </div>
                    </Card>
                )}

                {/* Navigation Buttons */}
                <div className="mt-8 flex justify-between">
                    <Button
                        variant="secondary"
                        onClick={handleBack}
                        disabled={step === 0 && !isClient}
                        className={step === 0 && !isClient ? "invisible" : ""}
                    >
                        {t('common.back')}
                    </Button>

                    <Button
                        variant="primary"
                        onClick={step === 5 ? handleSubmit : handleNext}
                        disabled={!canProceed()}
                    >
                        {isSubmitting
                            ? t('common.loading')
                            : step === 5
                            ? (isEditMode
                                ? t('booking.summary.update')
                                : (isClient && depositAmount > 0 ? t('booking.deposit.confirmAndPay', { amount: formatCurrency(depositAmount) }) : t('booking.summary.confirm')))
                            : t('common.continue')}
                        {step !== 5 && <ArrowRight className="w-4 h-4 ml-2" />}
                    </Button>
                </div>
            </div>
        </div >
    );
}

// Main page component wrapped in Suspense
export default function BookAppointmentPage() {
    return (
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
            <BookAppointmentContent />
        </Suspense>
    );
}
