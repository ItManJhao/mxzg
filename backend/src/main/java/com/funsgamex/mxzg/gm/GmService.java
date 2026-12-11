/**
 * 非生产环境的开发 GM：发放资产、准备角色等级和主线挑战进度。
 * 仅修改当前已鉴权角色，使用同库持久回执和事务提交后的统一状态同步。
 */
package com.funsgamex.mxzg.gm;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.stereotype.Service;
import org.springframework.context.annotation.Profile;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.*;
import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.campaign.MainChapterService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.hero.*;
import com.funsgamex.mxzg.inventory.*;
import com.funsgamex.mxzg.mail.MailService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.tavern.TavernPointService;
import com.funsgamex.mxzg.time.GameClock;
@Service @Profile("!production")
public class GmService {
 /** 单次精灵准备的技术批量上限，与实例服务保持一致；不是持有容量，不裁剪请求。 */
 private static final int MAX_SPIRIT_GRANT_QUANTITY = 1_000;
 /** 单次 GM 发放的神装实例数量上限，超过时整批拒绝。 */
 private static final int MAX_GOD_EQUIPMENT_GRANT_QUANTITY = 20;
 /** 普通道具单次发放上限。金币、钻石和英雄经验使用协议数量范围。 */
 private static final int MAX_ITEM_GRANT_QUANTITY = 9_999;
 /** 金币钱包对应的配置 ID。 */
 private static final int GOLD_ITEM = 900001;
 /** 钻石钱包对应的配置 ID。 */
 private static final int DIAMOND_ITEM = 900002;
 /** 英雄经验的普通库存配置 ID，可按货币的数量范围准备。 */
 private static final int HERO_EXPERIENCE_ITEM = 900101;
 /** 服务端开关；非生产环境默认开启，可显式关闭，production 不装配本服务。 */
 private final boolean enabled;
 /** 当前连接身份验证入口。 */
 private final SessionService sessions;
 /** 角色锁与钱包唯一写入口。 */
 private final RoleRepository roles;
 /** 主线唯一进度入口，校验范围与待结算状态。 */
 private final MainChapterService chapters;
 /** 发放回执与资产使用同一数据库事务。 */
 private final JdbcTemplate jdbc;
 /** 普通库存写入口。 */
 private final InventoryService inventory;
 /** 逐件期限库存写入口。 */
 private final TimedInventoryService timed;
 /** 真实精灵实例写入口，加入本次GM回执事务，不重抽已确认的重复请求。 */
 private final SpiritInventoryService spirits;
 /** 真实神装实例写入口，使用正式模板和词条规则。 */
 private final HeroGodEquipmentService godEquipment;
 /** 冒险点唯一领域入口，开发准备明确不受关卡上限裁剪。 */
 private final TavernPointService tavernPoints;
 /** 递增资产版本并提交后同步。 */
 private final AssetSyncService sync;
 /** 共享英雄写入口，按原配置创建实例并记录真实获得。 */
 private final HeroGrantService heroGrants;
 /** 持久英雄容量查询。 */
 private final HeroCapacityService capacity;
 /** 与登录、期限物品共用的游戏时钟，批量发放只读取一次。 */
 private final GameClock clock;
 /** 本机验收信使用正式信箱投递事务。 */
 private final MailService mail;
 /** 启动加载的可信配置索引，不存玩家资产。 */
 private final Map<Integer,JsonNode> items=new HashMap<>();
 /** 可信英雄模板编号，用于保持 GM 的非法英雄提示。 */
 private final Set<Integer> heroTemplates = new HashSet<>();
 /** 需要逐件发放的期限配置 ID。 */
 private final Set<Integer> timedIds=new HashSet<>();
 /** 成功回执；资产仍由 state.changed 更新。 */
 public record Result(String requestId,String kind,int configId,int quantity) {}
 /** 配置型 GM 的持久回执，value 为目标角色等级或下一挑战关卡。 */
 public record Adjustment(String requestId, int value) {}
 /** 持久化的本机测试信对，仅返回当前角色创建的两个邮件编号。 */
 public record TemplateMailReceipt(String requestId, String templateMailId, String legacyMailId) {}
 /** 区分共享回执表中的操作类型；重放时类型也必须一致。 */
 private enum AdjustmentKind { ROLE_LEVEL, CHAPTER }

