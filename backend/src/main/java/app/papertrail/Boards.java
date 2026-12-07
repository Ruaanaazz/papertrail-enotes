package app.papertrail;

import static app.papertrail.Input.error;
import static org.springframework.http.HttpStatus.*;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/notebooks/{notebook}/board")
class Boards {
    private final JdbcTemplate db;
    private final Notes notes;

    Boards(JdbcTemplate db, Notes notes) {
        this.db = db;
        this.notes = notes;
    }

    @GetMapping
    Map<String,Object> read(@PathVariable long notebook, HttpServletRequest request) {
        long owner = Accounts.user(request);
        authorize(notebook, owner, request);
        boolean unlocked = Accounts.unlocked(request);
        var positions = db.queryForList("""
                select p.note_id,p.x,p.y from board_positions p
                join notes n on n.id=p.note_id and n.category_id=p.category_id
                where p.category_id=? and n.owner_id=? and n.state='ACTIVE'
                  and (n.locked=false or ?)
                """, notebook, owner, unlocked);
        var images = db.queryForList("""
                select f.note_id,min(f.id) as file_id from attachments f
                join notes n on n.id=f.note_id
                where n.category_id=? and n.owner_id=? and n.state='ACTIVE'
                  and (n.locked=false or ?) and f.mime like 'image/%'
                group by f.note_id
                """, notebook, owner, unlocked);
        var links = db.queryForList("""
                select c.id,c.name,c.color from notebook_links l
                join categories c on c.id=case when l.first_id=? then l.second_id else l.first_id end
                where (l.first_id=? or l.second_id=?) and c.owner_id=? and (c.locked=false or ?)
                order by c.name
                """, notebook, notebook, notebook, owner, unlocked);
        return Map.of("positions", positions, "images", images, "links", links);
    }

    @PutMapping("/positions/{note}")
    @Transactional
    void putPosition(@PathVariable long notebook, @PathVariable long note,
                     @RequestBody Map<String,Object> input, HttpServletRequest request) {
        long owner = lockAccount(request);
        authorize(notebook, owner, request);
        var row = Notes.first(db.queryForList("""
                select locked from notes where id=? and category_id=? and owner_id=? and state='ACTIVE'
                """, note, notebook, owner), "Note");
        if (Notes.flag(row,"locked") && !Accounts.unlocked(request)) {
            throw error(LOCKED,"Unlock private notes first.");
        }
        int x = coordinate(input.get("x"),700);
        int y = coordinate(input.get("y"),20000);
        if (db.update("update board_positions set x=?,y=? where category_id=? and note_id=?",x,y,notebook,note)==0) {
            db.update("insert into board_positions(category_id,note_id,x,y) values (?,?,?,?)",notebook,note,x,y);
        }
    }

    @PutMapping("/links/{other}")
    @Transactional
    void link(@PathVariable long notebook,@PathVariable long other,HttpServletRequest request) {
        long owner = lockAccount(request);
        authorize(notebook, owner, request);
        authorize(other, owner, request);
        if (notebook==other) throw error(BAD_REQUEST,"Choose a different notebook.");
        long first = Math.min(notebook,other);
        long second = Math.max(notebook,other);
        if (db.queryForObject("select count(*) from notebook_links where first_id=? and second_id=?",
                Long.class,first,second)==0) {
            db.update("insert into notebook_links(first_id,second_id) values (?,?)",first,second);
        }
    }

    @DeleteMapping("/links/{other}")
    @Transactional
    void unlink(@PathVariable long notebook,@PathVariable long other,HttpServletRequest request) {
        long owner = lockAccount(request);
        authorize(notebook, owner, request);
        authorize(other, owner, request);
        db.update("delete from notebook_links where first_id=? and second_id=?",
                Math.min(notebook,other),Math.max(notebook,other));
    }

    @PostMapping("/screenshots")
    @Transactional(rollbackFor=IOException.class)
    Map<String,Object> screenshot(@PathVariable long notebook,@RequestParam MultipartFile file,
                                 HttpServletRequest request) throws IOException {
        long owner = lockAccount(request);
        authorize(notebook,owner,request);
        if (file.isEmpty() || file.getSize() > Notes.MAX_ATTACHMENT_BYTES) {
            throw error(BAD_REQUEST,"Choose a PNG or JPEG image up to 2 MB.");
        }
        try (var source = file.getInputStream()) {
            if (!Notes.fileType(source.readNBytes(8)).startsWith("image/")) {
                throw error(BAD_REQUEST,"Choose a PNG or JPEG image up to 2 MB.");
            }
        }
        String name = file.getOriginalFilename();
        if (name==null || name.isBlank()) name="Screenshot";
        name = name.replaceAll("[\\p{Cntrl}/\\\\]","_").strip();
        if (name.isEmpty()) name="Screenshot";
        var note = notes.create(Map.of("title",name.substring(0,Math.min(140,name.length())),
                "category_id",notebook,"color","rose"),request);
        notes.upload(((Number) note.get("id")).longValue(),file,request);
        return note;
    }

    private void authorize(long notebook,long owner,HttpServletRequest request) {
        var category=Notes.first(db.queryForList("select locked from categories where id=? and owner_id=?",
                notebook,owner),"Notebook");
        if (Notes.flag(category,"locked") && !Accounts.unlocked(request)) {
            throw error(LOCKED,"Unlock private notes first.");
        }
    }

    private long lockAccount(HttpServletRequest request) {
        long owner=Accounts.user(request);
        db.queryForObject("select id from accounts where id=? for update",Long.class,owner);
        return owner;
    }

    private int coordinate(Object value,int max) {
        if (!(value instanceof Integer number) || number<0 || number>max) {
            throw error(BAD_REQUEST,"Invalid board position.");
        }
        return number;
    }
}
