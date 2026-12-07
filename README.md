# Papertrail | E-Notes

Papertrail is a Java 21 and React workspace for capturing ideas, organizing notes, and keeping track of tasks. **Quick Note** sits at the top of Home. Type a thought and press **Save note** or **Ctrl/⌘ + Enter**. Pick a category while saving or leave it in Inbox and organize it later.

![Papertrail Home showing Quick Note, pinned notes, recent captures, and Inbox review](docs/home.png)

[Sign-in](docs/signin.png) · [Register](docs/register.png) · [Notebook board](docs/board.png) · [Brainstorm](docs/brainstorm.png)

## What you can do

| Feature | How it works |
| --- | --- |
| Quick capture | Save with just the note text. Recent captures remain visible on Home. Inbox groups uncategorized quick notes. |
| Inbox review | Quick notes that stay untouched in Inbox for 30 days appear on Home for review. **Keep** postpones the review. You control moving, archiving, and deleting. |
| Categories | Create color-coded categories. Search by text, category, or list item. Pin, favorite, duplicate, archive, and restore notes. |
| Brainstorm | Add boxes, connect ideas, and draw freehand. Turn ideas and connections into an editable note, or export the full board as a PNG. |
| Notebook boards | Open a category’s board, move the same notes around, check off list items, drop an image, or link another notebook. Positions and links are saved per notebook. |
| Layouts | Choose plain note, checklist, shopping list, weekly timetable, or a simple analytics chart. |
| Similar lists | Get suggestions from matching titles or common items. Review a merge before saving it, then use History to see earlier content. |
| Private notes | Set a six-to-eight-digit PIN for notes and categories. Unlocks last five minutes. The server hides protected content and checks file access. |
| Shared notes | Invite a registered email address as a viewer or editor. The invite appears under **Shared with me**. The owner can revoke access. |
| Tasks | Set a priority, due date, and status. Link a task to a note. Home surfaces incomplete tasks that are due today or overdue. |
| Files and exports | Attach a PNG, JPEG, or PDF. Export an accessible active note or all accessible active notes as Excel, download as PDF, or print to PDF. |
| Appearance | Use a light theme, dark theme, or follow your system. |

## Run locally

The quickest setup needs **Docker with Docker Compose**. On Windows or macOS, Docker Desktop is one way to install both for personal use. On Linux, Docker Engine and the Compose plugin also work.

```bash
docker compose up --build
```

Open **http://localhost:3000**, choose **Create an account**, and open your verification email in Mailpit at **http://localhost:8025**. Sign in after verifying your address. Run `docker compose down` to stop the services. Your data stays in the Compose volume.

To work on each side separately, start the database and mail catcher with `docker compose up -d db mail`. Then start the backend and frontend in two terminals from the project root.

```bash
# Terminal 1
cd backend
SPRING_MAIL_HOST=localhost SPRING_MAIL_PORT=1025 EMAIL_FROM=papertrail@example.test \
PUBLIC_URL=http://localhost:5173 ./mvnw spring-boot:run
```

```bash
# Terminal 2
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173** for development. Use **JDK 21** and **Node.js 22**. On Windows, use `mvnw.cmd` and set the same environment variables in PowerShell, or use Compose for the one-command setup.

## Design and architecture

React is responsible for the interface. Spring Boot owns access rules and exposes the API. PostgreSQL stores accounts, categories, notes, revisions, shares, attachments, and tasks. Flyway creates the schema on startup. Notebook boards use existing notes and attachment permissions. Board positions and notebook links are stored separately from note content. The hosted build serves the React app and API from one address.

```mermaid
flowchart LR
  B[React workspace] -->|HTTPS and session cookie| A[Spring Boot API]
  A -->|JDBC| P[(PostgreSQL)]
  A -->|Verification and password recovery| E[Mailpit locally or Brevo online]
```

Authentication uses server-managed sessions and CSRF protection. Passwords and PINs are hashed with BCrypt. Each note update carries a version number, so a late save cannot silently replace a newer edit. Access checks apply to notes and their attachments. When uploads are allowed, PDF, PNG and JPEG attachments are capped at 2 MB per file and 10 MB per account (including board screenshots and attachments in Trash). Papertrail checks the quota while holding the account lock, lists attachment metadata separately, and fetches each file only when requested. The live host can impose a smaller request limit or run out of database storage before an account reaches its quota. Larger files would require a separate object-storage design and a deployment-specific load test.

This is a fresh implementation of the audited E-Notes project. It uses JDBC and PostgreSQL in place of the starter’s JPA/MySQL setup. The original database and uploaded samples are separate from this project.

The December 7, 2026 dependency check used npm audit and OSV on the Java runtime JARs. The remaining Spring Framework advisories cover [SSE fragment rendering](https://github.com/advisories/GHSA-j9f9-w8pj-32f8), [XSLT views](https://github.com/advisories/GHSA-pc63-qcmh-9cmg), and [HTML escaping through EscapedErrors](https://github.com/advisories/GHSA-549f-4rpc-3rw9). The current app uses JSON APIs and a React frontend and does not use those Spring features. The public fixes are on Spring Framework 7, so clearing the scanner findings requires a Spring Boot major-version upgrade.

## Tests

```bash
cd backend
./mvnw test
```

The backend tests default to an embedded database. For PostgreSQL, set `TEST_DATABASE_URL`, `TEST_DATABASE_USER`, and `TEST_DATABASE_PASSWORD` for a disposable database. The GitHub Actions workflow uses PostgreSQL.

```bash
cd frontend
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright tests expect the app at `http://127.0.0.1:3000` with local Mailpit email enabled. Use `PLAYWRIGHT_BASE_URL` and `MAILPIT_URL` for a different local test setup. They exercise registration, private access, and signed-in workspaces.

## Deploy and publish

Follow [GitHub and deployment](docs/DEPLOYMENT.md) to upload the source and set up Render Free with Neon Free. Setup uses the included Dockerfile and provider URLs. Verification and password reset need a configured sender.

This release covers private notes and account-based sharing. It uses in-app invitations and due reminders. Google sign-in, invite email delivery, background reminders, and live co-editing are future work. A free hosted service can sleep or restart, which can delay the first request and end a session.
