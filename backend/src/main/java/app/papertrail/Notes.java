package app.papertrail;

import static app.papertrail.Input.*;
import static org.springframework.http.HttpStatus.*;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
class Notes {
    static final int MAX_ATTACHMENT_BYTES = 2_000_000;
    private static final long MAX_ACCOUNT_ATTACHMENT_BYTES = 10_000_000;
    private static final Set<String> COLORS = Set.of("lavender", "mint", "peach", "blue", "rose", "yellow");
    private static final Set<String> LAYOUTS = Set.of("PLAIN", "CHECKLIST", "SHOPPING", "TIMETABLE", "ANALYTICS");
    private static final String NOTE_COLUMNS = """
            n.id,n.owner_id,n.category_id,n.title,n.body,n.layout,n.details,n.color,n.state,n.pinned,
            n.favorite,n.locked,n.quick,n.review_at,n.created_at,n.updated_at,n.version,
            coalesce(c.locked,false) as category_locked
            """;
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final ObjectMapper json;
    @Value("${papertrail.review-days}") private int reviewDays;

    Notes(JdbcTemplate db, Accounts accounts, ObjectMapper json) {
        this.db = db;
        this.accounts = accounts;
        this.json = json;
    }

    @GetMapping("/workspace")
    Map<String, Object> workspace(HttpServletRequest request) {
        long user = Accounts.user(request);
        String email = (String) accounts.byId(user).get("email");
        boolean unlocked = Accounts.unlocked(request);
        var categories = db.queryForList("select id,name,color,locked from categories where owner_id=? order by name", user);
        if (!unlocked) categories.forEach(category -> {
            if (flag(category,"locked")) category.put("name", "Locked category");
        });
        var notes = db.queryForList("select " + NOTE_COLUMNS + """
                from notes n left join categories c on c.id=n.category_id
                where n.owner_id=? order by n.pinned desc,n.updated_at desc,n.id desc
                """, user);
        notes.replaceAll(note -> present(note, unlocked));
        var shared = db.queryForList("select " + NOTE_COLUMNS + """
                ,s.can_edit,a.name as owner_name
                from shares s join notes n on n.id=s.note_id join accounts a on a.id=n.owner_id
                left join categories c on c.id=n.category_id
                where s.email=? and s.accepted=true and n.state='ACTIVE' and n.locked=false
                  and coalesce(c.locked,false)=false order by n.updated_at desc
                """, email);
        shared.replaceAll(note -> present(note, false));
        var invitations = db.queryForList("""
                select n.id,n.title,a.name as owner_name,s.can_edit from shares s
                join notes n on n.id=s.note_id join accounts a on a.id=n.owner_id
                left join categories c on c.id=n.category_id
                where s.email=? and s.accepted=false and n.state='ACTIVE'
                  and n.locked=false and coalesce(c.locked,false)=false
                """, email);
        return Map.of("categories", categories, "notes", notes, "shared", shared, "invitations", invitations,
                "unlocked", unlocked);
    }

    @PostMapping("/categories")
    @Transactional
    Map<String, Object> createCategory(@RequestBody Map<String,Object> input, HttpServletRequest request) {
        long user = Accounts.user(request);
        quota(user, "categories", 40);
        long id = insert("insert into categories(owner_id,name,color) values (?,?,?)", user,
                required(input,"name",60), choice(input,"color","lavender",COLORS));
        return category(user, id);
    }

    @PatchMapping("/categories/{id}")
    @Transactional
    void changeCategory(@PathVariable long id, @RequestBody Map<String,Object> input, HttpServletRequest request) {
        long user = Accounts.user(request);
        serial(user);
        var category = category(user,id);
        checkLock(category, request);
        boolean lock = booleanValue(input,"locked",flag(category,"locked"));
        if (lock) {
            checkPin(user,request);
            rejectCategoryShares(id);
        }
        String name = input.containsKey("name") ? required(input,"name",60) : (String) category.get("name");
        db.update("update categories set name=?,color=?,locked=? where id=? and owner_id=?",
                name,choice(input,"color",(String) category.get("color"),COLORS),lock,id,user);
    }

    @DeleteMapping("/categories/{id}")
    @Transactional
    void deleteCategory(@PathVariable long id, HttpServletRequest request) {
        long user = Accounts.user(request);
        serial(user);
        var category = category(user,id);
        checkLock(category,request);
        if (flag(category,"locked")) {
            db.update("update notes set locked=true,version=version+1 where category_id=?", id);
        }
        db.update("update notes set review_at=? where category_id=? and quick=true", nextReview(),id);
        db.update("delete from categories where id=? and owner_id=?",id,user);
    }

