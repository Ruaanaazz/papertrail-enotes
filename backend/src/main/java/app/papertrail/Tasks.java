package app.papertrail;

import static app.papertrail.Input.*;
import static org.springframework.http.HttpStatus.*;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tasks")
class Tasks {
    private final JdbcTemplate db;
    private final Notes notes;

    Tasks(JdbcTemplate db, Notes notes) {
        this.db = db;
        this.notes = notes;
    }

    @GetMapping
    List<Map<String,Object>> list(HttpServletRequest request) {
        long owner = Accounts.user(request);
        var tasks = db.queryForList("""
                select t.id,t.note_id,t.title,t.priority,t.status,t.due_on,
                       n.locked,coalesce(c.locked,false) as category_locked
                from tasks t left join notes n on n.id=t.note_id
                left join categories c on c.id=n.category_id
                where t.owner_id=? and (
                    n.id is null or n.owner_id=t.owner_id or (
                        n.state='ACTIVE' and not n.locked and not coalesce(c.locked,false)
                        and exists (
                            select 1 from shares s join accounts a on a.email=s.email
                            where s.note_id=n.id and a.id=t.owner_id and s.accepted=true
                        )
                    )
                ) order by t.due_on,t.id
                """,owner);
        if (!Accounts.unlocked(request)) tasks.removeIf(task -> Boolean.TRUE.equals(task.get("locked"))
                || Boolean.TRUE.equals(task.get("category_locked")));
        tasks.forEach(task -> {
            task.remove("locked");
            task.remove("category_locked");
        });
        return tasks;
    }

    @PostMapping
    void create(@RequestBody Map<String,Object> input,HttpServletRequest request) {
        save(null,input,request);
    }

    @PutMapping("/{id}")
    void update(@PathVariable long id,@RequestBody Map<String,Object> input,HttpServletRequest request) {
        save(id,input,request);
    }

    @DeleteMapping("/{id}")
    void delete(@PathVariable long id,HttpServletRequest request) {
        long owner = Accounts.user(request);
        checkLinkedNote(id,owner,request);
        if (db.update("delete from tasks where id=? and owner_id=?",id,owner)!=1) {
            throw error(NOT_FOUND,"Task is unavailable.");
        }
    }

    private void save(Long id,Map<String,Object> input,HttpServletRequest request) {
        long owner = Accounts.user(request);
        String title = required(input,"title",180);
        String priority = choice(input,"priority","MEDIUM",Set.of("LOW","MEDIUM","HIGH"));
        String status = choice(input,"status","TODO",Set.of("TODO","IN_PROGRESS","COMPLETED"));
        String raw = text(input,"due_on",10);
        LocalDate due = null;
        if (!raw.isEmpty()) {
            try { due = LocalDate.parse(raw); }
            catch (DateTimeParseException ex) { throw error(BAD_REQUEST,"Enter a valid due date."); }
        }
        Long note = id(input,"note_id");
        if (id==null && note!=null) notes.verifyNote(note,request);
        if (id!=null) checkLinkedNote(id,owner,request);
        if (id==null) {
            db.update("insert into tasks(owner_id,note_id,title,priority,status,due_on) values (?,?,?,?,?,?)",
                    owner,note,title,priority,status,due);
        } else if (db.update("update tasks set title=?,priority=?,status=?,due_on=? where id=? and owner_id=?",
                title,priority,status,due,id,owner)!=1) throw error(NOT_FOUND,"Task is unavailable.");
    }

    private void checkLinkedNote(long id,long owner,HttpServletRequest request) {
        var rows = db.queryForList("select note_id from tasks where id=? and owner_id=?",id,owner);
        if (rows.isEmpty()) throw error(NOT_FOUND,"Task is unavailable.");
        if (rows.getFirst().get("note_id") instanceof Number note) {
            notes.verifyNote(note.longValue(),request);
        }
    }

}
