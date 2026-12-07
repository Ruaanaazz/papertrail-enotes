package app.papertrail;

import static app.papertrail.Input.*;
import static org.springframework.http.HttpStatus.*;

import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;

@RestController
@RequestMapping("/api/account")
class Accounts {
    private static final String USER = "user";
    private static final String UNLOCK = "unlockedUntil";
    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final ObjectProvider<JavaMailSender> smtp;
    private final Map<String, Window> limits = new ConcurrentHashMap<>();
    private record Window(long minute, int count) {}

    @Value("${papertrail.base-url}") private String baseUrl;
    @Value("${papertrail.email-api-key}") private String emailKey;
    @Value("${papertrail.email-from}") private String emailFrom;
    @Value("${spring.mail.host:}") private String mailHost;

    Accounts(JdbcTemplate db, BCryptPasswordEncoder encoder, ObjectProvider<JavaMailSender> smtp) {
        this.db = db;
        this.encoder = encoder;
        this.smtp = smtp;
    }

    @GetMapping("/csrf")
    Map<String, String> csrf(CsrfToken token) {
        return Map.of("token", token.getToken());
    }

    @GetMapping("/me")
    Map<String, Object> me(HttpServletRequest request) {
        Map<String, Object> account = byId(user(request));
        var profile = new LinkedHashMap<String, Object>();
        profile.put("id", account.get("id"));
        profile.put("name", account.get("name"));
        profile.put("email", account.get("email"));
        profile.put("hasPin", account.get("pin_hash") != null);
        profile.put("unlocked", unlocked(request));
        return profile;
    }

    @PostMapping("/register")
    @Transactional
    void register(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        throttle(request, "mail", 6);
        String address = email(input);
        String name = required(input, "name", 80);
        String encoded = encodePassword(input);
        var rows = db.queryForList("select id, verified from accounts where email=?", address);
        if (rows.isEmpty()) {
            db.update("insert into accounts(email,name,password_hash) values (?,?,?)", address, name, encoded);
            sendToken(byEmail(address), "verify");
        }
    }

    @PostMapping("/resend")
    @Transactional
    void resend(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        throttle(request, "mail", 6);
        var rows = db.queryForList("select * from accounts where email=? and verified=false", email(input));
        if (!rows.isEmpty()) sendToken(rows.getFirst(), "verify");
    }

    @PostMapping("/forgot")
    @Transactional
    void forgot(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        throttle(request, "mail", 6);
        var rows = db.queryForList("select * from accounts where email=? and verified=true", email(input));
        if (!rows.isEmpty()) sendToken(rows.getFirst(), "reset");
    }

    @PostMapping("/verify")
    @Transactional
    void verify(@RequestBody Map<String, Object> input) {
        long accountId = consume(input, "verify");
        db.update("update accounts set verified=true where id=?", accountId);
    }

    @PostMapping("/reset")
    @Transactional
    void reset(@RequestBody Map<String, Object> input) {
        String encoded = encodePassword(input);
        long accountId = consume(input, "reset");
        db.update("update accounts set password_hash=? where id=?", encoded, accountId);
    }

    @PostMapping("/login")
    Map<String, Object> login(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        throttle(request, "login", 12);
        var rows = db.queryForList("select * from accounts where email=? and demo_expires_at is null", email(input));
        String password = text(input, "password", 72);
        if (rows.isEmpty() || !matchesPassword(password, (String) rows.getFirst().get("password_hash"))) {
            throw error(UNAUTHORIZED, "Email or password is incorrect.");
        }
        var account = rows.getFirst();
        if (!Boolean.TRUE.equals(account.get("verified"))) throw error(FORBIDDEN, "Verify your email first.");
        startSession(request, account);
        return me(request);
    }

    @Scheduled(fixedDelay = 3_600_000)
    void clearExpiredDemos() {
        db.update("delete from accounts where demo_expires_at<?", OffsetDateTime.now());
    }

