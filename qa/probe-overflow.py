#!/usr/bin/env python3
import json
from playwright.sync_api import sync_playwright
import sys, os
sys.path.insert(0, "/workspace/qa")
from e2e_main import make_fixture, seed

BASE = "http://127.0.0.1:5173"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="zh-CN")
    pg = ctx.new_page()
    seed(pg, make_fixture())
    pg.goto(f"{BASE}/pole", wait_until="networkidle")
    pg.wait_for_selector('[data-testid="attribution-desk"]')
    # 用服务 API 快速构造完整状态
    pg.evaluate("""() => {
      const A = window.__FIBER_ATTRIBUTION__;
      const r12 = A.submitCorrection({photoNo:'P-014', targetTower:'T-12', applicant:'经办人甲',
        evidenceRefs:[{type:'ledger',photoId:12},{type:'ledger',photoId:13}], autoMatchLedger:false});
      const r15 = A.submitCorrection({photoNo:'P-014', targetTower:'T-15', applicant:'经办人乙', evidenceRefs:[], autoMatchLedger:false});
      A.confirmApplication(r12.applicationId);
      const oc = A.openPatrolCase(r12.applicationId);
      A.registerArrival(oc.caseId);
      A.supplementDeliveryCredential(oc.caseId);
      A.deliverCase(oc.caseId, {result:'T-12 现场核查完成，塔号一致'});
      A.rejectApplication(r15.applicationId, '测试拒绝'); // 注意：剧情里 T-15 应待补，这里仅做溢出检查？改为不拒绝
      return {r12, r15, oc};
    }""")
    # 上面把 T-15 拒绝了；重新构造一个待补 T-15 用于展示
    pg.evaluate("""() => {
      const A = window.__FIBER_ATTRIBUTION__;
      A.submitCorrection({photoNo:'P-057', targetTower:'T-15', applicant:'经办人乙', evidenceRefs:[], autoMatchLedger:false});
    }""")
    pg.goto(f"{BASE}/pole", wait_until="networkidle")
    pg.wait_for_timeout(500)
    for path, tid in [("/pole", "attribution-desk"), ("/attribution", "attribution-desk"), ("/photo/P-014", "photo-detail")]:
        pg.goto(f"{BASE}{path}", wait_until="networkidle")
        pg.wait_for_selector(f'[data-testid="{tid}"]')
        m = pg.evaluate("""() => ({
          docW: document.documentElement.scrollWidth,
          winW: window.innerWidth,
          bodyW: document.body.scrollWidth,
          offenders: [...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1 && el.scrollWidth > el.clientWidth + 2)
            .slice(0, 8).map(el => ({tag: el.tagName, cls: String(el.className).slice(0,40), right: Math.round(el.getBoundingClientRect().right)}))
        })""")
        print(path, json.dumps(m, ensure_ascii=False))
    pg.goto(f"{BASE}/pole", wait_until="networkidle")
    pg.screenshot(path="/workspace/qa/overflow-pole.png", full_page=False)
    case_id = pg.evaluate("() => window.__FIBER_ATTRIBUTION__.getState().cases[0].id")
    pg.goto(f"{BASE}/patrol/{case_id}", wait_until="networkidle")
    pg.wait_for_selector('[data-testid="patrol-case-page"]')
    pg.screenshot(path="/workspace/qa/overflow-case.png", full_page=False)
    print("case id", case_id)
    b.close()
