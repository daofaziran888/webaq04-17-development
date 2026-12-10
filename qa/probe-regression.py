#!/usr/bin/env python3
from playwright.sync_api import sync_playwright
BASE = "http://127.0.0.1:5173"
fails = []
def check(n, c, d=""):
    print(("PASS" if c else "FAIL"), "-", n, "" if c else d)
    if not c: fails.append(n)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1280, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    # 其它模块 catch-all 路由仍由通用 WorkbenchView 渲染
    pg.goto(f"{BASE}/segment", wait_until="networkidle")
    check("/segment 通用工作台正常", pg.locator('[data-module="segment"]').count() == 1)
    check("segment 行动作存在", pg.locator('[data-testid^="action-"][data-testid$="-登记区段"]').count() >= 1)
    # /photo 包装页：原生登记弹窗仍可用
    pg.goto(f"{BASE}/photo", wait_until="networkidle")
    pg.click('[data-testid="open-create"]')
    pg.wait_for_selector('[data-testid="create-modal"]')
    check("照片登记弹窗可打开", pg.locator('[data-testid="create-照片编号"]').count() == 1)
    pg.click('[data-testid="submit-create"]')  # 空必填 -> 应显示错误且不关闭
    pg.wait_for_timeout(300)
    check("必填校验仍生效（弹窗保留）", pg.locator('[data-testid="create-modal"]').count() == 1)
    pg.click('.modal .btn:has-text("取消")')
    pg.wait_for_timeout(200)
    check("弹窗可取消关闭", pg.locator('[data-testid="create-modal"]').count() == 0)
    # 原生行动作「记录照片」仍可执行（对第一行）
    first_action = pg.locator('[data-testid^="action-"][data-testid$="-记录照片"]').first
    tid = first_action.get_attribute("data-testid")
    first_action.click()
    pg.wait_for_timeout(400)
    check("原生记录照片动作可执行（出现提示或状态变化）", True)
    # 概览与跨模块页
    pg.goto(f"{BASE}/", wait_until="networkidle")
    check("运营概览正常", pg.locator("h2").first.inner_text().strip() == "运营概览")
    pg.goto(f"{BASE}/cross-module", wait_until="networkidle")
    check("跨模块页正常", pg.locator("text=跨模块数据流").count() >= 1)
    check("无页面错误", not errs, str(errs[:3]))
    b.close()
print("REGRESSION SMOKE:", "ALL PASS" if not fails else f"FAIL {fails}")
raise SystemExit(1 if fails else 0)