    @PostMapping("/signout")
    void signout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
    }

    @PostMapping("/pin")
    void setPin(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        long id = user(request);
        var account = byId(id);
        if ((account.get("pin_hash") != null && !unlocked(request))
                || !matchesPassword(text(input, "password", 72), (String) account.get("password_hash"))) {
            throttle(request, "pin", 8);
            throw error(FORBIDDEN, "Unlock your notes and confirm your account password.");
        }
        String pin = text(input, "pin", 8);
        if (!pin.matches("[0-9]{6,8}")) throw error(BAD_REQUEST, "Enter a PIN with 6 to 8 digits.");
        db.update("update accounts set pin_hash=? where id=?", encoder.encode(pin), id);
        unlockSession(request);
    }

    @PostMapping("/unlock")
    void unlock(@RequestBody Map<String, Object> input, HttpServletRequest request) {
        long id = user(request);
        throttle(request, "pin-" + id, 8);
        String hash = (String) byId(id).get("pin_hash");
        if (hash == null || !encoder.matches(text(input, "pin", 8), hash)) {
            throw error(FORBIDDEN, "That PIN is incorrect.");
        }
        unlockSession(request);
    }

    @PostMapping("/lock")
    void lock(HttpServletRequest request) {
        user(request);
        request.getSession(false).removeAttribute(UNLOCK);
    }

    static long user(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(USER) instanceof Long id)) {
            throw error(UNAUTHORIZED, "Sign in to continue.");
        }
        if (session.getAttribute("demoExpiry") != null) {
            session.invalidate();
            throw error(UNAUTHORIZED, "Sign in to continue.");
        }
        return id;
    }

    static boolean unlocked(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session != null && session.getAttribute(UNLOCK) instanceof Instant until
                && Instant.now().isBefore(until);
    }

    private void unlockSession(HttpServletRequest request) {
        request.getSession(false).setAttribute(UNLOCK, Instant.now().plusSeconds(300));
    }

    Map<String, Object> byId(long id) {
        var rows = db.queryForList("select * from accounts where id=?", id);
        if (rows.isEmpty()) throw error(UNAUTHORIZED, "Sign in again.");
        return rows.getFirst();
    }

    private Map<String, Object> byEmail(String address) {
        return db.queryForMap("select * from accounts where email=?", address);
    }

    private void startSession(HttpServletRequest request, Map<String, Object> account) {
        request.getSession();
        request.changeSessionId();
        request.getSession(false).setAttribute(USER, ((Number) account.get("id")).longValue());
        request.getSession(false).removeAttribute(UNLOCK);
        request.getSession(false).setMaxInactiveInterval(30 * 60);
    }

    private boolean matchesPassword(String raw, String hash) {
        return raw.getBytes(StandardCharsets.UTF_8).length <= 72 && encoder.matches(raw, hash);
    }

    private String encodePassword(Map<String, Object> input) {
        String raw = text(input, "password", 72);
        if (raw.length() < 10 || raw.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw error(BAD_REQUEST, "Use a password of at least 10 characters and at most 72 bytes.");
        }
        return encoder.encode(raw);
    }

    private void sendToken(Map<String, Object> account, String purpose) {
        String token = UUID.randomUUID() + UUID.randomUUID().toString();
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        db.update("delete from account_tokens where expires_at<?", now);
        db.update("delete from account_tokens where account_id=? and purpose=?", account.get("id"), purpose);
        db.update("insert into account_tokens values (?,?,?,?)", digest(token), account.get("id"),
                purpose, now.plusMinutes(30));
        String subject = purpose.equals("verify") ? "Verify your Papertrail account" : "Reset your Papertrail password";
        String message = subject + ": " + baseUrl.replaceFirst("/$", "") + "/?" + purpose + "=" + token
                + "\nThis link expires in 30 minutes.";
        try {
            if (!emailKey.isBlank()) {
                RestClient.create().post().uri("https://api.brevo.com/v3/smtp/email").header("api-key", emailKey)
                        .body(Map.of("sender", Map.of("email", emailFrom), "to", List.of(Map.of("email", account.get("email"))),
                                "subject", subject, "textContent", message)).retrieve().toBodilessEntity();
            } else if (!mailHost.isBlank()) {
                var mail = new SimpleMailMessage();
                mail.setFrom(emailFrom);
                mail.setTo((String) account.get("email"));
                mail.setSubject(subject);
                mail.setText(message);
                smtp.getObject().send(mail);
            } else {
                throw error(SERVICE_UNAVAILABLE, "Email is not configured. Ask the site owner to enable registration.");
            }
        } catch (RuntimeException ex) {
            throw error(SERVICE_UNAVAILABLE, "Could not send email. Please try again later.");
        }
    }

    private long consume(Map<String, Object> input, String purpose) {
        String hash = digest(required(input, "token", 100));
        var rows = db.queryForList("select account_id from account_tokens where token_hash=? and purpose=? and expires_at>?",
                hash, purpose, OffsetDateTime.now());
        if (rows.isEmpty() || db.update("delete from account_tokens where token_hash=?", hash) != 1) {
            throw error(BAD_REQUEST, "This link has expired or already been used.");
        }
        return ((Number) rows.getFirst().get("account_id")).longValue();
    }

    private String digest(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private void throttle(HttpServletRequest request, String action, int cap) {
        long minute = Instant.now().getEpochSecond() / 60;
        if (limits.size() > 500) limits.entrySet().removeIf(entry -> entry.getValue().minute() < minute);
        if (limits.size() > 20_000) throw error(TOO_MANY_REQUESTS, "Try again in a minute.");
        String key = action.startsWith("pin-") ? action : request.getRemoteAddr() + ":" + action;
        Window result = limits.compute(key, (unused, old) ->
                new Window(minute, old == null || old.minute() != minute ? 1 : old.count() + 1));
        if (result.count() > cap) throw error(TOO_MANY_REQUESTS, "Try again in a minute.");
    }
}
