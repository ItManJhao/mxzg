/** 皮肤跨战场差分测试通过真实派遣仓库写入并重读当天快照，避免暴露生产仓库的包内接口。 */
package com.funsgamex.mxzg.dreamland;

import com.funsgamex.mxzg.hero.HeroProfile;
import java.util.function.Supplier;
import org.springframework.context.ApplicationContext;

public final class DreamlandFashionDispatch {
    private DreamlandFashionDispatch() {}

    /** 捕获派遣瞬间，延迟到出借方皮肤失效后才读取。 */
    public static Supplier<HeroProfile> save(ApplicationContext app, String role, long reset, HeroProfile hero) {
        var repository = app.getBean(DreamlandAssistRepository.class);
        repository.saveDispatch(role, reset, DreamlandAssistRepository.HeroSnapshot.capture(hero));
        return () -> repository.ownDispatch(role, reset).hero().battleHero();
    }
}