    @PostMapping("/notes")
    @Transactional
    Map<String,Object> create(@RequestBody Map<String,Object> input, HttpServletRequest request) {
        long user = Accounts.user(request);
        quota(user,"notes",300);
        Long category = id(input,"category_id");
        if (category != null) checkLock(category(user,category),request);
        var content = content(input);
        boolean quick = booleanValue(input,"quick",false);
        long note = insert("""
                insert into notes(owner_id,category_id,title,body,layout,details,color,quick,review_at)
                values (?,?,?,?,?,?,?,?,?)
                """,user,category,content.title(),content.body(),content.layout(),content.details(),
                choice(input,"color","lavender",COLORS),quick,quick && category==null ? nextReview() : null);
        return present(byId(note),Accounts.unlocked(request));
    }

    @GetMapping("/notes/{id}")
    Map<String,Object> get(@PathVariable long id, HttpServletRequest request) {
        var access = access(id,request,false);
        return present(access.note(),Accounts.unlocked(request));
    }

    @PutMapping("/notes/{id}")
    @Transactional
    Map<String,Object> save(@PathVariable long id, @RequestBody Map<String,Object> input, HttpServletRequest request) {
        var access = writeAccess(id,request);
        Map<String,Object> old = access.note();
        var next = content(input);
        boolean changed = !Objects.equals(old.get("title"),next.title()) || !Objects.equals(old.get("body"),next.body())
                || !Objects.equals(old.get("layout"),next.layout()) || !Objects.equals(old.get("details"),next.details());
        long current = ((Number) old.get("version")).longValue();
        if (!Objects.equals(id(input,"version"),current)) conflict();
        if (!changed) return present(old,Accounts.unlocked(request));
        int updated = db.update("""
                update notes set title=?,body=?,layout=?,details=?,updated_at=current_timestamp,
                version=version+1,review_at=? where id=? and version=?
                """,next.title(),next.body(),next.layout(),next.details(),
                flag(old,"quick") && old.get("category_id")==null ? nextReview() : null,id,current);
        if (updated != 1) conflict();
        snapshot(id,old);
        return present(byId(id),Accounts.unlocked(request));
    }

    @PatchMapping("/notes/{id}")
    @Transactional
    Map<String,Object> organize(@PathVariable long id,@RequestBody Map<String,Object> input,HttpServletRequest request) {
        var access = writeAccess(id,request);
        if (!access.owner()) throw error(FORBIDDEN,"Only the owner can organize this note.");
        var old = access.note();
        long user = Accounts.user(request);
        Long categoryId = input.containsKey("category_id") ? id(input,"category_id") : number(old.get("category_id"));
        boolean locked = booleanValue(input,"locked",flag(old,"locked"));
        boolean categoryLocked = false;
        if (categoryId != null) {
            var category = category(user,categoryId);
            checkLock(category,request);
            categoryLocked = flag(category,"locked");
        }
        if (locked) checkPin(user,request);
        if ((locked || categoryLocked) && hasShares(id)) {
            throw error(CONFLICT,"Remove sharing before locking or moving this note.");
        }
        String state = choice(input,"state",(String) old.get("state"),Set.of("ACTIVE","ARCHIVE","TRASH"));
        boolean quick = booleanValue(input,"quick",flag(old,"quick"));
        boolean resetReview = booleanValue(input,"snooze",false) || !Objects.equals(categoryId,number(old.get("category_id")))
                || !flag(old,"quick");
        Object review = quick && categoryId==null ? (resetReview ? nextReview() : old.get("review_at")) : null;
        db.update("""
                update notes set category_id=?,state=?,pinned=?,favorite=?,locked=?,quick=?,review_at=?,color=?,
                version=version+1 where id=?
                """,categoryId,state,booleanValue(input,"pinned",flag(old,"pinned")),
                booleanValue(input,"favorite",flag(old,"favorite")),locked,quick,review,
                choice(input,"color",(String)old.get("color"),COLORS),id);
        return present(byId(id),Accounts.unlocked(request));
    }

    @DeleteMapping("/notes/{id}")
    @Transactional
    void delete(@PathVariable long id,HttpServletRequest request) {
        var access = writeAccess(id,request);
        if (!access.owner() || !"TRASH".equals(access.note().get("state"))) {
            throw error(FORBIDDEN,"Move your note to Trash first.");
        }
        db.update("delete from notes where id=?", id);
    }

