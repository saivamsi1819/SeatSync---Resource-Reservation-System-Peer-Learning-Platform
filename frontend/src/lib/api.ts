/**
 * Typed HTTP client for the SeatSync API.
 *
 * - Sends cookies (httpOnly session) with every request.
 * - Fetches and echoes the double-submit CSRF token on unsafe methods.
 * - Retries once after a transparent refresh when an access token expires.
 */

export interface ApiUser {
  userId: number;
  fullName: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string;
  role: 'student' | 'admin';
  rollNumber: string | null;
  department: string | null;
  admissionYear: number | null;
  programCode: string | null;
  isActive: boolean;
  createdAt?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Array<{ field: string; message: string }>;

  constructor(status: number, code: string, message: string, details?: ApiError['details']) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type RequestOptions = RequestInit & { authRetry?: boolean };

function getCookie(name: string): string | null {
  const prefix = `${name}=`;
  const part = document.cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  return part ? decodeURIComponent(part.slice(prefix.length)) : null;
}

let csrfRequest: Promise<void> | null = null;

export async function ensureCsrf(): Promise<void> {
  if (getCookie('seatsync_csrf')) return;

  if (!csrfRequest) {
    csrfRequest = fetch('/api/auth/csrf', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new ApiError(res.status, 'CSRF_FAILED', 'Could not start a secure session.');
        await res.json().catch(() => undefined);
      })
      .finally(() => {
        csrfRequest = null;
      });
  }

  await csrfRequest;
}

let refreshPromise: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  // Rotating refresh tokens must be single-flight: two concurrent calls would
  // race, and the second would look like token reuse.
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      await ensureCsrf();
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': getCookie('seatsync_csrf') ?? '' },
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  await ensureCsrf();

  const { authRetry = true, ...init } = options;
  const headers = new Headers(init.headers);
  const method = (init.method ?? 'GET').toUpperCase();

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers.set('X-CSRF-Token', getCookie('seatsync_csrf') ?? '');
  }

  const response = await fetch(path, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });

  if (
    response.status === 401 &&
    authRetry &&
    !path.startsWith('/api/auth/')
  ) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, authRetry: false });
    }
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error ?? 'REQUEST_FAILED',
      payload.message ?? `Request failed (${response.status}).`,
      payload.details
    );
  }

  return payload as T;
}

export const authApi = {
  async me(): Promise<ApiUser> {
    const res = await apiRequest<{ user: ApiUser }>('/api/auth/me', { authRetry: false });
    return res.user;
  },
  async login(identifier: string, password: string): Promise<ApiUser> {
    const res = await apiRequest<{ user: ApiUser }>('/api/auth/login', {
      method: 'POST',
      authRetry: false,
      body: JSON.stringify({ identifier, password }),
    });
    return res.user;
  },

  async register(
    firstName: string,
    middleName: string,
    lastName: string,
    rollNumber: string,
    password: string
  ): Promise<ApiUser> {
    const res = await apiRequest<{ user: ApiUser }>('/api/auth/register', {
      method: 'POST',
      authRetry: false,
      body: JSON.stringify({ firstName, middleName, lastName, rollNumber, password }),
    });
    return res.user;
  },

  async logout(): Promise<void> {
    await apiRequest('/api/auth/logout', { method: 'POST', authRetry: false });
  },
};

export type ResourceKind = 'classroom' | 'lab' | 'seminar_hall' | 'workshop';

export interface CampusResource {
  resourceId: number;
  code: string;
  name: string;
  blockCode: string | null;
  blockName: string | null;
  floor: number | null;
  kind: ResourceKind;
  capacity: number;
  minOccupancy: number;
  description: string;
  isActive: boolean;
  dataVerified: boolean;
  amenities: string[];
  hasImage: boolean;
  imageUrl: string | null;
}

export interface ResourceSchedule {
  resourceId: number;
  date: string;
  reservations: Array<{ startTime: string; endTime: string; status: string }>;
  maintenance: Array<{ startTime: string; endTime: string; reason: string }>;
}

