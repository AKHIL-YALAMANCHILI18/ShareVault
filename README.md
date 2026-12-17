# ShareVault

**Your files. Your access. Your control.**

Live Production App: [https://sharevault-ochre.vercel.app](https://sharevault-ochre.vercel.app)

ShareVault is a controlled, centralized, and revocable file-sharing web application built with React, TypeScript, Tailwind CSS, and Supabase (PostgreSQL, Auth, Private Storage, and Edge Functions).

---

## Problem Statement

When people share files via email attachments or unmanaged links, they permanently lose control over who can access those files. ShareVault solves this by keeping all files in a private storage bucket and enforcing revocable, role-based access control (`Viewer` / `Editor`) and cryptographically hashed public sharing links on the server and database.

---

## Core Features

- **Real Authentication**: Sign up, sign in, email verification, password reset, and persistent sessions via Supabase Auth.
- **My Files & Personal Folders**: Drag-and-drop multi-file upload (10 MB default limit, configurable), personal folder hierarchy, list/grid views, sorting, filtering, bulk download, and soft-delete Trash with restore and permanent deletion.
- **Safe File Previews**: In-browser previews for images, PDFs, plain text, and sanitized Markdown (`DOMPurify` + `marked`). Uploaded HTML/SVG/JS is never executed as active content. Unsupported Office formats display metadata and a download button.
- **Role-Based Sharing (`Viewer` / `Editor`)**: Grant access by exact registered email without exposing a user directory, change roles dynamically, or revoke access at any time.
- **Shared with Me & Shared by Me**: Dedicated views for incoming shared files (with role-appropriate actions) and outgoing shares (with one-click revocation).
- **Public Sharing Links**: Cryptographically random tokens (`32` bytes), stored only as SHA-256 hashes in PostgreSQL, delivered via URL fragment (`/share#token=...`) and `x-share-token` header, with optional expiration, link rotation, revocation, and IP rate limiting.
- **Activity Logs & Notifications**: Real-time audit trail of uploads, shares, role changes, revocations, and downloads, plus in-app notifications.

---

## Technology Stack

- **Frontend**: React 19, TypeScript (strict), Vite, Tailwind CSS, Radix UI / shadcn-style primitives, Lucide React, React Router, TanStack Query, React Hook Form, Zod, Sonner, Motion
- **Backend & Data**: Supabase Auth, PostgreSQL with Row Level Security (RLS), Supabase Edge Functions (Deno), Supabase Private Storage (`sharevault-files`)
- **Testing**: Vitest, React Testing Library, Playwright, PostgreSQL RLS verification suite
- **Deployment**: Vercel (frontend) + Supabase (backend)

---

## Architecture

```mermaid
flowchart LR
  Browser["React SPA (Vercel)"] -->|Auth & Metadata Queries| SupabaseDB["PostgreSQL + RLS"]
  Browser -->|Upload / Preview / Download / Share| Edge["Supabase Edge Functions"]
  Edge -->|Verify JWT or Token Hash| SupabaseDB
  Edge -->|Service Role Only| Storage["Private Bucket: sharevault-files"]
```

---

## Database Schema & Permission Model

Migrations live in `supabase/migrations/`:

1. `202612170001_initial_schema.sql`: `profiles`, `folders`, `files`, `file_versions`, `file_permissions`, `share_links`, `starred_files`, `recent_files`, `activity_logs`, `notifications`, and `rate_limit_buckets`.
2. `202612170002_rls_and_storage.sql`: Non-recursive `SECURITY DEFINER` permission helpers (`is_file_owner`, `get_file_role`, `can_read_file`, `can_edit_file`), ownership/quota protection triggers, RLS policies on every table, and the private `sharevault-files` bucket.

### Role Matrix

| Capability | Owner | Editor | Viewer | Public Link Visitor | Unauthorized |
| --- | :---: | :---: | :---: | :---: | :---: |
| View / Preview / Download | Yes | Yes | Yes | Specific file only | No |
| Rename / Edit / Replace version | Yes | Yes | No | No | No |
| Move to folder / Trash / Restore / Delete | Yes | No | No | No | No |
| Share / Change roles / Revoke access | Yes | No | No | No | No |
| Create / Rotate / Disable public link | Yes | No | No | No | No |

> **Trash & Restore Policy**: Moving a file to Trash immediately blocks recipient and public-link access. Restoring a file from Trash keeps it **private** (clearing prior direct permissions and keeping public links disabled) until the owner explicitly shares it again.

---

## Installation & Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set your Supabase credentials in `.env`:

- `VITE_SUPABASE_URL` — Your Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase anon/publishable key
- `VITE_APP_URL` — Frontend URL (e.g. `http://localhost:5173`)

### 3. Supabase Project Setup

Link your Supabase project and push the database migrations:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

The migrations automatically create the private `sharevault-files` storage bucket (`public = false`, `10 MiB` limit).

### 4. Deploy Edge Functions & Secrets

Set server-only secrets on Supabase (never expose `SUPABASE_SERVICE_ROLE_KEY` in the frontend):

```bash
npx supabase secrets set ALLOWED_ORIGIN=http://localhost:5173,https://your-app.vercel.app
```

Deploy all five Edge Functions:

```bash
npx supabase functions deploy upload-file
npx supabase functions deploy file-content
npx supabase functions deploy manage-sharing
npx supabase functions deploy public-share
npx supabase functions deploy delete-file
```

### 5. Seed Demo Data (Development Only)

Create the three hackathon demo accounts (`alex.owner@sharevault.demo`, `maya.viewer@sharevault.demo`, `liam.editor@sharevault.demo`), sample files, permissions, and an active public link:

```bash
SUPABASE_URL=https://your-project-ref.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key \
node supabase/seed.mjs
```

---

## Local Development

```bash
npm run dev
```

Open `http://localhost:5173`.

---

## Testing & Verification

```bash
# TypeScript strict type check
npm run typecheck

# Unit and component tests (Vitest + React Testing Library)
npm run test

# End-to-end UI & responsive tests (Playwright)
npm run test:e2e

# Production build
npm run build
```

### PostgreSQL RLS Security Tests

Run the transactional RLS verification suite against your Supabase PostgreSQL database:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.test.sql
```

---

## Vercel Deployment

1. Import the repository into Vercel with the Vite framework preset (`npm run build`, output directory `dist`).
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_APP_URL` in Vercel Environment Variables.
3. Update `ALLOWED_ORIGIN` in Supabase Edge Function secrets to include your Vercel production URL.
4. Add your Vercel URL to Supabase Auth Redirect URLs (`https://your-app.vercel.app/auth/reset-password`).

---

## Security Limitations & Notes

- **Revocation Scope**: Revoking user access or disabling a public link immediately blocks all subsequent preview, download, and metadata requests. However, it cannot erase copies already downloaded to a recipient's device prior to revocation.
- **No Unimplemented Security Claims**: ShareVault relies on HTTPS/TLS in transit and Supabase-managed storage at rest; it does not claim client-side end-to-end encryption (E2EE) or automated malware/antivirus scanning.
- **Upload Limit**: Default maximum file size is `10 MB` (`VITE_MAX_FILE_SIZE_BYTES` / `MAX_FILE_SIZE_BYTES`), enforced on both client and server.