    @PostMapping("/notes/{id}/copy")
    @Transactional
    Map<String,Object> copy(@PathVariable long id,HttpServletRequest request) {
        var access = writeAccess(id,request);
        if (!access.owner()) throw error(FORBIDDEN,"Only the owner can duplicate this note.");
        var old = access.note();
        long user = Accounts.user(request);
        quota(user,"notes",300);
        String title = (String) old.get("title");
        long copy = insert("insert into notes(owner_id,category_id,title,body,layout,details,color,locked) values (?,?,?,?,?,?,?,?)",
                user,old.get("category_id"),title.substring(0,Math.min(title.length(),133))+" (copy)",
                old.get("body"),old.get("layout"),old.get("details"),old.get("color"),old.get("locked"));
        return present(byId(copy),Accounts.unlocked(request));
    }

    @GetMapping("/notes/{id}/history")
    List<Map<String,Object>> history(@PathVariable long id,HttpServletRequest request) {
        if (!access(id,request,false).owner()) throw error(FORBIDDEN,"History is available to the owner.");
        var rows = db.queryForList("select version,title,body,layout,details,created_at from revisions where note_id=? order by id desc",id);
        rows.forEach(this::decode);
        return rows;
    }

    @GetMapping("/notes/{id}/shares")
    List<Map<String,Object>> shares(@PathVariable long id,HttpServletRequest request) {
        if (!access(id,request,false).owner()) throw error(FORBIDDEN,"Only the owner can manage access.");
        return db.queryForList("select email,can_edit,accepted from shares where note_id=? order by email",id);
    }

    @PostMapping("/notes/{id}/shares")
    @Transactional
    void share(@PathVariable long id,@RequestBody Map<String,Object> input,HttpServletRequest request) {
        var access = writeAccess(id,request);
        if (!access.owner() || protectedNote(access.note()) || !"ACTIVE".equals(access.note().get("state"))) {
            throw error(FORBIDDEN,"Sharing is available for unlocked, active notes you own.");
        }
        String email = email(input);
        String owner = (String) accounts.byId(Accounts.user(request)).get("email");
        if (email.equals(owner)) throw error(BAD_REQUEST,"You already own this note.");
        boolean edit = booleanValue(input,"can_edit",false);
        if (db.update("update shares set can_edit=? where note_id=? and email=?",edit,id,email)==0) {
            if (db.queryForObject("select count(*) from shares where note_id=?",Long.class,id)>=20) {
                throw error(BAD_REQUEST,"This note already has 20 invitations.");
            }
            db.update("insert into shares(note_id,email,can_edit) values (?,?,?)",id,email,edit);
        }
    }

    @DeleteMapping("/notes/{id}/shares")
    @Transactional
    void revoke(@PathVariable long id,@RequestBody Map<String,Object> input,HttpServletRequest request) {
        if (!writeAccess(id,request).owner()) throw error(FORBIDDEN,"Only the owner can manage access.");
        db.update("delete from shares where note_id=? and email=?",id,email(input));
    }

    @PostMapping("/invites/{id}")
    @Transactional
    void accept(@PathVariable long id,HttpServletRequest request) {
        String email = (String) accounts.byId(Accounts.user(request)).get("email");
        var note = byId(id);
        serial(number(note.get("owner_id")));
        note = byId(id);
        if (protectedNote(note) || !"ACTIVE".equals(note.get("state")) ||
                db.update("update shares set accepted=true where note_id=? and email=?",id,email)==0) {
            throw error(NOT_FOUND,"Invitation is unavailable.");
        }
    }

    @GetMapping("/notes/{id}/files")
    List<Map<String,Object>> files(@PathVariable long id,HttpServletRequest request) {
        access(id,request,false);
        return db.queryForList("select id,name,mime,size_bytes from attachments where note_id=? order by id",id);
    }

    @PostMapping("/notes/{id}/files")
    @Transactional(rollbackFor = java.io.IOException.class)
    void upload(@PathVariable long id,@RequestParam MultipartFile file,HttpServletRequest request) throws java.io.IOException {
        if (!writeAccess(id,request).owner()) throw error(FORBIDDEN,"Only the owner can add files.");
        long user = Accounts.user(request);
        long used = db.queryForObject("select coalesce(sum(f.size_bytes),0) from attachments f join notes n on n.id=f.note_id where n.owner_id=?",Long.class,user);
        if (file.isEmpty() || file.getSize() > MAX_ATTACHMENT_BYTES || used + file.getSize() > MAX_ACCOUNT_ATTACHMENT_BYTES) {
            throw error(BAD_REQUEST,"Use files up to 2 MB and stay within 10 MB total.");
        }
        try (var source = file.getInputStream()) {
            String mime = fileType(source.readNBytes(8));
            byte[] bytes;
            try (var content = file.getInputStream()) {
                bytes = content.readNBytes(MAX_ATTACHMENT_BYTES + 1);
            }
            if (bytes.length != file.getSize()) throw error(BAD_REQUEST,"Attachment size changed during upload.");
            String name = Optional.ofNullable(file.getOriginalFilename()).orElse("attachment")
                    .replaceAll("[\\p{Cntrl}/\\\\]", "_");
            if (name.isBlank()) name = "attachment";
            db.update("insert into attachments(note_id,name,mime,content,size_bytes) values (?,?,?,?,?)",
                    id,name.substring(0,Math.min(180,name.length())),mime,bytes,bytes.length);
        }
    }