export interface Booking {
  reservationId: number;
  title: string;
  description: string;
  purpose: string;
  expectedAttendees: number;
  startTime: string;
  endTime: string;
  status: 'pending' | 'confirmed' | 'payment_hold' | 'cancelled' | 'completed';
  hasEntryFee: boolean;
  entryFeeAmount: number | null;
  entryFeeDetails: string | null;
  participationMode: 'individual' | 'team';
  maxTeamSize: number;
  feeBasis: 'per_person' | 'per_team';
  cancellationReason: string | null;
  holdExpiresAt?: string | null;
  createdAt: string;
  resource: {
    resourceId: number;
    code: string;
    name: string;
    kind: ResourceKind;
    capacity: number;
    blockCode: string | null;
    blockName: string | null;
  };
  owner?: { userId: number; fullName: string; rollNumber: string | null };
}

function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const value = search.toString();
  return value ? `?${value}` : '';
}

export const resourceApi = {
  async list(params: {
    kind?: string;
    block?: string;
    minCapacity?: number;
    search?: string;
  } = {}): Promise<CampusResource[]> {
    const res = await apiRequest<{ data: CampusResource[] }>(
      `/api/resources${queryString(params)}`
    );
    return res.data;
  },

  async get(resourceId: number | string): Promise<CampusResource> {
    const res = await apiRequest<{ data: CampusResource }>(`/api/resources/${resourceId}`);
    return res.data;
  },

  async schedule(resourceId: number | string, date: string): Promise<ResourceSchedule> {
    const res = await apiRequest<{ data: ResourceSchedule }>(
      `/api/resources/${resourceId}/schedule?date=${encodeURIComponent(date)}`
    );
    return res.data;
  },

  async availability(resourceId: number | string, date: string): Promise<ResourceSchedule> {
    const res = await apiRequest<{ data: ResourceSchedule }>(
      `/api/bookings/availability${queryString({ resourceId, date })}`
    );
    return res.data;
  },
};

export interface CreateBookingInput {
  resourceId: number;
  title: string;
  description: string;
  purpose: string;
  expectedAttendees: number;
  startTime: string;
  endTime: string;
  hasEntryFee: boolean;
  entryFeeAmount?: number | null;
  entryFeeDetails?: string | null;
  participationMode: 'individual' | 'team';
  maxTeamSize: number;
  feeBasis: 'per_person' | 'per_team';
  isPublicEvent?: boolean;
}

