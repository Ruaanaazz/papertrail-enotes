package app.papertrail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest(properties = {
        "spring.datasource.url=${TEST_DATABASE_URL:jdbc:h2:mem:papertrail;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1}",
        "spring.datasource.username=${TEST_DATABASE_USER:sa}",
        "spring.datasource.password=${TEST_DATABASE_PASSWORD:}"
})
@AutoConfigureMockMvc
class WorkspaceTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;

    @Test
    void quickNoteMovesToCategoryAndCanBeReviewedAndRestored() throws Exception {
        var session = member();
        JsonNode note = value(post("/api/notes"),session,Map.of("body","Call the dentist","quick",true));
        long id = note.get("id").asLong();
        assertThat(note.get("category_id").isNull()).isTrue();
        assertThat(note.get("review_at").isNull()).isFalse();
        hit(patch("/api/notes/"+id),session,Map.of("snooze",true)).andExpect(status().isOk());
        long category = value(post("/api/categories"),session,Map.of("name","Appointments")).get("id").asLong();
        JsonNode moved = value(patch("/api/notes/"+id),session,Map.of("category_id",category));
        assertThat(moved.get("review_at").isNull()).isTrue();
        hit(patch("/api/notes/"+id),session,Map.of("state","TRASH")).andExpect(jsonPath("$.state").value("TRASH"));
        hit(patch("/api/notes/"+id),session,Map.of("state","ACTIVE")).andExpect(jsonPath("$.state").value("ACTIVE"));
        hit(delete("/api/notes/"+id),session,null).andExpect(status().isForbidden());
        hit(patch("/api/notes/"+id),session,Map.of("state","TRASH")).andExpect(status().isOk());
        hit(delete("/api/notes/"+id),session,null).andExpect(status().isOk());
        hit(get("/api/notes/"+id),session,null).andExpect(status().isNotFound());
    }

    @Test
    void locksHideTitlesAndFilesAndPreservePrivacyWhenCategoryDeleted() throws Exception {
        var owner = member();
        var stranger = member();
        long category = value(post("/api/categories"),owner,Map.of("name","Hidden plan")).get("id").asLong();
        long note = value(post("/api/notes"),owner,Map.of("title","Surprise vacation","body","Secret","category_id",category)).get("id").asLong();
        hit(post("/api/tasks"),owner,Map.of("title","Private reminder","note_id",note)).andExpect(status().isOk());
        long task = value(get("/api/tasks"),owner,null).get(0).get("id").asLong();
        var file = new MockMultipartFile("file","notes.pdf","application/pdf","%PDF-1.4\n".getBytes());
        hit(multipart("/api/notes/"+note+"/files").file(file),owner,null).andExpect(status().isOk());
        long fileId = value(get("/api/notes/"+note+"/files"),owner,null).get(0).get("id").asLong();
        hit(post("/api/account/pin"),owner,Map.of("pin","963218","password","member-test-password")).andExpect(status().isOk());
        hit(patch("/api/categories/"+category),owner,Map.of("locked",true)).andExpect(status().isOk());
        hit(post("/api/account/lock"),owner,null).andExpect(status().isOk());
        assertThat(value(get("/api/tasks"),owner,null).size()).isZero();
        hit(put("/api/tasks/"+task),owner,Map.of("title","Changed")).andExpect(status().isLocked());
        hit(delete("/api/tasks/"+task),owner,null).andExpect(status().isLocked());
        JsonNode workspace=value(get("/api/workspace"),owner,null);
        assertThat(workspace.toString()).doesNotContain("Hidden plan","Surprise vacation","Secret");
        hit(get("/api/notes/"+note+"/files/"+fileId),owner,null).andExpect(status().isLocked());
        hit(get("/api/notes/"+note+"/files/"+fileId),stranger,null).andExpect(status().isNotFound());
        hit(post("/api/account/unlock"),owner,Map.of("pin","111111")).andExpect(status().isForbidden());
        hit(post("/api/account/unlock"),owner,Map.of("pin","963218")).andExpect(status().isOk());
        hit(get("/api/notes/"+note+"/files/"+fileId),owner,null).andExpect(status().isOk());
        hit(delete("/api/categories/"+category),owner,null).andExpect(status().isOk());
        hit(post("/api/account/lock"),owner,null).andExpect(status().isOk());
        hit(get("/api/notes/"+note),owner,null).andExpect(status().isLocked());
    }

    @Test
    void attachmentsEnforceFileAndAccountLimitsAndReturnPrivateDownloads() throws Exception {
        var owner = member();
        long note = value(post("/api/notes"),owner,Map.of("title","Attachments")).get("id").asLong();
        String files = "/api/notes/" + note + "/files";
        byte[] pdf = new byte[Notes.MAX_ATTACHMENT_BYTES];
        byte[] signature = "%PDF-1.4".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        System.arraycopy(signature,0,pdf,0,signature.length);

        var oversized = new MockMultipartFile("file","big.pdf","application/pdf",Arrays.copyOf(pdf,pdf.length+1));
        hit(multipart(files).file(oversized),owner,null).andExpect(status().isBadRequest());

        var upload = new MockMultipartFile("file","notes.pdf","application/pdf",pdf);
        for (int i=0;i<5;i++) {
            hit(multipart(files).file(upload),owner,null).andExpect(status().isOk());
        }
        hit(multipart(files).file(upload),owner,null).andExpect(status().isBadRequest());
        var metadata = value(get(files),owner,null);
        assertThat(metadata.size()).isEqualTo(5);
        assertThat(metadata.get(0).has("content")).isFalse();
        String download = files + "/" + metadata.get(0).get("id").asLong();
        hit(get(download),owner,null)
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Length",String.valueOf(pdf.length)))
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(header().string("X-Content-Type-Options","nosniff"))
                .andExpect(content().bytes(pdf));
    }

    @Test
    void invitationsAreAccountSpecificAndEditorsCannotOverwriteNewVersions() throws Exception {
        var owner=member();
        var recipient=member();
        var stranger=member();
        String email=value(get("/api/account/me"),recipient,null).get("email").asText();
        long id=value(post("/api/notes"),owner,Map.of("title","Trip","body","Saturday")).get("id").asLong();
        hit(post("/api/notes/"+id+"/shares"),owner,Map.of("email",email,"can_edit",false)).andExpect(status().isOk());
        hit(post("/api/invites/"+id),stranger,null).andExpect(status().isNotFound());
        hit(get("/api/notes/"+id),recipient,null).andExpect(status().isNotFound());
        hit(post("/api/invites/"+id),recipient,null).andExpect(status().isOk());
        hit(get("/api/notes/"+id),recipient,null).andExpect(jsonPath("$.title").value("Trip"));
        hit(put("/api/notes/"+id),recipient,Map.of("version",1,"body","Sunday")).andExpect(status().isForbidden());
        hit(post("/api/notes/"+id+"/shares"),owner,Map.of("email",email,"can_edit",true)).andExpect(status().isOk());
        hit(put("/api/notes/"+id),recipient,Map.of("version",1,"title","Trip","body","Sunday")).andExpect(status().isOk());
        hit(put("/api/notes/"+id),owner,Map.of("version",1,"title","Trip","body","Friday")).andExpect(status().isConflict());
        hit(get("/api/notes/"+id+"/history"),owner,null).andExpect(jsonPath("$[0].body").value("Saturday"));
        hit(delete("/api/notes/"+id+"/shares"),owner,Map.of("email",email)).andExpect(status().isOk());
        hit(get("/api/notes/"+id),recipient,null).andExpect(status().isNotFound());
    }

    @Test
    void eachLayoutRoundTripsAndAListRevisionCanBeRestored() throws Exception {
        var session=member();
        for (String layout:List.of("PLAIN","CHECKLIST","SHOPPING","TIMETABLE","ANALYTICS")) {
            var old=Map.of("title",layout,"body","Description","layout",layout,
                    "details",List.of(Map.of("text","Item","done",false,"day","Mon")));
            JsonNode note=value(post("/api/notes"),session,old);
            long id=note.get("id").asLong();
            assertThat(note.get("layout").asText()).isEqualTo(layout);
            var next=new HashMap<String,Object>(old);
            next.put("version",1);
            next.put("details",List.of(Map.of("text","Updated","done",true,"day","Tue")));
            hit(put("/api/notes/"+id),session,next).andExpect(jsonPath("$.details[0].done").value(true));
            next=new HashMap<>(old);
            next.put("version",2);
            hit(put("/api/notes/"+id),session,next).andExpect(jsonPath("$.details[0].text").value("Item"));
        }
    }

    @Test
    void tasksArePrivateAndCanBeCompletedAndDeleted() throws Exception {
        var owner=member();
        var stranger=member();
        hit(post("/api/tasks"),owner,Map.of("title","Submit portfolio","priority","HIGH","due_on","2026-12-06"))
                .andExpect(status().isOk());
        long id=value(get("/api/tasks"),owner,null).get(0).get("id").asLong();
        hit(delete("/api/tasks/"+id),stranger,null).andExpect(status().isNotFound());
        hit(put("/api/tasks/"+id),owner,Map.of("title","Submit portfolio","status","COMPLETED"))
                .andExpect(status().isOk());
        hit(get("/api/tasks"),owner,null).andExpect(jsonPath("$[0].status").value("COMPLETED"));
        hit(delete("/api/tasks/"+id),owner,null).andExpect(status().isOk());
        hit(get("/api/tasks"),owner,null).andExpect(content().json("[]"));
    }

    @Test
    void anonymousAccessAndMutationsWithoutCsrfAreRejected() throws Exception {
        mvc.perform(get("/api/workspace")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/account/login")).andExpect(status().isForbidden());
    }

    @Test
    void unverifiedAccountsCannotSignInAndVerificationLinksAreSingleUse() throws Exception {
        String address=UUID.randomUUID()+"@example.org";
        String token=UUID.randomUUID().toString();
        String hash=HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(token.getBytes()));
        String password="one-long-password";
        var encoder=new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder();
        db.update("insert into accounts(email,name,password_hash) values (?,?,?)",address,"Tester",encoder.encode(password));
        long id=db.queryForObject("select id from accounts where email=?",Long.class,address);
        db.update("insert into account_tokens values (?,?,?,?)",hash,id,"verify",java.time.OffsetDateTime.now().plusMinutes(5));
        var session=new MockHttpSession();
        hit(post("/api/account/login"),session,Map.of("email",address,"password",password)).andExpect(status().isForbidden());
        hit(post("/api/account/verify"),session,Map.of("token",token)).andExpect(status().isOk());
        hit(post("/api/account/verify"),session,Map.of("token",token)).andExpect(status().isBadRequest());
        hit(post("/api/account/login"),session,Map.of("email",address,"password",password)).andExpect(status().isOk());
        hit(post("/api/account/signout"),session,null).andExpect(status().isOk());
        mvc.perform(get("/api/workspace")).andExpect(status().isUnauthorized());
    }

    @Test
    void brainstormIsPrivateAndRejectsStaleWrites() throws Exception {
        mvc.perform(get("/api/brainstorm")).andExpect(status().isUnauthorized());
        var owner=member();
        var stranger=member();
        var diagram=Map.of("revision",0,"boxes",List.of(
                Map.of("id","first","text","Start","x",10,"y",20,"color","mint"),
                Map.of("id","second","text","Finish","x",200,"y",120,"color","blue")),
                "arrows",List.of(Map.of("from","first","to","second")),
                "strokes",List.of(Map.of("color","rose","points",List.of(Map.of("x",20,"y",100)))));
        hit(put("/api/brainstorm"),owner,diagram).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1));
        hit(get("/api/brainstorm"),owner,null).andExpect(jsonPath("$.arrows[0].to").value("second"))
                .andExpect(jsonPath("$.strokes[0].points[0].y").value(100));
        hit(get("/api/brainstorm"),stranger,null).andExpect(jsonPath("$.boxes.length()").value(0));
        hit(put("/api/brainstorm"),owner,diagram).andExpect(status().isConflict());
        var bad=new HashMap<String,Object>(diagram);
        bad.put("arrows",List.of(Map.of("from","first","to","missing")));
        hit(put("/api/brainstorm"),owner,bad).andExpect(status().isBadRequest());
        hit(post("/api/account/demo"),new MockHttpSession(),null).andExpect(status().isUnauthorized());
    }

    @Test
    void boardsPersistPositionsAndReciprocalNotebookLinksWithoutCrossAccountAccess() throws Exception {
        var owner=member();
        var stranger=member();
        long studio=value(post("/api/categories"),owner,Map.of("name","Studio")).get("id").asLong();
        long ideas=value(post("/api/categories"),owner,Map.of("name","Ideas")).get("id").asLong();
        long alien=value(post("/api/categories"),stranger,Map.of("name","Elsewhere")).get("id").asLong();
        long note=value(post("/api/notes"),owner,Map.of("body","Reference","category_id",studio)).get("id").asLong();
        String board="/api/notebooks/"+studio+"/board";
        hit(put(board+"/positions/"+note),owner,Map.of("x",80,"y",140)).andExpect(status().isOk());
        hit(get(board),owner,null).andExpect(jsonPath("$.positions[0].x").value(80));
        hit(get(board),stranger,null).andExpect(status().isNotFound());
        hit(put(board+"/links/"+alien),owner,null).andExpect(status().isNotFound());
        hit(put(board+"/links/"+ideas),owner,null).andExpect(status().isOk());
        hit(put("/api/notebooks/"+ideas+"/board/links/"+studio),owner,null).andExpect(status().isOk());
        hit(get(board),owner,null).andExpect(jsonPath("$.links.length()").value(1));
        hit(get("/api/notebooks/"+ideas+"/board"),owner,null).andExpect(jsonPath("$.links[0].id").value(studio));
        hit(patch("/api/notes/"+note),owner,Map.of("category_id",ideas)).andExpect(status().isOk());
        hit(get(board),owner,null).andExpect(jsonPath("$.positions.length()").value(0));
        hit(put(board+"/positions/"+note),owner,Map.of("x",30,"y",20)).andExpect(status().isNotFound());
        hit(delete(board+"/links/"+ideas),owner,null).andExpect(status().isOk());
        hit(get("/api/notebooks/"+ideas+"/board"),owner,null).andExpect(jsonPath("$.links.length()").value(0));
    }

    @Test
    void boardScreenshotUsesPrivateAttachmentsAndGuestsCannotOpenBoards() throws Exception {
        var owner=member();
        long studio=value(post("/api/categories"),owner,Map.of("name","Studio")).get("id").asLong();
        String board="/api/notebooks/"+studio+"/board";
        byte[] png=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=");
        var upload=new MockMultipartFile("file","Reference.png","image/png",png);
        long note=value(multipart(board+"/screenshots").file(upload),owner,null).get("id").asLong();
        var boardData=value(get(board),owner,null);
        long file=boardData.get("images").get(0).get("file_id").asLong();
        hit(get("/api/notes/"+note+"/files/"+file),owner,null).andExpect(status().isOk());
        hit(get("/api/notes/"+note+"/files/"+file),member(),null).andExpect(status().isNotFound());
        mvc.perform(get(board)).andExpect(status().isUnauthorized());
        hit(post("/api/account/pin"),owner,Map.of("pin","963218","password","member-test-password")).andExpect(status().isOk());
        hit(patch("/api/categories/"+studio),owner,Map.of("locked",true)).andExpect(status().isOk());
        hit(post("/api/account/lock"),owner,null).andExpect(status().isOk());
        hit(get(board),owner,null).andExpect(status().isLocked());
    }

    private MockHttpSession member() throws Exception {
        var session=new MockHttpSession();
        String email=UUID.randomUUID()+"@example.test";
        String password="member-test-password";
        db.update("insert into accounts(email,name,password_hash,verified) values (?,?,?,true)",email,"Member",
                new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password));
        hit(post("/api/account/login").with(request -> {
            request.setRemoteAddr(UUID.randomUUID().toString());
            return request;
        }),session,Map.of("email",email,"password",password)).andExpect(status().isOk());
        return session;
    }

    private ResultActions hit(MockHttpServletRequestBuilder request,MockHttpSession session,Object data) throws Exception {
        var csrf=mvc.perform(get("/api/account/csrf").session(session)).andReturn().getResponse().getContentAsString();
        request.session(session).header("X-CSRF-TOKEN",json.readTree(csrf).get("token").asText());
        if(data!=null) request.contentType("application/json").content(json.writeValueAsString(data));
        return mvc.perform(request);
    }

    private JsonNode value(MockHttpServletRequestBuilder request,MockHttpSession session,Object data) throws Exception {
        return json.readTree(hit(request,session,data).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }
}
