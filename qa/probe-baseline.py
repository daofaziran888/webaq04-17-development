import json
from playwright.sync_api import sync_playwright

def row(i, code, tower):
    return {"id": i, "status": "已确认", "pending": False, "abnormal": False,
            "照片编号": code, "拍摄对象": f"现场照片{i}", "杆塔编号": tower,
            "登记编号": code, "负责人": "巡线员甲", "生效版本": "v1", "附注": ""}

photos = []
for i in range(1, 57):
    code = f"P-{i:03d}"
    tower = "T-9" if code == "P-014" else f"T-{((i-1)%15)+1}"
    photos.append(row(i, code, tower))

poles = [
    {"id": 1, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-9", "杆塔类型": "角钢塔", "经纬坐标": "114.1E,30.5N", "登记编号": "T-9", "负责人": "周杆塔", "生效版本": "v1", "附注": ""},
    {"id": 2, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-12", "杆塔类型": "钢管塔", "经纬坐标": "114.2E,30.6N", "登记编号": "T-12", "负责人": "周杆塔", "生效版本": "v1", "附注": ""},
    {"id": 3, "status": "已确认", "pending": False, "abnormal": False, "杆塔编号": "T-15", "杆塔类型": "水泥杆", "经纬坐标": "114.3E,30.7N", "登记编号": "T-15", "负责人": "吴责任", "生效版本": "v1", "附注": ""},
]
fixture = {"photo": photos, "pole": poles}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 390, "height": 844})
    pg.goto("http://127.0.0.1:5173/", wait_until="networkidle")
    pg.evaluate("(data) => localStorage.setItem('fiber-patrol-desk:entries', JSON.stringify(data))", fixture)
    pg.goto("http://127.0.0.1:5173/photo", wait_until="networkidle")
    pg.wait_for_timeout(500)
    info = pg.evaluate("""() => {
      const btns = [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === '记录照片');
      const all = btns.map(b => { const r = b.getBoundingClientRect(); return {y: Math.round(r.top + window.scrollY), testid: b.getAttribute('data-testid')}; });
      const p14 = [...document.querySelectorAll('tr')].find(tr => tr.textContent.includes('P-014'));
      const p14btn = p14 ? [...p14.querySelectorAll('button')].find(b => b.textContent.includes('记录照片')) : null;
      const p14y = p14btn ? Math.round(p14btn.getBoundingClientRect().top + window.scrollY) : null;
      const create = document.querySelector('[data-testid=open-create]');
      const cy = create ? Math.round(create.getBoundingClientRect().top + window.scrollY) : null;
      return {count: btns.length, first: all[0], last: all[all.length-1], p14y, createY: cy, docH: document.documentElement.scrollHeight};
    }""")
    print(json.dumps(info, ensure_ascii=False, indent=2))
    pg.screenshot(path="/workspace/qa/baseline-photo-top.png")
    b.close()
