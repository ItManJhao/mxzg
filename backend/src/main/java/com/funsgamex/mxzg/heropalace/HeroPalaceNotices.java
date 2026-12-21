/** 殿堂上榜后单独提交 V109 系统公告，聊天故障不影响已完成的升星和名次。 */
package com.funsgamex.mxzg.heropalace;

import com.funsgamex.mxzg.chat.ChatService;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class HeroPalaceNotices {
    record Ranked(String origin, int type, int noticeId, String name, int rank) {}

    private static final Logger LOG = LoggerFactory.getLogger(HeroPalaceNotices.class);
    private static final List<String> GOALS = List.of("10星火系英雄", "10星水系英雄", "10星木系英雄",
            "10星光系英雄", "10星暗系英雄", "6名10星英雄");
    private final ChatService chat;
    private final TransactionTemplate transaction;

    HeroPalaceNotices(ChatService chat, PlatformTransactionManager manager) {
        this.chat = chat;
        this.transaction = new TransactionTemplate(manager);
        this.transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** 仅在外层提交成功后发布。保留昵称、名次两项原始参数供收件端按语种排版。 */
    @TransactionalEventListener
    public void announce(Ranked event) {
        String text = "恭喜%s成为全服第%d位合成%s的冒险家，此荣誉将永远记录于英雄殿堂！"
                .formatted(event.name(), event.rank(), GOALS.get(event.type() - 1));
        try {
            transaction.executeWithoutResult(status -> chat.publishSystem(event.origin(), text, event.noticeId(),
                    List.of(event.name(), Integer.toString(event.rank()))));
        } catch (RuntimeException failure) {
            LOG.error("英雄殿堂公告失败 server={} type={} rank={}", event.origin(), event.type(), event.rank(), failure);
        }
    }
}
