import json
import sys
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:5173"


def make_fixture():
    photos = []
    generic = ["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07", "T-08", "T-10", "T-11", "T-13", "T-14", "T-16", "T-17", "T-18"]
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
        {"id": 1, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-9", "杆塔类型": "角钢塔", "经纬坐标": "114.1E,30.5N", "登记编号": "T-9", "负责人": "周建国", "生效版本": "v1", "附注": ""},
        {"id": 2, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-12", "杆塔类型": "钢管塔", "经纬坐标": "114.2E,30.6N", "登记编号": "T-12", "负责人": "周建国", "生效版本": "v1", "附注": ""},
        {"id": 3, "status": "待确认", "pending": True, "abnormal": False, "杆塔编号": "T-15", "杆塔类型": "水泥杆", "经纬坐标": "114.3E,30.7N", "登记编号": "T-15", "负责人": "吴敏", "生效版本": "v1", "附注": ""},
    ]
    return {"photo": photos, "pole": poles}


def seed(page):
    page.goto(f"{BASE}/", wait_until="domcontentloaded")
    page.evaluate("(d) => localStorage.setItem('fiber-patrol-desk:entries', JSON.stringify(d))", make_fixture())
    page.evaluate("() => localStorage.removeItem('fiber-patrol-desk:attribution-v1')")


def abs_top(page, testid):
    return page.evaluate(
        """([tid]) => {
          const el = document.querySelector(`[data-testid="${tid}"]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          let off = 0, n = el;
          while (n) { off += n.offsetTop || 0; n = n.offsetParent; }
          return { rectTop: Math.round(r.top + window.scrollY), offsetTopChain: Math.round(off), text: (el.textContent || '').trim().slice(0, 60) };
        }""",
        [testid],
    )


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 390, "height": 844})
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append("PAGEERROR: " + str(e)))
    seed(pg)
    pg.goto(f"{BASE}/photo/P-014", wait_until="networkidle")
    pg.wait_for_timeout(600)
    print("URL:", pg.url)
    for tid in ["current-attribution", "request-attribution", "confirm-correction", "submit-correction", "target-tower"]:
        print(tid, json.dumps(abs_top(pg, tid), ensure_ascii=False))
    print("legacy receipt exists:", pg.locator('[data-testid="receipt-card-HZ-T9-LEGACY-0001"]').count())
    print("candidate creds:", pg.locator('[data-testid="ledger-cred-check"]').count())
    print("console errors:", errors[:10])
    pg.screenshot(path="/workspace/qa/p014-detail.png", full_page=False)
    pg.screenshot(path="/workspace/qa/p014-detail-full.png", full_page=True)
    b.close()
