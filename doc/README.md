# 设计文档索引

| 功能 | 文档 |
| --- | --- |
| ICPC EC Final 名额分配与 WF 晋级规则原件、版本和统计口径归档 | [icpc-advancement-rules.md](icpc-advancement-rules.md) |
| WF 与 ECF 名额盘点、正式名单规模与待赛估计、已赛站 last AC 顺位、南昌赛后七站成绩、ECF 首轮公示与逐队核对、香港站高校榜和第二轮推演、重复与达上限标签、名额挤出与校内竞争、成员去重及保守风险判断 | [qualification-tracker.md](qualification-tracker.md) |
| CCPCF 名额盘点、成员重叠合并、两条学校名额渠道、各站前瞻排名指标切换与名额危险度、四站完赛盘点及出线区域边框 | [ccpcf-qualification-tracker.md](ccpcf-qualification-tracker.md) |
| 本地学校别名、更名维护与加载 | [school-aliases.md](school-aliases.md) |
| 个人与报名实体 rating 规则、系列计算及队伍归一化 LSE 聚合 | [rating-rules.md](rating-rules.md) |
| 题目难度 rating 的特征、训练、验证、XCPC 预测与静态展示 | [problem-rating.md](problem-rating.md) |
| 多系列静态站点 JSON 数据契约、生成、统一宽屏布局、零构建前端与本赛季选手相似度查询 | [static-site-data.md](static-site-data.md) |
| 赛后复盘选站与跨站五项指标符合度对比、金银铜精确预测命中率、队伍结果关联与排名对比 | [post-contest-review.md](post-contest-review.md) |
| 首场网络赛 max、LSE 与混合聚合的离线对比实验 | [team-aggregation-first-preliminary.md](team-aggregation-first-preliminary.md) |
| RankLand 数据获取与 SRK 转换 | [rankland-data.md](rankland-data.md) |
| 牛客榜单数据获取、报名实体 Rating 与 CSV 导出 | [nowcoder-data.md](nowcoder-data.md) |
| HDU 认证榜单、CSV 契约与 team token Rating | [hdu-data.md](hdu-data.md) |
| IOI 中国选手成绩快照与校验 | [ioi-data.md](ioi-data.md) |
| NOI 获奖名单缓存与标准化数据集 | [noi-data.md](noi-data.md) |
| 2025–2026 赛季范围与排序 | [season-2025-2026.md](season-2025-2026.md) |
| 2026–2027 赛季范围、名单前瞻、香港站完整前瞻与手册打星队补录、南昌站正式手册与赛后 Rating、上海赛后四维战力与网络赛排名、上海站手册固定奖牌名额、上海与厦门站赛前指标核查、沈阳与荆州完整前瞻、本地 Elo 构建来源、仅网络赛排名模式、南京正式手册核验与特殊字符转写限制、乐山完整前瞻、检验名单与正式手册核验、本赛季奖牌补计与指标时效、武汉公开入口、成都四维战力、网络赛排名、赛站牌线导航及独立摘要、日期与承办学校官方查询来源 | [season-2026-2027-preview.md](season-2026-2027-preview.md) |

使用方法与公开 API 入口见 [README.md](../README.md)；开发工作流程、测试与文档同步要求见 [AGENTS.md](../AGENTS.md)。

代码按职责分为 `src/core/`（数据获取、标准化、赛季）、`src/rating/`（选手/报名实体 rating 模型、算法与纯 JSON 投影）和 `src/problem_rating/`（题目难度特征与模型）。静态站点发布数据放在 `static/data/`；选手 rating 上游缓存位于 `data-cache/nowcoder/`、`data-cache/hdu/`，题目 rating 的训练数据、API 缓存与本地输出统一隔离在 `data-cache/problem-rating/`，均不进入 Git。
