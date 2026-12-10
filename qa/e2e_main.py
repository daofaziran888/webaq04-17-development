#!/usr/bin/env python3
"""按任务叙述回放完整链路（主路径）：
56 照片基线几何 -> 按照片号打开 P-014（<=915px）-> T-12/T-15 并发申请与凭据门槛
-> 杆塔工作台受理/确认权限 -> T-9 历史回执 -> T-12 首次接件 -> 到场即落盘后关页
-> T-15 迟到附件不改冻结凭据 -> 重开原接件交付并查到启动凭据 -> 回执查询/分桶。
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("QA_BASE", "http://127.0.0.1:5173")
FAILURES = []


def check(name, cond, detail=""):
    print(("PASS" if cond else "FAIL"), "-", name, ("" if cond else f":: {detail}"))
    if not cond:
        FAILURES.append(f"{name} {detail}")


def make_fixture():
    photos = []
    generic = ["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07", "T-08",
               "T-10", "T-11", "T-13", "T-14", "T-16", "T-17", "T-18"]
    special = {
        9: ("T-9", "T-9 杆塔基础核查照片"),
        12: ("T-12", "T-12 塔号牌特写（现场凭据）"),
        13: ("T-12", "T-12 杆塔全景现场照片"),
        14: ("T-9", "北岭步道14号照片（现场挂T-9牌）"),
    }
    for i in range(1, 57):
        code = f"P-{i:03d}"
        tower, subject = special.get(i, (generic[(i - 1) % len(generic)], f"北岭巡线段现场照片 {code}"))
        photos.append({"id": i, "status": "已确认", "pending": False, "abnormal": False,
                       "照片编号": code, "拍摄对象": subject, "杆塔编号": tower,
                       "登记编号": code, "负责人": "巡线员甲", "生效版本": "v2026.12", "附注": ""})
    poles = [
        {"id": 1, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-9",
         "杆塔类型": "角钢塔", "经纬坐标": "114.1E,30.5N", "登记编号": "T-9", "负责人": "周建国", "生效版本": "v1", "附注": ""},
        {"id": 2, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-12",
         "杆塔类型": "钢管塔", "经纬坐标": "114.2E,30.6N", "登记编号": "T-12", "负责人": "周建国", "生效版本": "v1", "附注": ""},
        {"id": 3, "status": "待确认", "pending": True, "abnormal": False, "杆塔编号": "T-15",
         "杆塔类型": "水泥杆", "经纬坐标": "114.3E,30.7N", "登记编号": "T-15", "负责人": "吴敏", "生效版本": "v1", "附注": ""},
    ]
    return {"photo": photos, "pole": poles}


def seed(page, fixture):
    page.goto(f"{BASE}/", wait_until="domcontentloaded")
    page.evaluate(
        "(d) => { localStorage.setItem('fiber-patrol-desk:entries', JSON.stringify(d)); "
        "localStorage.removeItem('fiber-patrol-desk:attribution-v1'); }",
        fixture,
    )


def top_of_testid(page, tid):
    return page.evaluate(
        """([tid]) => {
          const el = document.querySelector(`[data-testid="${tid}"]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return Math.round(r.top + window.scrollY);
        }""",
        [tid],
    )


def state(page):
    return page.evaluate("() => window.__FIBER_ATTRIBUTION__.getState()")


def entries(page):
    return json.loads(page.evaluate("() => localStorage.getItem('fiber-patrol-desk:entries')"))


def run():
    fixture = make_fixture()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
        page = ctx.new_page()
        console_errors = []
        page.on("pageerror", lambda e: console_errors.append("PAGEERROR " + str(e)))

        seed(page, fixture)

        # ---- 0. 基线：56 条照片时最后一个「记录照片」按钮在页首 ~9.3k px；杆塔无待办 ----
        page.goto(f"{BASE}/photo", wait_until="networkidle")
        page.wait_for_selector('[data-testid="row-1"]')
        last_y = top_of_testid(page, "action-56-记录照片")
        print("baseline last 记录照片 y =", last_y)
        check("56 条台账时旧记录照片按钮深埋页首 9000px 附近", last_y is not None and last_y > 8000, f"y={last_y}")

        page.goto(f"{BASE}/pole", wait_until="networkidle")
        page.wait_for_selector('[data-testid="attribution-desk"]')
        check("杆塔记录工作台挂载核查待办面板", page.locator('[data-testid="attribution-desk"]').count() == 1)
        check("初始无更正申请/待办", page.locator('[data-testid="application-list"] .app-card').count() == 0)

        # ---- 1. 按照片号打开 P-014（lookup 入口）+ 几何阈值 ----
        page.goto(f"{BASE}/photo", wait_until="networkidle")
        page.fill('[data-testid="photo-no-input"]', "P-014")
        page.click('[data-testid="open-by-photo-no"]')
        page.wait_for_url("**/photo/P-014")
        page.wait_for_selector('[data-testid="current-attribution"]')
        page.wait_for_timeout(300)
        y_cur = top_of_testid(page, "current-attribution")
        y_req = top_of_testid(page, "request-attribution")
        y_btn = top_of_testid(page, "confirm-correction")
        print("geometry tops:", y_cur, y_req, y_btn)
        check("现归属在 915px 以内", y_cur is not None and y_cur <= 915, str(y_cur))
        check("申请归属在 915px 以内", y_req is not None and y_req <= 915, str(y_req))
        check("确认按钮在 915px 以内", y_btn is not None and y_btn <= 915, str(y_btn))
        check("P-014 现归属显示 T-9", page.inner_text('[data-testid="current-attribution"]').strip() == "T-9")

        # 行内「归属更正」入口也能打开（筛选 P-014 -> row-correction-14）
        page.goto(f"{BASE}/photo", wait_until="networkidle")
        page.fill('[data-testid="filter-照片编号"]', "P-014")
        page.click('[data-testid="query"]')
        page.wait_for_timeout(400)
        check("筛选后出现 P-014 行的归属更正入口", page.locator('[data-testid="row-correction-14"]').count() == 1)

        # ---- 2. 提交 T-12 更正（默认目标 T-12，自动挂接台账中 T-12 凭据） ----
        page.goto(f"{BASE}/photo/P-014", wait_until="networkidle")
        page.wait_for_selector('[data-testid="submit-correction"]')
        check("T-12 候选现场凭据为 2 份（P-012/P-013）",
              page.locator('[data-testid="ledger-cred-check"]').count() == 2)
        page.click('[data-testid="submit-correction"]')
        page.wait_for_selector('[data-testid="detail-notice"].notice-ok')
        st = state(page)
        app12 = next(a for a in st["applications"] if a["targetTower"] == "T-12" and a["photoNo"] == "P-014")
        check("T-12 申请状态为待确认（凭据齐备）", app12["status"] == "待确认", app12["status"])
        check("T-12 申请挂接带 T-12 塔号凭据", any("photo:12" in a["evidenceIds"] or "photo:13" in a["evidenceIds"] for a in [app12]),
              str(app12["evidenceIds"]))
        check("T-12 主凭据已记录", bool(app12.get("primaryEvidenceId")), str(app12.get("primaryEvidenceId")))

        # ---- 3. 另一位经办人并发提交 T-15（无带 T-15 塔号凭据） ----
        page.fill('[data-testid="target-tower"]', "T-15")
        page.fill('[data-testid="applicant"]', "经办人乙")
        page.click('[data-testid="submit-correction"]')
        page.wait_for_timeout(500)
        st = state(page)
        app15 = next(a for a in st["applications"] if a["targetTower"] == "T-15")
        check("T-15 申请状态为待补材料", app15["status"] == "待补材料", app15["status"])
        check("T-15 暂无匹配凭据", app15["evidenceIds"] == [], str(app15["evidenceIds"]))
        check("两笔申请同时在册", len([a for a in st["applications"] if a["photoNo"] == "P-014"]) == 2)

        # ---- 4. 杆塔工作台：凭据门槛下的受理/确认权限 ----
        page.goto(f"{BASE}/pole", wait_until="networkidle")
        page.wait_for_selector(f'[data-testid="app-card-{app12["id"]}"]')
        page.wait_for_selector(f'[data-testid="app-card-{app15["id"]}"]')
        check("杆塔待办显示 T-12 待确认",
              page.locator(f'[data-testid="app-card-{app12["id"]}"][data-status="待确认"]').count() == 1)
        check("杆塔待办显示 T-15 待补材料",
              page.locator(f'[data-testid="app-card-{app15["id"]}"][data-status="待补材料"]').count() == 1)
        check("T-15 卡片提示缺凭据", "缺少带 T-15 塔号的现场凭据" in page.inner_text(f'[data-testid="app-evidence-{app15["id"]}"]'))

        page.click(f'[data-testid="accept-app-{app15["id"]}"]')
        page.wait_for_selector(f'[data-testid="app-message-{app15["id"]}"]')
        msg15 = page.inner_text(f'[data-testid="app-message-{app15["id"]}"]')
        check("T-15 受理被拒并要求补材料", "暂不可受理" in msg15 and "补材料" in msg15, msg15)

        page.click(f'[data-testid="confirm-app-{app15["id"]}"]')
        page.wait_for_timeout(300)
        msg15c = page.inner_text(f'[data-testid="app-message-{app15["id"]}"]')
        check("T-15 无凭据时确认权限被拦截", "现场凭据" in msg15c or "待补材料" in msg15c, msg15c)

        page.click(f'[data-testid="accept-app-{app12["id"]}"]')
        page.wait_for_timeout(300)
        msg12a = page.inner_text(f'[data-testid="app-message-{app12["id"]}"]')
        check("T-12 可受理", "已受理" in msg12a, msg12a)

        page.click(f'[data-testid="confirm-app-{app12["id"]}"]')
        page.wait_for_selector(f'[data-testid="app-card-{app12["id"]}"][data-status="已确认"]')
        msg12c = page.inner_text(f'[data-testid="app-message-{app12["id"]}"]')
        check("T-12 责任人确认成功并生成回执", "已确认" in msg12c and "回执" in msg12c, msg12c)

        ent = entries(page)
        p014 = next(r for r in ent["photo"] if r["照片编号"] == "P-014")
        check("确认后台账 P-014 现归属更正为 T-12", p014["杆塔编号"] == "T-12", str(p014["杆塔编号"]))

        # ---- 5. 原 T-9 已办回执仍可查到当时引用的照片（冻结快照） ----
        page.goto(f"{BASE}/attribution", wait_until="networkidle")
        page.fill('[data-testid="receipt-query-input"]', "T-9")
        page.click('[data-testid="receipt-query-btn"]')
        legacy = page.locator('[data-testid="receipt-card-HZ-T9-LEGACY-0001"]')
        check("T-9 历史回执可按塔号查到", legacy.count() == 1)
        ref_p014 = legacy.locator('[data-testid="receipt-ref-photo-P-014"]')
        check("T-9 回执仍引用 P-014 且冻结为当时归属 T-9",
              ref_p014.count() == 1 and "T-9" in ref_p014.inner_text(), ref_p014.inner_text() if ref_p014.count() else "")
        page.fill('[data-testid="receipt-query-input"]', "HZ-T9-20261209-001")
        page.click('[data-testid="receipt-query-btn"]')
        check("可按原 T-9 回执号查询", page.locator('[data-testid="receipt-card-HZ-T9-LEGACY-0001"]').count() == 1)

        # ---- 6. 巡线员从杆塔记录打开 T-12 首次接件 ----
        page.goto(f"{BASE}/pole", wait_until="networkidle")
        page.click(f'[data-testid="start-case-{app12["id"]}"]')
        page.wait_for_url("**/patrol/case-app-*")
        case_id = page.url.rstrip("/").split("/")[-1]
        check("接件路由为同一申请单例 id", case_id == f"case-{app12['id']}", case_id)
        init_label = page.inner_text('[data-testid="initiating-credential-label"]')
        init_tower = page.inner_text('[data-testid="initiating-credential-tower"]')
        init_id = page.inner_text('[data-testid="initiating-credential-id"]')
        check("能查到启动接件的现场凭据（T-12）", "T-12" in init_label and init_tower == "T-12", f"{init_label} | {init_tower} | {init_id}")

        # 杆塔端登记到场 -> 立即生效
        page.click('[data-testid="register-arrival"]')
        page.wait_for_selector('[data-testid="arrival-record"]')
        arrival_at = page.inner_text('[data-testid="arrival-at"]')
        check("到场登记界面显示生效时间", bool(arrival_at.strip()) and arrival_at != "—", arrival_at)

        # 确认结果还未显示就关闭页面：直接关页，再用新页面重开
        page.close()
        page2 = ctx.new_page()
        page2.goto(f"{BASE}/pole", wait_until="networkidle")
        page2.wait_for_selector(f'[data-testid="open-case-{app12["id"]}"]')
        st2 = state(page2)
        t12_cases = [c for c in st2["cases"] if c["tower"] == "T-12"]
        check("关页重开后只有同一笔 T-12 接件", len(t12_cases) == 1, f"cases={len(t12_cases)}")
        the_case = t12_cases[0]
        check("到场记录已实际落盘", bool(the_case.get("arrival")), json.dumps(the_case.get("arrival"), ensure_ascii=False))
        check("接件状态为已到场", the_case["status"] == "已到场", the_case["status"])
        frozen_init_id = the_case["initiatingCredentialId"]
        frozen_init_label = the_case["initiatingCredentialLabel"]

        page2.click(f'[data-testid="open-case-{app12["id"]}"]')
        page2.wait_for_url(f"**/patrol/{case_id}")
        page2.wait_for_selector('[data-testid="arrival-record"]')
        check("重开原接件仍看到到场记录", page2.locator('[data-testid="arrival-at"]').inner_text() == arrival_at)

        # ---- 7. 照片台账同时收到另一份 T-15 附件（直接写入台账，模拟外部到达） ----
        ent = entries(page2)
        ent["photo"].append({"id": 57, "status": "已确认", "pending": False, "abnormal": False,
                             "照片编号": "P-057", "拍摄对象": "T-15 归属申请补充附件（塔号牌）",
                             "杆塔编号": "T-15", "登记编号": "P-057", "负责人": "经办人乙",
                             "生效版本": "v2026.12", "附注": "T-15 归属申请的另一份附件"})
        page2.evaluate("(d) => localStorage.setItem('fiber-patrol-desk:entries', JSON.stringify(d))", ent)
        page2.goto(f"{BASE}/pole", wait_until="networkidle")
        page2.wait_for_timeout(400)
        st3 = state(page2)
        case_after = next(c for c in st3["cases"] if c["id"] == case_id)
        app15_after = next(a for a in st3["applications"] if a["targetTower"] == "T-15")
        check("T-15 迟到附件不改变 T-12 接件的启动凭据",
              case_after["initiatingCredentialId"] == frozen_init_id and
              case_after["initiatingCredentialLabel"] == frozen_init_label,
              f"{case_after['initiatingCredentialId']} vs {frozen_init_id}")
        check("T-15 申请仍为待补材料、未自动挂接新附件",
              app15_after["status"] == "待补材料" and app15_after["evidenceIds"] == [],
              f"{app15_after['status']} {app15_after['evidenceIds']}")
        check("T-12 接件仍只有一笔", len([c for c in st3["cases"] if c["tower"] == "T-12"]) == 1)

        # 重复打开同一笔
        page2.click(f'[data-testid="open-case-{app12["id"]}"]')
        page2.wait_for_url(f"**/patrol/{case_id}")
        st4 = state(page2)
        check("重复打开路由与存储均为同一接件", len(st4["cases"]) == 1 and st4["cases"][0]["id"] == case_id)

        # ---- 8. 巡线员实际交付核查，回执可查启动凭据与引用照片 ----
        page2.click('[data-testid="deliver-case"]')
        page2.wait_for_selector('[data-testid="delivery-record"]')
        check("交付记录显示 T-12 核查结果", "T-12" in page2.inner_text('[data-testid="delivery-result"]'))
        page2.wait_for_selector('[data-testid="view-delivery-receipt"]')
        st5 = state(page2)
        rcpt = next((r for r in st5["receipts"] if r["caseId"] == case_id), None)
        check("生成巡线核查回执", rcpt is not None and rcpt["kind"] == "巡线核查回执", str(rcpt and rcpt["code"]))
        check("回执冻结了启动凭据", rcpt is not None and any(e["id"] == frozen_init_id for e in rcpt["evidence"]))
        check("回执引用照片包含 P-014", rcpt is not None and any(p["photoNo"] == "P-014" for p in rcpt["referencedPhotos"]))

        # ---- 9. 分桶查询：已办 / 待补 / 已拒 ----
        page2.goto(f"{BASE}/attribution", wait_until="networkidle")
        page2.click('[data-testid="app-filter-已办"]')
        page2.wait_for_timeout(200)
        check("已办桶包含 T-12 申请", page2.locator(f'[data-testid="app-card-{app12["id"]}"]').count() == 1)
        check("已办桶不含 T-15 待补申请", page2.locator(f'[data-testid="app-card-{app15["id"]}"]').count() == 0)
        page2.click('[data-testid="app-filter-待补"]')
        page2.wait_for_timeout(200)
        check("待补桶包含 T-15 申请", page2.locator(f'[data-testid="app-card-{app15["id"]}"]').count() == 1)
        page2.click('[data-testid="app-filter-已拒"]')
        page2.wait_for_timeout(200)
        check("已拒桶可正常查询（本主路径暂无拒单）", page2.locator('[data-testid="app-list-empty"]').count() == 1)

        # ---- 10. 最终再用 T-9 回执查询确认兼容 ----
        page2.click('[data-testid="app-filter-all"]')
        page2.fill('[data-testid="receipt-query-input"]', "T-9")
        page2.click('[data-testid="receipt-query-btn"]')
        check("收尾：T-9 原已办回执仍展示当时引用照片",
              page2.locator('[data-testid="receipt-card-HZ-T9-LEGACY-0001"] [data-testid="receipt-ref-photo-P-014"]').count() == 1)

        page2.screenshot(path="/workspace/qa/e2e-final-attribution.png", full_page=True)
        print("console errors:", [e for e in console_errors if "favicon" not in e][:5])
        b.close()

    print("\n==== RESULT:", "ALL PASS" if not FAILURES else f"{len(FAILURES)} FAILURES", "====")
    for f in FAILURES:
        print(" -", f)
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(run())
