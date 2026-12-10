# 光缆巡检记录

登记光缆区段与杆塔信息，管理光时域测试与故障定位，生成巡线报告与统计。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 光缆区段 | `segment` | 光缆区段 | 区段编号、起点位置、终点位置 |
| 杆塔记录 | `pole` | 杆塔记录 | 杆塔编号、杆塔类型、经纬坐标 |
| 光时域测试 | `ot` | 光时域测试 | 区段编号、测试波长、衰减值 |
| 接头记录 | `splice` | 接头记录 | 接头编号、接头位置、熔接损耗 |
| 路径变更 | `route` | 路径变更 | 原路径、新路径、变更原因 |
| 故障定位 | `fault` | 故障定位 | 区段编号、断点距离、发现时间 |
| 抢修记录 | `recover` | 抢修记录 | 故障编号、抢修方案、恢复时间 |
| 余量记录 | `margin` | 余量记录 | 区段编号、备缆长度、盘留位置 |
| 仪器台账 | `device` | 仪器台账 | 仪器编号、仪器型号、校准日期 |
| 现场照片 | `photo` | 现场照片 | 照片编号、拍摄对象、杆塔编号 |
| 鸟害记录 | `colony` | 鸟害记录 | 区段编号、鸟粪等级、防护措施 |
| 标识标记 | `posted` | 标识标记 | 标桩编号、标桩类型、位置描述 |
| 巡线合同 | `contract` | 巡线合同 | 合同文档号、巡线范围、服务商名 |
| 巡线安排 | `plan` | 巡线安排 | 区段编号、计划日期、巡线人员 |
| 巡线报告 | `report` | 巡线报告 | 巡线日期、区段编号、发现问题 |
| 资料归档 | `archive` | 资料归档 | 档案编号、归档日期、档案类型 |
| 统计数据 | `stats` | 统计数据 | 统计月份、巡线里程、故障次数 |
| 巡线交接 | `handover` | 巡线交接 | 交出人员、接手人员、交接区段 |

## 杆塔归属更正与巡线接办链路

现场照片的杆塔归属更正不再只靠通用台账动作，而是一条独立的跨模块链路（领域逻辑在
`src/domain/attribution.ts`，落盘与动作在 `src/api/attribution-service.ts`、
`src/data/attribution-db.ts`）：

1. **按照片号打开**：`/photo` 页首的「按照片号打开归属更正」输入框、照片行的「归属更正」
   链接，或直接访问深链 `/photo/P-014`（兼容 `/photo-detail/P-014`、`/photos/P-014`、
   `/photo?photoNo=P-014`）进入紧凑的照片更正页；390×844 视口下「现归属 / 申请归属 /
   确认归属更正」均在文档顶端 915px 以内。
2. **更正申请 + 核查待办**：提交 T-9 → T-12 等归属更正申请后，`/pole` 杆塔记录工作台顶部的
   「杆塔归属更正 · 核查待办」立即出现该申请。申请可挂接台账照片凭据、上传带塔号文件名的
   附件或手工登记凭据；凭据塔号必须与申请归属一致。
3. **凭据门槛**：缺少目标塔号现场凭据的申请为「待补材料」，不能受理、不能由杆塔责任人确认、
   也不能发起巡线接办；凭据齐备后为「待确认」，杆塔责任人确认后照片台账的 `杆塔编号`
   才更正，并生成不可变的归属确认回执。申请可「拒绝」，已办 / 待补 / 已拒在
   `/attribution` 与 `/pole` 的分桶里分别可查。
4. **巡线接办**：已确认申请由巡线员从杆塔记录「首次接件」，同一申请/塔号只生成同一笔
   接件（`/patrol/:caseId`，重复打开路由与数据均不变），并在接件时冻结启动凭据与引用照片；
   之后台账新增的其他塔号附件（如迟到的 T-15 材料）不会改变该接件。
5. **到场与交付**：「杆塔端登记到场」点击即同步写入 localStorage，关页重开仍生效；
   重开原接件可填写结论并「实际交付核查」，生成巡线核查回执。杆塔工作台也可依据已生效的
   到场记录「补齐交付凭据」后再交付。
6. **历史回执兼容**：更正前凭旧塔号（如 T-9）完成的已办回执保留出具时引用的照片快照，
   在回执查询中按回执号 / 塔号 / 照片号（如 `T-9`、`P-014`）仍可查到当时引用的照片。

工作流数据保存在独立键 `fiber-patrol-desk:attribution-v1`（与台账键
`fiber-patrol-desk:entries` 分开）；浏览器控制台可用 `window.__FIBER_ATTRIBUTION__`
只读状态并调用同一套动作。领域与状态机测试见 `frontend/tests/attribution.test.ts`，
端到端回放脚本在 `/workspace/qa/`（`e2e_main.py`、`e2e_branch.py`、`e2e-fresh-seed.py`）。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `fiber-patrol-desk:entries` 这一项，或调用 `resetModule(模块)`。
