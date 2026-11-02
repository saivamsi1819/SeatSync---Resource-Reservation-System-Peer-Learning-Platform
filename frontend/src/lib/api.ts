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