export const bookingApi = {
  async create(input: CreateBookingInput): Promise<Booking> {
    const res = await apiRequest<{ data: Booking }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.data;
  },

  async mine(): Promise<Booking[]> {
    const res = await apiRequest<{ data: Booking[] }>('/api/bookings/my');
    return res.data;
  },

  async cancel(reservationId: number | string, reason: string): Promise<void> {
    await apiRequest(`/api/bookings/${reservationId}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
  },

  async pay(reservationId: number | string, pin: string): Promise<PaymentResult> {
    const res = await apiRequest<{ data: PaymentResult }>(`/api/bookings/${reservationId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
    return res.data;
  },
};

export interface CampusEvent {
  eventId: number;
  title: string;
  description: string;
  purpose: string;
  expectedAttendees: number;
  startTime: string;
  endTime: string;
  status: string;
  hasEntryFee: boolean;
  entryFeeAmount: number | null;
  entryFeeDetails: string | null;
  participationMode: 'individual' | 'team';
  maxTeamSize: number;
  feeBasis: string;
  registeredCount: number;
  organizer: { userId: number; name: string; rollNumber?: string | null };
  venue: { name: string; code: string; kind: string };
}

export interface EventRegistration {
  registrationId: number;
  eventId: number;
  status: string;
  participationMode: string;
  teamName: string | null;
  teamSize: number;
  amountPaise: number;
  amountInr: number;
  createdAt: string;
  eventTitle: string;
  startTime: string;
  endTime: string;
  venueName: string;
  venueCode: string;
}

export interface TeamMemberInput {
  rollNumber: string;
  memberName: string;
}

export const eventApi = {
  async list(): Promise<CampusEvent[]> {
    return (await apiRequest<{ data: CampusEvent[] }>('/api/events')).data;
  },
  async mine(): Promise<CampusEvent[]> {
    return (await apiRequest<{ data: CampusEvent[] }>('/api/events/mine')).data;
  },
  async register(
    eventId: number,
    input?: {
      participationMode?: 'individual' | 'team';
      teamName?: string;
      teamSize?: number;
      members?: TeamMemberInput[];
    }
  ): Promise<{
    registrationId: number;
    paymentRequired: boolean;
    amountPaise: number;
    amountInr: number;
    status: string;
    teamName: string | null;
    teamSize: number;
  }> {
    return (
      await apiRequest<{
        data: {
          registrationId: number;
          paymentRequired: boolean;
          amountPaise: number;
          amountInr: number;
          status: string;
          teamName: string | null;
          teamSize: number;
        };
      }>(`/api/events/${eventId}/register`, {
        method: 'POST',
        body: JSON.stringify(input || {}),
      })
    ).data;
  },
  async pay(
    registrationId: number,
    input?: { simulateFailure?: boolean }
  ): Promise<{
    transactionId: number;
    status: string;
    registrationStatus: string;
    amountPaise?: number;
    amountInr?: number;
    message: string;
  }> {
    return (
      await apiRequest<{
        data: {
          transactionId: number;
          status: string;
          registrationStatus: string;
          amountPaise?: number;
          amountInr?: number;
          message: string;
        };
      }>(`/api/events/registrations/${registrationId}/pay`, {
        method: 'POST',
        body: JSON.stringify(input || {}),
      })
    ).data;
  },
  async payEvent(
    eventId: number,
    registrationId: number,
    pin: string
  ): Promise<PaymentResult> {
    const res = await apiRequest<{ data: PaymentResult }>(`/api/events/${eventId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ registrationId, pin }),
    });
    return res.data;
  },
  async registrations(): Promise<EventRegistration[]> {
    return (await apiRequest<{ data: EventRegistration[] }>('/api/events/registrations/mine')).data;
  },
  async unregister(registrationId: number): Promise<void> {
    await apiRequest(`/api/events/registrations/${registrationId}/unregister`, { method: 'POST' });
  },
};

export interface WalletData {
  balancePaise: number;
  balanceInr: string;
  hasPin: boolean;
  updatedAt?: string;
}

export interface PaymentResult {
  transactionId: number;
  registrationId?: number;
  reservationId?: number;
  status: string;
  amountPaise: number;
  amountInr: string;
  walletBalancePaise: number;
  walletBalanceInr: string;
}

export interface WalletTransaction {
  id: string;
  type: 'payment' | 'topup';
  title: string;
  amountPaise: number;
  amountInr: string;
  kind: 'charge' | 'refund' | 'topup' | 'credit' | 'refund_debit';
  status: string;
  provider: string;
  createdAt: string;
  settledAt?: string;
}

export const walletApi = {
  async getWallet(): Promise<WalletData> {
    const res = await apiRequest<{ data: WalletData }>('/api/wallet/me');
    return res.data;
  },
  async setPin(pin: string): Promise<{ success: boolean; message: string }> {
    return apiRequest<{ success: boolean; message: string }>('/api/wallet/set-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },
  async topUp(amountPaise: number): Promise<{ amountPaise: number; amountInr: string; balancePaise: number; balanceInr: string }> {
    const res = await apiRequest<{ data: { amountPaise: number; amountInr: string; balancePaise: number; balanceInr: string } }>('/api/wallet/top-up', {
      method: 'POST',
      body: JSON.stringify({ amountPaise }),
    });
    return res.data;
  },
  async getTransactions(): Promise<WalletTransaction[]> {
    const res = await apiRequest<{ data: WalletTransaction[] }>('/api/wallet/transactions');
    return res.data;
  },
  async payEvent(eventId: number, registrationId: number, pin: string): Promise<PaymentResult> {
    const res = await apiRequest<{ data: PaymentResult }>(`/api/events/${eventId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ registrationId, pin }),
    });
    return res.data;
  },
  async payBooking(reservationId: number, pin: string): Promise<PaymentResult> {
    const res = await apiRequest<{ data: PaymentResult }>(`/api/bookings/${reservationId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
    return res.data;
  },
};

export interface Skill {
  skillId: number;
  name: string;
  category: string;
}

export interface LearningListing {
  listingId: number;
  teacherId: number;
  skillId: number;
  title: string;
  description: string;
  format: 'individual' | 'group';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  maxParticipants: number;
  startTime: string | null;
  endTime: string | null;
  venue?: string;
  registeredCount: number;
  status: string;
  createdAt: string;
  skill: { name: string; category: string };
  teacher: { name: string; rollNumber: string | null };
  pendingRequests: number;
  scheduledSessions: number;
}

export interface LearningRequest {
  requestId: number;
  listingId: number;
  learnerId: number;
  message: string | null;
  status: string;
  createdAt: string;
  title: string;
  maxParticipants: number;
  learner: { name: string; rollNumber: string | null };
  enrolled: boolean;
}

export interface LearningSession {
  sessionId: number;
  listingId: number;
  title: string;
  format: string;
  maxParticipants: number;
  teacherId: number;
  teacherName: string;
  startTime: string;
  endTime: string;
  status: string;
  roomName: string | null;
  roomCode: string | null;
  enrolledLearners: number;
}

export interface Equipment {
  equipmentId: number;
  name: string;
  category: string;
  description: string;
  totalQuantity: number;
  availableQuantity: number;
  isActive: boolean;
  createdAt?: string;
}

export interface EquipmentLoan {
  loanId: number;
  equipmentId: number;
  equipment: { name: string; category: string };
  quantity: number;
  purpose: string;
  status: 'active' | 'returned' | 'overdue';
  borrowedAt: string;
  dueAt: string;
  returnedAt: string | null;
}

export const learningApi = {
  async skills(): Promise<Skill[]> {
    return (await apiRequest<{ data: Skill[] }>('/api/learning/skills')).data;
  },
  async listings(search?: string, skillId?: number): Promise<LearningListing[]> {
    return (
      await apiRequest<{ data: LearningListing[] }>(`/api/learning/listings${queryString({ search, skillId })}`)
    ).data;
  },
  async mine(): Promise<LearningListing[]> {
    return (await apiRequest<{ data: LearningListing[] }>('/api/learning/listings/mine')).data;
  },
  async create(input: {
    skillId: number;
    title: string;
    description: string;
    format: 'individual' | 'group';
    difficulty: 'beginner' | 'intermediate' | 'advanced';
    maxParticipants: number;
    startTime: string;
    endTime: string;
  }): Promise<LearningListing> {
    return (
      await apiRequest<{ data: LearningListing }>('/api/learning/listings', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    ).data;
  },
  async register(listingId: number): Promise<void> {
    await apiRequest(`/api/learning/listings/${listingId}/register`, { method: 'POST' });
  },
  async unregister(listingId: number): Promise<void> {
    await apiRequest(`/api/learning/listings/${listingId}/unregister`, { method: 'POST' });
  },
  async cancel(listingId: number): Promise<void> {
    await apiRequest(`/api/learning/listings/${listingId}/cancel`, { method: 'POST' });
  },
  async myRequests(): Promise<LearningRequest[]> {
    return (await apiRequest<{ data: LearningRequest[] }>('/api/learning/requests/mine')).data;
  },
  async sessions(): Promise<LearningSession[]> {
    return (await apiRequest<{ data: LearningSession[] }>('/api/learning/sessions')).data;
  },
  async mySessions(): Promise<LearningSession[]> {
    return (await apiRequest<{ data: LearningSession[] }>('/api/learning/sessions/mine')).data;
  },
};

export const equipmentApi = {
  async list(): Promise<Equipment[]> {
    return (await apiRequest<{ data: Equipment[] }>('/api/equipment')).data;
  },
  async mine(): Promise<EquipmentLoan[]> {
    return (await apiRequest<{ data: EquipmentLoan[] }>('/api/equipment/loans/mine')).data;
  },
  async borrow(input: {
    equipmentId: number;
    quantity: number;
    purpose: string;
    dueAt: string;
  }): Promise<void> {
    await apiRequest('/api/equipment/loans', { method: 'POST', body: JSON.stringify(input) });
  },
  async returnLoan(loanId: number): Promise<void> {
    await apiRequest(`/api/equipment/loans/${loanId}/return`, { method: 'POST' });
  },
};

/* ============================================================================
   Phase 5: Admin API Interfaces and Methods
   ============================================================================ */

export interface AdminOverviewMetrics {
  totalStudents: number;
  activeResources: number;
  confirmedReservations: number;
  upcomingReservations: number;
  activeLoans: number;
  overdueLoans: number;
  openListings: number;
  upcomingEvents: number;
  totalFeesCollectedPaise: number;
  totalFeesCollectedInr: number;
}

export interface AdminUtilization {
  resourceId: number;
  code: string;
  name: string;
  kind: string;
  capacity: number;
  totalBookings: number;
  bookedHours: number;
  nextBookingAt: string | null;
}

export interface AdminAuditLog {
  logId: number;
  actorId: number | null;
  actorName: string | null;
  actorRoll: string | null;
  entityType: string;
  entityId: number | null;
  action: string;
  details: Record<string, any>;
  createdAt: string;
}

export interface AdminOverview {
  metrics: AdminOverviewMetrics;
  topUtilizedResources: AdminUtilization[];
  recentAudit: AdminAuditLog[];
}

export interface AdminUser {
  userId: number;
  fullName: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string;
  role: string;
  rollNumber: string | null;
  department: string | null;
  admissionYear: number | null;
  programCode: string | null;
  isActive: boolean;
  createdAt: string;
  totalBookings: number;
  totalLoans: number;
}

export interface AdminEquipmentLoan {
  loanId: number;
  equipmentId: number;
  equipmentName: string;
  category: string;
  borrowerName: string;
  borrowerRoll: string;
  borrowerEmail: string;
  quantity: number;
  purpose: string;
  status: string;
  borrowedAt: string;
  dueAt: string;
  returnedAt: string | null;
}

export interface MaintenanceWindow {
  maintenanceId: number;
  resourceId: number;
  resourceCode?: string;
  resourceName?: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export interface LabTable {
  tableName: string;
  rowCount: number;
  totalSize: string;
  tableSize: string;
  indexSize: string;
}

export interface LabIndex {
  tableName: string;
  indexName: string;
  type: string;
  isUnique: boolean;
  definition: string;
}

export interface LabConstraint {
  constraintName: string;
  tableName: string;
  type: string;
  definition: string;
}

export interface LabExplainResult {
  query: string;
  durationMs: number;
  plan: any;
  planningTimeMs: number;
  executionTimeMs: number;
}

export interface LabConcurrency {
  exclusionConstraints: Array<{ name: string; definition: string }>;
  activeTriggersCount: number;
  triggers: Array<{ table: string; name: string; timing: string; event: string }>;
}

export type Resource = CampusResource;

export const adminApi = {
  async overview(): Promise<AdminOverview> {
    return (await apiRequest<{ data: AdminOverview }>('/api/admin/overview')).data;
  },
  async users(): Promise<AdminUser[]> {
    return (await apiRequest<{ data: AdminUser[] }>('/api/admin/users')).data;
  },
  async toggleUserStatus(
    userId: number,
    input: { isActive: boolean; reason?: string }
  ): Promise<{ userId: number; isActive: boolean }> {
    return (
      await apiRequest<{ data: { userId: number; isActive: boolean } }>(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      })
    ).data;
  },
  async resources(): Promise<Resource[]> {
    return (await apiRequest<{ data: Resource[] }>('/api/admin/resources')).data;
  },
  async createResource(input: any): Promise<{ resourceId: number }> {
    return (
      await apiRequest<{ data: { resourceId: number } }>('/api/admin/resources', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    ).data;
  },
  async updateResource(resourceId: number, input: any): Promise<void> {
    await apiRequest(`/api/admin/resources/${resourceId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  async deleteResource(resourceId: number): Promise<void> {
    await apiRequest(`/api/admin/resources/${resourceId}`, {
      method: 'DELETE',
    });
  },
  async uploadImage(resourceId: number, file: File): Promise<void> {
    const buffer = await file.arrayBuffer();
    await apiRequest(`/api/admin/resources/${resourceId}/image`, {
      method: 'POST',
      headers: { 'content-type': file.type },
      body: buffer,
    });
  },
  async bookings(): Promise<Booking[]> {
    return (await apiRequest<{ data: Booking[] }>('/api/admin/bookings')).data;
  },
  async cancelBooking(reservationId: number, reason: string): Promise<void> {
    await apiRequest(`/api/admin/bookings/${reservationId}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    });
  },
  async maintenance(): Promise<MaintenanceWindow[]> {
    return (await apiRequest<{ data: MaintenanceWindow[] }>('/api/admin/maintenance')).data;
  },
  async createMaintenance(input: {
    resourceId: number;
    startTime: string;
    endTime: string;
    reason: string;
  }): Promise<{ success: boolean; message: string; data?: { conflicts?: number; cancelledBookings?: number } }> {
    return await apiRequest('/api/admin/maintenance', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  async deleteMaintenance(maintenanceId: number): Promise<void> {
    await apiRequest(`/api/admin/maintenance/${maintenanceId}`, { method: 'DELETE' });
  },
  async equipment(): Promise<Equipment[]> {
    return (await apiRequest<{ data: Equipment[] }>('/api/admin/equipment')).data;
  },
  async createEquipment(input: {
    name: string;
    category: string;
    description: string;
    totalQuantity: number;
  }): Promise<{ equipmentId: number }> {
    return (
      await apiRequest<{ data: { equipmentId: number } }>('/api/admin/equipment', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    ).data;
  },
  async updateEquipment(
    equipmentId: number,
    input: {
      name?: string;
      category?: string;
      description?: string;
      totalQuantity?: number;
      isActive?: boolean;
    }
  ): Promise<void> {
    await apiRequest(`/api/admin/equipment/${equipmentId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  async deleteEquipment(equipmentId: number): Promise<void> {
    await apiRequest(`/api/admin/equipment/${equipmentId}`, {
      method: 'DELETE',
    });
  },
  async loans(): Promise<AdminEquipmentLoan[]> {
    return (await apiRequest<{ data: AdminEquipmentLoan[] }>('/api/admin/loans')).data;
  },
  async labTables(): Promise<LabTable[]> {
    return (await apiRequest<{ data: LabTable[] }>('/api/admin/lab/tables')).data;
  },
  async labIndexes(): Promise<LabIndex[]> {
    return (await apiRequest<{ data: LabIndex[] }>('/api/admin/lab/indexes')).data;
  },
  async labConstraints(): Promise<LabConstraint[]> {
    return (await apiRequest<{ data: LabConstraint[] }>('/api/admin/lab/constraints')).data;
  },
  async labAudit(
    limit = 50,
    offset = 0,
    entityType?: string
  ): Promise<{ total: number; logs: AdminAuditLog[] }> {
    return (
      await apiRequest<{ data: { total: number; logs: AdminAuditLog[] } }>(
        `/api/admin/lab/audit${queryString({ limit, offset, entityType })}`
      )
    ).data;
  },
  async labExplain(query: string): Promise<LabExplainResult> {
    return (
      await apiRequest<{ data: LabExplainResult }>('/api/admin/lab/explain', {
        method: 'POST',
        body: JSON.stringify({ query }),
      })
    ).data;
  },
  async labConcurrency(): Promise<LabConcurrency> {
    return (await apiRequest<{ data: LabConcurrency }>('/api/admin/lab/concurrency')).data;
  },
};
