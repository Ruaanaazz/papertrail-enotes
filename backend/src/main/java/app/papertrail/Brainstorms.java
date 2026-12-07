package app.papertrail;

import static app.papertrail.Input.error;
import static org.springframework.http.HttpStatus.*;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/brainstorm")
class Brainstorms {
    private static final int WIDTH = 1000, HEIGHT = 620;
    private static final Set<String> COLORS = Set.of("lavender", "mint", "yellow", "rose", "blue");
    private final JdbcTemplate db;
    private final ObjectMapper json;

    record Box(String id, String text, int x, int y, String color) {}
    record Arrow(String from, String to) {}
    record Point(int x, int y) {}
    record Stroke(String color, List<Point> points) {}
    record Sheet(long revision, List<Box> boxes, List<Arrow> arrows, List<Stroke> strokes) {}

    Brainstorms(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    @GetMapping
    Sheet read(HttpServletRequest request) {
        var rows = db.queryForList("select diagram from brainstorms where owner_id=?",String.class,Accounts.user(request));
        if (rows.isEmpty()) return new Sheet(0,List.of(),List.of(),List.of());
        try { return json.readValue(rows.getFirst(),Sheet.class); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Stored Brainstorm could not be read.",ex); }
    }

    @PutMapping
    @Transactional
    Sheet save(@RequestBody Sheet sheet, HttpServletRequest request) throws JsonProcessingException {
        long owner = Accounts.user(request);
        validate(sheet);
        db.queryForObject("select id from accounts where id=? for update",Long.class,owner);
        var revisions = db.queryForList("select revision from brainstorms where owner_id=?",Long.class,owner);
        long revision = revisions.isEmpty()?0:revisions.getFirst();
        if (sheet.revision()!=revision) throw error(CONFLICT,"This board changed in another tab. Reload it before saving.");
        Sheet updated = new Sheet(revision+1,sheet.boxes(),sheet.arrows(),sheet.strokes());
        String diagram = json.writeValueAsString(updated);
        if (revisions.isEmpty()) db.update("insert into brainstorms(owner_id,revision,diagram) values (?,?,?)",owner,updated.revision(),diagram);
        else db.update("update brainstorms set revision=?,diagram=? where owner_id=?",updated.revision(),diagram,owner);
        return updated;
    }

    private void validate(Sheet sheet) {
        if (sheet.boxes()==null || sheet.arrows()==null || sheet.strokes()==null
                || sheet.boxes().size()>80 || sheet.arrows().size()>160 || sheet.strokes().size()>160) invalid();
        Set<String> ids = new HashSet<>();
        for (Box box:sheet.boxes()) {
            if (box==null || box.id()==null || !box.id().matches("[a-zA-Z0-9-]{1,48}") || !ids.add(box.id())
                    || box.text()==null || box.text().length()>180 || box.color()==null || !COLORS.contains(box.color())
                    || !within(box.x(),WIDTH-168) || !within(box.y(),HEIGHT-72)) invalid();
        }
        Set<Arrow> arrows = new HashSet<>();
        for (Arrow arrow:sheet.arrows()) {
            if (arrow==null || !ids.contains(arrow.from()) || !ids.contains(arrow.to())
                    || arrow.from().equals(arrow.to()) || !arrows.add(arrow)) invalid();
        }
        int points=0;
        for (Stroke stroke:sheet.strokes()) {
            if (stroke==null || stroke.color()==null || !COLORS.contains(stroke.color())
                    || stroke.points()==null || stroke.points().isEmpty() || stroke.points().size()>800) invalid();
            points+=stroke.points().size();
            for (Point point:stroke.points()) {
                if (point==null || !within(point.x(),WIDTH) || !within(point.y(),HEIGHT)) invalid();
            }
        }
        if (points>20000) invalid();
    }

    private boolean within(int value,int max) {return value>=0 && value<=max;}
    private void invalid() {throw error(BAD_REQUEST,"Invalid or oversized Brainstorm board.");}
}
