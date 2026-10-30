# Design system — Phase 2

## 1. Direction

SeatSync should feel like a well-run campus office, not a SaaS landing page. The visual language
is **warm paper, dark ink, forest green, and a clay accent**. It uses a display serif for
headings and a neutral sans for UI text. There are no decorative gradients, no glass panels, no
emoji in headings, and no invented statistics.

| Token | Value | Use |
|---|---|---|
| `--paper` | `#F6F2E9` | Page background |
| `--paper-2` | `#EFE8DA` | Quiet sections, footers |
| `--surface` | `#FFFCF5` | Cards, inputs |
| `--ink` | `#19211B` | Headings, body |
| `--ink-2` | `#414B42` | Secondary copy |
| `--muted` | `#727A70` | Hints, metadata |
| `--line` | `#DED6C6` | Borders |
| `--forest` | `#1F5C45` | Primary action, brand |
| `--forest-soft` | `#E4EDE5` | Icon wells, avatars |
| `--clay` | `#B85C38` | Eyebrows, phase labels |
| `--gold` | `#C7A44A` | Accent on dark panels |
| `--danger` | `#A23B2C` | Errors only |

## 2. Typography

- **Display:** Fraunces (Google Fonts), 500 weight, tight tracking (`-0.03em` to `-0.04em`).
- **Body:** Inter, 400/500/600.
- **Metadata:** system monospace, uppercase, `0.1em` tracking.
- Scale: 76/52/44/42/36/27/22/20/18/15/14/13/12/11 px, with fluid `clamp()` for hero and
  section titles.
- Line lengths are capped at 545–660 px for prose.

## 3. Spacing and shape

- Container: `min(1160px, 100% - 56px)`; `36px` gutters below 760 px.
- Section rhythm: `82px` vertical desktop, `58px` mobile.
- Radii: 10 (inputs/small), 14 (cards), 20 (feature cards), 26 (hero/CTA).
- Shadows: one soft card shadow only; no glow effects.

## 4. Components

| Component | File | Notes |
|---|---|---|
| Brand mark + wordmark | `components/Brand.tsx` | Custom SVG seat mark; inherits inverse colour |
| Buttons | `index.css` (`.btn`) | Primary, outline, ghost, cream, light-ghost; 42/50 px heights |
| Chips | `.chip` | Success and outline variants |
| Fields | `.field`, `.input`, `.input-action` | Visible labels, focus ring, error state, password toggle |
| Auth shell | `components/AuthLayout.tsx` | Forest panel + form column; collapses to brand strip on mobile |
| App shell | `components/AppShell.tsx` | Sticky header, role-aware nav, user menu, sign out |
| Route guard | `components/RequireAuth.tsx` | Loading state, redirect to login, return path |
| Panels | `.panel` | Surface, forest, and quiet variants |
| States | `.alert`, `.spinner`, `.full-page-state` | Errors, mutation loading, bootstrap loading |

## 5. Screens

Rendered captures of the real Phase 2 bundle:

| Screen | Capture |
|---|---|
| Landing (1440 px) | ![Landing page](../assets/ui/landing.png) |
| Login (1440 px) | ![Login page](../assets/ui/login.png) |
| Register (1440 px) | ![Register page](../assets/ui/register.png) |
| Landing at 600 px | ![Compact landing page](../assets/ui/landing-compact.png) |
| Authenticated dashboard | ![Dashboard](../assets/ui/dashboard.png) |

### Landing (`/`)
- Headline: "Reserve the room. Run the workshop."
- One illustrated reservation preview (CS-101, Saturday 10:00–12:00, 15-minute changeover).
- Three task cards: rooms, workshops, equipment.
- Four rules: weekends, changeover, four-hour cap, fee disclosure.
- Organiser section with a sample event summary and a database-guarantee note.
- CTA band and footer.

### Login (`/login`)
- Same form for students and the single admin.
- Identifier accepts roll number or email.
- Password visibility toggle, CSRF-safe submission, inline API errors.
- Note that administrators use the same form.

### Register (`/register`)
- Full name, roll number, password.
- Live email preview: `124cs0024` → `124cs0024@iiitk.ac.in`.
- Client-side roll format and password-length checks; server errors mapped per field.
- No demo accounts.

### App shell (`/app`)
- Protected route. Unauthenticated visitors are redirected to `/login` with a return path.
- Role-aware "Administrator" note for the admin account.
- Three primary actions labelled with the phase that activates them.
- Account panel: name, roll, email, department, programme, admission year.
- Booking rules panel and a short, honest Phase 2 note.

### 404
- Plain-language message with a route back to the dashboard or home.

## 6. Motion and accessibility

- One 520 ms rise on hero content; one spinner; one loading pulse.
- `prefers-reduced-motion` collapses all animations.
- All inputs have labels; buttons have accessible names; errors use `role="alert"`.
- Focus rings are visible and use a 3 px translucent forest ring.
- Colour contrast targets WCAG AA. Clay is used for small labels, not body copy.

## 7. Responsive behaviour

| Breakpoint | Behaviour |
|---|---|
| ≤ 1020 px | Public nav hidden; hero stacks; feature grid 2 columns; app nav hidden; auth aside collapses |
| ≤ 760 px | Single-column sections, full-width hero buttons, stacked CTA, single-column account details, 36 px gutters |

## 8. Frontend structure

```
frontend/src/
  app/App.tsx             routes + auth provider + scroll restoration
  components/Brand.tsx
  components/AuthLayout.tsx
  components/AppShell.tsx
  components/RequireAuth.tsx
  context/AuthContext.tsx session bootstrap/login/register/logout
  lib/api.ts              typed fetch, CSRF, refresh retry
  pages/LandingPage.tsx
  pages/LoginPage.tsx
  pages/RegisterPage.tsx
  pages/DashboardPage.tsx
  pages/NotFoundPage.tsx
  index.css               tokens + all components
```

## 9. Running it

```powershell
# terminal 1
cd backend
npm run dev

# terminal 2
cd frontend
npm run dev
```

Open `http://localhost:3000`. Register a student with any valid IIITDM roll number
(`124cs0024`, `124ec0007`, `225me0011`) or sign in as the admin using the credentials in
`backend/.env`.

## 10. Known limitations at the end of Phase 2

- Rooms, learning, equipment, and admin screens are labelled "Soon"; they are Phase 3–5.
- The dashboard intentionally shows no fake data.
- Production build must be run locally; the agent sandbox blocks Vite's esbuild child process.
