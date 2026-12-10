#!/usr/bin/env python3
"""分支场景：
B1 到场生效后关页 -> 杆塔工作台按到场记录补齐交付凭据 -> 重开接件交付；
B2 已办/待补/已拒三个分桶在同一工作台可查；
B3 上传带塔号文件名的附件作为现场凭据，申请可从待补转为待确认并确认。
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from e2e_main import make_fixture, seed, state, check, FAILURES, BASE  # noqa: E402

PNG = "/workspace/qa/T-19-tower-plate-evidence.png"


def main():
    # 1x1 PNG
    import base64
    png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    with open(PNG, "wb") as f:
        f.write(base64.b64decode(png_b64))

    fixture = make_fixture()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
        page = ctx.new_page()
        page.on("pageerror", lambda e: FAILURES.append("PAGEERROR " + str(e)))
        seed(page, fixture)

        # ---- B0: T-12 申请提交并在 P-014 页顶部确认按钮完成责任人确认 ----
        page.goto(f"{BASE}/photo/P-014", wait_until="networkidle")
        page.wait_for_selector('[data-testid="submit-correction"]')
        page.click('[data-testid="submit-correction"]')
        page.wait_for_selector('[data-testid="detail-notice"].notice-ok')
        st = state(page)
        app12 = next(a for a in st["applications"] if a["targetTower"] == "T-12")

        # 再以另一经办人提交 T-15（待补）
        page.fill('[data-testid="target-tower"]', "T-15")
        page.fill('[data-testid="applicant"]', "经办人乙")
        page.click('[data-testid="submit-correction"]')
        page.wait_for_timeout(400)
        st = state(page)
        app15 = next(a for a in st["applications"] if a["targetTower"] == "T-15")
        check("B0 T-15 仍待补", app15["status"] == "待补材料", app15["status"])

        # 顶部确认按钮作用于最新申请（此时最新是 T-15 待补 -> 应被拦截）
        page.click('[data-testid="confirm-correction"]')
        page.wait_for_timeout(300)
        notice = page.inner_text('[data-testid="detail-notice"]')
        check("B0 顶部确认对最新待补 T-15 被拦截", "现场凭据" in notice, notice)

        # 在杆塔工作台确认 T-12
        page.goto(f"{BASE}/pole", wait_until="networkidle")
        page.wait_for_selector(f'[data-testid="confirm-app-{app12["id"]}"]')
        page.click(f'[data-testid="confirm-app-{app12["id"]}"]')
        page.wait_for_selector(f'[data-testid="app-card-{app12["id"]}"][data-status="已确认"]')

        # ---- B1: 首次接件 -> 到场 -> 关页 ----
        page.click(f'[data-testid="start-case-{app12["id"]}"]')
        page.wait_for_url("**/patrol/case-app-*")
        case_id = page.url.rstrip("/").split("/")[-1]
        page.click('[data-testid="register-arrival"]')
        page.wait_for_selector('[data-testid="arrival-record"]')
        page.close()

        page2 = ctx.new_page()
        page2.goto(f"{BASE}/pole", wait_until="networkidle")
        page2.wait_for_selector(f'[data-testid="case-card-{case_id}"]')
        # 杆塔工作台依据到场记录补齐交付凭据
        page2.click(f'[data-testid="supplement-delivery-{case_id}"]')
        page2.wait_for_selector('[data-testid="desk-notice"]')
        desk_msg = page2.inner_text('[data-testid="desk-notice"]')
        check("B1 杆塔工作台补齐交付凭据成功", "补齐" in desk_msg and "T-12" in desk_msg, desk_msg)
        st = state(page2)
        c = next(c for c in st["cases"] if c["id"] == case_id)
        check("B1 接件记录了补齐的交付凭据 id", bool(c.get("deliveryCredentialId")), str(c.get("deliveryCredentialId")))

        # 重开原接件 -> 看到已补齐凭据 -> 交付
        page2.click(f'[data-testid="open-case-detail-{case_id}"]')
        page2.wait_for_url(f"**/patrol/{case_id}")
        page2.wait_for_selector('[data-testid="delivery-credential-ready"]')
        check("B1 接件页显示补齐凭据就绪",
              "到场登记凭据" in page2.inner_text('[data-testid="delivery-credential-ready"]'))
        page2.click('[data-testid="deliver-case"]')
        page2.wait_for_selector('[data-testid="delivery-record"]')
        delivery_text = page2.inner_text('[data-testid="delivery-record"]')
        check("B1 经补齐凭据路径完成交付", "到场登记凭据" in delivery_text, delivery_text[:200])

        # ---- B2: 制造一笔已拒申请（P-001 -> T-77，无凭据，直接拒绝） ----
        page2.goto(f"{BASE}/photo/P-001", wait_until="networkidle")
        page2.wait_for_selector('[data-testid="submit-correction"]')
        page2.fill('[data-testid="target-tower"]', "T-77")
        page2.fill('[data-testid="applicant"]', "经办人丙")
        page2.click('[data-testid="submit-correction"]')
        page2.wait_for_selector('[data-testid="detail-notice"].notice-ok')
        st = state(page2)
        app77 = next(a for a in st["applications"] if a["targetTower"] == "T-77")
        check("B2 T-77 提交后待补", app77["status"] == "待补材料", app77["status"])

        page2.goto(f"{BASE}/attribution", wait_until="networkidle")
        page2.wait_for_selector(f'[data-testid="reject-app-{app77["id"]}"]')
        page2.click(f'[data-testid="reject-app-{app77["id"]}"]')
        page2.wait_for_selector(f'[data-testid="app-card-{app77["id"]}"][data-status="已拒绝"]')

        page2.click('[data-testid="app-filter-已办"]')
        page2.wait_for_timeout(200)
        check("B2 已办桶：T-12 在列", page2.locator(f'[data-testid="app-card-{app12["id"]}"]').count() == 1)
        check("B2 已办桶：T-15/T-77 不在列",
              page2.locator(f'[data-testid="app-card-{app15["id"]}"]').count() == 0 and
              page2.locator(f'[data-testid="app-card-{app77["id"]}"]').count() == 0)
        page2.click('[data-testid="app-filter-待补"]')
        page2.wait_for_timeout(200)
        check("B2 待补桶：T-15 在列", page2.locator(f'[data-testid="app-card-{app15["id"]}"]').count() == 1)
        page2.click('[data-testid="app-filter-已拒"]')
        page2.wait_for_timeout(200)
        check("B2 已拒桶：T-77 在列且显示原因",
              page2.locator(f'[data-testid="app-card-{app77["id"]}"]').count() == 1 and
              "拒绝原因" in page2.inner_text(f'[data-testid="app-card-{app77["id"]}"]'))
        page2.click('[data-testid="app-filter-核查待办"]')
        page2.wait_for_timeout(200)
        check("B2 核查待办桶为空（T-12 已确认）", page2.locator('[data-testid="app-list-empty"]').count() == 1)

        # ---- B3: 上传带塔号文件名的附件 -> 凭据生效 -> 可确认 ----
        page2.goto(f"{BASE}/photo/P-002", wait_until="networkidle")
        page2.wait_for_selector('[data-testid="credential-file"]')
        page2.fill('[data-testid="target-tower"]', "T-19")
        page2.set_input_files('[data-testid="credential-file"]', PNG)
        page2.wait_for_selector('[data-testid="pending-file-cred"]')
        page2.click('[data-testid="submit-correction"]')
        page2.wait_for_selector('[data-testid="detail-notice"].notice-ok')
        st = state(page2)
        app19 = next(a for a in st["applications"] if a["targetTower"] == "T-19")
        check("B3 上传 T-19 命名附件后申请进入待确认", app19["status"] == "待确认", app19["status"])
        check("B3 附件凭据带 T-19 塔号",
              any(c["tower"] == "T-19" and c["source"] == "attachment" for c in st["credentials"]),
              json.dumps(st["credentials"], ensure_ascii=False)[:300])
        page2.goto(f"{BASE}/pole", wait_until="networkidle")
        page2.click(f'[data-testid="confirm-app-{app19["id"]}"]')
        page2.wait_for_selector(f'[data-testid="app-card-{app19["id"]}"][data-status="已确认"]')
        ent = json.loads(page2.evaluate("() => localStorage.getItem('fiber-patrol-desk:entries')"))
        p002 = next(r for r in ent["photo"] if r["照片编号"] == "P-002")
        check("B3 确认后 P-002 归属更正为 T-19", p002["杆塔编号"] == "T-19", str(p002["杆塔编号"]))

        # 控制台无未捕获错误
        real_errors = [e for e in FAILURES if not e.startswith("PAGEERROR")]
        page2.screenshot(path="/workspace/qa/e2e-branch.png", full_page=True)
        b.close()

    print("\n==== BRANCH RESULT:", "ALL PASS" if not FAILURES else f"{len(FAILURES)} FAILURES", "====")
    for f in FAILURES:
        print(" -", f)
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
