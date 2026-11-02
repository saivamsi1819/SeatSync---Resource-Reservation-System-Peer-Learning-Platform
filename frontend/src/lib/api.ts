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
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  hasEntryFee: boolean;
  entryFeeAmount: number | null;
  entryFeeDetails: string | null;
  participationMode: 'individual' | 'team';
  maxTeamSize: number;
  feeBasis: 'per_person' | 'per_team';
  cancellationReason: string | null;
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
};

export interface CampusEvent { eventId:number; title:string; description:string; purpose:string; expectedAttendees:number; startTime:string; endTime:string; status:string; hasEntryFee:boolean; entryFeeAmount:number|null; registeredCount:number; organizer:{userId:number;name:string}; venue:{name:string;code:string;kind:string} }
export const eventApi = {
  async list():Promise<CampusEvent[]> { return (await apiRequest<{data:CampusEvent[]}>('/api/events')).data; },
  async mine():Promise<CampusEvent[]> { return (await apiRequest<{data:CampusEvent[]}>('/api/events/mine')).data; },
  async register(eventId:number):Promise<{registrationId:number;paymentRequired:boolean}> { return (await apiRequest<{data:{registrationId:number;paymentRequired:boolean}}>(`/api/events/${eventId}/register`,{method:'POST',body:JSON.stringify({})})).data; },
  async registrations():Promise<Array<{registrationId:number;eventId:number;status:string}>> { return (await apiRequest<{data:Array<{registrationId:number;eventId:number;status:string}>}>('/api/events/registrations/mine')).data; },
  async unregister(registrationId:number):Promise<void> { await apiRequest(`/api/events/registrations/${registrationId}/unregister`,{method:'POST'}); },
};

export interface Skill { skillId: number; name: string; category: string }
export interface LearningListing {
  listingId: number; teacherId: number; skillId: number; title: string; description: string;
  format: 'individual' | 'group'; difficulty: 'beginner' | 'intermediate' | 'advanced';
  maxParticipants: number; startTime:string|null; endTime:string|null; registeredCount:number; status: string; createdAt: string; skill: { name: string; category: string };
  teacher: { name: string; rollNumber: string | null }; pendingRequests: number; scheduledSessions: number;
}
export interface LearningRequest { requestId:number; listingId:number; learnerId:number; message:string|null; status:string; createdAt:string; title:string; maxParticipants:number; learner:{name:string;rollNumber:string|null}; enrolled:boolean }
export interface LearningSession { sessionId:number; listingId:number; title:string; format:string; maxParticipants:number; teacherId:number; teacherName:string; startTime:string; endTime:string; status:string; roomName:string|null; roomCode:string|null; enrolledLearners:number }
export interface Equipment { equipmentId:number; name:string; category:string; description:string; totalQuantity:number; availableQuantity:number; isActive:boolean }
export interface EquipmentLoan { loanId:number; equipmentId:number; equipment:{name:string;category:string}; quantity:number; purpose:string; status:'active'|'returned'|'overdue'; borrowedAt:string; dueAt:string; returnedAt:string|null }

export const learningApi = {
  async skills(): Promise<Skill[]> { return (await apiRequest<{data:Skill[]}>('/api/learning/skills')).data; },
  async listings(search?: string): Promise<LearningListing[]> { return (await apiRequest<{data:LearningListing[]}>(`/api/learning/listings${queryString({search})}`)).data; },
  async mine(): Promise<LearningListing[]> { return (await apiRequest<{data:LearningListing[]}>('/api/learning/listings/mine')).data; },
  async create(input: {skillId:number;title:string;description:string;format:'individual'|'group';difficulty:'beginner'|'intermediate'|'advanced';maxParticipants:number;startTime:string;endTime:string}): Promise<LearningListing> { return (await apiRequest<{data:LearningListing}>('/api/learning/listings',{method:'POST',body:JSON.stringify(input)})).data; },
  async request(listingId:number,message:string): Promise<void> { await apiRequest(`/api/learning/listings/${listingId}/requests`,{method:'POST',body:JSON.stringify({message})}); },
  async register(listingId:number): Promise<void> { await apiRequest(`/api/learning/listings/${listingId}/register`,{method:'POST'}); },
  async unregister(listingId:number): Promise<void> { await apiRequest(`/api/learning/listings/${listingId}/unregister`,{method:'POST'}); },
  async cancel(listingId:number): Promise<void> { await apiRequest(`/api/learning/listings/${listingId}/cancel`,{method:'POST'}); },
  async myRequests(): Promise<LearningRequest[]> { return (await apiRequest<{data:LearningRequest[]}>('/api/learning/requests/mine')).data; },
  async received(): Promise<LearningRequest[]> { return (await apiRequest<{data:LearningRequest[]}>('/api/learning/requests/received')).data; },
  async decide(requestId:number,decision:'accepted'|'rejected'): Promise<void> { await apiRequest(`/api/learning/requests/${requestId}`,{method:'PATCH',body:JSON.stringify({decision})}); },
  async schedule(listingId:number,input:{startTime:string;endTime:string;reservationId?:number|null}): Promise<LearningSession> { return (await apiRequest<{data:LearningSession}>(`/api/learning/listings/${listingId}/sessions`,{method:'POST',body:JSON.stringify(input)})).data; },
  async enrol(requestId:number): Promise<{sessionId:number;waitlisted:boolean}> { return (await apiRequest<{data:{sessionId:number;waitlisted:boolean}}>(`/api/learning/requests/${requestId}/enrol`,{method:'POST'})).data; },
  async sessions(): Promise<LearningSession[]> { return (await apiRequest<{data:LearningSession[]}>('/api/learning/sessions')).data; },
  async mySessions(): Promise<LearningSession[]> { return (await apiRequest<{data:LearningSession[]}>('/api/learning/sessions/mine')).data; },
  async leave(sessionId:number): Promise<void> { await apiRequest(`/api/learning/sessions/${sessionId}/leave`,{method:'POST'}); },
};

export const equipmentApi = {
  async list(): Promise<Equipment[]> { return (await apiRequest<{data:Equipment[]}>('/api/equipment')).data; },
  async mine(): Promise<EquipmentLoan[]> { return (await apiRequest<{data:EquipmentLoan[]}>('/api/equipment/loans/mine')).data; },
  async borrow(input:{equipmentId:number;quantity:number;purpose:string;dueAt:string}): Promise<void> { await apiRequest('/api/equipment/loans',{method:'POST',body:JSON.stringify(input)}); },
  async returnLoan(loanId:number): Promise<void> { await apiRequest(`/api/equipment/loans/${loanId}/return`,{method:'POST'}); },
};
