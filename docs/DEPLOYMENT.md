# Publish and deploy Papertrail

## 1. Put the project on GitHub

1. Unzip the delivery if needed and open a terminal inside the `papertrail` folder. This is the folder containing `README.md`, `backend/`, and `frontend/`.
2. On GitHub, create an empty repository named `papertrail-enotes`. Choose **Private** while preparing the project if you prefer. Leave GitHub’s **Add a README** option off because the project already contains one.
3. Replace `YOUR-USERNAME` in the command below. Sign in through your Git client when prompted.

```bash
git init -b main
git add .
git diff --cached --stat
git commit -m "Build Papertrail notes and tasks workspace"
git remote add origin https://github.com/YOUR-USERNAME/papertrail-enotes.git
git push -u origin main
```

If Git needs your name or email, use `git config user.name "Your Name"` and `git config user.email "YOUR_GIT_EMAIL"` inside this folder. GitHub’s **Actions** tab shows the build and tests. Use the repository’s **About** section for the demo URL and topics such as `java-21`, `spring-boot`, `react`, and `postgresql`.

Keep your real `.env` file and service passwords out of Git. The example file contains local demo settings.

## 2. Create the free database

1. Create a project on [Neon](https://neon.com/pricing) using the **Free** plan.
2. Open **Connect** and copy the PostgreSQL connection details. For a small, single-instance demo, use the direct connection. Use the hostname, database name, username, and password from your account.
3. Build the JDBC URL in this form.

```text
jdbc:postgresql://YOUR-NEON-HOST/YOUR-DATABASE?sslmode=require
```

The app creates tables on first boot through Flyway. Start with a dedicated empty database for Papertrail.

## 3. Run the app on Render

1. In [Render](https://render.com/docs/docker), choose **New → Web Service** and connect the GitHub repository.
2. Select the `main` branch, **Docker** runtime, and **Free** instance. Keep the root directory empty so Render can find both projects and the root Dockerfile.
3. Add the following environment variables in Render. Use platform-provided `PORT`.

| Variable | Set it to |
| --- | --- |
| `DATABASE_URL` | The JDBC URL from Neon |
| `DATABASE_USER` | Neon database user |
| `DATABASE_PASSWORD` | Neon database password |
| `PUBLIC_URL` | The HTTPS URL Render gives your service |
| `SECURE_COOKIES` | `true` |
| `EMAIL_API_KEY` | Brevo transactional API key for registration |
| `EMAIL_FROM` | Sender verified in Brevo |

4. Set the health check path to `/actuator/health` and deploy.
5. Open the Render URL, create an account, verify your address through the email link, and sign in. Check password recovery with an address you control. Registration needs a working email sender.

The [Render Free documentation](https://render.com/docs/free) explains sleep behavior, monthly limits, and what happens when quotas are reached. The free service loses container-local files on restart. PostgreSQL holds all user data and attachments. Keep the services on their free plans and check their current limits before publishing the public URL.

## 4. Smoke test the deployment

- Capture a note from Home and verify it appears in Inbox.
- Move it to a category, then search for it.
- Switch between light and dark mode on a phone-width screen.
- Use two accounts to verify a locked note stays private and a shared note respects viewer/editor access.
- Create a Brainstorm flowchart, draw a stroke, save the board, and reopen it.
- Try the Excel export and PDF print dialog.
- Add the working URL to the GitHub repository only after these checks.
