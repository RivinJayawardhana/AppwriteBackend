## Workspace CRM + Referral Event Pipeline (Appwrite)

Minimal multi-tenant **Workspace CRM + Referral Event Pipeline** built on **Appwrite** + **Node/TypeScript/Express**.

Core features:

- **Appwrite-backed data model**: `workspaces`, `customers`, `events`, `referrals`.
- **Strict tenant isolation**: every document is scoped to a `workspaceId` and Appwrite permissions prevent cross-tenant access.
- **Idempotent event ingestion**: `trackEvent(workspaceId, type, payload, idempotencyKey)` guarantees at-most-once creation per `(workspaceId, idempotencyKey)`.
- **Referral pipeline**: when `type = "referral.created"` a `referrals` document is created on the first call only.

---

### 1. Data model & schema

All collections live in a single Appwrite **Database**.

- **Database**
  - **`DATABASE_ID`** – create a database (e.g. `crm-db`).

- **Collection: `workspaces`**
  - **Purpose**: top-level tenant container.
  - **Attributes**:
    - `name` – `string`, required.
  - **Permissions**:
    - Typically managed by admins; API generally does not write here.

- **Common attribute pattern (for isolation)**
  - For all tenant data (`customers`, `events`, `referrals`) there is:
    - `workspaceId` – `string`, required.
  - **Every query and document permission is scoped by `workspaceId`.**

- **Collection: `customers`**
  - **Attributes**:
    - `workspaceId` – `string`, required.
    - `email` – `string`, required.
    - `name` – `string`, optional.
    - `metadata` – `object` / `json`, optional.
  - **Indexes**:
    - Unique: `(workspaceId, email)` for dedup per tenant.

- **Collection: `events`**
  - **Attributes**:
    - `workspaceId` – `string`, required.
    - `type` – `string`, required (e.g. `"referral.created"`).
    - `payload` – `string`, required (JSON string of the event payload).
    - `idempotencyKey` – `string`, required.
  - **Indexes**:
    - Unique: `(workspaceId, idempotencyKey)` – **this is critical for idempotency**.
    - Optional: non-unique on `(workspaceId, type)`.

- **Collection: `referrals`**
  - **Attributes**:
    - `workspaceId` – `string`, required.
    - `eventId` – `string`, required (foreign key to `events.$id`).
    - `payload` – `string`, required (JSON string copied from the event payload or subset).
  - **Indexes**:
    - Optional: `(workspaceId, eventId)` unique, to guarantee max one referral per event.

---

### 2. Permissions & tenant isolation

You can model tenant isolation in Appwrite in several ways. This example assumes you use **Appwrite Teams** where each workspace corresponds to a team, and you map:

- Appwrite `teamId` \(for a workspace\) ↔ App-level `workspaceId`.

**Per-document permissions pattern** (recommended):

- When you create a document (whether from this service directly or via another backend):
  - Set **read/write** permissions to the workspace team only:
    - `read` = `["team:{workspaceId}"]`
    - `write` = `["team:{workspaceId}"]`
- This guarantees:
  - Users in `workspace A` cannot read or write documents from `workspace B`.
  - Even if an ID is guessed, Appwrite permissions block access.

**Service behavior**:

- `trackEvent` always writes `workspaceId` onto documents.
- When resolving idempotent calls, it **filters by `workspaceId`** and `idempotencyKey`, so:
  - A collision in another workspace is impossible because of:
    - The unique index on `(workspaceId, idempotencyKey)`.
    - All API logic always passes `workspaceId` in queries.

> **Note:** This service does not perform user-level auth itself; it assumes the `workspaceId` has been validated by upstream auth (e.g. via a JWT that includes workspace/team membership). That keeps this service focused on the event pipeline.

---

### 3. Environment variables

Create a `.env` file in the project root (or configure these in Coolify):

- **Appwrite connection**
  - `APPWRITE_ENDPOINT` – e.g. `https://cloud.appwrite.io/v1` or your self-hosted URL.
  - `APPWRITE_PROJECT_ID` – the project ID.
  - `APPWRITE_API_KEY` – API key with access to the database & collections.
  - `APPWRITE_DATABASE_ID` – database ID for CRM data.
  - `APPWRITE_COLLECTION_WORKSPACES` – collection ID for `workspaces`.
  - `APPWRITE_COLLECTION_CUSTOMERS` – collection ID for `customers`.
  - `APPWRITE_COLLECTION_EVENTS` – collection ID for `events`.
  - `APPWRITE_COLLECTION_REFERRALS` – collection ID for `referrals`.