 /** 注入同库角色、主线、英雄和其他资产入口，读取可信配置及游戏时钟。 */
 public GmService(@Value("${mxzg.gm.enabled:true}") boolean enabled, SessionService sessions,
     RoleRepository roles, JdbcTemplate jdbc, InventoryService inventory, TimedInventoryService timed,
     SpiritInventoryService spirits, TavernPointService tavernPoints, AssetSyncService sync,
     HeroCapacityService capacity, HeroGrantService heroGrants, HeroGodEquipmentService godEquipment,
     ObjectMapper mapper, MainChapterService chapters, GameClock clock, MailService mail) {
  this.enabled = enabled;
  this.sessions = sessions;
  this.roles = roles;
  this.chapters = chapters;
  this.jdbc = jdbc;
  this.inventory = inventory;
  this.timed = timed;
  this.spirits = spirits;
  this.tavernPoints = tavernPoints;
  this.sync = sync;
  this.heroGrants = heroGrants;
  this.godEquipment = godEquipment;
  this.capacity = capacity;
  this.clock = clock;
  this.mail = mail;
  for (var row : rows(mapper, "herotype")) {
   if (row.path("type").isIntegralNumber()) {
    heroTemplates.add(row.path("type").asInt());
   }
  }
  for (var row : rows(mapper, "item")) {
   if (row.path("idx").isIntegralNumber()) {
    items.put(row.path("idx").asInt(), row);
   }
  }
  for (var row : rows(mapper, "timelimititem")) {
   timedIds.add(row.path("item_id").asInt());
  }
 }
 /** 查询实际服务端开关，不能由客户端开启。 */
 public boolean enabled(){return enabled;}
 /** 当前角色锁内原子发放及保存回执，金币、钻石和英雄经验允许大额发放。 */
 @Transactional(isolation = Isolation.READ_COMMITTED)
 public Result grant(String token, String requestId, String kind, int configId, int quantity) {
  requireEnabledRequest(requestId);
  boolean walletCurrency = "item".equals(kind) && (configId == GOLD_ITEM || configId == DIAMOND_ITEM);
  boolean largeGrant = walletCurrency || ("item".equals(kind) && configId == HERO_EXPERIENCE_ITEM);
  if (quantity < 1 || (quantity > MAX_ITEM_GRANT_QUANTITY && !largeGrant) || configId <= 0) {
   throw rejected("GM_INVALID");
  }
  if (!"hero".equals(kind) && !"item".equals(kind)) {
   throw rejected("GM_INVALID");
  }
  String role = authorizeAndLock(token);
  var result = new Result(requestId, kind, configId, quantity);
  var previous = jdbc.query("SELECT kind,config_id,quantity FROM game_gm_grant WHERE role_id=? AND request_id=?",
      (row, index) -> new Result(requestId, row.getString(1), row.getInt(2), row.getInt(3)), role, requestId);
  if (!previous.isEmpty()) {
   if (!previous.getFirst().equals(result)) {
    throw rejected("GM_REQUEST_CONFLICT");
   }
   return previous.getFirst();
  }
  if (kind.equals("hero")) {
   if (!heroTemplates.contains(configId) || quantity > 20) {
    throw rejected("GM_INVALID_HERO");
   }
   heroGrants.requireSupported(configId);
   int owned = jdbc.queryForObject("SELECT COUNT(*) FROM game_hero WHERE role_id=?", Integer.class, role);
   if ((long) owned + quantity > capacity.current(role).capacity()) {
    throw rejected("GM_CAPACITY_FULL");
   }
   heroGrants.grantForDevelopment(role, configId, quantity);
  } else {
   if (!items.containsKey(configId)) {
    throw rejected("GM_UNKNOWN_ITEM");
   }
   if (items.get(configId).path("type").asInt() == 8) {
    if (!SpiritInventoryService.supports(configId)) {
     throw rejected("GM_UNSUPPORTED_ITEM_TYPE");
    }
    if (quantity > MAX_SPIRIT_GRANT_QUANTITY) {
     throw rejected("GM_SPIRIT_LIMIT");
    }
    spirits.grant(role, configId, quantity, ThreadLocalRandom.current());
   } else if (items.get(configId).path("type").asInt() == 11) {
    if (configId != 900401) {
     throw rejected("GM_UNSUPPORTED_ITEM_TYPE");
    }
    tavernPoints.creditForDevelopment(role, quantity);
   } else if (items.get(configId).path("type").asInt() == 12) {
    if (quantity > MAX_GOD_EQUIPMENT_GRANT_QUANTITY) {
     throw rejected("GM_GOD_EQUIPMENT_LIMIT");
    }
    godEquipment.grant(role, configId, quantity);
    sync.changed(role);
   } else if (timedIds.contains(configId)) {
    if (quantity > 100) {
     throw rejected("GM_TIMED_LIMIT");
    }
    long now = clock.epochSeconds();
    for (int index = 0; index < quantity; index++) {
     timed.grantOne(role, configId, now);
    }
   } else if (walletCurrency) {
    roles.creditCurrencyForDevelopment(role, configId == GOLD_ITEM ? quantity : 0, configId == DIAMOND_ITEM ? quantity : 0);
   } else {
    inventory.credit(role, configId, quantity);
   }
  }
  jdbc.update("INSERT INTO game_gm_grant(role_id,request_id,kind,config_id,quantity) VALUES (?,?,?,?,?)",
      role, requestId, kind, configId, quantity);
  return result;
 }

