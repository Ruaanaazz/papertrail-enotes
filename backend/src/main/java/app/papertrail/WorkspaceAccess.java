package app.papertrail;

import java.util.Set;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
class WorkspaceAccess implements WebMvcConfigurer {
    private static final Set<String> PUBLIC_POSTS = Set.of(
            "/api/account/login", "/api/account/register", "/api/account/verify",
            "/api/account/forgot", "/api/account/reset", "/api/account/resend");

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(jakarta.servlet.http.HttpServletRequest request,
                                     jakarta.servlet.http.HttpServletResponse response, Object handler) {
                String path = request.getRequestURI().substring(request.getContextPath().length());
                if (("GET".equals(request.getMethod()) && "/api/account/csrf".equals(path))
                        || ("POST".equals(request.getMethod()) && PUBLIC_POSTS.contains(path))) return true;
                Accounts.user(request);
                return true;
            }
        }).addPathPatterns("/api/**");
    }
}
