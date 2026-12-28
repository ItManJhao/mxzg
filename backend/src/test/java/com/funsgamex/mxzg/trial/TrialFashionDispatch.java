/** 皮肤跨战场差分测试通过真实派遣仓库写入并重读当天快照，避免暴露生产仓库的包内接口。 */
package com.funsgamex.mxzg.trial;

import com.funsgamex.mxzg.hero.HeroProfile;
import java.util.function.Supplier;
import org.springframework.context.ApplicationContext;

public final class TrialFashionDispatch {
    private TrialFashionDispatch() {}

    /** 捕获派遣瞬间，延迟到出借方皮肤失效后才读取。 */
    public static Supplier<HeroProfile> save(ApplicationContext app, String role, long reset, HeroProfile hero) {
        var repository = app.getBean(TrialRepository.class);
        repository.dispatch(role, reset, TrialRepository.HeroSnapshot.capture(hero));
        return () -> repository.ownDispatches(role, reset).getFirst().snapshot().hero();
    }
}