 /** 设置角色等级并将本级经验归零，不触发升级赠钻；重放只返回原回执。 */
 @Transactional(isolation = Isolation.READ_COMMITTED)
 public Adjustment setRoleLevel(String token, String requestId, int level) {
  return adjust(token, requestId, AdjustmentKind.ROLE_LEVEL, level);
 }

 /** 设置下一次挑战的全局关卡，写入目标之前的通关进度，不代打或发奖。 */
 @Transactional(isolation = Isolation.READ_COMMITTED)
 public Adjustment setChapter(String token, String requestId, int stage) {
  return adjust(token, requestId, AdjustmentKind.CHAPTER, stage);
 }

 /** 在当前角色锁内保存进度和回执；同一请求不能改参数或覆盖更晚的成功操作。 */
 private Adjustment adjust(String token, String requestId, AdjustmentKind kind, int value) {
  requireEnabledRequest(requestId);
  String role = authorizeAndLock(token);
  var previous = jdbc.query(
      "SELECT kind, target_value FROM game_gm_adjustment WHERE role_id=? AND request_id=?",
      (row, index) -> kind.name().equals(row.getString(1)) && value == row.getInt(2), role, requestId);
  var result = new Adjustment(requestId, value);
  if (!previous.isEmpty()) {
   if (!previous.getFirst()) {
    throw rejected("GM_REQUEST_CONFLICT");
   }
   return result;
  }
  applyAdjustment(role, kind, value);
  jdbc.update("INSERT INTO game_gm_adjustment(role_id, request_id, kind, target_value) VALUES (?,?,?,?)",
      role, requestId, kind.name(), value);
  return result;
 }

 /** 将领域的拒绝原因转换成 GM 业务码，其他失败按原事务规则回滚。 */
 private void applyAdjustment(String role, AdjustmentKind kind, int value) {
  switch (kind) {
   case ROLE_LEVEL -> {
    try {
     roles.setDevelopmentLevel(role, value);
    } catch (IllegalArgumentException error) {
     throw rejected("GM_INVALID_LEVEL");
    }
   }
   case CHAPTER -> {
    switch (chapters.setDevelopmentStage(role, value)) {
     case INVALID_STAGE -> throw rejected("GM_INVALID_CHAPTER");
     case PENDING_SETTLEMENT -> throw rejected("GM_CHAPTER_PENDING");
     case APPLIED -> { }
    }
   }
  }
 }

 /** 为当前角色原子投递一对验收信，重放时返回原邮件编号。 */
 @Transactional(isolation = Isolation.READ_COMMITTED)
 public TemplateMailReceipt deliverTemplateMail(String token, String requestId) {
  requireEnabledRequest(requestId);
  String role = authorizeAndLock(token);
  var previous = jdbc.query("""
      SELECT template_mail_id, legacy_mail_id FROM game_gm_template_mail WHERE role_id=? AND request_id=?
      """, (row, index) -> new TemplateMailReceipt(requestId, row.getString(1), row.getString(2)), role, requestId);
  if (!previous.isEmpty()) {
   return previous.getFirst();
  }
  String template = mail.deliverTemplateMail(role, 72014, 75618, List.of("7"), "首通奖励（第7关）",
      "第7关通过奖励", List.of(new Reward(900102, 5)));
  String legacy = mail.deliver(role, "验收纯文本邮件", "这是一封保留原文的历史邮件。", List.of());
  jdbc.update("INSERT INTO game_gm_template_mail(role_id,request_id,template_mail_id,legacy_mail_id) VALUES (?,?,?,?)",
      role, requestId, template, legacy);
  return new TemplateMailReceipt(requestId, template, legacy);
 }

 /** 校验本机开发开关与持久幂等键，拒绝不完整的客户端请求。 */
 private void requireEnabledRequest(String requestId) {
  if (!enabled) {
   throw rejected("GM_DISABLED");
  }
  if (requestId == null || !requestId.matches("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")) {
   throw rejected("GM_INVALID");
  }
 }

 /** 获取当前角色写锁；等待中退出的会话不再能修改旧角色。 */
 private String authorizeAndLock(String token) {
  String role = sessions.requireRole(token);
  roles.lock(role);
  sessions.requireRole(token);
  return role;
 }

 /** 读取构建时打包的共享配置，缺失拒绝启动。 */
 private static JsonNode rows(ObjectMapper mapper,String file){try(var in=GmService.class.getResourceAsStream("/gameplay/"+file+".json")){if(in==null)throw new IllegalStateException("GM 配置缺失");return mapper.readTree(in).path("rows");}catch(java.io.IOException e){throw new IllegalStateException(e);}}
 /** 生成稳定业务错误码。 */
 private static ResponseStatusException rejected(String code){return new ResponseStatusException(HttpStatus.BAD_REQUEST,code);}
}