- **App server**
  - `PORT` – port for the Node server (default `3000`).

#### Frontend environment variables (Vite)

If you deploy the React UI separately (e.g. to Appwrite Sites), you must set a **build-time** Vite env var:

- `VITE_API_URL` – the base URL of your backend API (example: `https://api.yourdomain.com`)

If you deploy API + UI together using the Dockerfile in this repo (recommended for Coolify), you can leave `VITE_API_URL` unset; the frontend will use **same-origin** requests in production.

---

### 4. Running locally

**Install dependencies**

```bash
npm install
```

**Start the API (backend)**

```bash
npm run dev
```

The server will listen on `http://localhost:3000`.

**Start the frontend (React + Vite)**

In a second terminal:

```bash
npm run dev:web
```

The UI will open at `http://localhost:5173` and proxy API calls to the backend.

**Build & serve both together**

```bash
npm run build
npm run build:web
npm start
```

Visit `http://localhost:3000` — the API serves the built frontend and handles `/events`.

---

### 5. HTTP API – `trackEvent`

The server exposes one main endpoint that wraps the core function:

- **Endpoint**: `POST /events`
- **Body**:

```json
{
  "workspaceId": "ws_123",
  "type": "referral.created",
  "payload": {
    "referrerEmail": "alice@example.com",
    "referredEmail": "bob@example.com"
  },
  "idempotencyKey": "referral-invite-123"
}
```

- **Response**:

```json
{
  "eventId": "65fe8dc0a...",
  "created": true,
  "referralId": "65fe8dc1b..."
}
```

- Fields:
  - **`eventId`** – Appwrite `events` document ID.
  - **`created`** – `true` on first insert, `false` on idempotent replays.
  - **`referralId`** – present only when a new referral was created (`type = "referral.created"` and it was the first event with this idempotency key).

---

#### 5.1. HTTP API – list events

- **Endpoint**: `GET /events`
- **Query parameters**:
  - `workspaceId` (required) – which tenant to read from.
  - `type` (optional) – filter by event type (e.g. `referral.created`).
- **Example**:

```bash
curl "http://localhost:3000/events?workspaceId=ws_123&type=referral.created"
```

Response shape:

```json
{
  "total": 1,
  "events": [
    {
      "$id": "69aed47e0033034c615e",
      "workspaceId": "ws_123",
      "type": "referral.created",
      "idempotencyKey": "referral-invite-123",
      "payload": "{\"referrerEmail\":\"alice@example.com\",\"referredEmail\":\"bob@example.com\"}",
      "$createdAt": "2026-03-09T19:20:00.000+00:00",
      "...": "other Appwrite metadata"
    }
  ]
}
```

---

### 6. Idempotency proof – sample API calls

Assuming:

- `workspaceId = "ws_123"`
- `idempotencyKey = "referral-invite-123"`

**Call 1 – initial event**

```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{
    "workspaceId": "ws_123",
    "type": "referral.created",
    "payload": {
      "referrerEmail": "alice@example.com",
      "referredEmail": "bob@example.com"
    },
    "idempotencyKey": "referral-invite-123"
  }'
```

Example response:

```json
{
  "eventId": "event_abc123",
  "created": true,
  "referralId": "ref_abc456"
}
```

- In Appwrite:
  - **One** document exists in `events` with `workspaceId = "ws_123"` and `idempotencyKey = "referral-invite-123"`.
  - **One** document exists in `referrals` with `workspaceId = "ws_123"` and `eventId = "event_abc123"`.

**Call 2 – same idempotency key**

```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{
    "workspaceId": "ws_123",
    "type": "referral.created",
    "payload": {
      "referrerEmail": "alice@example.com",
      "referredEmail": "bob@example.com"
    },
    "idempotencyKey": "referral-invite-123"
  }'
```

Example response:

```json
{
  "eventId": "event_abc123",
  "created": false
}
```

- Notes:
  - **`created: false`** indicates that the unique `(workspaceId, idempotencyKey)` index rejected the second document.
  - The service detects the 409 conflict, looks up the existing event and returns it.
  - **No new `events` or `referrals` documents are created.**