    @GetMapping("/notes/{id}/files/{file}")
    ResponseEntity<byte[]> download(@PathVariable long id,@PathVariable long file,HttpServletRequest request) {
        access(id,request,false);
        var data = first(db.queryForList("select name,mime,content,size_bytes from attachments where id=? and note_id=?",file,id),"File");
        String mime = (String) data.get("mime");
        var disposition = (mime.startsWith("image/") ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename((String) data.get("name"),java.nio.charset.StandardCharsets.UTF_8).build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType(mime))
                .contentLength(number(data.get("size_bytes")))
                .header("X-Content-Type-Options","nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION,disposition.toString()).body((byte[])data.get("content"));
    }

    @DeleteMapping("/notes/{id}/files/{file}")
    @Transactional
    void removeFile(@PathVariable long id,@PathVariable long file,HttpServletRequest request) {
        if (!writeAccess(id,request).owner()) throw error(FORBIDDEN,"Only the owner can remove files.");
        db.update("delete from attachments where id=? and note_id=?", file,id);
    }

    static String fileType(byte[] bytes) {
        String header = HexFormat.of().formatHex(bytes,0,Math.min(bytes.length,8));
        if (header.startsWith("255044462d")) return "application/pdf";
        if (header.equals("89504e470d0a1a0a")) return "image/png";
        if (header.startsWith("ffd8ff")) return "image/jpeg";
        throw error(BAD_REQUEST,"Choose a PDF, PNG, or JPEG file.");
    }

    private void checkPin(long user,HttpServletRequest request) {
        if (accounts.byId(user).get("pin_hash")==null || !Accounts.unlocked(request)) {
            throw error(LOCKED,"Set or unlock your PIN first.");
        }
    }

    private void rejectCategoryShares(long id) {
        if (db.queryForObject("select count(*) from shares s join notes n on n.id=s.note_id where n.category_id=?",Long.class,id)>0) {
            throw error(CONFLICT,"Move shared notes out of this category before locking it.");
        }
    }

    private boolean hasShares(long id) {
        return db.queryForObject("select count(*) from shares where note_id=?",Long.class,id)>0;
    }

    private Map<String,Object> category(long user,long id) {
        return first(db.queryForList("select id,name,color,locked from categories where id=? and owner_id=?",id,user),"Category");
    }

    private Map<String,Object> byId(long id) {
        return first(db.queryForList("select " + NOTE_COLUMNS + " from notes n left join categories c on c.id=n.category_id where n.id=?",id),"Note");
    }

    private record Access(Map<String,Object> note,boolean owner) {}

    private Access writeAccess(long id,HttpServletRequest request) {
        var initial = access(id,request,true);
        serial(number(initial.note().get("owner_id")));
        return access(id,request,true);
    }

    private Access access(long id,HttpServletRequest request,boolean write) {
        long user = Accounts.user(request);
        var note = byId(id);
        if (number(note.get("owner_id"))==user) {
            if (protectedNote(note) && !Accounts.unlocked(request)) throw error(LOCKED,"Unlock private notes first.");
            return new Access(note,true);
        }
        String email = (String) accounts.byId(user).get("email");
        var rows = db.queryForList("select can_edit from shares where note_id=? and email=? and accepted=true",id,email);
        if (rows.isEmpty() || protectedNote(note) || !"ACTIVE".equals(note.get("state"))) {
            throw error(NOT_FOUND,"Note is unavailable.");
        }
        if (write && !flag(rows.getFirst(),"can_edit")) throw error(FORBIDDEN,"You have view-only access.");
        note.put("can_edit",flag(rows.getFirst(),"can_edit"));
        return new Access(note,false);
    }

    void verifyNote(long id,HttpServletRequest request) {
        access(id,request,false);
    }

    private Map<String,Object> present(Map<String,Object> note,boolean unlocked) {
        if (protectedNote(note) && !unlocked) {
            var safe = new LinkedHashMap<String,Object>();
            for (String key : List.of("id","state","locked","category_locked","category_id")) safe.put(key,note.get(key));
            safe.put("hidden",true);
            return safe;
        }
        decode(note);
        return note;
    }

    private void decode(Map<String,Object> note) {
        try {
            note.put("details",json.readValue((String)note.get("details"),List.class));
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Stored note is invalid.",ex);
        }
    }

    private record Content(String title,String body,String layout,String details) {}

    private Content content(Map<String,Object> input) {
        String body = text(input,"body",20_000);
        String title = text(input,"title",140).strip();
        String layout = choice(input,"layout","PLAIN",LAYOUTS);
        List<Map<String,Object>> rows = new ArrayList<>();
        if (input.get("details") instanceof List<?> list && list.size()<=100) {
            for (Object row:list) {
                if (!(row instanceof Map<?,?> source)) throw error(BAD_REQUEST,"Invalid layout row.");
                var safe = new LinkedHashMap<String,Object>();
                for (String key : List.of("text","quantity","price","day","start","end","location","value")) {
                    if (source.containsKey(key)) {
                        Object value = source.get(key);
                        if (!(value instanceof String string) || string.length()>300) {
                            throw error(BAD_REQUEST,"Invalid field in layout row.");
                        }
                        safe.put(key,value);
                    }
                }
                if (layout.equals("TIMETABLE") && !List.of("Mon","Tue","Wed","Thu","Fri","Sat","Sun").contains(safe.get("day"))) safe.put("day","Mon");
                for (String key : List.of("done","must")) if (source.get(key) instanceof Boolean flag) safe.put(key,flag);
                rows.add(safe);
            }
        } else if (input.containsKey("details")) throw error(BAD_REQUEST,"A note can have up to 100 layout rows.");
        if (title.isEmpty()) {
            String firstLine = body.strip().lines().findFirst().orElse("Untitled note");
            title = firstLine.substring(0,Math.min(65,firstLine.length()));
        }
        try {
            return new Content(title,body,layout,json.writeValueAsString(rows));
        } catch (JsonProcessingException ex) {
            throw error(BAD_REQUEST,"Invalid note layout.");
        }
    }

    private void snapshot(long id,Map<String,Object> note) {
        db.update("insert into revisions(note_id,version,title,body,layout,details) values (?,?,?,?,?,?)",
                id,note.get("version"),note.get("title"),note.get("body"),note.get("layout"),note.get("details"));
        db.update("delete from revisions where note_id=? and id not in (select id from revisions where note_id=? order by id desc limit 15)",id,id);
    }

    private void quota(long user,String table,int max) {
        serial(user);
        if (db.queryForObject("select count(*) from "+table+" where owner_id=?",Long.class,user)>=max) {
            throw error(BAD_REQUEST,"You have reached the "+table+" limit ("+max+").");
        }
    }

    private void serial(long user) {
        db.queryForObject("select id from accounts where id=? for update",Long.class,user);
    }

    private long insert(String statement,Object... args) {
        var keys = new GeneratedKeyHolder();
        db.update(connection -> {
            var command = connection.prepareStatement(statement,new String[]{"id"});
            for (int i=0;i<args.length;i++) command.setObject(i+1,args[i]);
            return command;
        },keys);
        return Objects.requireNonNull(keys.getKey()).longValue();
    }

    static Map<String,Object> first(List<Map<String,Object>> rows,String label) {
        if (rows.isEmpty()) throw error(NOT_FOUND,label+" is unavailable.");
        return rows.getFirst();
    }

    static boolean booleanValue(Map<String,Object> input,String key,boolean fallback) {
        if (!input.containsKey(key)) return fallback;
        if (input.get(key) instanceof Boolean flag) return flag;
        throw error(BAD_REQUEST,"Invalid "+key);
    }

    static boolean flag(Map<String,Object> data,String key) {
        return Boolean.TRUE.equals(data.get(key));
    }

    private static Long number(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }

    private boolean protectedNote(Map<String,Object> note) {
        return flag(note,"locked") || flag(note,"category_locked");
    }

    private void checkLock(Map<String,Object> value,HttpServletRequest request) {
        if (flag(value,"locked") && !Accounts.unlocked(request)) throw error(LOCKED,"Unlock private notes first.");
    }

    private OffsetDateTime nextReview() {
        return OffsetDateTime.now().plusDays(reviewDays);
    }

    private void conflict() { throw error(CONFLICT,"A newer version is saved. Your draft is still here."); }
}
