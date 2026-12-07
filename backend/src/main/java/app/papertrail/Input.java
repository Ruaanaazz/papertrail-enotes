package app.papertrail;

import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class Input {
    private Input() {}

    static String text(Map<String, ?> data, String key, int max) {
        Object value = data.get(key);
        if (value == null) return "";
        if (!(value instanceof String string) || string.length() > max) {
            throw error(HttpStatus.BAD_REQUEST, "Invalid " + key);
        }
        return string;
    }

    static String required(Map<String, ?> data, String key, int max) {
        String value = text(data, key, max).strip();
        if (value.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Enter " + key);
        return value;
    }

    static String email(Map<String, ?> data) {
        String email = required(data, "email", 254).toLowerCase(Locale.ROOT);
        if (!email.matches("[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+")) {
            throw error(HttpStatus.BAD_REQUEST, "Enter a valid email address");
        }
        return email;
    }

    static Long id(Map<String, ?> data, String key) {
        Object value = data.get(key);
        if (value == null) return null;
        if (!(value instanceof Integer || value instanceof Long) || ((Number) value).longValue() < 1) {
            throw error(HttpStatus.BAD_REQUEST, "Invalid " + key);
        }
        return ((Number) value).longValue();
    }

    static String choice(Map<String, ?> data, String key, String fallback, Set<String> choices) {
        String value = data.containsKey(key) ? text(data, key, 25) : fallback;
        if (!choices.contains(value)) throw error(HttpStatus.BAD_REQUEST, "Invalid " + key);
        return value;
    }

    static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
}