---

### 7. How idempotency is implemented

- The **`events`** collection has a **unique index** on `(workspaceId, idempotencyKey)`.
- `trackEvent` tries to create a document with those fields:
  - If successful:
    - It returns `{ created: true, eventId, referralId? }`.
    - If `type = "referral.created"`, it also writes a `referrals` document linked via `eventId`.
  - If Appwrite returns a **409 conflict**:
    - It queries `events` by `workspaceId` + `idempotencyKey`.
    - It returns that existing `eventId` with `{ created: false }`.
    - It does **not** create another `referrals` document.

---

### 8. Coolify deployment guide

You can deploy this full stack (API + React UI) to Coolify as a single **Dockerfile** app.

**Step 1 – Push to a Git repo**

- Initialize Git in this directory and push to your Git provider (GitHub, GitLab, etc.):

```bash
git init
git add .
git commit -m "Initial workspace CRM + referral pipeline"
git remote add origin <your-repo-url>
git push -u origin main
```

**Step 2 – Create Appwrite backend (if not already)**

- Ensure Appwrite is deployed and reachable from Coolify.
- In the Appwrite console:
  - Create a **Project**.
  - Create a **Database** `crm-db` (or similar).
  - Create collections: `workspaces`, `customers`, `events`, `referrals`.
  - Add attributes and indexes as described in **Section 1**.
  - Create an **API key** with access to Database.

**Step 3 – Create an app in Coolify**

1. In Coolify, add a **New Resource → Application → Git**.
2. Point it at your Git repo.
3. In the build configuration:
   - Build Pack: **Dockerfile** (detected automatically).
   - Dockerfile path: `./Dockerfile`.
4. Set environment variables (from Section 3):
   - `APPWRITE_ENDPOINT`
   - `APPWRITE_PROJECT_ID`
   - `APPWRITE_API_KEY`
   - `APPWRITE_DATABASE_ID`
   - `APPWRITE_COLLECTION_WORKSPACES`
   - `APPWRITE_COLLECTION_CUSTOMERS`
   - `APPWRITE_COLLECTION_EVENTS`
   - `APPWRITE_COLLECTION_REFERRALS`
   - `PORT` (e.g. `3000` – must match the exposed port).
5. Deploy.

**Frontend API URL in Coolify**

- When deploying with the provided Dockerfile (API + UI in one container), **do not set** `VITE_API_URL`. The UI will call the API on the same domain.
- Only set `VITE_API_URL` if you deploy the React app somewhere else (different domain) and want it to call this backend.

Coolify will:

- Build the Docker image via the provided `Dockerfile`.
- Run `npm run build` and `npm start`.
- Expose the app on a public URL, e.g. `https://crm-referrals.example.com`.

**Example production call**

```bash
curl -X POST https://crm-referrals.example.com/events \
  -H "Content-Type: application/json" \
  -d '{
    "workspaceId": "ws_123",
    "type": "referral.created",
    "payload": {
      "referrerEmail": "alice@example.com",
      "referredEmail": "bob@example.com"
    },
    "idempotencyKey": "referral-invite-123"
  }'
```

---

### 9. Extending this minimal setup

- **Add auth**: Put the service behind an API gateway or auth proxy that validates user tokens and maps them to `workspaceId`.
- **More events**: Define additional event types and downstream processors (e.g. for scoring, lifecycle, analytics) using the same idempotent pattern.
- **Customer enrichment**: Use `customers` and `referrals` collections to build simple CRM views per workspace.

---

### 10. Frontend dashboard (React + Tailwind)

The `web` folder contains a modern React + Vite + Tailwind UI:

- **Track Event panel**:
  - Set `workspaceId`, choose an event type (e.g. `referral.created`), fill emails, and either type or generate an `idempotencyKey`.
  - Click **Track Event** to call `POST /events`.
  - Green message = new event + referral, amber message = idempotent replay (no duplicate).
- **Events list panel**:
  - Displays events for the current `workspaceId`, with badges for type, idempotency key, created time, and parsed JSON `payload`.
  - Filter by type (e.g. only `referral.created`) and refresh on demand.

After deploying to Coolify, simply open your Coolify app URL in the browser; the React dashboard will be served from `/`, and it will use the same origin to call the API routes defined above.

