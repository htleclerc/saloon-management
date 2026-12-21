# Booking V2 - Retours terrain et exigences

> **Source** : 4 vocaux WhatsApp de la propriétaire d'Adorable Braids (Houston / Katy, Texas) reçus le 2026-10-16, et son lien de réservation Acuity Scheduling parcouru comme une cliente.
> **Transcription brute** : [transcript_raw_2026-10-16.txt](transcript_raw_2026-10-16.txt) (whisper medium, français). Les passages hors sujet ont été retirés ci-dessous, les mots incertains sont entre crochets.
> **Catalogue Acuity relevé** : [acuity_catalog_adorable_braids.json](acuity_catalog_adorable_braids.json) / [.csv](acuity_catalog_adorable_braids.csv) (129 prestations, 18 catégories).

---

## 0. Avancement

| Lot | Contenu | Statut |
|-----|---------|--------|
| 1 | Add-ons (catalogue par salon, rattachement aux prestations, étape extras du booking, totaux prix + durée, snapshots sur la réservation, reprise dans le revenu) | ✅ Livré |
| 2 | Parcours cliente multi-salons (salons listés avec ville et adresse, salon unique auto-sélectionné, étape styliste ouverte aux clientes), acompte fixe ou pourcentage configuré par salon et payé via Stripe Checkout (webhook qui confirme la réservation, simulation en mode démo), mentions obligatoires à accepter | ✅ Livré |
| 3 | Manager : seconde styliste ajoutée depuis le détail du rendez-vous (styliste réservée = principale, vérification de disponibilité), synchronisation réelle des équipes et prestations sur Supabase, paramètre « les managers voient les finances » appliqué au menu | ✅ Livré (planning styliste, « Mon planning » et notification à l'ajout livrés le 2026-12-19 ; **répartition du revenu** d'une prestation partagée, RG-B09, livrée le 2026-12-20) |
| 3b | **Page publique de réservation** `/book/<slug>` par salon, sans compte (catalogue, extras, styliste ou « n'importe qui », créneaux calculés côté serveur, coordonnées, mentions, acompte Stripe), lien + QR code dans Configuration > Atelier. Guide : [TESTING_BOOKING.md](TESTING_BOOKING.md) | ✅ Livré |
| 4a | **Page publique prête pour la production** : e-mails Brevo (reçu cliente + avis salon, confirmation à l'acompte payé, annulation, déplacement, liste d'attente), **lien de gestion cliente** `/book/<slug>/manage/<token>` (annuler / déplacer dans le délai fixé par le salon, sort de l'acompte expliqué), **liste d'attente** persistée (table `booking_waitlist`, panneau sur la page publique quand aucun créneau, page salon Rendez-vous > Liste d'attente), paramètre « délai d'annulation en ligne », limitation de débit sur les routes publiques | ✅ Livré |
| 5 | **Horaires et congés côté salon** : la page `/appointments/book` (réservation par le salon pour une cliente, création et modification) propose les créneaux calculés par `AvailabilityService` avec la même règle que la page publique (horaires d'ouverture, intervalle, horaires hebdomadaires et congés approuvés des stylistes, rendez-vous existants, toutes les stylistes libres pour une prestation partagée) ; `BookingService` refuse une réservation, un déplacement ou l'ajout d'une styliste hors de ses heures ou pendant un congé (règle `workingIssuesAt`) | ✅ Livré le 2026-12-21 |
| 4b | Confort restant : **catalogue public par catégories** avec photo, recherche et description repliable (RG-B15), **indisponibilité d'une prestation sur une période** (RG-B14), **rappels automatiques** par e-mail et par SMS avec consentement de la cliente (RG-B19). L'import du catalogue Acuity est abandonné : le relevé ne contient pas les noms des prestations (seulement catégorie, durée, prix, description) | ✅ Livré le 2026-12-20 (migrations `20261220` à `20261223` à appliquer, planificateur des rappels à activer : voir § 7) |

Décisions prises avec le propriétaire du projet (2026-10-16) : add-ons définis par salon et rattachés aux prestations ; acompte configurable en montant fixe ou en pourcentage ; le pourcentage de partage styliste / salon existe déjà (`sharingKey`, `income_worker_shares`) et n'est pas redéveloppé.
État de l'art des solutions américaines : [US_BOOKING_MARKET_BENCHMARK.md](US_BOOKING_MARKET_BENCHMARK.md).

---

## 1. Transcription nettoyée (paroles liées à l'application)

L'ordre est reconstitué d'après le contenu (le vocal A annonce l'envoi du lien, D en parle au passé).

### A. Add-ons sur les prestations (vocal de 3 min 32)
« Il y a beaucoup d'informations dans un même outil, c'est très intéressant. La partie qui a besoin de changement, c'est au niveau de la prise de rendez-vous et des services. Dans le système que j'utilise, quand je sélectionne un service, il y a la possibilité d'ajouter des **add-ons**. Par exemple le style de base c'est *Box braids small*, et l'add-on dit *lower back* : on coche une case, c'est 30 dollars de plus, et on peut en ajouter encore, parce qu'il y a plusieurs longueurs, peut-être quatre longueurs, avec des prix différents qui s'ajoutent au prix initial. On ne veut pas créer chaque service avec chaque prix différent, ce serait trop long parce que j'ai beaucoup de services. Je t'envoie mon lien [Acuity] pour que tu regardes les services comme si tu étais une cliente. Si tu choisis *Knotless*, tu verras qu'il y a *small, medium, smedium, large, jumbo*. Dans *medium* je mets déjà les détails. Dans votre partie services il y a bien les détails de ce que je propose, mais il doit y avoir une partie où on sélectionne *lower back* ou d'autres longueurs, et chaque longueur ajoute un prix **et du temps en plus** par rapport à la base. Ce sont trois choses à rajouter : l'option, son prix, sa durée. Je veux aussi voir si je peux créer un compte manager pour tester puis changer les informations. »

### B. Parcours cible : salon → style → styliste → extras → acompte (vocal de 1 min 51)
« Quand tu entres dans le [lien], tu vois d'abord le style et la taille du style. Une fois le style sélectionné, elles choisissent d'abord la styliste. Comme j'ai **deux locations**, j'ai vu que dans ton outil il y a déjà la partie « sélectionner votre salon ». J'imagine que j'ouvre juste les deux salons et elles choisissent. Mais est-ce qu'elles doivent taper le nom du salon ? Des fois elles ne le connaissent pas. Il faudrait montrer directement les salons disponibles : [Katy] et Houston, mon premier et mon deuxième salon. Une fois dedans, elles sélectionnent le service, puis ajoutent les **extras** (longueur ou tout ce qu'on peut ajouter sur un style), et elles voient le **prix total** du style qu'elles vont payer. Et moi je demande un **deposit** (acompte). Fais ton tour dans le lien pour voir ce qu'il y a. »

### C. Rôle manager, emploi du temps, prestations à deux stylistes (vocal de 2 min 08)
« Côté manager, j'ai vu que ça montre aussi les revenus. Les managers n'ont pas besoin d'autant d'informations ; si je ne leur donne pas l'accès, ils ne l'auront pas. Les managers s'occupent surtout de **l'emploi du temps** : elles le font et l'envoient aux stylistes (aujourd'hui via un groupe [WhatsApp]). J'ai vu qu'il y a aussi la partie employée où chacune voit directement son emploi du temps. Chez moi il y a un point particulier : certains styles se font **à deux**, parce que ça prend peut-être dix heures et demande deux stylistes. Les managers répartissent, c'est-à-dire désignent la styliste qui va travailler avec la styliste principale, celle qui a été réservée en premier. Je ne sais pas s'il y a la possibilité que le manager fasse ces modifications sur le rendez-vous pour celles qui vont partager. »

### D. Concurrence et revenus (vocal de 1 min 36)
« Le lien envoyé, c'est Acuity, l'un des sites les plus populaires aux États-Unis. Il y a aussi [Booksy] et Square, que beaucoup utilisent pour ce genre d'application, avec la possibilité de voir son revenu, mais pas de façon détaillée comme la tienne. C'est vraiment très bien, j'aime beaucoup. [Pick up ?] c'est génial. Côté Income, par rapport au **pourcentage** [de partage styliste / salon], je pense que tu pourras insérer ça à l'intérieur. »

Passages écartés : formules de politesse, hésitations, « excuse-moi », répétitions.

---

## 2. Parcours Acuity relevé (ce que les clientes utilisent aujourd'hui)

| Étape | Ce que voit la cliente | Détail |
|-------|------------------------|--------|
| 1. Catégorie | 18 catégories (Box braids, Knotless, Cornrows, Locks, Touch up, Kids...) ou « Show all appointments » | Catalogue plat : une prestation = un style × une taille × une longueur de base |
| 2. Prestation | Nom, durée, prix, photo, description longue (préparation cheveux, mèches à apporter, prix des mèches en stock) | Ex. *Knotless - Medium - Mid Back/Bra strap*, 5 h 30, 240 $ |
| 3. Styliste (« Select Calendar ») | Stylistes groupées par **location** : Houston (5 stylistes) et Katy (4 stylistes) | La location n'est pas une étape séparée, c'est le groupe de la styliste. Une styliste peut apparaître dans les deux salons |
| 4. Add-ons (« Add to appointment ») | Cases à cocher, chacune avec **+ durée @ + prix** | *Lower back* +1 h/30 $, *Waist* +2 h 30/60 $, *Butt length* +4 h/90 $, *Hip* +6 h/140 $, *Ombre* +2 h/30 $, *Wash + blow dry* +30 min/25 $ |
| 5. Date et heure | Calendrier mensuel, créneaux toutes les 5 min, fuseau horaire affiché, **liste d'attente** si aucun créneau | Le récapitulatif en haut cumule base + add-ons (durée et prix) |
| 6. Informations | Prénom, nom, téléphone (indicatif pays), e-mail, opt-in SMS | |
| 7. Formulaire d'admission | 4 cases obligatoires : pas de RDV commençant après 17 h 30, +20 $ si cheveux non séchés, responsabilité du choix de la location, 48 h pour réclamer | Règles du salon, à rendre configurables |
| 8. Paiement | Bouton **« Pay deposit »** | Acompte obligatoire pour valider |

Observations utiles :
- Le catalogue contient 129 prestations parce que chaque taille est une prestation. Avec des add-ons de longueur, la propriétaire veut réduire ce nombre.
- Les descriptions portent des informations structurées répétées (cheveux lavés et séchés, nombre de paquets, prix des mèches 6 $) : candidates à des champs dédiés.
- Certaines prestations ont des indisponibilités saisonnières (« Not available from 03/01 to 04/14 »).
- Les stylistes sont présentées sous un alias (« Stylist 4 ») plus leur prénom.

---

## 3. Exigences extraites

| ID | Exigence | Source | Priorité |
|----|----------|--------|----------|
| RG-B01 | Une prestation peut proposer des **add-ons** (options) ; chaque add-on a un libellé, un **supplément de prix** et un **supplément de durée** | A, B, Acuity étape 4 | Must |
| RG-B02 | Les add-ons sont définis **une fois** au niveau du salon (ou de la catégorie) et rattachés aux prestations, pas dupliqués par prestation | A (« trop long ») | Must |
| RG-B03 | Le récapitulatif et le prix total de la réservation incluent la base + les add-ons ; la durée du créneau aussi | A, B | Must |
| RG-B04 | Les add-ons choisis sont conservés sur la réservation, et repris dans le revenu (income) généré | A, D | Must |
| RG-B05 | Pour un propriétaire multi-salons, la cliente voit directement la **liste des salons** (nom, ville, adresse) sans recherche obligatoire | B | Must |
| RG-B06 | L'ordre des étapes côté cliente devient : salon → prestation → extras → styliste (ou « n'importe qui ») → date/heure → récapitulatif → acompte | B, Acuity | Must |
| RG-B07 | Un **acompte** (montant fixe ou pourcentage, configurable par salon) est demandé pour confirmer une réservation en ligne ; le solde est réglé au salon | B, Acuity étape 8 | Must |
| RG-B08 | Le manager peut **ajouter une seconde styliste** sur une réservation existante (prestation partagée), sans changer la styliste principale réservée | C | Must |
| RG-B09 | La part de revenu par styliste sur une prestation partagée est répartie selon un pourcentage saisi par le manager (défaut 50/50 ou au prorata) | C, D | Should |
| RG-B10 | Le manager voit et modifie l'**emploi du temps** des stylistes ; chaque styliste voit le sien (écran employé) | C | Should (existe partiellement) |
| RG-B11 | Le propriétaire peut restreindre ce que voit un manager (revenus, rapports) par paramètre | C | Should |
| RG-B12 | Règles d'admission configurables par salon (cases à accepter avant de réserver : heure limite, frais cheveux non préparés, délai de réclamation) | Acuity étape 7 | Should |
| RG-B13 | Liste d'attente quand aucun créneau n'est disponible sur la date voulue | Acuity étape 5 | Could (le type `waitlist` existe déjà dans les créneaux) |
| RG-B14 | Indisponibilité d'une prestation sur une période | Acuity catalogue | Could |
| RG-B15 | Catégories de prestations affichées en premier, puis liste, avec photo et description longue | Acuity étapes 1 et 2 | Should |
| RG-B16 | La cliente reçoit un e-mail de confirmation avec un **lien de gestion** pour annuler ou déplacer son rendez-vous, dans un délai fixé par le salon (défaut 24 h) | Acuity (e-mail de confirmation) | Should |
| RG-B17 | Le salon est prévenu par e-mail d'une réservation, annulation, déplacement ou demande de liste d'attente en ligne | Pratique US (Booksy, Square) | Should |
| RG-B18 | Les routes publiques sont protégées contre l'abus (limitation de débit par adresse IP) | Exigence technique | Must avant exposition |
| RG-B19 | La cliente reçoit un **rappel** avant son rendez-vous, une seule fois, dans un délai fixé par le salon (défaut 24 h) : par e-mail, et par SMS si le salon l'a activé **et** si elle a coché l'accord sur la page de réservation | Acuity étape 6 (opt-in SMS), pratique US | Should |

---

## 4. Écart avec l'application actuelle

| Sujet | État dans le code (`frontend/`) | Écart |
|-------|--------------------------------|-------|
| Add-ons | `Service` = nom, prix, durée, catégorie, description. Tables `services`, `booking_services (booking_id, service_id)`. Aucune notion d'option | Nouveau modèle `service_addons` + `booking_addons`, UI dans le step « Services » du booking et dans l'édition d'une prestation |
| Prix / durée totale | `app/appointments/book/page.tsx` somme `price` et parse `duration` à partir d'une chaîne (« hour » / minutes) | Centraliser le calcul dans `BookingService` (base + add-ons) et passer la durée en minutes |
| Sélection du salon | Step 1 avec champ de recherche + favoris, uniquement pour le rôle client | Lister les salons du propriétaire sans recherche obligatoire, avec ville et adresse ; conserver la recherche pour la découverte publique |
| Ordre des étapes | Client : salon → services → date/heure → récap (étape styliste sautée). Admin : client → services → stylistes → date/heure → récap | Ajouter l'étape « extras » et rendre l'étape styliste disponible à la cliente (avec « n'importe qui ») |
| Acompte | `lib/payment/` (Stripe, PayPal, Mobile Money) sert uniquement aux **abonnements SaaS**. `bookings` n'a ni montant ni statut de paiement | Nouveau : `deposit_amount`, `deposit_status`, `payment_intent_id` sur `bookings` ; paramètres `depositType`/`depositValue` dans `SalonSettings` ; route API checkout « deposit » Stripe ; webhook qui passe la réservation en `Confirmed` |
| Seconde styliste | `booking_workers` accepte plusieurs stylistes ; action `manage_team` dans `permissions.ts` ; mais `updateBookingWorkers` dans `BookingProvider` est un stub (`console.warn`) et le modal n'offre pas d'UI | Implémenter `BookingService.setWorkers`, UI « Ajouter une styliste » dans `AppointmentDetailModal`, notion de styliste principale (`is_primary`) |
| Partage de revenu | `income_worker_shares (amount, percentage, tips)` existe | ✅ Livré : répartition saisie par le manager dans le détail du rendez-vous (`booking_workers.share_pct`, parts égales par défaut, aide « au prorata des heures »), reprise telle quelle à la création du revenu |
| Emploi du temps | `app/team/schedules` (grille semaine + timeline du jour alimentées par `ScheduleService`) ; `app/team/my-schedule` côté styliste ; `weeklySchedule` sur `SalonWorker` sinon horaires du salon | ✅ Livré, avec horaires hebdomadaires éditables par styliste (ou toute l'équipe) et congés (`worker_time_off`, `TimeOffService`) : un congé approuvé retire la styliste du planning et des disponibilités en ligne ; la styliste demande ses congés depuis « Mon planning », le manager approuve ou refuse (notification) |
| Réservation côté salon | `/appointments/book` proposait une grille fixe 09:00-17:30 sans tenir compte des horaires ni des congés ; la modification d'un rendez-vous perdait son équipe quand les stylistes se chargeaient après la réservation | ✅ Livré (2026-12-21) : créneaux via `AvailabilityService.getDaySlots` (créneaux indisponibles grisés, « salon fermé », « aucun créneau », heures et congé de chaque styliste choisie), refus dans `BookingService.create / update / setWorkers`, erreur de mise à jour affichée au lieu d'un faux succès |
| Droits manager | `Sidebar` donne au manager Income, Reports, Expenses | Paramètre de salon « managers voient les finances » (défaut oui), appliqué dans `permissions.ts` et la navigation |
| Formulaire d'admission | `requireClientApproval` et notes libres uniquement | `SalonSettings.bookingTerms[]` + cases obligatoires au récapitulatif |
| Liste d'attente | `getAvailableSlots` renvoie un statut `waitlist` | ✅ Livré (lot 4a, table `booking_waitlist`) |
| Catalogue public | Liste plate de prestations sans image | ✅ Livré : dès qu'un salon a plusieurs catégories, la page ouvre sur les catégories (vignette, nombre de styles, prix « à partir de »), recherche au-delà de 6 prestations, photo par prestation (`services.image_url`), description longue repliable |
| Indisponibilité d'une prestation | Aucune notion de période | ✅ Livré : `services.unavailable_periods` (périodes avec motif) saisies dans la fiche prestation ; refus côté serveur (page publique, déplacement, liste d'attente, réservation connectée) et message avec la prochaine date ouverte |
| Rappels | E-mails transactionnels uniquement à la réservation ; paramètre `send_sms_reminders` sans effet | ✅ Livré : tâche planifiée `/api/cron/booking-reminders`, délai `salon_settings.reminder_hours_before`, langue et accord SMS mémorisés sur la réservation (`bookings.locale`, `sms_opt_in`, `reminder_sent_at`) |

---

## 5. Plan d'implémentation proposé

### Lot 1 - Add-ons et calcul du total (RG-B01 à B04)
1. Migration `20261017_service_addons.sql` : tables `service_addons (id, salon_id, name, description, extra_price, extra_duration, is_active, display_order)`, `service_addon_links (service_id, addon_id)` et `booking_addons (booking_id, addon_id, price_snapshot, duration_snapshot)`.
2. Types `ServiceAddon`, `BookingAddon`, schémas Zod, méthodes dans `ServiceService` et `BookingService` (`computeTotals(serviceIds, addonIds)`), providers local et Supabase.
3. UI : gestion des add-ons dans `app/services/edit/[id]` (choix parmi les add-ons du salon) et une page `app/configuration/addons` pour les créer.
4. Booking : nouvelle étape « Extras » après les services, récapitulatif avec lignes base + extras, durée et prix totaux calculés par le service.
5. Income : reprise des add-ons lors de la création du revenu depuis une réservation.
6. Tests : `ServiceService`, `BookingService.computeTotals`, règles de prix.

### Lot 2 - Parcours cliente multi-salons et acompte (RG-B05 à B07, B12)
1. Step salon : liste directe des salons actifs du propriétaire (carte avec ville, adresse, horaires), recherche optionnelle.
2. Étape styliste accessible à la cliente avec « N'importe quelle styliste » par défaut, stylistes filtrées par salon.
3. `SalonSettings` : `depositType ('none'|'fixed'|'percent')`, `depositValue`, `bookingTerms[]`.
4. Réservation : `deposit_amount`, `deposit_status ('none'|'pending'|'paid'|'refunded')`, `payment_reference`. Route `app/api/payment/booking-deposit` (Stripe Checkout) et webhook qui confirme la réservation.
5. Cases d'admission obligatoires au récapitulatif.
6. Tests sur le calcul d'acompte et la transition `Pending → Confirmed` au paiement.

### Lot 3 - Manager : seconde styliste, répartition, planning (RG-B08 à B11)
1. `booking_workers.is_primary` + `BookingService.setWorkers(bookingId, workerIds, primaryId)`, remplacement du stub dans `BookingProvider`.
2. UI dans `AppointmentDetailModal` : « Ajouter une styliste », avec vérification de disponibilité (conflits existants dans `checkConflicts`).
3. Répartition de revenu ✅ (2026-12-20) : migration `20261222_booking_revenue_split.sql` (`booking_workers.share_pct`, vide = parts égales) ; règles pures `lib/domain/rules/revenueSplitRules.ts` (parts égales avec reste à la styliste principale, prorata des heures, validation à 100 %) ; `BookingService.getWorkerShares / setWorkerShares` (historique `revenue_split_updated`) ; éditeur `components/booking/RevenueSplitEditor.tsx` dans le détail du rendez-vous, réservé au droit `manage_team` (owner, manager) ; la répartition est conservée tant que l'équipe ne change pas et pré-remplit `income_worker_shares` à la création du revenu.
4. Planning styliste ✅ (horaires et congés livrés le 2026-12-19 : `lib/domain/rules/timeOffRules.ts`, `TimeOffService`, `computeAvailability.workerHours`, migration `20261021_worker_time_off.sql`) : `lib/domain/rules/scheduleRules.ts` + `ScheduleService` (jour, semaine, semaine d'une styliste, styliste d'un utilisateur) ; `app/team/schedules` refondu (grille semaine avec charge, timeline du jour cliquable vers le rendez-vous) ; `app/team/my-schedule` + entrée « Mon planning » pour le rôle `worker` ; notification in-app (`BookingService.setWorkers(..., notify)`) aux stylistes ajoutées depuis le détail du rendez-vous.
5. Paramètre « managers voient les finances », appliqué à la navigation et aux règles.

### Lot 4a - Page publique prête pour la production (RG-B13, RG-B16 à B18) - livré
1. Migration `20261020_public_booking_manage_waitlist.sql` : `bookings.manage_token` (UUID unique), `cancelled_at`, `cancellation_reason` ; `salon_settings.cancellation_hours` (défaut 24) ; table `booking_waitlist`.
2. Règles pures `lib/domain/rules/publicBookingRules.ts` : `decideSelfService` (statut, passé, délai), `statusAfterClientReschedule` (Confirmed → Rescheduled), `depositOutcomeOnCancel` (acompte payé remboursable si délai respecté, conservé sinon ; acompte en attente abandonné).
3. Routes publiques : `GET/POST .../manage/[token]`, `.../manage/[token]/cancel`, `.../manage/[token]/reschedule`, `POST .../waitlist`, toutes limitées par IP (`lib/public-booking/rateLimit.ts` : 120 lectures / min, 10 écritures / 10 min, fenêtre glissante en mémoire).
4. E-mails `lib/public-booking/emails.ts` (Brevo, modèles `booking-received`, `booking-confirmed`, `booking-cancelled`, `booking-rescheduled`, `booking-new-salon`, `waitlist-received`, en/fr/es) : respect de `send_email_confirmations` et de la configuration Brevo du salon ; confirmation envoyée par le webhook Stripe quand l'acompte est payé.
5. UI publique : page `/book/[slug]/manage/[token]` (détail, déplacer vers un créneau libre, annuler avec motif, messages de blocage), lien de gestion affiché à la confirmation, panneau « Rejoindre la liste d'attente » dans l'étape date quand aucun créneau n'est libre.
6. UI salon : page `/appointments/waitlist` (statuts en attente / contactée / réservée / annulée, lien vers le rendez-vous créé), bouton depuis Rendez-vous ; champ « Délai d'annulation en ligne » dans Configuration > Atelier.
7. Tests : `publicBookingRules.test.ts`, `rateLimit.test.ts`, `WaitlistService.test.ts`, E2E `e2e/public-booking-manage.spec.ts` (liste d'attente, déplacement, annulation, délai dépassé, lien inconnu).

### Lot 4b - Confort restant (RG-B14, RG-B15, RG-B19) - livré
1. **Catalogue par catégories (RG-B15)** : migration `20261220_service_photos.sql` (`services.image_url`) ; photo redimensionnée dans le navigateur à l'ajout / modification d'une prestation ; règles `lib/domain/rules/catalogRules.ts` ; composant `components/booking/PublicServiceCatalog.tsx` (catégories d'abord dès qu'il y en a plusieurs, recherche insensible aux accents, « Tout afficher », descriptions repliables).
2. **Indisponibilité sur une période (RG-B14)** : migration `20261221_service_unavailability.sql` (`services.unavailable_periods`, JSON de périodes `{ startDate, endDate, reason }`) ; règles `lib/domain/rules/serviceAvailabilityRules.ts` ; éditeur de périodes dans la fiche prestation ; la route des créneaux renvoie `closure` (prestation fermée, prochaine date ouverte) et les routes de création, de déplacement et de liste d'attente refusent la date ; même contrôle dans `BookingService` pour les réservations saisies par le salon.
3. **Rappels (RG-B19)** : migration `20261223_booking_reminders.sql` ; règles `lib/domain/rules/reminderRules.ts` (échéance calculée dans le fuseau du salon, jamais moins d'une heure avant, jamais pour une réservation prise dans l'heure, acompte en attente exclu) ; traitement `lib/public-booking/reminders.ts` (réservation marquée avant l'envoi pour ne jamais doubler, libérée si tous les envois échouent, à nouveau rappelée si elle est déplacée, trace `reminder_sent` dans l'historique) ; e-mail `booking-reminder` (détails, mentions du salon, lien de gestion) et SMS Brevo (`lib/sms/service.ts`) ; route protégée `GET /api/cron/booking-reminders` appelée chaque heure par le workflow `Booking reminders` ; réglages dans Configuration > Atelier > Rappels de rendez-vous ; case d'accord SMS sur la page publique quand le salon l'a activé. Choix d'architecture : [ADR 002](../adr/002-booking-reminders.md).
4. Le planning styliste et la notification à l'ajout sur une prestation partagée, initialement prévus ici, ont été livrés avec le lot 3.

---

## 6. Questions ouvertes pour la propriétaire

1. Add-ons : définis par salon et rattachés à des prestations (proposition), ou par catégorie ?
2. Acompte : montant fixe (ex. 50 $) ou pourcentage ? Remboursable selon quelles règles d'annulation ?
3. Prestation partagée : la seconde styliste est-elle payée au prorata des heures ou à un pourcentage fixé par le manager ? *En attendant la réponse, les deux sont possibles : le manager saisit les pourcentages (parts égales par défaut) et un bouton les calcule à partir des heures de chacune.*
4. Une styliste présente dans les deux salons (cas Orphelia) : un seul profil avec deux salons, ou deux profils ?
5. Le mot « [Pick up] » dans le vocal D n'a pas été compris : de quelle fonctionnalité s'agit-il ?

---

## 7. Mise en service du lot 4b et de la répartition

1. Appliquer les migrations `20261220_service_photos.sql`, `20261221_service_unavailability.sql`, `20261222_booking_revenue_split.sql` et `20261223_booking_reminders.sql` (workflow *Database migrations*, voir [CI_CD.md](../CI_CD.md) § 5). Tant qu'elles ne sont pas appliquées, les pages restent utilisables mais les photos, périodes, répartitions et rappels ne sont pas enregistrés.
2. Rappels : définir `CRON_SECRET` côté hébergement et dans les secrets GitHub, la variable GitHub `APP_BASE_URL`, puis vérifier un premier passage du workflow *Booking reminders* ([CI_CD.md](../CI_CD.md) § 5b).
3. SMS : crédits SMS sur le compte Brevo et `BREVO_SMS_SENDER` (aux États-Unis et au Canada, l'expéditeur doit être un numéro acheté, pas un nom). Activer ensuite « Rappeler aussi par SMS » dans Configuration > Atelier.

Non couvert par ces lots : remboursement automatique de l'acompte via Stripe (action manuelle du salon), rappel pour les réservations sans e-mail ni accord SMS, envoi réel de SMS vérifié en conditions réelles (à tester avec un compte Brevo crédité).

---

**Dernière mise à jour** : 2026-12-20
