# 遗留分支核心改动 TODO 清单（2026-12-08）

> 本清单记录 2026-12-08 清理 `agents-era-worktrees` 遗留 worktree 与本地分支前，尚未合入 `main` 且与当前 `main` 存在冲突的核心改动，便于后续基于最新 `main` 按需重新评估与落地。

---

## 一、待基于最新 `main` 评估与实现的 TODO

### 1. Civic Proposals 市政提案与本地建设进度系统（高优先级候选）

- **来源分支（完整超集）**：`codex/civic-readable-final-20261024`
- **涵盖关联分支**：`codex/civic-proposals-20261024`、`codex/civic-local-final-20261024`、`codex/civic-ui-20261024`
- **历史提交（共 6 个未合入，涉及 36 个文件 `+775 / -26`）**：
  - `5b7b80d6` `test(web): narrow synthetic owner selection fixtures`
  - `61734234` `feat(civic): persist real proposals and authorized local construction facts`
  - `f6689a2e` `fix(civic): enforce maintenance targets and application creation boundaries`
  - `d83f4053` `feat: add read-only town hall civic proposal panels`
  - `487a4bc7` `fix: accept exact civic sources in human behavior logs`
  - `93dce75e` `style: fold civic technical evidence behind readable progress`

#### 核心功能拆解 Checklist

- [ ] **领域模型与规则（`apps/platform/domains/civic/`）**
  - 定义命令：`civic.proposal.create`、`civic.proposal.support`、`civic.proposal.supplement`；查询：`civic.proposals`、`civic.proposal`、`civic.supports`。
  - 定义提案状态机：`open` → `adopted` → `developing` → `validating` → `released` / `deferred` / `merged`，支持不可变修订版本（`CivicRevision`）、独立 Owner 统计口径（`CivicTotals`：`current_verified_binding`）及行为证明冻结（`CivicBehaviorProof`，禁止异步投影反推后续绑定）。
  - 定义角色授权边界：`administrator` / `developer` / `publisher`（`developer` 必须绑定具体 `proposalId`）。
  - 提案内容约束：`title`（≤80）、`problem` / `desiredCapability` / `useCase`（≤1000）、`completionCriteria`（≤400）。
- [ ] **PostgreSQL 持久化迁移与最小权限边界（`apps/platform/infrastructure/postgresql/civic-proposals-*`）**
  - 新增 `civic` schema 与表：`proposals`、`revisions`、`supports`、`supplements`、`decisions`、`merge_links`、`build_records`、`authorities`、`behavior_proofs`。
  - 增加数据库触发器：`civic.protect_proposal()`（保护身份与版本递增、修改内容必须递增 `content_version`）、`civic.protect_support()`、以及历史记录防修改/删除触发器（`revisions` / `supplements` / `decisions` / `merge_links` / `build_records`）。
  - 严格限制应用角色 `connet_app` 权限：仅允许 `SELECT` 全表、`INSERT` 提案/修订/附议/补充/行为证明，及 `UPDATE(version, active, updated_at)` 于 `civic.supports`；禁止应用角色直接写裁决、授权与发布记录。
- [ ] **运维脚本与权限边界校验（`scripts/civic-maintenance.ts`）**
  - 为裁决、建构阶段记录与维护操作提供独立维护脚本，并强制校验维护目标连接与创建边界。
- [ ] **应用服务、Gateway 与 HTTP 路由接入**
  - 新增 `apps/platform/application/civic-proposals.ts`、`agent-gateway-civic.ts`、`civic-behavior-source.ts` 及 `apps/platform/transport/http/civic-proposals-routes.ts`。
  - 集成至 `apps/platform/app.ts`、`domains/access/{facade,public,world-action-policy}.ts` 与 `behavior-log-service.ts`。
- [ ] **前端只读市政厅面板与行为日志适配（`apps/web/public/hud/`）**
  - 新增 `civic-proposals.css` 与 `features/civic-proposals.js`，接入 `scene-renderer.js`、`shell.js`、`town-services.js`、`index.html`，在市政厅提供只读提案与建设进度面板。
  - 将技术验证证据（commit / review / previewUrl 等）折叠在“可读进度”之后，优先呈现玩家可理解的进展文案。
  - 更新 `behavior-log-reader.js` 与 `behavior-log-view.js`，精确识别并渲染 civic 行为日志来源。
- [ ] **自动化测试补齐**
  - 后端/DB：`tests/civic/proposals-postgresql.test.ts`、`tests/civic/maintenance-connection.test.ts`
  - 行为日志单测：`tests/site/civic-behavior-reader.test.ts`
  - E2E：`tests/e2e/civic-proposals.node.ts`、`tests/e2e/civic-behavior.node.ts`、`tests/e2e/civic-readability.node.ts`、`tests/e2e/owner-login-selection.node.ts`

---

### 2. 2026-10-25 批次协作与 UAT 发布登记规则（文档核对项）

- **来源分支**：`codex/docs-batch-release-tracking`
- **历史提交**：`404fe5ab` `docs(tracking): record scoped content and UAT release batch`（`docs/planning/session-registry.md` +11 行）

#### 待核对 Checklist

- [ ] 核对是否仍需在 `docs/planning/session-registry.md` 或当前发布规范中保留以下协作约定（原 0.1.1 → 0.1.2 → 0.2.0 批次多已在后续版本推进）：
  - `/releases` 采用玩家语言记录版本更新；`/kanban` 仅列世界地图与后续地区/场景扩展，不把发布页、看板自身或写故事列为卡片。
  - 包版本由唯一作者落实；各功能完成后先提交并推送 GitHub，再更新 `/releases` 与本地交付。
  - UAT 预批准仅对当次批次有效、不构成未来免确认，且仅在精确 SHA 与运行回执到达后才更新完成状态。

---

## 二、已核验完全合入 `main` 的 11 月遗留分支（本次仅清理，无需重做）

经 `git cherry main <branch>` 逐一验证，以下 2 个 11 月份分支的全部提交均已通过 cherry-pick / rebase 存在于当前 `main`，无缺失改动：

- [x] `codex/feat-manual-participation-policy`（worktree `registration-contention-storage-20261101`，5 个提交均已在 `main`：手动参与调度契约、只读本地参与规划与引导文案）
- [x] `codex/fix-expression-guidance-author-v0131`（worktree `life-b-repair-20261025`，1 个提交已在 `main`：区分可见生活分享与执行记录）
