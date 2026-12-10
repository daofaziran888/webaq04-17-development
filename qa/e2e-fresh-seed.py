#!/usr/bin/env python3
"""全新浏览器档案（不注入任何夹具）验证内置 56 条示例种子即可走完主链路。"""
import sys
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:5173"
fails = []


def check(name, cond, detail=""):
    print(("PASS" if cond else "FAIL"), "-", name, "" if cond else f":: {detail}")
    if not cond:
        fails.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    # 直接深链打开（localStorage 为空 -> 应用播种内置 56 照片场景）
    pg.goto(f"{BASE}/photo/P-014", wait_until="networkidle")
    pg.wait_for_selector('[data-testid="current-attribution"]')
    check("内置种子 P-014 现归属 T-9", pg.inner_text('[data-testid="current-attribution"]').strip() == "T-9",
          pg.inner_text('[data-testid="current-attribution"]'))
    n_photos = pg.evaluate("() => JSON.parse(localStorage.getItem('fiber-patrol-desk:entries')).photo.length")
    check("内置种子照片恰好 56 条", n_photos == 56, str(n_photos))
    y_btn = pg.evaluate("() => Math.round(document.querySelector('[data-testid=confirm-correction]').getBoundingClientRect().top + scrollY)")
    check("内置种子下确认按钮仍 <=915", y_btn <= 915, str(y_btn))

    pg.click('[data-testid="submit-correction"]')
    pg.wait_for_selector('[data-testid="detail-notice"].notice-ok')
    st = pg.evaluate("() => window.__FIBER_ATTRIBUTION__.getState()")
    app12 = next(a for a in st["applications"] if a["targetTower"] == "T-12")
    check("种子路径 T-12 申请待确认（自动识别 P-012/P-013 凭据）", app12["status"] == "待确认", app12["status"])

    pg.click('[data-testid="confirm-correction"]')
    pg.wait_for_timeout(400)
    st = pg.evaluate("() => window.__FIBER_ATTRIBUTION__.getState()")
    app12 = next(a for a in st["applications"] if a["id"] == app12["id"])
    check("顶部确认按钮完成 T-12 更正", app12["status"] == "已确认", app12["status"])

    pg.goto(f"{BASE}/pole", wait_until="networkidle")
    pg.wait_for_selector(f'[data-testid="start-case-{app12["id"]}"]')
    pg.click(f'[data-testid="start-case-{app12["id"]}"]')
    pg.wait_for_url("**/patrol/case-app-*")
    pg.click('[data-testid="register-arrival"]')
    pg.wait_for_selector('[data-testid="arrival-record"]')
    pg.click('[data-testid="deliver-case"]')
    pg.wait_for_selector('[data-testid="delivery-record"]')
    check("种子路径可交付 T-12 核查", "T-12" in pg.inner_text('[data-testid="delivery-result"]'))

    # 别名深链
    pg.goto(f"{BASE}/photo-detail/P-014", wait_until="networkidle")
    pg.wait_for_selector('[data-testid="photo-detail"]')
    check("/photo-detail/P-014 别名路由可用", "/photo-detail/P-014" in pg.url)
    pg.goto(f"{BASE}/photos/P-014", wait_until="networkidle")
    pg.wait_for_selector('[data-testid="photo-detail"]')
    check("/photos/P-014 别名路由可用", "/photos/P-014" in pg.url)

    # T-9 历史回执在种子下也已补建
    pg.goto(f"{BASE}/attribution", wait_until="networkidle")
    pg.fill('[data-testid="receipt-query-input"]', "T-9")
    pg.click('[data-testid="receipt-query-btn"]')
    check("种子路径存在 T-9 历史回执并引用 P-014",
          pg.locator('[data-testid="receipt-card-HZ-T9-LEGACY-0001"] [data-testid="receipt-ref-photo-P-014"]').count() == 1)

    check("无页面未捕获错误", not errs, str(errs[:3]))
    b.close()

print("\nFRESH SEED SMOKE:", "ALL PASS" if not fails else f"{len(fails)} FAIL")
sys.exit(1 if fails else 0)
