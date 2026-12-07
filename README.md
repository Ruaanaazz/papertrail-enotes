# Papertrail

A full-stack notes and tasks workspace for capturing ideas quickly, organizing them into notebooks, and turning a brainstorm into something you can use.

**[Open the live app](https://papertrail-enotes.onrender.com)** · **[See how it works](#try-papertrail)** · **[Explore the architecture](#architecture)** · **[Run locally](#run-locally)**

![Papertrail dashboard with Quick Note, notebooks, and Daily Quest](docs/home.png)

The live demo runs on Render’s free tier and may take a moment to wake up. You can browse the screenshots while it loads.

[Sign in](docs/signin.png) · [Note editor](docs/editor.png) · [Notebook board](docs/board.png) · [Brainstorm canvas](docs/brainstorm.png)

## Try Papertrail

1. **Capture an idea.** Create an account, verify your email, and sign in. Write a Quick Note on Home and save it without entering a title or choosing a notebook. It appears in Inbox.
2. **Give it a home.** Move the note into a color-coded notebook, pin it, or find it later through search.
3. **Turn a sketch into a note.** Open Brainstorm, add two boxes, connect them, and draw a doodle. Choose **Turn into note** to edit the ideas and connections as text, or **Export PNG** to save the full canvas.

## Features

| Area | What you can do |
| --- | --- |
| Quick capture | Save untitled notes from Home. Review untouched Inbox notes after 30 days and choose to keep, move, archive, or trash them. |
| Notebooks | Organize notes in color-coded folders. Open a notebook’s board to arrange notes, add screenshots, and link related notebooks. |
| Note layouts | Write a plain note or use a checklist, shopping list, timetable, or analytics layout. |
| Note organization | Search, pin, favorite, copy, archive, or trash notes. Review similar lists before merging and recover earlier content from History. |
| Tasks | Set priorities, statuses, and due dates. Daily Quest shows tasks due today. Upcoming tasks groups everything outside today’s list. |
| Privacy and sharing | Protect notes or notebooks with a PIN. Invite another account with view or edit access. |
| Attachments and exports | Attach PDFs or images. Export a single note or a collection to Excel or PDF, or use the print view. |
| Brainstorm | Create boxes, connect ideas, and draw freehand. Turn ideas and connections into an editable note or export the visual board as a PNG. |
| Workspace | Switch between light and dark modes and use the searchable Help guide for feature instructions. |

## Engineering decisions

### Preventing stale edits

Notes carry a version number. The backend checks it on update and rejects a stale save with a conflict response. This prevents an older tab from silently overwriting newer work.

### Enforcing access on the server

The Java API checks access when reading or changing a note and when downloading an attachment or updating a linked task. Sharing permissions are tied to an account and allow either viewing or editing. The app uses server-managed sessions, CSRF protection for write requests, and BCrypt for passwords and PINs.

### Keeping quick capture simple

Quick Note asks for the thought itself. Notes without a destination go to Inbox, where the user can sort them later. The review reminder surfaces old captures and leaves the final decision to the user.

### Shipping the app as one service

The production Docker build compiles the React frontend and serves it from Spring Boot alongside the REST API. One Render service serves the website and API from the same origin, which simplifies deployment and session handling.

## Architecture

```mermaid
flowchart LR
    Browser["Browser"] --> Render["Render<br/>React UI + Spring Boot REST API"]
    Render --> Neon["Neon PostgreSQL<br/>Accounts, notes, tasks, boards, attachments"]
    Render --> Brevo["Brevo<br/>Verification and password reset email"]
```

| Layer | Tools |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Lucide, Framer Motion |
| Backend | Java 21, Spring Boot, Spring Security, Spring JDBC |
| Database | PostgreSQL, Flyway migrations |
| Testing | Node test runner, JUnit, Spring MockMvc, Playwright |
| Deployment | Docker, GitHub Actions, Render, Neon, Brevo |
| Local email testing | Mailpit |

## Project structure

```text
papertrail/
├── backend/              # Java REST API, access rules, migrations, and tests
├── frontend/             # React workspace, note editor, and browser tests
├── docs/                 # Screenshots and deployment guide
├── .github/workflows/    # GitHub Actions checks
├── Dockerfile            # Builds and packages the production app
└── compose.yaml          # Local app, PostgreSQL, and Mailpit
```

## Run locally

### Requirements

- Docker with Docker Compose
- Git

```bash
git clone https://github.com/Ruaanaazz/papertrail-enotes.git
cd papertrail-enotes
docker compose up --build
```

1. Open **[Papertrail at localhost:3000](http://localhost:3000)**.
2. Choose **Create an account**.
3. Open **[Mailpit at localhost:8025](http://localhost:8025)** and find the verification email.
4. Open the verification link and sign in to Papertrail.

To stop the local services, run `docker compose down`. Your local database is stored in a Docker volume.

## Tests

- **Frontend unit tests** cover note organization and list merging rules.
- **Backend integration tests** cover access restrictions, PIN locks, sharing, attachments and quotas, note history, and update conflicts.
- **Browser tests** exercise sign-in boundaries, quick capture, notebook organization, task updates, Brainstorm, exports, and mobile dark mode.

Run frontend unit tests from `frontend/`:

```bash
npm ci
npm test
```

Run the backend tests from `backend/` with Java 21 and Maven:

```bash
mvn test
```

See the [GitHub Actions runs](https://github.com/Ruaanaazz/papertrail-enotes/actions) for the repository’s latest CI results.

## Deployment

The [live app](https://papertrail-enotes.onrender.com) runs in a Docker container on Render. Neon hosts PostgreSQL, and Brevo sends account verification and password reset emails.

The [deployment guide](docs/DEPLOYMENT.md) covers connecting GitHub, creating the database, configuring environment variables, and testing the live app. Production credentials belong in the hosting provider’s environment settings.

### Portfolio deployment limits

- A free Render instance can sleep during inactivity, so the first request may be slower.
- The public workspace requires email verification. This README’s screenshots show the interface before sign-up.

## Author

Built by **[ruaanaaz](https://github.com/Ruaanaazz)**.
